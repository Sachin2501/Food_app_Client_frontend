import axios from 'axios';
import { API_BASE_URL, ENDPOINTS } from './endpoints';

export const AUTH_TOKEN_KEY = 'token';
export const LEGACY_AUTH_TOKEN_KEY = 'auth_token';
export const AUTH_USER_KEY = 'auth_user';

const MAX_COLD_START_RETRIES = 2;
const SLOW_REQUEST_THRESHOLD_MS = 3500;

let activeSlowRequests = 0;

function emitWindowEvent(name, detail = {}) {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(name, { detail }));
  }
}

function markRequestSlow() {
  activeSlowRequests += 1;
  emitWindowEvent('api:cold-start', { active: true });
}

function clearRequestSlow() {
  activeSlowRequests = Math.max(0, activeSlowRequests - 1);
  if (activeSlowRequests === 0) {
    emitWindowEvent('api:cold-start', { active: false });
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * One-time migration from legacy "auth_token" storage key to contract key "token".
 */
export function migrateLegacyToken() {
  try {
    const current = localStorage.getItem(AUTH_TOKEN_KEY);
    const legacy = localStorage.getItem(LEGACY_AUTH_TOKEN_KEY);
    if (!current && legacy) {
      localStorage.setItem(AUTH_TOKEN_KEY, legacy);
    }
    if (legacy !== null) {
      localStorage.removeItem(LEGACY_AUTH_TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors in private mode
  }
}

export function getStoredToken() {
  try {
    migrateLegacyToken();
    return localStorage.getItem(AUTH_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredToken(token) {
  try {
    if (token) {
      localStorage.setItem(AUTH_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(AUTH_TOKEN_KEY);
    }
    localStorage.removeItem(LEGACY_AUTH_TOKEN_KEY);
  } catch {
    // Ignore storage quota / private-mode errors
  }
}

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor: attach JWT token + schedule slow cold-start indicator
apiClient.interceptors.request.use(
  (config) => {
    const token = getStoredToken();
    if (token) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }

    if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
      config.headers = config.headers || {};
      if (typeof config.headers.delete === 'function') {
        config.headers.delete('Content-Type');
      } else {
        delete config.headers['Content-Type'];
        delete config.headers['content-type'];
      }
    }

    if (!config._skipColdStartNotice) {
      config._slowTimer = setTimeout(() => {
        config._markedSlow = true;
        markRequestSlow();
      }, SLOW_REQUEST_THRESHOLD_MS);
    }

    return config;
  },
  (error) => Promise.reject(error)
);

function cleanupTimer(config) {
  if (!config) return;
  if (config._slowTimer) {
    clearTimeout(config._slowTimer);
    config._slowTimer = null;
  }
  if (config._markedSlow) {
    config._markedSlow = false;
    clearRequestSlow();
  }
}

function isRetryableColdStart(error) {
  const config = error.config;
  if (!config || config._disableRetry) return false;
  // Only auto-retry safe idempotent GET requests to avoid duplicate orders/payments
  const method = (config.method || 'get').toLowerCase();
  if (method !== 'get') return false;

  const status = error.response?.status;
  const isNetworkOrTimeout =
    error.code === 'ECONNABORTED' ||
    error.code === 'ERR_NETWORK' ||
    !error.response;
  const isGatewayWakeup = status === 502 || status === 503 || status === 504;

  return isNetworkOrTimeout || isGatewayWakeup;
}

// Response interceptor: cold-start retry for GETs + 401 token expiry handler
apiClient.interceptors.response.use(
  (response) => {
    cleanupTimer(response.config);
    return response;
  },
  async (error) => {
    const config = error.config;
    cleanupTimer(config);

    // Ignore intentionally cancelled requests
    if (axios.isCancel(error) || error.code === 'ERR_CANCELED') {
      return Promise.reject(error);
    }

    // Retry transient network / cold-start timeouts on GET requests
    if (isRetryableColdStart(error)) {
      config._retryCount = (config._retryCount || 0) + 1;
      if (config._retryCount <= MAX_COLD_START_RETRIES) {
        emitWindowEvent('api:cold-start', {
          active: true,
          attempt: config._retryCount,
        });
        await sleep(1500 * config._retryCount);
        return apiClient(config);
      }
      emitWindowEvent('api:cold-start', { active: false });
    }

    // Handle 401 Unauthorized (token expired / invalid)
    const status = error.response?.status;
    const requestUrl = config?.url || '';
    const isAuthAttempt =
      requestUrl.includes(ENDPOINTS.AUTH.LOGIN) ||
      requestUrl.includes(ENDPOINTS.AUTH.REGISTER) ||
      requestUrl.includes(ENDPOINTS.AUTH.FORGOT_PASSWORD) ||
      requestUrl.includes(ENDPOINTS.AUTH.RESET_PASSWORD) ||
      requestUrl.includes(ENDPOINTS.AUTH.CHANGE_PASSWORD);

    if (status === 401 && !isAuthAttempt) {
      setStoredToken('');
      try {
        localStorage.removeItem(AUTH_USER_KEY);
      } catch {
        // Ignore storage errors
      }
      emitWindowEvent('auth:expired', {
        message: 'Your session expired. Please sign in again.',
      });
    }

    return Promise.reject(error);
  }
);

export default apiClient;
