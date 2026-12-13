import apiClient from './client';

export const DEFAULT_SWR_MS = 30_000;

const cacheStore = new Map();
const inFlightStore = new Map();

/**
 * Generates a deterministic cache key from URL + sorted query params.
 */
export function makeCacheKey(url, params) {
  const cleanUrl = String(url || '').trim();
  if (!params || typeof params !== 'object') {
    return cleanUrl;
  }

  const entries = Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .sort(([a], [b]) => a.localeCompare(b));

  if (entries.length === 0) {
    return cleanUrl;
  }

  const search = new URLSearchParams(entries.map(([k, v]) => [k, String(v)])).toString();
  return `${cleanUrl}${cleanUrl.includes('?') ? '&' : '?'}${search}`;
}

function extractEtag(headers) {
  if (!headers) return '';
  if (typeof headers.get === 'function') {
    return headers.get('etag') || headers.get('ETag') || '';
  }
  return headers.etag || headers.ETag || '';
}

export function getCachedEntry(url, params) {
  return cacheStore.get(makeCacheKey(url, params)) || null;
}

export function getCachedData(url, params) {
  return getCachedEntry(url, params)?.data;
}

export function seedCache(url, data, { params, etag = '' } = {}) {
  const key = makeCacheKey(url, params);
  const existing = cacheStore.get(key);
  cacheStore.set(key, {
    data,
    etag: etag || existing?.etag || '',
    fetchedAt: Date.now(),
  });
}

export function invalidateCache(keyOrPrefix) {
  if (!keyOrPrefix) return;
  const target = String(keyOrPrefix);
  for (const key of Array.from(cacheStore.keys())) {
    if (key === target || key.startsWith(`${target}?`) || key.startsWith(`${target}/`)) {
      cacheStore.delete(key);
    }
  }
}

export function clearDataCache() {
  cacheStore.clear();
  inFlightStore.clear();
}

export function getCacheStats() {
  return {
    entries: cacheStore.size,
    inFlight: inFlightStore.size,
  };
}

/**
 * Shared GET data layer with:
 * - In-flight request deduplication (keyed by URL + sorted params)
 * - ETag / If-None-Match conditional requests (HTTP 304 treated as cache hit)
 * - Stale-while-revalidate (default 30 s fresh window)
 */
export async function cachedGet(url, options = {}) {
  const {
    params,
    ttlMs = DEFAULT_SWR_MS,
    force = false,
    staleWhileRevalidate = true,
    onUpdate,
    skipColdStartNotice = false,
  } = options;

  const key = makeCacheKey(url, params);
  const cached = cacheStore.get(key);
  const now = Date.now();
  const isFresh = Boolean(cached && now - cached.fetchedAt < ttlMs);

  // 1. Fresh cache hit -> zero network traffic
  if (!force && isFresh) {
    return cached.data;
  }

  const performFetch = () => {
    // 2. Request de-duplication for identical concurrent calls
    if (inFlightStore.has(key)) {
      return inFlightStore.get(key);
    }

    const headers = {};
    if (cached?.etag) {
      headers['If-None-Match'] = cached.etag;
    }

    // Do not bind a single caller's AbortSignal to a shared in-flight request so
    // React StrictMode double-mounts or sibling consumers never abort each other.
    const config = {
      ...(params ? { params } : {}),
      ...(Object.keys(headers).length > 0 ? { headers } : {}),
      ...(skipColdStartNotice ? { _skipColdStartNotice: true } : {}),
      validateStatus: (status) => (status >= 200 && status < 300) || status === 304,
    };

    const promise = Promise.resolve(apiClient.get(url, config))
      .then((response) => {
        if (response?.status === 304 && cached) {
          const refreshed = {
            data: cached.data,
            etag: extractEtag(response.headers) || cached.etag,
            fetchedAt: Date.now(),
          };
          cacheStore.set(key, refreshed);
          return refreshed.data;
        }

        const nextData = response?.data;
        const nextEtag = extractEtag(response?.headers) || '';
        cacheStore.set(key, {
          data: nextData,
          etag: nextEtag,
          fetchedAt: Date.now(),
        });
        return nextData;
      })
      .finally(() => {
        inFlightStore.delete(key);
      });

    inFlightStore.set(key, promise);
    return promise;
  };

  // 3. Stale-while-revalidate: serve stale cache immediately, revalidate in background
  if (!force && cached && staleWhileRevalidate) {
    performFetch()
      .then((freshData) => {
        if (typeof onUpdate === 'function') {
          onUpdate(freshData);
        }
      })
      .catch(() => {
        // Keep serving stale data silently if background revalidation fails
      });
    return cached.data;
  }

  // 4. Cold cache or forced refresh
  return performFetch();
}
