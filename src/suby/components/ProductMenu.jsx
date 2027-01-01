import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import { m, useReducedMotion } from 'framer-motion';
import { ArrowLeft, Plus, Minus, RefreshCw, UtensilsCrossed, ShoppingBag } from 'lucide-react';
import { ENDPOINTS } from '../../api/endpoints';
import { cachedGet, getCachedData, invalidateCache } from '../../api/dataCache';
import { normalizeProducts, extractErrorMessage } from '../../api/adapters';
import { formatCurrency } from '../../config/fees';
import { useCart } from '../../context/CartContext';
import { socketClient } from '../../realtime/socketClient';
import TopBar from './TopBar';
import SearchField from '../../components/SearchField';
import FoodImage from '../../components/FoodImage';
import Footer from '../../components/Footer';
import PageTransition from '../../components/PageTransition';

function safeDecodeParam(value, fallback) {
  if (!value) return fallback;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

const ProductMenuContent = ({ firmId, firmName }) => {
  const prefersReducedMotion = useReducedMotion();
  const decodedFirmName = safeDecodeParam(firmName, 'Restaurant Menu');

  const {
    addItem,
    incrementItem,
    decrementItem,
    getItemQuantity,
    itemCount,
    totals,
    openDrawer,
  } = useCart();

  const cachedInitial = firmId ? getCachedData(ENDPOINTS.PRODUCTS.BY_FIRM(firmId)) : null;
  const [products, setProducts] = useState(() =>
    cachedInitial ? normalizeProducts(cachedInitial) : []
  );
  const [loading, setLoading] = useState(() => Boolean(firmId && !cachedInitial));
  const [error, setError] = useState('');
  const [menuSearch, setMenuSearch] = useState('');

  const fetchProducts = useCallback(
    async ({ signal, force = false, silent = false } = {}) => {
      if (!firmId) {
        setProducts([]);
        setLoading(false);
        return;
      }
      const endpoint = ENDPOINTS.PRODUCTS.BY_FIRM(firmId);
      const hasCached = Boolean(getCachedData(endpoint));
      if (!silent && !hasCached) {
        setLoading(true);
      }
      setError('');
      try {
        const data = await cachedGet(endpoint, {
          signal,
          force,
          skipColdStartNotice: silent,
          onUpdate: (freshData) => {
            setProducts(normalizeProducts(freshData));
          },
        });
        setProducts(normalizeProducts(data));
      } catch (err) {
        if (err.code === 'ERR_CANCELED') return;
        if (!silent) {
          setError(extractErrorMessage(err, 'Failed to load this restaurant menu.'));
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [firmId]
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchProducts({ signal: controller.signal });
    return () => controller.abort();
  }, [fetchProducts]);

  // Refetch ONLY this restaurant's menu when catalog:changed affects it or after socket reconnect
  useEffect(() => {
    if (!firmId) return undefined;
    const endpoint = ENDPOINTS.PRODUCTS.BY_FIRM(firmId);

    const unsubCatalog = socketClient.subscribe('catalog:changed', (payload) => {
      if (payload?.entity !== 'product') return;
      if (payload.vendorId && String(payload.vendorId) !== String(firmId)) {
        return;
      }
      invalidateCache(endpoint);
      fetchProducts({ force: true, silent: true });
    });

    const unsubReconnect = socketClient.subscribe('reconnected', () => {
      fetchProducts({ force: true, silent: true });
    });

    return () => {
      unsubCatalog();
      unsubReconnect();
    };
  }, [firmId, fetchProducts]);

  const filteredProducts = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter((item) => {
      const text = `${item.productName} ${item.description} ${item.category.join(' ')}`.toLowerCase();
      return text.includes(q);
    });
  }, [products, menuSearch]);

  const restaurantMeta = useMemo(
    () => ({ id: firmId, name: decodedFirmName }),
    [firmId, decodedFirmName]
  );

  return (
    <div className="flex min-h-screen flex-col bg-stone-50 dark:bg-stone-950">
      <TopBar />

      <PageTransition className="flex-1">
        <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
          <div className="mb-6 flex flex-col gap-4 border-b border-stone-200 pb-6 sm:flex-row sm:items-center sm:justify-between dark:border-stone-800">
            <div>
              <Link
                to="/#restaurants"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg text-sm font-bold text-stone-600 active:scale-95 hover:text-orange-700 dark:text-stone-400 dark:hover:text-orange-400 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to restaurants
              </Link>
              <h1 className="mt-1 break-words font-[var(--font-display)] text-2xl font-bold text-stone-900 sm:text-3xl dark:text-stone-100">
                {decodedFirmName}
              </h1>
              <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
                {loading
                  ? 'Loading menu...'
                  : menuSearch.trim()
                    ? `${filteredProducts.length} of ${products.length} ${products.length === 1 ? 'dish' : 'dishes'} matching`
                    : `${products.length} ${products.length === 1 ? 'dish' : 'dishes'} available`}
              </p>
            </div>

            <div className="w-full sm:w-64">
              <SearchField
                value={menuSearch}
                onChange={(e) => setMenuSearch(e.target.value)}
                onClear={() => setMenuSearch('')}
                placeholder="Search dishes..."
                ariaLabel="Search dishes in this menu"
                inputClassName="py-2.5"
              />
            </div>
          </div>

          {loading ? (
            <div className="space-y-4">
              {[1, 2, 3, 4].map((id) => (
                <div
                  key={id}
                  className="flex animate-pulse items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white p-4 sm:gap-4 sm:p-5 dark:border-stone-800 dark:bg-stone-900"
                >
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <div className="h-4 w-3/4 max-w-[12rem] rounded-lg bg-stone-200 dark:bg-stone-800" />
                    <div className="h-4 w-20 rounded-lg bg-stone-200 dark:bg-stone-800" />
                    <div className="h-3 w-full max-w-[16rem] rounded-lg bg-stone-200 dark:bg-stone-800" />
                  </div>
                  <div className="h-20 w-24 shrink-0 rounded-lg bg-stone-200 sm:h-24 sm:w-28 dark:bg-stone-800" />
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="rounded-xl border border-stone-200 bg-white p-8 text-center dark:border-stone-800 dark:bg-stone-900">
              <p className="font-bold text-stone-900 dark:text-stone-100">
                Couldn&apos;t load the menu
              </p>
              <p className="mt-1.5 text-sm text-stone-600 dark:text-stone-400">{error}</p>
              <button
                type="button"
                onClick={() => fetchProducts({ force: true })}
                className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-orange-700 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Retry
              </button>
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="rounded-xl border border-stone-200 bg-white p-8 text-center dark:border-stone-800 dark:bg-stone-900">
              <UtensilsCrossed className="mx-auto h-9 w-9 text-stone-500 dark:text-stone-400" aria-hidden="true" />
              <p className="mt-3 font-bold text-stone-900 dark:text-stone-100">
                {menuSearch ? 'No dishes match your search' : 'No menu items listed yet'}
              </p>
              <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
                {menuSearch
                  ? 'Try a different keyword or clear the search box.'
                  : 'This kitchen has not added dishes yet.'}
              </p>
              {menuSearch && (
                <button
                  type="button"
                  onClick={() => setMenuSearch('')}
                  className="mt-4 inline-flex min-h-[44px] items-center rounded-lg bg-orange-700 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500"
                >
                  Clear search
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {filteredProducts.map((item) => {
                const qty = getItemQuantity(item._id);
                const isAvailable = item.isAvailable !== false;
                return (
                  <article
                    key={item._id}
                    className={`flex flex-col justify-between gap-4 rounded-xl border border-stone-200 bg-white p-4 sm:flex-row sm:items-center sm:p-5 dark:border-stone-800 dark:bg-stone-900 motion-safe:transition-all motion-reduce:transition-none ${
                      isAvailable ? 'hover:border-stone-300 hover:shadow-sm dark:hover:border-stone-700' : 'opacity-75'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex items-center gap-2 text-xs font-bold">
                        {item.bestSeller && (
                          <span className="text-orange-700 dark:text-orange-400">Bestseller</span>
                        )}
                        {!isAvailable && (
                          <span className="text-stone-600 dark:text-stone-400">
                            {item.bestSeller ? '· Currently unavailable' : 'Currently unavailable'}
                          </span>
                        )}
                      </div>
                      <h2 className="break-words text-base font-bold text-stone-900 dark:text-stone-100">
                        {item.productName}
                      </h2>
                      <p className="mt-1 text-sm font-bold tabular-nums text-stone-800 dark:text-stone-200">
                        {formatCurrency(item.price)}
                      </p>
                      {item.description && (
                        <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-stone-600 dark:text-stone-400">
                          {item.description}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-row items-center justify-between gap-2.5 sm:flex-col sm:gap-3">
                      <div className="h-20 w-24 shrink-0 overflow-hidden rounded-lg border border-stone-200 bg-stone-100 sm:h-24 sm:w-32 dark:border-stone-800 dark:bg-stone-800">
                        <FoodImage
                          src={item.image}
                          alt={item.productName}
                          fallbackTitle={item.productName}
                          variant="detail"
                          width={128}
                          height={96}
                          className={`h-full w-full object-cover ${!isAvailable ? 'grayscale' : ''}`}
                        />
                      </div>

                      {!isAvailable ? (
                        <button
                          type="button"
                          disabled
                          aria-disabled="true"
                          className="inline-flex h-11 w-28 cursor-not-allowed items-center justify-center rounded-lg border border-stone-200 bg-stone-100 text-xs font-bold text-stone-500 sm:w-32 dark:border-stone-800 dark:bg-stone-800 dark:text-stone-400"
                        >
                          Unavailable
                        </button>
                      ) : qty === 0 ? (
                        <m.button
                          type="button"
                          whileTap={prefersReducedMotion ? undefined : { scale: 0.95 }}
                          transition={{ duration: 0.12, ease: [0.16, 1, 0.3, 1] }}
                          onClick={() => addItem(item, restaurantMeta)}
                          className="inline-flex h-11 w-28 items-center justify-center gap-1.5 rounded-lg border border-orange-700 bg-white text-sm font-bold text-orange-700 hover:bg-orange-700 hover:text-white active:bg-orange-50 sm:w-32 dark:border-orange-400 dark:bg-stone-950 dark:text-orange-400 dark:hover:bg-orange-600 dark:hover:text-white dark:active:bg-orange-950/50 motion-safe:transition-colors motion-reduce:transition-none"
                        >
                          <Plus className="h-4 w-4" aria-hidden="true" />
                          Add
                        </m.button>
                      ) : (
                        <div className="inline-flex h-11 min-w-[112px] items-center justify-between overflow-hidden rounded-lg bg-orange-700 text-white sm:w-32 dark:bg-orange-600">
                          <m.button
                            type="button"
                            whileTap={prefersReducedMotion ? undefined : { scale: 0.9 }}
                            transition={{ duration: 0.12, ease: [0.16, 1, 0.3, 1] }}
                            onClick={() => decrementItem(item._id)}
                            aria-label={`Decrease quantity of ${item.productName}`}
                            className="flex h-11 w-11 items-center justify-center hover:bg-orange-800 active:bg-orange-900 dark:hover:bg-orange-500 dark:active:bg-orange-700 motion-safe:transition-colors motion-reduce:transition-none"
                          >
                            <Minus className="h-4 w-4" aria-hidden="true" />
                          </m.button>
                          <span className="min-w-[1.5rem] text-center text-sm font-bold tabular-nums">{qty}</span>
                          <m.button
                            type="button"
                            whileTap={prefersReducedMotion ? undefined : { scale: 0.9 }}
                            transition={{ duration: 0.12, ease: [0.16, 1, 0.3, 1] }}
                            onClick={() => incrementItem(item._id)}
                            aria-label={`Increase quantity of ${item.productName}`}
                            className="flex h-11 w-11 items-center justify-center hover:bg-orange-800 active:bg-orange-900 dark:hover:bg-orange-500 dark:active:bg-orange-700 motion-safe:transition-colors motion-reduce:transition-none"
                          >
                            <Plus className="h-4 w-4" aria-hidden="true" />
                          </m.button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Inline View Cart bar when user has items */}
          {itemCount > 0 && (
            <div className="mt-8 flex flex-col gap-3 rounded-xl border border-orange-200 bg-orange-50 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5 dark:border-orange-900 dark:bg-orange-950/30">
              <div className="min-w-0">
                <p className="text-sm font-bold text-stone-900 dark:text-stone-100">
                  {itemCount} {itemCount === 1 ? 'item' : 'items'} in your cart ·{' '}
                  <span className="tabular-nums">{formatCurrency(totals.subtotal)}</span>
                </p>
                <p className="text-xs text-stone-600 dark:text-stone-400">
                  Review fees and delivery options in your cart drawer.
                </p>
              </div>
              <button
                type="button"
                onClick={openDrawer}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-lg bg-orange-700 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500"
              >
                <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                View cart
              </button>
            </div>
          )}
        </main>
      </PageTransition>

      <Footer />
    </div>
  );
};

const ProductMenu = () => {
  const { firmId, firmName } = useParams();
  return <ProductMenuContent key={firmId || 'missing'} firmId={firmId} firmName={firmName} />;
};

export default ProductMenu;
