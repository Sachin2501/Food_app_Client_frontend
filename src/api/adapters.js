import { sanitizeText, sanitizeUrl } from '../utils/security';

/**
 * Unwraps standard { success, message, data } API envelopes while remaining
 * resilient to legacy flat payloads.
 */
export function unwrapApiResponse(responseData) {
  if (!responseData || typeof responseData !== 'object') {
    return {};
  }
  if ('data' in responseData && responseData.data !== undefined && responseData.data !== null) {
    return responseData.data;
  }
  return responseData;
}

function normalizeRegionArray(region) {
  if (Array.isArray(region)) {
    return region
      .map((item) => sanitizeText(item))
      .filter(Boolean);
  }
  if (typeof region === 'string' && region.trim().length > 0) {
    return region
      .split(',')
      .map((item) => sanitizeText(item))
      .filter(Boolean);
  }
  return [];
}

function normalizeRestaurant(item, fallbackId) {
  if (!item || typeof item !== 'object') return null;
  const id = item._id || item.id || fallbackId;
  if (!id) return null;

  return {
    _id: sanitizeText(id),
    firmName: sanitizeText(item.firmName || item.name, 'Local Kitchen'),
    image: sanitizeUrl(item.image || ''),
    offer: sanitizeText(item.offer),
    region: normalizeRegionArray(item.region),
    area: sanitizeText(item.area),
    category: Array.isArray(item.category)
      ? item.category.map((c) => sanitizeText(c)).filter(Boolean)
      : [],
    rating: item.rating ?? null,
    deliveryTime: sanitizeText(item.deliveryTime, '25–35 mins'),
  };
}

/**
 * Normalizes BOTH backend vendor shapes:
 * 1) Unified contract: { vendors: [{ _id, firmName, image, offer, region: [], area }] }
 * 2) Legacy nested shape: { vendors: [{ _id, firm: [{ _id, firmName, ... }] }] }
 */
export function normalizeVendors(responseData) {
  const payload = unwrapApiResponse(responseData);
  const rawList = Array.isArray(payload)
    ? payload
    : Array.isArray(payload.vendors)
      ? payload.vendors
      : Array.isArray(payload.firms)
        ? payload.firms
        : [];

  const flattened = [];
  const seenIds = new Set();

  rawList.forEach((entry, outerIndex) => {
    if (!entry || typeof entry !== 'object') return;

    if (Array.isArray(entry.firm)) {
      entry.firm.forEach((firmItem, innerIndex) => {
        const normalized = normalizeRestaurant(firmItem, `firm-${outerIndex}-${innerIndex}`);
        if (normalized && !seenIds.has(normalized._id)) {
          seenIds.add(normalized._id);
          flattened.push(normalized);
        }
      });
    } else {
      const normalized = normalizeRestaurant(entry, `vendor-${outerIndex}`);
      if (normalized && !seenIds.has(normalized._id)) {
        seenIds.add(normalized._id);
        flattened.push(normalized);
      }
    }
  });

  return flattened;
}

/**
 * Normalizes product menu payloads safely so missing or malformed fields never crash .map().
 */
export function normalizeProducts(responseData) {
  const payload = unwrapApiResponse(responseData);
  const rawList = Array.isArray(payload)
    ? payload
    : Array.isArray(payload.products)
      ? payload.products
      : [];

  return rawList
    .filter((item) => item && typeof item === 'object')
    .map((item, idx) => ({
      _id: sanitizeText(item._id || item.id, `product-${idx}`),
      productName: sanitizeText(item.productName || item.name, 'Chef Special'),
      price: Number(item.price) || 0,
      description: sanitizeText(item.description),
      image: sanitizeUrl(item.image || ''),
      category: Array.isArray(item.category)
        ? item.category.map((c) => sanitizeText(c)).filter(Boolean)
        : typeof item.category === 'string' && item.category
          ? [sanitizeText(item.category)].filter(Boolean)
          : [],
      bestSeller: Boolean(item.bestSeller),
      isAvailable: item.isAvailable !== false,
    }));
}

/**
 * Normalizes order objects from backend or mock responses consistently.
 */
export function normalizeOrder(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const items = Array.isArray(raw.items)
    ? raw.items.map((item, idx) => ({
        productId: sanitizeText(item.productId?._id || item.productId || item._id, `item-${idx}`),
        productName: sanitizeText(
          item.productName || item.name || item.productId?.productName,
          'Dish'
        ),
        price: Number(item.price ?? item.productId?.price) || 0,
        quantity: Math.max(1, Math.floor(Number(item.quantity) || 1)),
        image: sanitizeUrl(item.image || item.productId?.image || ''),
      }))
    : [];

  const rawAddress = raw.address && typeof raw.address === 'object' ? raw.address : {};

  return {
    _id: sanitizeText(raw._id || raw.id),
    restaurantId: sanitizeText(raw.restaurantId?._id || raw.restaurantId || raw.restaurant?._id),
    restaurantName: sanitizeText(
      raw.restaurantName ||
        raw.restaurantId?.firmName ||
        raw.restaurant?.firmName ||
        raw.firmName,
      'Local Kitchen'
    ),
    items,
    address: {
      name: sanitizeText(rawAddress.name),
      phone: sanitizeText(rawAddress.phone),
      line1: sanitizeText(rawAddress.line1),
      city: sanitizeText(rawAddress.city),
      pincode: sanitizeText(rawAddress.pincode),
    },
    paymentMethod: sanitizeText(raw.paymentMethod, 'COD'),
    paymentStatus: sanitizeText(raw.paymentStatus, 'Pending'),
    status: sanitizeText(raw.status, 'Processing'),
    subtotal: Number(raw.subtotal) || 0,
    deliveryFee: Number(raw.deliveryFee) || 0,
    gstAmount: Number(raw.gstAmount ?? raw.gst) || 0,
    totalAmount: Number(raw.totalAmount) || 0,
    estimatedDelivery: sanitizeText(raw.estimatedDelivery, '30–40 mins'),
    createdAt: raw.createdAt || new Date().toISOString(),
    updatedAt: raw.updatedAt || raw.createdAt || new Date().toISOString(),
    razorpayOrderId: sanitizeText(raw.razorpayOrderId),
    razorpayPaymentId: sanitizeText(raw.razorpayPaymentId),
  };
}

/**
 * Safely extracts a readable, plain-text error message from Axios / network errors.
 */
export function extractErrorMessage(error, fallback = 'Something went wrong. Please try again.') {
  if (!error) return fallback;

  const responseData = error.response?.data;
  if (typeof responseData === 'string' && responseData.trim()) {
    return sanitizeText(responseData, fallback);
  }
  if (responseData && typeof responseData === 'object') {
    if (typeof responseData.message === 'string' && responseData.message.trim()) {
      return sanitizeText(responseData.message, fallback);
    }
    if (typeof responseData.error === 'string' && responseData.error.trim()) {
      return sanitizeText(responseData.error, fallback);
    }
  }

  if (error.code === 'ECONNABORTED') {
    return 'The kitchen is taking longer than expected to respond. Please try again.';
  }
  if (!error.response) {
    return 'Unable to reach the server. Please check your connection or try again shortly.';
  }
  if (typeof error.message === 'string' && error.message.trim()) {
    return sanitizeText(error.message, fallback);
  }
  return fallback;
}
