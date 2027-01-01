import apiClient from './client';
import { ENDPOINTS } from './endpoints';
import { cachedGet, invalidateCache } from './dataCache';
import { unwrapApiResponse } from './adapters';
import { sanitizeText, sanitizeUrl } from '../utils/security';

export const PRODUCT_CATEGORIES = [
  'Veg',
  'Non-Veg',
  'Starters',
  'Main Course',
  'Biryani',
  'Desserts',
  'Beverages',
];

export const ORDER_STATUSES = [
  'Processing',
  'Preparing',
  'Ready',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
];

export const ACTIVE_ORDER_STATUSES = [
  'Processing',
  'Preparing',
  'Ready',
  'Out for Delivery',
];

export const PAYMENT_METHODS = ['COD', 'RAZORPAY'];

export const PAYMENT_STATUSES = ['Pending', 'Paid', 'Failed', 'Refunded'];

export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const ALLOWED_IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB

const VENDOR_CACHE_TTL_MS = 15_000;

/**
 * UI-only fail-closed flag mirroring backend ENABLE_VENDOR_ORDER_STATUS_UPDATES.
 * Backend authorization remains authoritative.
 */
export function isVendorOrderStatusUpdatesEnabled() {
  const raw = import.meta.env?.VITE_ENABLE_VENDOR_ORDER_STATUS_UPDATES;
  return String(raw || '').trim().toLowerCase() === 'true';
}

/**
 * Allowed vendor status transitions strictly matching API Contract v1.3 §1.3.
 */
export function getAllowedVendorTransitions(currentStatus) {
  if (currentStatus === 'Processing') {
    return ['Preparing', 'Ready'];
  }
  if (currentStatus === 'Preparing') {
    return ['Ready'];
  }
  return [];
}

/**
 * Validates multipart image uploads (JPG/PNG/WEBP, max 2 MB).
 * Client validation improves UX; backend validation remains authoritative.
 */
export function validateImageFile(file, { required = false } = {}) {
  if (!file) {
    return required ? 'Please upload a JPG, PNG, or WEBP image (max 2 MB).' : '';
  }

  const name = String(file.name || '').toLowerCase();
  const type = String(file.type || '').toLowerCase();
  const hasValidExt = ALLOWED_IMAGE_EXTENSIONS.some((ext) => name.endsWith(ext));
  const hasValidMime = ALLOWED_IMAGE_MIME_TYPES.includes(type);

  if (!hasValidMime || !hasValidExt) {
    return 'Only JPG, PNG, or WEBP images are allowed.';
  }

  if (!Number.isFinite(file.size) || file.size <= 0) {
    return 'Selected image file appears to be empty.';
  }

  if (file.size > MAX_IMAGE_BYTES) {
    return 'Image size must be 2 MB or smaller.';
  }

  return '';
}

function normalizeRegionArray(region) {
  if (Array.isArray(region)) {
    return region.map((item) => sanitizeText(item)).filter(Boolean);
  }
  if (typeof region === 'string' && region.trim()) {
    return region
      .split(',')
      .map((item) => sanitizeText(item))
      .filter(Boolean);
  }
  return [];
}

function deriveApprovalStatus(raw) {
  const explicit = String(raw?.approvalStatus || '').trim().toLowerCase();
  if (explicit === 'approved' || explicit === 'rejected' || explicit === 'pending') {
    return explicit;
  }
  // Legacy compatibility: isApproved === true with missing/null approvalStatus
  if (raw?.isApproved === true) {
    return 'approved';
  }
  return 'pending';
}

/**
 * Normalizes OwnedRestaurant while stripping internal/admin-only fields
 * (ownerId, activeOrderLocks, isRevoking).
 */
export function normalizeVendorRestaurant(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = raw._id || raw.id;
  const firmName = raw.firmName;
  if (!id && !firmName) return null;

  const approvalStatus = deriveApprovalStatus(raw);

  return {
    _id: sanitizeText(id || ''),
    firmName: sanitizeText(firmName, 'My Restaurant'),
    area: sanitizeText(raw.area || ''),
    region: normalizeRegionArray(raw.region),
    offer: sanitizeText(raw.offer || ''),
    image: sanitizeUrl(raw.image || ''),
    createdAt: raw.createdAt || null,
    isApproved: approvalStatus === 'approved' && raw.isApproved !== false,
    approvalStatus,
    rejectionReason: raw.rejectionReason ? sanitizeText(raw.rejectionReason) : null,
    rejectedAt: raw.rejectedAt || null,
  };
}

export function normalizeVendorItem(raw, idx = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const id = raw._id || raw.id;
  const rawCategory = Array.isArray(raw.category) ? raw.category[0] : raw.category;

  return {
    _id: sanitizeText(id, `item-${idx}`),
    productName: sanitizeText(raw.productName, 'Untitled Item'),
    price: Number(raw.price) || 0,
    description: sanitizeText(raw.description || ''),
    category: sanitizeText(rawCategory || ''),
    isAvailable: raw.isAvailable !== false,
    image: sanitizeUrl(raw.image || ''),
    vendorId: raw.vendorId ? sanitizeText(raw.vendorId) : '',
    createdAt: raw.createdAt || null,
    updatedAt: raw.updatedAt || null,
  };
}

/**
 * Privacy-hardened normalizer for VendorOrder (API Contract v1.3 §3.1).
 * Explicitly omits user.email, razorpayOrderId, razorpayPaymentId, and refundReason.
 */
export function normalizeVendorOrder(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const items = Array.isArray(raw.items)
    ? raw.items.map((item, idx) => ({
        productId: sanitizeText(item.productId?._id || item.productId || item._id, `item-${idx}`),
        productName: sanitizeText(item.productName, 'Dish'),
        price: Number(item.price) || 0,
        quantity: Math.max(1, Math.floor(Number(item.quantity) || 1)),
      }))
    : [];

  const rawAddress = raw.address && typeof raw.address === 'object' ? raw.address : {};
  const rawUser = raw.user && typeof raw.user === 'object' ? raw.user : null;
  const rawRestaurant =
    raw.restaurant && typeof raw.restaurant === 'object' ? raw.restaurant : null;

  return {
    _id: sanitizeText(raw._id || raw.id),
    user: rawUser
      ? {
          id: sanitizeText(rawUser.id || rawUser._id || ''),
          username: sanitizeText(rawUser.username || 'Customer'),
        }
      : { id: '', username: 'Customer' },
    restaurant: rawRestaurant
      ? {
          _id: sanitizeText(rawRestaurant._id || rawRestaurant.id || ''),
          firmName: sanitizeText(rawRestaurant.firmName || ''),
        }
      : null,
    items,
    address: {
      name: sanitizeText(rawAddress.name || ''),
      phone: sanitizeText(rawAddress.phone || ''),
      line1: sanitizeText(rawAddress.line1 || ''),
      city: sanitizeText(rawAddress.city || ''),
      pincode: sanitizeText(rawAddress.pincode || ''),
    },
    subtotal: Number(raw.subtotal) || 0,
    deliveryFee: Number(raw.deliveryFee) || 0,
    gst: Number(raw.gst) || 0,
    totalAmount: Number(raw.totalAmount) || 0,
    status: sanitizeText(raw.status, 'Processing'),
    paymentMethod: sanitizeText(raw.paymentMethod, 'COD'),
    paymentStatus: sanitizeText(raw.paymentStatus, 'Pending'),
    paidAt: raw.paidAt || null,
    createdAt: raw.createdAt || null,
    updatedAt: raw.updatedAt || raw.createdAt || null,
  };
}

export function normalizeVendorPaymentRow(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return {
    orderId: sanitizeText(raw.orderId || ''),
    customerName: sanitizeText(raw.customerName || 'Customer'),
    method: sanitizeText(raw.method || ''),
    status: sanitizeText(raw.status || 'Pending'),
    amount: Number(raw.amount) || 0,
    paidAt: raw.paidAt || null,
  };
}

export function normalizeVendorDashboardStats(raw) {
  const data = raw && typeof raw === 'object' ? raw : {};
  const split =
    data.paymentMethodSplit && typeof data.paymentMethodSplit === 'object'
      ? data.paymentMethodSplit
      : {};

  return {
    totalOrders: Number(data.totalOrders) || 0,
    activeOrders: Number(data.activeOrders) || 0,
    totalRevenue: Number(data.totalRevenue) || 0,
    pendingCodAmount: Number(data.pendingCodAmount) || 0,
    refundedAmount: Number(data.refundedAmount) || 0,
    paymentMethodSplit: {
      COD: Number(split.COD) || 0,
      RAZORPAY: Number(split.RAZORPAY) || 0,
    },
    ordersByDay: Array.isArray(data.ordersByDay)
      ? data.ordersByDay.map((entry) => ({
          date: sanitizeText(entry.date || ''),
          orders: Number(entry.orders) || 0,
          revenue: Number(entry.revenue) || 0,
        }))
      : [],
    topItems: Array.isArray(data.topItems)
      ? data.topItems.map((entry) => ({
          productId: sanitizeText(entry.productId || ''),
          productName: sanitizeText(entry.productName || 'Item'),
          quantitySold: Number(entry.quantitySold) || 0,
        }))
      : [],
    recentOrders: Array.isArray(data.recentOrders)
      ? data.recentOrders.map(normalizeVendorOrder).filter(Boolean)
      : [],
  };
}

function parsePaginationMeta(data, fallbackPage, fallbackLimit, itemCount) {
  const limit = Number(data?.limit) || fallbackLimit;
  const total = Number(data?.total ?? itemCount);
  const totalPages = Math.max(1, Number(data?.totalPages) || Math.ceil(total / limit) || 1);
  return {
    page: Number(data?.page) || fallbackPage,
    limit,
    total,
    totalPages,
  };
}

export function invalidateVendorCaches() {
  invalidateCache(ENDPOINTS.VENDOR_PORTAL.RESTAURANT);
  invalidateCache(ENDPOINTS.VENDOR_PORTAL.ITEMS);
  invalidateCache(ENDPOINTS.VENDOR_PORTAL.ORDERS);
  invalidateCache(ENDPOINTS.VENDOR_PORTAL.PAYMENTS);
  invalidateCache(ENDPOINTS.VENDOR_PORTAL.DASHBOARD_STATS);
}

/**
 * GET /api/vendor/restaurant
 * Returns normalized OwnedRestaurant, or null on 404 (no restaurant created yet).
 */
export async function getMyRestaurant({ force = false, onUpdate, skipColdStartNotice = false } = {}) {
  try {
    const rawResponse = await cachedGet(ENDPOINTS.VENDOR_PORTAL.RESTAURANT, {
      ttlMs: VENDOR_CACHE_TTL_MS,
      force,
      skipColdStartNotice,
      onUpdate: (fresh) => {
        const data = unwrapApiResponse(fresh);
        const normalized = normalizeVendorRestaurant(data?.restaurant);
        onUpdate?.(normalized);
      },
    });
    const data = unwrapApiResponse(rawResponse);
    if (!data?.restaurant) return null;
    return normalizeVendorRestaurant(data.restaurant);
  } catch (err) {
    if (err?.response?.status === 404) {
      return null;
    }
    throw err;
  }
}

function buildRestaurantFormData({ firmName, area, region, offer, imageFile }) {
  const formData = new FormData();
  if (firmName !== undefined) formData.append('firmName', String(firmName).trim());
  if (area !== undefined) formData.append('area', String(area).trim());
  if (region !== undefined) {
    const regions = normalizeRegionArray(region);
    regions.forEach((value) => {
      formData.append('region', value);
    });
  }
  if (offer !== undefined) formData.append('offer', String(offer).trim());
  if (imageFile) {
    formData.append('image', imageFile);
  }
  return formData;
}

/**
 * POST /api/vendor/restaurant (multipart/form-data, image required, Cloudinary-only)
 */
export async function createMyRestaurant({ firmName, area, region, offer, imageFile }) {
  const formData = buildRestaurantFormData({ firmName, area, region, offer, imageFile });
  const response = await apiClient.post(ENDPOINTS.VENDOR_PORTAL.RESTAURANT, formData);
  invalidateCache(ENDPOINTS.VENDOR_PORTAL.RESTAURANT);
  invalidateCache(ENDPOINTS.VENDOR_PORTAL.DASHBOARD_STATS);
  const data = unwrapApiResponse(response.data);
  return {
    restaurant: normalizeVendorRestaurant(data?.restaurant),
    message: response.data?.message || 'Your restaurant has been submitted for admin approval.',
  };
}

/**
 * PUT /api/vendor/restaurant (multipart/form-data, image optional)
 */
export async function updateMyRestaurant({ firmName, area, region, offer, imageFile }) {
  const formData = buildRestaurantFormData({ firmName, area, region, offer, imageFile });
  const response = await apiClient.put(ENDPOINTS.VENDOR_PORTAL.RESTAURANT, formData);
  invalidateCache(ENDPOINTS.VENDOR_PORTAL.RESTAURANT);
  const data = unwrapApiResponse(response.data);
  return {
    restaurant: normalizeVendorRestaurant(data?.restaurant),
    message: response.data?.message || 'Restaurant details updated.',
  };
}

/**
 * GET /api/vendor/items?page=&limit=
 */
export async function getMyItems({ page = 1, limit = 50, force = false, onUpdate, skipColdStartNotice = false } = {}) {
  const params = { page, limit: Math.min(50, Math.max(1, limit)) };
  const rawResponse = await cachedGet(ENDPOINTS.VENDOR_PORTAL.ITEMS, {
    params,
    ttlMs: VENDOR_CACHE_TTL_MS,
    force,
    skipColdStartNotice,
    onUpdate: (fresh) => {
      const data = unwrapApiResponse(fresh);
      const list = Array.isArray(data?.items)
        ? data.items.map((item, idx) => normalizeVendorItem(item, idx)).filter(Boolean)
        : [];
      onUpdate?.({
        items: list,
        pagination: parsePaginationMeta(data, params.page, params.limit, list.length),
      });
    },
  });
  const data = unwrapApiResponse(rawResponse);
  const list = Array.isArray(data?.items)
    ? data.items.map((item, idx) => normalizeVendorItem(item, idx)).filter(Boolean)
    : [];
  return {
    items: list,
    pagination: parsePaginationMeta(data, params.page, params.limit, list.length),
  };
}

function buildItemFormData({ productName, price, description, category, isAvailable, imageFile }) {
  const formData = new FormData();
  if (productName !== undefined) formData.append('productName', String(productName).trim());
  if (price !== undefined) formData.append('price', String(Number(price)));
  if (description !== undefined) formData.append('description', String(description).trim());
  if (category !== undefined) formData.append('category', String(category).trim());
  if (typeof isAvailable === 'boolean') {
    formData.append('isAvailable', String(isAvailable));
  }
  if (imageFile) {
    formData.append('image', imageFile);
  }
  return formData;
}

/**
 * POST /api/vendor/items (multipart/form-data, image required, Cloudinary-only)
 */
export async function createVendorItem(payload) {
  const formData = buildItemFormData(payload);
  const response = await apiClient.post(ENDPOINTS.VENDOR_PORTAL.ITEMS, formData);
  invalidateCache(ENDPOINTS.VENDOR_PORTAL.ITEMS);
  invalidateCache(ENDPOINTS.VENDOR_PORTAL.DASHBOARD_STATS);
  const data = unwrapApiResponse(response.data);
  return normalizeVendorItem(data?.item);
}

/**
 * PUT /api/vendor/items/:id (multipart/form-data, partial fields, image optional)
 */
export async function updateVendorItem(id, payload) {
  const formData = buildItemFormData(payload);
  const response = await apiClient.put(ENDPOINTS.VENDOR_PORTAL.ITEM_BY_ID(id), formData);
  invalidateCache(ENDPOINTS.VENDOR_PORTAL.ITEMS);
  invalidateCache(ENDPOINTS.VENDOR_PORTAL.DASHBOARD_STATS);
  const data = unwrapApiResponse(response.data);
  return normalizeVendorItem(data?.item);
}

/**
 * DELETE /api/vendor/items/:id (returns 409 if item is in an active order)
 */
export async function deleteVendorItem(id) {
  const response = await apiClient.delete(ENDPOINTS.VENDOR_PORTAL.ITEM_BY_ID(id));
  invalidateCache(ENDPOINTS.VENDOR_PORTAL.ITEMS);
  invalidateCache(ENDPOINTS.VENDOR_PORTAL.DASHBOARD_STATS);
  return unwrapApiResponse(response.data);
}

/**
 * GET /api/vendor/orders?page=&limit=
 */
export async function getMyVendorOrders({ page = 1, limit = 20, force = false, onUpdate, skipColdStartNotice = false } = {}) {
  const params = { page, limit: Math.min(50, Math.max(1, limit)) };
  const rawResponse = await cachedGet(ENDPOINTS.VENDOR_PORTAL.ORDERS, {
    params,
    ttlMs: VENDOR_CACHE_TTL_MS,
    force,
    skipColdStartNotice,
    onUpdate: (fresh) => {
      const data = unwrapApiResponse(fresh);
      const list = Array.isArray(data?.items)
        ? data.items.map(normalizeVendorOrder).filter(Boolean)
        : [];
      onUpdate?.({
        items: list,
        pagination: parsePaginationMeta(data, params.page, params.limit, list.length),
      });
    },
  });
  const data = unwrapApiResponse(rawResponse);
  const list = Array.isArray(data?.items)
    ? data.items.map(normalizeVendorOrder).filter(Boolean)
    : [];
  return {
    items: list,
    pagination: parsePaginationMeta(data, params.page, params.limit, list.length),
  };
}

/**
 * GET /api/vendor/orders/:id
 */
export async function getVendorOrderById(orderId, { force = false, skipColdStartNotice = false } = {}) {
  const rawResponse = await cachedGet(ENDPOINTS.VENDOR_PORTAL.ORDER_BY_ID(orderId), {
    ttlMs: VENDOR_CACHE_TTL_MS,
    force,
    skipColdStartNotice,
  });
  const data = unwrapApiResponse(rawResponse);
  return data?.order ? normalizeVendorOrder(data.order) : null;
}

/**
 * PATCH /api/vendor/orders/:id/status
 * Strictly accepts 'Preparing' | 'Ready'. Backend enforces ENABLE_VENDOR_ORDER_STATUS_UPDATES (403).
 */
export async function updateVendorOrderStatus(orderId, status) {
  if (status !== 'Preparing' && status !== 'Ready') {
    throw new Error('Unsupported vendor order status transition.');
  }
  const response = await apiClient.patch(ENDPOINTS.VENDOR_PORTAL.ORDER_STATUS(orderId), {
    status,
  });
  invalidateCache(ENDPOINTS.VENDOR_PORTAL.ORDERS);
  invalidateCache(ENDPOINTS.VENDOR_PORTAL.ORDER_BY_ID(orderId));
  invalidateCache(ENDPOINTS.VENDOR_PORTAL.DASHBOARD_STATS);
  const data = unwrapApiResponse(response.data);
  return data?.order ? normalizeVendorOrder(data.order) : null;
}

/**
 * GET /api/vendor/payments?method=&status=&from=&to=&page=&limit=
 */
export async function getMyVendorPayments({
  method = '',
  status = '',
  from = '',
  to = '',
  page = 1,
  limit = 20,
  force = false,
  onUpdate,
  skipColdStartNotice = false,
} = {}) {
  const params = {
    page,
    limit: Math.min(50, Math.max(1, limit)),
    ...(method ? { method } : {}),
    ...(status ? { status } : {}),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
  };

  const parsePayments = (raw) => {
    const data = unwrapApiResponse(raw);
    const items = Array.isArray(data?.items)
      ? data.items.map(normalizeVendorPaymentRow).filter(Boolean)
      : [];
    const rawTotals = data?.totals && typeof data.totals === 'object' ? data.totals : {};
    return {
      items,
      totals: {
        collected: Number(rawTotals.collected) || 0,
        pendingCod: Number(rawTotals.pendingCod) || 0,
        refunded: Number(rawTotals.refunded) || 0,
      },
      pagination: parsePaginationMeta(data, params.page, params.limit, items.length),
    };
  };

  const rawResponse = await cachedGet(ENDPOINTS.VENDOR_PORTAL.PAYMENTS, {
    params,
    ttlMs: VENDOR_CACHE_TTL_MS,
    force,
    skipColdStartNotice,
    onUpdate: (fresh) => onUpdate?.(parsePayments(fresh)),
  });

  return parsePayments(rawResponse);
}

/**
 * GET /api/vendor/dashboard/stats?days=7|30
 */
export async function getVendorDashboardStats({ days = 7, force = false, onUpdate, skipColdStartNotice = false } = {}) {
  const safeDays = days === 30 ? 30 : 7;
  const params = { days: safeDays };
  const rawResponse = await cachedGet(ENDPOINTS.VENDOR_PORTAL.DASHBOARD_STATS, {
    params,
    ttlMs: VENDOR_CACHE_TTL_MS,
    force,
    skipColdStartNotice,
    onUpdate: (fresh) => {
      onUpdate?.(normalizeVendorDashboardStats(unwrapApiResponse(fresh)));
    },
  });
  return normalizeVendorDashboardStats(unwrapApiResponse(rawResponse));
}
