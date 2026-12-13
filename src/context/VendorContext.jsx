import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useMemo,
  useRef,
} from 'react';
import { ENDPOINTS } from '../api/endpoints';
import {
  cachedGet,
  getCachedData,
  invalidateCache,
} from '../api/dataCache';
import { normalizeVendors, extractErrorMessage } from '../api/adapters';
import { socketClient } from '../realtime/socketClient';

const VENDOR_LIST_PARAMS = { order: 'desc' };

const VendorContext = createContext(null);

function normalizeSingleVendor(payload) {
  const unwrapped = payload?.data?.vendor || payload?.vendor || payload?.data || payload;
  const list = normalizeVendors({ vendors: unwrapped ? [unwrapped] : [] });
  return list[0] || null;
}

export function VendorProvider({ children }) {
  const initialCached = getCachedData(ENDPOINTS.VENDORS.LIST, VENDOR_LIST_PARAMS);
  const [vendors, setVendors] = useState(() =>
    initialCached ? normalizeVendors(initialCached) : []
  );
  const [loading, setLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(() => Boolean(initialCached));
  const [error, setError] = useState('');
  const [isColdStarting, setIsColdStarting] = useState(false);

  // Shared browse/search/filter state across TopBar, ItemsDisplay, Chains, and FirmCollections
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRegion, setSelectedRegion] = useState('All');
  const [selectedCategoryItem, setSelectedCategoryItem] = useState(null);

  const hasLoadedRef = useRef(hasLoaded);
  hasLoadedRef.current = hasLoaded;

  // Listen to cold-start events emitted by Axios client
  useEffect(() => {
    const handleColdStart = (event) => {
      setIsColdStarting(Boolean(event.detail?.active));
    };
    window.addEventListener('api:cold-start', handleColdStart);
    return () => window.removeEventListener('api:cold-start', handleColdStart);
  }, []);

  const fetchVendors = useCallback(async ({ signal, force = false, silent = false } = {}) => {
    const existingCache = getCachedData(ENDPOINTS.VENDORS.LIST, VENDOR_LIST_PARAMS);
    if (!silent && !existingCache) {
      setLoading(true);
    }
    setError('');
    try {
      const data = await cachedGet(ENDPOINTS.VENDORS.LIST, {
        params: VENDOR_LIST_PARAMS,
        signal,
        force,
        skipColdStartNotice: silent,
        onUpdate: (freshData) => {
          setVendors(normalizeVendors(freshData));
          setHasLoaded(true);
        },
      });
      setVendors(normalizeVendors(data));
      setHasLoaded(true);
    } catch (err) {
      if (err.code === 'ERR_CANCELED') return;
      if (!silent) {
        setError(extractErrorMessage(err, 'Unable to load restaurants right now.'));
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, []);

  /**
   * Lazily fetches vendors ONLY when a page that displays restaurants calls it
   * (e.g. LandingPage). Never fires on /login, /register, /orders, /dashboard, or /checkout.
   */
  const ensureVendorsLoaded = useCallback(
    (signal) => fetchVendors({ signal, force: false, silent: false }),
    [fetchVendors]
  );

  // Targeted real-time updates on catalog:changed (vendor) and reconnect
  useEffect(() => {
    const unsubCatalog = socketClient.subscribe('catalog:changed', async (payload) => {
      if (payload?.entity !== 'vendor') return;
      const vendorId = payload.id ? String(payload.id) : '';

      invalidateCache(ENDPOINTS.VENDORS.LIST);
      if (vendorId) {
        invalidateCache(ENDPOINTS.VENDORS.BY_ID(vendorId));
      }

      if (!hasLoadedRef.current) return;

      if (payload.action === 'deleted' && vendorId) {
        setVendors((prev) => prev.filter((v) => v._id !== vendorId));
        return;
      }

      // Refetch ONLY the changed vendor when an ID is available
      if (vendorId) {
        try {
          const singleData = await cachedGet(ENDPOINTS.VENDORS.BY_ID(vendorId), {
            force: true,
            skipColdStartNotice: true,
          });
          const updatedVendor = normalizeSingleVendor(singleData);
          if (updatedVendor) {
            setVendors((prev) => {
              const exists = prev.some((v) => v._id === updatedVendor._id);
              if (exists) {
                return prev.map((v) => (v._id === updatedVendor._id ? updatedVendor : v));
              }
              return [updatedVendor, ...prev];
            });
            return;
          }
        } catch {
          // Fall through to list refresh if single-vendor endpoint is unavailable
        }
      }

      fetchVendors({ force: true, silent: true });
    });

    const unsubReconnect = socketClient.subscribe('reconnected', () => {
      if (hasLoadedRef.current) {
        fetchVendors({ force: true, silent: true });
      }
    });

    return () => {
      unsubCatalog();
      unsubReconnect();
    };
  }, [fetchVendors]);

  const clearFilters = useCallback(() => {
    setSearchQuery('');
    setSelectedRegion('All');
    setSelectedCategoryItem(null);
  }, []);

  const filteredVendors = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const regionFilter = selectedRegion.trim().toLowerCase();

    return vendors.filter((restaurant) => {
      // Region filter (case-insensitive)
      if (regionFilter && regionFilter !== 'all') {
        const hasRegion = restaurant.region.some(
          (r) => r.toLowerCase() === regionFilter || r.toLowerCase().includes(regionFilter)
        );
        if (!hasRegion) return false;
      }

      // Clickable category item filter (matches restaurant name, region, area, or category keywords)
      if (selectedCategoryItem) {
        const keywords = [
          selectedCategoryItem.name,
          ...(selectedCategoryItem.keywords || []),
        ].map((k) => k.toLowerCase());

        const searchable = [
          restaurant.firmName,
          restaurant.area,
          restaurant.offer,
          ...restaurant.region,
          ...restaurant.category,
        ]
          .join(' ')
          .toLowerCase();

        const matchesCategory = keywords.some((kw) => searchable.includes(kw));
        if (!matchesCategory) return false;
      }

      // Search query filter
      if (query) {
        const haystack = [
          restaurant.firmName,
          restaurant.area,
          restaurant.offer,
          ...restaurant.region,
          ...restaurant.category,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }

      return true;
    });
  }, [vendors, searchQuery, selectedRegion, selectedCategoryItem]);

  const value = useMemo(
    () => ({
      vendors,
      filteredVendors,
      loading,
      hasLoaded,
      error,
      isColdStarting,
      searchQuery,
      setSearchQuery,
      selectedRegion,
      setSelectedRegion,
      selectedCategoryItem,
      setSelectedCategoryItem,
      clearFilters,
      ensureVendorsLoaded,
      refetch: () => fetchVendors({ force: true }),
    }),
    [
      vendors,
      filteredVendors,
      loading,
      hasLoaded,
      error,
      isColdStarting,
      searchQuery,
      selectedRegion,
      selectedCategoryItem,
      clearFilters,
      ensureVendorsLoaded,
      fetchVendors,
    ]
  );

  return <VendorContext.Provider value={value}>{children}</VendorContext.Provider>;
}

export function useVendors() {
  const ctx = useContext(VendorContext);
  if (!ctx) {
    throw new Error('useVendors must be used inside a VendorProvider');
  }
  return ctx;
}
