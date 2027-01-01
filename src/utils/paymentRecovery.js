import { extractErrorMessage } from '../api/adapters';

export const PENDING_PAYMENT_KEY = 'pending_payment_context_v1';
const PENDING_TTL_MS = 24 * 60 * 60 * 1000;

const INTERNAL_EXCEPTION_CODES = new Set([
  'CAPTURED_ON_CANCELLED',
  'CAPTURED_AFTER_COD_SWITCH',
]);

const REFUND_PENDING_STATUSES = new Set(['Refund Initiated', 'Refund Pending']);

/**
 * Generates an Idempotency-Key for POST /api/orders using crypto.randomUUID()
 * (with crypto.getRandomValues fallback for older environments).
 */
export function createIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `ord-${crypto.randomUUID()}`;
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `ord-${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return `ord-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Produces a deterministic fingerprint for a logical order-creation operation
 * so Idempotency-Key is reused for identical retries and rotated when cart,
 * address, restaurant, user, or payment method materially changes.
 */
export function computeCheckoutFingerprint({
  userId = '',
  restaurantId = '',
  items = [],
  address = {},
  paymentMethod = 'COD',
} = {}) {
  const normalizedItems = Array.isArray(items)
    ? items
        .map((item) => `${String(item.productId || '').trim()}:${Math.max(0, Number(item.quantity) || 0)}`)
        .sort()
    : [];

  const normalizedAddress = {
    name: String(address?.name || '').trim().toLowerCase(),
    phone: String(address?.phone || '').trim(),
    line1: String(address?.line1 || '').trim().toLowerCase(),
    city: String(address?.city || '').trim().toLowerCase(),
    pincode: String(address?.pincode || '').trim(),
  };

  return JSON.stringify({
    u: String(userId || ''),
    r: String(restaurantId || ''),
    i: normalizedItems,
    a: normalizedAddress,
    m: String(paymentMethod || 'COD').toUpperCase(),
  });
}

/**
 * Reads user-scoped pending payment context from localStorage.
 * Never treated as proof of payment — always revalidated against the backend.
 * Returns null if missing, expired, malformed, or owned by a different user.
 */
export function readPendingPaymentContext(userId) {
  const expectedUserId = String(userId || '').trim();
  if (!expectedUserId) return null;

  try {
    const raw = localStorage.getItem(PENDING_PAYMENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;

    if (!parsed.userId || String(parsed.userId) !== expectedUserId) {
      return null;
    }
    if (!parsed.orderId || typeof parsed.orderId !== 'string') {
      return null;
    }
    const updatedAt = Number(parsed.updatedAt) || 0;
    if (updatedAt > 0 && Date.now() - updatedAt > PENDING_TTL_MS) {
      localStorage.removeItem(PENDING_PAYMENT_KEY);
      return null;
    }

    return {
      userId: String(parsed.userId),
      orderId: String(parsed.orderId),
      restaurantId: String(parsed.restaurantId || ''),
      paymentMethod: String(parsed.paymentMethod || 'RAZORPAY'),
      attemptState: String(parsed.attemptState || 'awaiting_payment'),
      updatedAt: updatedAt || Date.now(),
    };
  } catch {
    return null;
  }
}

/**
 * Persists only the minimal non-sensitive pending-payment context required
 * to restore checkout/order recovery after refresh. Never stores secrets or signatures.
 */
export function writePendingPaymentContext({
  userId,
  orderId,
  restaurantId = '',
  paymentMethod = 'RAZORPAY',
  attemptState = 'awaiting_payment',
} = {}) {
  const uid = String(userId || '').trim();
  const oid = String(orderId || '').trim();
  if (!uid || !oid) return false;

  const payload = {
    userId: uid,
    orderId: oid,
    restaurantId: String(restaurantId || ''),
    paymentMethod: String(paymentMethod || 'RAZORPAY'),
    attemptState: String(attemptState || 'awaiting_payment'),
    updatedAt: Date.now(),
  };

  try {
    localStorage.setItem(PENDING_PAYMENT_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

/**
 * Clears pending payment context. If orderId is provided, clears only if it matches
 * the stored orderId so unrelated recovery state is not accidentally wiped.
 */
export function clearPendingPaymentContext(orderId) {
  try {
    if (!orderId) {
      localStorage.removeItem(PENDING_PAYMENT_KEY);
      return;
    }
    const raw = localStorage.getItem(PENDING_PAYMENT_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!parsed || String(parsed.orderId) === String(orderId)) {
      localStorage.removeItem(PENDING_PAYMENT_KEY);
    }
  } catch {
    try {
      localStorage.removeItem(PENDING_PAYMENT_KEY);
    } catch {
      // Ignore storage errors
    }
  }
}

export function isPaymentUnderReviewStatus(paymentStatus) {
  return INTERNAL_EXCEPTION_CODES.has(String(paymentStatus || '').trim());
}

export function isRefundPendingStatus(paymentStatus) {
  return REFUND_PENDING_STATUSES.has(String(paymentStatus || '').trim());
}

/**
 * Returns true when an order's payment/fulfillment state is no longer recoverable
 * via Checkout pending-payment context.
 */
export function isOrderPaymentResolved(order) {
  if (!order) return true;
  const status = String(order.status || '');
  const paymentStatus = String(order.paymentStatus || '');
  const paymentMethod = String(order.paymentMethod || '');

  if (status === 'Cancelled' || status === 'Delivered') return true;
  if (paymentMethod === 'COD') return true;
  if (
    paymentStatus === 'Paid' ||
    paymentStatus === 'Refunded' ||
    isRefundPendingStatus(paymentStatus) ||
    isPaymentUnderReviewStatus(paymentStatus)
  ) {
    return true;
  }
  return false;
}

/**
 * Eligible for online payment retry only when backend order state is Processing +
 * RAZORPAY + Pending/Failed and NOT currently in a pending-verification hold.
 */
export function canRetryOnlinePayment(order, attemptState = '') {
  if (!order || !order._id) return false;
  if (attemptState === 'verifying_pending' || attemptState === 'ambiguous') return false;
  return (
    order.status === 'Processing' &&
    order.paymentMethod === 'RAZORPAY' &&
    (order.paymentStatus === 'Pending' || order.paymentStatus === 'Failed')
  );
}

/**
 * Eligible for switching to Cash on Delivery only when backend order state is Processing +
 * RAZORPAY + Pending/Failed and NOT currently in an authorized/pending-verification hold.
 */
export function canSwitchOrderToCod(order, attemptState = '') {
  if (!order || !order._id) return false;
  if (attemptState === 'verifying_pending' || attemptState === 'ambiguous') return false;
  return (
    order.status === 'Processing' &&
    order.paymentMethod === 'RAZORPAY' &&
    (order.paymentStatus === 'Pending' || order.paymentStatus === 'Failed')
  );
}

/**
 * Returns true when an error likely reflects an ambiguous network/gateway outcome
 * where the backend may or may not have completed the write operation.
 */
export function isAmbiguousRequestError(error) {
  if (!error) return false;
  const status = error.response?.status;
  return (
    error.code === 'ECONNABORTED' ||
    error.code === 'ERR_NETWORK' ||
    !error.response ||
    status === 502 ||
    status === 503 ||
    status === 504
  );
}

/**
 * Returns safe, customer-facing payment error messages without leaking
 * stack traces, secrets, raw webhook payloads, or internal metadata.
 */
export function formatSafePaymentError(error, context = 'generic') {
  const status = error?.response?.status;

  if (context === 'verify') {
    if (status === 409) {
      return 'This payment attempt is no longer active or has already been processed. Please check your order status before trying again.';
    }
    if (status === 400) {
      return extractErrorMessage(
        error,
        'We could not verify this payment attempt. Please check your order status before trying again.'
      );
    }
    if (isAmbiguousRequestError(error)) {
      return 'Payment could not be confirmed yet due to a connection delay. Please check your order status before trying again.';
    }
    return 'Payment verification is temporarily unavailable. Please check your order status before trying again.';
  }

  if (context === 'retry') {
    if (status === 409) {
      return 'This payment attempt is no longer active or your order already has a payment in progress. Please check your order status before trying again.';
    }
    if (status === 400) {
      return extractErrorMessage(
        error,
        'Online payment cannot be restarted for this order right now. Please check your order status.'
      );
    }
    if (isAmbiguousRequestError(error)) {
      return 'Payment could not be confirmed yet. Please check your order status before trying again.';
    }
    return extractErrorMessage(
      error,
      'Could not restart payment right now. Please check your order status before trying again.'
    );
  }

  if (context === 'cod_switch') {
    if (status === 409 || status === 400) {
      return extractErrorMessage(
        error,
        'This order can no longer be switched to Cash on Delivery. Please check your order status.'
      );
    }
    if (isAmbiguousRequestError(error)) {
      return 'Could not confirm the payment method update yet. Please refresh your order status before trying again.';
    }
    return extractErrorMessage(
      error,
      'Could not switch to Cash on Delivery right now. Please check your order status.'
    );
  }

  if (context === 'order_create') {
    if (status === 409) {
      return 'An order submission with different details or a previous attempt already exists. Please check Your Orders before trying again.';
    }
    if (isAmbiguousRequestError(error)) {
      return 'We could not confirm whether your order was created. Please check Your Orders or retry without changing your cart.';
    }
    return extractErrorMessage(error, 'Could not place your order. Please try again.');
  }

  return extractErrorMessage(error, 'Something went wrong with your payment. Please check your order status.');
}
