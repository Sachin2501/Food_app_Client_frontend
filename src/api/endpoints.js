const rawBaseUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000';
export const API_BASE_URL = rawBaseUrl.replace(/\/+$/, '');

// Public Razorpay Key ID only — never store the secret in frontend code.
export const RAZORPAY_KEY_ID = import.meta.env.VITE_RAZORPAY_KEY_ID || '';

export const ENDPOINTS = {
  AUTH: {
    REGISTER: '/api/auth/register',
    LOGIN: '/api/auth/login',
    ME: '/api/auth/me',
    BECOME_VENDOR: '/api/auth/become-vendor',
    FORGOT_PASSWORD: '/api/auth/forgot-password',
    RESET_PASSWORD: '/api/auth/reset-password',
    CHANGE_PASSWORD: '/api/auth/change-password',
  },
  VENDORS: {
    LIST: '/api/vendors',
    BY_ID: (id) => `/api/vendors/${encodeURIComponent(id)}`,
  },
  PRODUCTS: {
    BY_FIRM: (firmId) => `/api/products/${encodeURIComponent(firmId)}`,
  },
  ORDERS: {
    CREATE: '/api/orders',
    MY_ORDERS: '/api/orders/my',
    BY_ID: (orderId) => `/api/orders/${encodeURIComponent(orderId)}`,
    CANCEL: (orderId) => `/api/orders/${encodeURIComponent(orderId)}/cancel`,
    SWITCH_TO_COD: (orderId) => `/api/orders/${encodeURIComponent(orderId)}/payment-method`,
  },
  PAYMENT: {
    VERIFY: '/api/payment/verify',
    RETRY: '/api/payment/retry',
  },
  VENDOR_PORTAL: {
    RESTAURANT: '/api/vendor/restaurant',
    ITEMS: '/api/vendor/items',
    ITEM_BY_ID: (id) => `/api/vendor/items/${encodeURIComponent(id)}`,
    ORDERS: '/api/vendor/orders',
    ORDER_BY_ID: (id) => `/api/vendor/orders/${encodeURIComponent(id)}`,
    ORDER_STATUS: (id) => `/api/vendor/orders/${encodeURIComponent(id)}/status`,
    PAYMENTS: '/api/vendor/payments',
    DASHBOARD_STATS: '/api/vendor/dashboard/stats',
  },
};

/**
 * Resolves a backend image reference into a loadable URL.
 * Supports full URLs (http/https), local /assets paths, data URLs, and relative filenames.
 */
export function resolveImageUrl(image) {
  if (!image || typeof image !== 'string') return '';
  const trimmed = image.trim();
  if (!trimmed) return '';
  if (/^(https?:)?\/\//i.test(trimmed) || trimmed.startsWith('data:') || trimmed.startsWith('/assets/')) {
    return trimmed;
  }
  const cleanFile = trimmed.replace(/^\/+/, '');
  if (cleanFile.startsWith('uploads/')) {
    return `${API_BASE_URL}/${cleanFile}`;
  }
  return `${API_BASE_URL}/uploads/${cleanFile}`;
}
