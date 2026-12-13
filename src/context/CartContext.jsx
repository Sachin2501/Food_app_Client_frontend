import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useMemo,
  useRef,
} from 'react';
import { calculateCartTotals } from '../config/fees';
import { ENDPOINTS } from '../api/endpoints';
import { cachedGet, invalidateCache } from '../api/dataCache';
import { normalizeProducts } from '../api/adapters';
import { socketClient } from '../realtime/socketClient';
import { useToast } from './ToastContext';

const CART_STORAGE_KEY = 'food_cart_v1';

const EMPTY_CART = {
  restaurantId: null,
  restaurantName: '',
  items: [],
};

const CartContext = createContext(null);

function readStoredCart() {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return EMPTY_CART;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.items)) {
      return EMPTY_CART;
    }
    const validItems = parsed.items
      .filter((item) => item && item.productId && Number(item.quantity) > 0)
      .map((item) => ({
        productId: String(item.productId),
        productName: String(item.productName || 'Item'),
        price: Number(item.price) || 0,
        previousPrice: item.previousPrice != null ? Number(item.previousPrice) : null,
        priceChanged: Boolean(item.priceChanged),
        unavailable: Boolean(item.unavailable),
        image: item.image || '',
        quantity: Math.max(1, Math.floor(Number(item.quantity) || 1)),
      }));

    if (validItems.length === 0) return EMPTY_CART;
    return {
      restaurantId: parsed.restaurantId ? String(parsed.restaurantId) : null,
      restaurantName: String(parsed.restaurantName || ''),
      items: validItems,
    };
  } catch {
    return EMPTY_CART;
  }
}

export function CartProvider({ children }) {
  const toast = useToast();
  const [cart, setCart] = useState(readStoredCart);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [pendingSwitch, setPendingSwitch] = useState(null);

  const cartRef = useRef(cart);
  cartRef.current = cart;

  // Sync cart to localStorage on every change
  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage quota / private-mode errors
    }
  }, [cart]);

  // Clear user cart session data on explicit logout
  useEffect(() => {
    const handleLogout = () => {
      setCart(EMPTY_CART);
      setIsDrawerOpen(false);
      setPendingSwitch(null);
      try {
        localStorage.removeItem(CART_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
    };
    window.addEventListener('auth:logout', handleLogout);
    return () => window.removeEventListener('auth:logout', handleLogout);
  }, []);

  // Reconcile cart items against fresh menu data for ONLY the cart's restaurant
  const syncCartWithRestaurantCatalog = useCallback(
    async (targetRestaurantId) => {
      const current = cartRef.current;
      if (!targetRestaurantId || current.items.length === 0) return;
      if (String(current.restaurantId) !== String(targetRestaurantId)) return;

      const endpoint = ENDPOINTS.PRODUCTS.BY_FIRM(targetRestaurantId);
      invalidateCache(endpoint);

      try {
        const data = await cachedGet(endpoint, {
          force: true,
          skipColdStartNotice: true,
        });
        const freshProducts = normalizeProducts(data);
        const productMap = new Map(freshProducts.map((p) => [p._id, p]));

        const unavailableNames = [];
        const priceChangedNames = [];
        let changed = false;

        setCart((prev) => {
          if (String(prev.restaurantId) !== String(targetRestaurantId) || prev.items.length === 0) {
            return prev;
          }

          const nextItems = prev.items.map((item) => {
            const live = productMap.get(item.productId);
            if (!live || live.isAvailable === false) {
              if (!item.unavailable) {
                unavailableNames.push(item.productName);
                changed = true;
              }
              return { ...item, unavailable: true };
            }

            let nextItem = item;
            if (item.unavailable) {
              changed = true;
              nextItem = { ...nextItem, unavailable: false };
            }

            const livePrice = Number(live.price) || 0;
            if (livePrice !== Number(item.price)) {
              priceChangedNames.push(live.productName || item.productName);
              changed = true;
              nextItem = {
                ...nextItem,
                productName: live.productName || item.productName,
                previousPrice: item.previousPrice ?? item.price,
                price: livePrice,
                priceChanged: true,
              };
            }

            return nextItem;
          });

          return changed ? { ...prev, items: nextItems } : prev;
        });

        if (unavailableNames.length > 0) {
          toast.warning(
            `${unavailableNames.join(', ')} became unavailable. Please remove unavailable items before checkout.`
          );
        }
        if (priceChangedNames.length > 0) {
          toast.warning(
            `Updated prices for ${priceChangedNames.join(', ')}. Please review and confirm before checkout.`
          );
        }
      } catch {
        // Ignore transient sync errors; backend still validates on order creation
      }
    },
    [toast]
  );

  // Listen for live catalog:changed & socket reconnected events
  useEffect(() => {
    const unsubCatalog = socketClient.subscribe('catalog:changed', (payload) => {
      const current = cartRef.current;
      if (!current.restaurantId || current.items.length === 0) return;

      if (payload?.entity === 'vendor') {
        if (
          payload.action === 'deleted' &&
          String(payload.id) === String(current.restaurantId)
        ) {
          setCart((prev) => ({
            ...prev,
            items: prev.items.map((item) => ({ ...item, unavailable: true })),
          }));
          toast.warning(
            `${current.restaurantName || 'This restaurant'} is no longer accepting orders.`
          );
        }
        return;
      }

      if (payload?.entity === 'product') {
        const matchesVendor =
          payload.vendorId && String(payload.vendorId) === String(current.restaurantId);
        const matchesProduct =
          payload.id && current.items.some((i) => i.productId === String(payload.id));

        if (matchesVendor || matchesProduct || !payload.vendorId) {
          syncCartWithRestaurantCatalog(current.restaurantId);
        }
      }
    });

    const unsubReconnect = socketClient.subscribe('reconnected', () => {
      const current = cartRef.current;
      if (current.restaurantId && current.items.length > 0) {
        syncCartWithRestaurantCatalog(current.restaurantId);
      }
    });

    return () => {
      unsubCatalog();
      unsubReconnect();
    };
  }, [syncCartWithRestaurantCatalog, toast]);

  const applyAddItem = useCallback((product, restaurant, replaceCart = false) => {
    const productId = String(product._id || product.productId || product.id);
    const nextItem = {
      productId,
      productName: String(product.productName || product.name || 'Item'),
      price: Number(product.price) || 0,
      previousPrice: null,
      priceChanged: false,
      unavailable: false,
      image: product.image || '',
      quantity: Math.max(1, Math.floor(Number(product.quantity) || 1)),
    };

    const restId = String(restaurant?.id || restaurant?._id || '');
    const restName = String(restaurant?.name || restaurant?.firmName || 'Restaurant');

    setCart((prev) => {
      if (replaceCart || prev.items.length === 0) {
        return {
          restaurantId: restId,
          restaurantName: restName,
          items: [nextItem],
        };
      }

      const existing = prev.items.find((item) => item.productId === productId);
      if (existing) {
        return {
          ...prev,
          items: prev.items.map((item) =>
            item.productId === productId
              ? {
                  ...item,
                  price: nextItem.price,
                  unavailable: false,
                  quantity: item.quantity + nextItem.quantity,
                }
              : item
          ),
        };
      }

      return {
        ...prev,
        items: [...prev.items, nextItem],
      };
    });
  }, []);

  /**
   * Adds a product to the cart, enforcing the single-restaurant rule.
   * Returns true if added immediately, false if awaiting restaurant-switch confirmation.
   */
  const addItem = useCallback(
    (product, restaurant) => {
      const incomingRestId = String(restaurant?.id || restaurant?._id || '');
      const incomingRestName = String(restaurant?.name || restaurant?.firmName || 'this restaurant');

      if (
        cart.items.length > 0 &&
        cart.restaurantId &&
        incomingRestId &&
        cart.restaurantId !== incomingRestId
      ) {
        setPendingSwitch({
          product,
          restaurant: { id: incomingRestId, name: incomingRestName },
          currentRestaurantName: cart.restaurantName || 'another restaurant',
        });
        return false;
      }

      applyAddItem(product, { id: incomingRestId, name: incomingRestName }, false);
      toast.success(`Added ${product.productName || product.name} to cart`);
      return true;
    },
    [cart.items.length, cart.restaurantId, cart.restaurantName, applyAddItem, toast]
  );

  const confirmRestaurantSwitch = useCallback(() => {
    if (!pendingSwitch) return;
    applyAddItem(pendingSwitch.product, pendingSwitch.restaurant, true);
    toast.success(`Cart switched to ${pendingSwitch.restaurant.name}`);
    setPendingSwitch(null);
  }, [pendingSwitch, applyAddItem, toast]);

  const cancelRestaurantSwitch = useCallback(() => {
    setPendingSwitch(null);
  }, []);

  const incrementItem = useCallback((productId) => {
    setCart((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.productId === productId && !item.unavailable
          ? { ...item, quantity: item.quantity + 1 }
          : item
      ),
    }));
  }, []);

  const decrementItem = useCallback((productId) => {
    setCart((prev) => {
      const updated = prev.items
        .map((item) =>
          item.productId === productId ? { ...item, quantity: item.quantity - 1 } : item
        )
        .filter((item) => item.quantity > 0);

      if (updated.length === 0) {
        return EMPTY_CART;
      }
      return { ...prev, items: updated };
    });
  }, []);

  const removeItem = useCallback((productId) => {
    setCart((prev) => {
      const updated = prev.items.filter((item) => item.productId !== productId);
      if (updated.length === 0) {
        return EMPTY_CART;
      }
      return { ...prev, items: updated };
    });
  }, []);

  const removeUnavailableItems = useCallback(() => {
    setCart((prev) => {
      const remaining = prev.items.filter((item) => !item.unavailable);
      if (remaining.length === 0) {
        return EMPTY_CART;
      }
      return { ...prev, items: remaining };
    });
    toast.info('Removed unavailable items from your cart.');
  }, [toast]);

  const confirmPriceChanges = useCallback(() => {
    setCart((prev) => ({
      ...prev,
      items: prev.items.map((item) => ({
        ...item,
        priceChanged: false,
        previousPrice: null,
      })),
    }));
    toast.success('Updated prices confirmed.');
  }, [toast]);

  const clearCart = useCallback(() => {
    setCart(EMPTY_CART);
  }, []);

  const replaceCartWithOrder = useCallback(
    (restaurantId, restaurantName, orderItems) => {
      const normalized = (orderItems || [])
        .filter((item) => item && (item.productId || item._id) && Number(item.quantity) > 0)
        .map((item) => ({
          productId: String(item.productId?._id || item.productId || item._id),
          productName: String(item.productName || item.name || item.productId?.productName || 'Item'),
          price: Number(item.price ?? item.productId?.price) || 0,
          previousPrice: null,
          priceChanged: false,
          unavailable: false,
          image: item.image || item.productId?.image || '',
          quantity: Math.max(1, Math.floor(Number(item.quantity) || 1)),
        }));

      if (normalized.length === 0) {
        toast.error('Could not reorder — no valid items found.');
        return false;
      }

      setCart({
        restaurantId: String(restaurantId),
        restaurantName: String(restaurantName || 'Restaurant'),
        items: normalized,
      });
      setIsDrawerOpen(true);
      toast.success('Order items added to your cart!');
      return true;
    },
    [toast]
  );

  const getItemQuantity = useCallback(
    (productId) => {
      const found = cart.items.find((item) => item.productId === String(productId));
      return found ? found.quantity : 0;
    },
    [cart.items]
  );

  const unavailableItems = useMemo(
    () => cart.items.filter((item) => item.unavailable),
    [cart.items]
  );

  const priceChangedItems = useMemo(
    () => cart.items.filter((item) => item.priceChanged && !item.unavailable),
    [cart.items]
  );

  const hasUnavailableItems = unavailableItems.length > 0;
  const hasPriceChanges = priceChangedItems.length > 0;
  const hasBlockingIssues = hasUnavailableItems || hasPriceChanges;

  const itemCount = useMemo(
    () => cart.items.reduce((sum, item) => sum + item.quantity, 0),
    [cart.items]
  );

  const rawSubtotal = useMemo(
    () =>
      cart.items.reduce(
        (sum, item) => sum + (item.unavailable ? 0 : item.price * item.quantity),
        0
      ),
    [cart.items]
  );

  const totals = useMemo(() => calculateCartTotals(rawSubtotal), [rawSubtotal]);

  const value = useMemo(
    () => ({
      items: cart.items,
      restaurantId: cart.restaurantId,
      restaurantName: cart.restaurantName,
      itemCount,
      totals,
      isDrawerOpen,
      openDrawer: () => setIsDrawerOpen(true),
      closeDrawer: () => setIsDrawerOpen(false),
      toggleDrawer: () => setIsDrawerOpen((prev) => !prev),
      addItem,
      incrementItem,
      decrementItem,
      removeItem,
      clearCart,
      replaceCartWithOrder,
      getItemQuantity,
      pendingSwitch,
      confirmRestaurantSwitch,
      cancelRestaurantSwitch,
      unavailableItems,
      priceChangedItems,
      hasUnavailableItems,
      hasPriceChanges,
      hasBlockingIssues,
      removeUnavailableItems,
      confirmPriceChanges,
    }),
    [
      cart.items,
      cart.restaurantId,
      cart.restaurantName,
      itemCount,
      totals,
      isDrawerOpen,
      addItem,
      incrementItem,
      decrementItem,
      removeItem,
      clearCart,
      replaceCartWithOrder,
      getItemQuantity,
      pendingSwitch,
      confirmRestaurantSwitch,
      cancelRestaurantSwitch,
      unavailableItems,
      priceChangedItems,
      hasUnavailableItems,
      hasPriceChanges,
      hasBlockingIssues,
      removeUnavailableItems,
      confirmPriceChanges,
    ]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used inside a CartProvider');
  }
  return ctx;
}
