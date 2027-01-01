import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { getMyRestaurant, invalidateVendorCaches } from '../../api/vendorApi';
import { extractErrorMessage } from '../../api/adapters';
import { invalidateCache } from '../../api/dataCache';
import { ENDPOINTS } from '../../api/endpoints';
import { socketClient } from '../../realtime/socketClient';
import { useAuth } from '../../context/AuthContext';

const VendorOwnerContext = createContext(null);

export function VendorOwnerProvider({ children }) {
  const { user, token } = useAuth();
  const userId = user?.id || user?._id || '';

  const [restaurant, setRestaurant] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const restaurantIdRef = useRef('');
  restaurantIdRef.current = restaurant?._id || '';

  const loadRestaurant = useCallback(async ({ force = false, silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
    }
    setError('');
    try {
      const rest = await getMyRestaurant({
        force,
        skipColdStartNotice: silent,
        onUpdate: (fresh) => {
          setRestaurant(fresh);
        },
      });
      setRestaurant(rest);
      return rest;
    } catch (err) {
      if (err?.code === 'ERR_CANCELED') return null;
      if (!silent) {
        setError(extractErrorMessage(err, 'Could not load your restaurant details.'));
      }
      return null;
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, []);

  // Reset cached vendor state when account changes or logs out
  useEffect(() => {
    if (!token || !userId) {
      invalidateVendorCaches();
      setRestaurant(null);
      setLoading(false);
      setError('');
      return;
    }
    invalidateVendorCaches();
    loadRestaurant({ force: true });
  }, [token, userId, loadRestaurant]);

  // Listen to catalog:changed (for restaurant approval/update) and socket reconnect
  useEffect(() => {
    const unsubCatalog = socketClient.subscribe('catalog:changed', (payload) => {
      if (payload?.entity !== 'vendor') return;
      const myId = restaurantIdRef.current;
      // Only refetch when our restaurant ID matches (or before we have one cached)
      if (myId && payload.id && String(payload.id) !== String(myId)) {
        return;
      }
      invalidateCache(ENDPOINTS.VENDOR_PORTAL.RESTAURANT);
      loadRestaurant({ force: true, silent: true });
    });

    const unsubReconnect = socketClient.subscribe('reconnected', () => {
      loadRestaurant({ force: true, silent: true });
    });

    return () => {
      unsubCatalog();
      unsubReconnect();
    };
  }, [loadRestaurant]);

  const value = useMemo(
    () => ({
      restaurant,
      setRestaurant,
      loading,
      error,
      refreshRestaurant: (opts) => loadRestaurant({ force: true, ...opts }),
    }),
    [restaurant, loading, error, loadRestaurant]
  );

  return (
    <VendorOwnerContext.Provider value={value}>
      {children}
    </VendorOwnerContext.Provider>
  );
}

export function useVendorOwner() {
  const ctx = useContext(VendorOwnerContext);
  if (!ctx) {
    throw new Error('useVendorOwner must be used inside a VendorOwnerProvider');
  }
  return ctx;
}
