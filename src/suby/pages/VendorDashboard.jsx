import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { m, useReducedMotion } from 'framer-motion';
import {
  ArrowRight,
  ClipboardList,
  Clock,
  CreditCard,
  Loader2,
  MapPin,
  RefreshCw,
  ShieldAlert,
  Store,
  UtensilsCrossed,
  XCircle,
} from 'lucide-react';
import { useVendorOwner } from '../../components/vendor/VendorOwnerContext';
import VendorRestaurantForm from '../../components/vendor/VendorRestaurantForm';
import VendorStats from '../../components/vendor/VendorStats';
import {
  VendorApprovalBadge,
  VendorOrderStatusBadge,
  VendorPaymentStatusBadge,
} from '../../components/vendor/VendorStatusBadge';
import FoodImage from '../../components/FoodImage';
import { getMyItems, getVendorDashboardStats } from '../../api/vendorApi';
import { extractErrorMessage } from '../../api/adapters';
import { formatCurrency } from '../../config/fees';
import { socketClient } from '../../realtime/socketClient';
import { poller } from '../../realtime/poller';

function formatShortDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatOrderTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

export default function VendorDashboard() {
  const prefersReducedMotion = useReducedMotion();
  const {
    restaurant,
    setRestaurant,
    loading: restLoading,
    error: restError,
    refreshRestaurant,
  } = useVendorOwner();

  const [days, setDays] = useState(7);
  const [stats, setStats] = useState(null);
  const [itemCounts, setItemCounts] = useState(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [statsError, setStatsError] = useState('');

  const refreshTimerRef = useRef(null);

  const loadStats = useCallback(
    async ({ targetDays = days, force = false, silent = false } = {}) => {
      if (!restaurant) return;
      if (!silent) setLoadingStats(true);
      setStatsError('');
      try {
        const statsValue = await getVendorDashboardStats({
          days: targetDays,
          force,
          skipColdStartNotice: silent,
          onUpdate: (fresh) => setStats(fresh),
        });
        setStats(statsValue);
      } catch (err) {
        if (err?.code === 'ERR_CANCELED') return;
        if (!silent) {
          setStatsError(
            extractErrorMessage(err, 'Could not load dashboard statistics.')
          );
        }
      } finally {
        if (!silent) setLoadingStats(false);
      }
    },
    [restaurant, days]
  );

  const loadItemCounts = useCallback(
    async ({ force = false, silent = false } = {}) => {
      if (!restaurant) return;
      try {
        const itemsRes = await getMyItems({
          page: 1,
          limit: 50,
          force,
          skipColdStartNotice: silent,
        });
        const items = itemsRes.items || [];
        const total = itemsRes.pagination?.total ?? items.length;
        const available = items.filter((item) => item.isAvailable).length;
        const unavailable = items.filter((item) => !item.isAvailable).length;
        setItemCounts({
          total,
          available,
          unavailable,
          // Flag if restaurant has >50 items so counts remain honest
          partial: total > items.length,
        });
      } catch {
        // Non-blocking catalog count card
      }
    },
    [restaurant]
  );

  const loadDashboardData = useCallback(
    async ({ targetDays = days, force = false, silent = false, includeItems = true } = {}) => {
      if (!restaurant) return;
      await Promise.allSettled([
        loadStats({ targetDays, force, silent }),
        ...(includeItems ? [loadItemCounts({ force, silent })] : []),
      ]);
    },
    [restaurant, days, loadStats, loadItemCounts]
  );

  // Fetch item counts only when restaurant changes (NOT when toggling 7d/30d stats window)
  useEffect(() => {
    if (restaurant) {
      loadItemCounts();
    } else {
      setItemCounts(null);
    }
  }, [restaurant, loadItemCounts]);

  // Fetch stats when restaurant or days window changes
  useEffect(() => {
    if (restaurant) {
      loadStats({ targetDays: days });
    } else {
      setStats(null);
    }
  }, [restaurant, days, loadStats]);

  // Realtime invalidation (coalesced to prevent duplicate burst fetches) + shared fallback poller
  useEffect(() => {
    if (!restaurant) return undefined;

    const pendingFlags = { stats: false, items: false };
    const scheduleRefresh = ({ stats: needStats = false, items: needItems = false } = {}) => {
      if (needStats) pendingFlags.stats = true;
      if (needItems) pendingFlags.items = true;
      if (refreshTimerRef.current) return;
      refreshTimerRef.current = setTimeout(() => {
        refreshTimerRef.current = null;
        const doStats = pendingFlags.stats;
        const doItems = pendingFlags.items;
        pendingFlags.stats = false;
        pendingFlags.items = false;
        if (doStats) loadStats({ targetDays: days, force: true, silent: true });
        if (doItems) loadItemCounts({ force: true, silent: true });
      }, 250);
    };

    const unsubStats = socketClient.subscribe('stats:changed', () => scheduleRefresh({ stats: true }));
    const unsubOrderNew = socketClient.subscribe('order:new', () => scheduleRefresh({ stats: true }));
    const unsubOrderUpdated = socketClient.subscribe('order:updated', () => scheduleRefresh({ stats: true }));
    const unsubCatalog = socketClient.subscribe('catalog:changed', (payload) => {
      if (payload?.entity === 'product' && (!payload.vendorId || String(payload.vendorId) === String(restaurant._id))) {
        scheduleRefresh({ items: true });
      }
    });
    const unsubReconnect = socketClient.subscribe('reconnected', () =>
      scheduleRefresh({ stats: true, items: true })
    );

    const unregisterPoller = poller.register(`vendor-dashboard:${restaurant._id}`, () =>
      loadDashboardData({ targetDays: days, force: true, silent: true, includeItems: true })
    );

    return () => {
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
      unsubStats();
      unsubOrderNew();
      unsubOrderUpdated();
      unsubCatalog();
      unsubReconnect();
      unregisterPoller();
    };
  }, [restaurant, days, loadStats, loadItemCounts, loadDashboardData]);

  if (restLoading && !restaurant) {
    return (
      <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 rounded-xl border border-stone-200 bg-white p-8 dark:border-stone-800 dark:bg-stone-900">
        <Loader2 className="h-7 w-7 animate-spin text-orange-700 dark:text-orange-400" aria-hidden="true" />
        <p className="text-sm text-stone-600 dark:text-stone-400">Loading restaurant dashboard...</p>
      </div>
    );
  }

  if (restError && !restaurant) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-red-200 bg-red-50 p-6 text-red-900 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200"
      >
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="text-sm font-bold">{restError}</p>
            <button
              type="button"
              onClick={() => refreshRestaurant()}
              className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-orange-700 px-4 text-sm font-bold text-white transition-colors hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Try again
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Case 1: Vendor has no restaurant yet -> setup flow
  if (!restaurant) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-[var(--font-display)] text-2xl font-bold text-stone-900 sm:text-3xl dark:text-stone-100">
            Welcome to CravePartner
          </h1>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
            Submit your restaurant profile to get started and await admin approval.
          </p>
        </div>

        <VendorRestaurantForm
          restaurant={null}
          onSaved={(saved) => {
            setRestaurant(saved);
            refreshRestaurant({ silent: true });
          }}
        />
      </div>
    );
  }

  const handleRefreshAll = () => {
    refreshRestaurant({ silent: true });
    loadDashboardData({ targetDays: days, force: true });
  };

  return (
    <div className="space-y-6">
      {/* Header identity card */}
      <section className="flex flex-col justify-between gap-4 rounded-xl border border-stone-200 bg-white p-4 sm:flex-row sm:items-center sm:p-6 dark:border-stone-800 dark:bg-stone-900">
        <div className="flex min-w-0 items-center gap-4">
          <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-stone-200 bg-stone-100 dark:border-stone-700 dark:bg-stone-800">
            <FoodImage
              src={restaurant.image}
              alt={restaurant.firmName}
              fallbackTitle={restaurant.firmName}
              width={64}
              height={64}
              className="h-full w-full object-cover"
            />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate font-[var(--font-display)] text-xl font-bold text-stone-900 sm:text-2xl dark:text-stone-100">
                {restaurant.firmName}
              </h1>
              <VendorApprovalBadge status={restaurant.approvalStatus} />
            </div>
            <p className="mt-1 flex items-center gap-1.5 text-sm text-stone-600 dark:text-stone-400">
              <MapPin className="h-4 w-4 shrink-0 text-orange-700 dark:text-orange-400" aria-hidden="true" />
              <span className="truncate">{restaurant.area || 'Area not specified'}</span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleRefreshAll}
          disabled={loadingStats}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-lg border border-stone-200 bg-white px-4 text-sm font-bold text-stone-800 active:scale-95 hover:bg-stone-100 disabled:opacity-60 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100 dark:hover:bg-stone-700 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
        >
          <RefreshCw className={`h-4 w-4 ${loadingStats ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </button>
      </section>

      {/* Pending approval screen */}
      {restaurant.approvalStatus === 'pending' && (
        <section
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-amber-950 sm:p-6 dark:border-amber-900/60 dark:bg-amber-950/35 dark:text-amber-100"
        >
          <div className="flex items-start gap-3">
            <Clock className="mt-0.5 h-6 w-6 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
            <div className="space-y-2">
              <h2 className="text-lg font-bold">
                Your restaurant has been submitted for admin approval.
              </h2>
              <p className="text-sm opacity-90">
                Your kitchen is currently under review and is not visible to customers yet. You can prepare your restaurant details and menu items in advance while waiting for approval.
              </p>
              <div className="flex flex-wrap gap-2 pt-2">
                <Link
                  to="/vendor/restaurant"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-orange-700 px-4 text-sm font-bold text-white transition-colors hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500"
                >
                  <Store className="h-4 w-4" aria-hidden="true" />
                  Review restaurant details
                </Link>
                <Link
                  to="/vendor/items"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-amber-300 bg-white px-4 text-sm font-bold text-stone-900 transition-colors hover:bg-stone-100 dark:border-amber-800 dark:bg-stone-900 dark:text-stone-100 dark:hover:bg-stone-800"
                >
                  <UtensilsCrossed className="h-4 w-4" aria-hidden="true" />
                  Manage menu items
                </Link>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Rejected screen (no unsupported resubmission workflow) */}
      {restaurant.approvalStatus === 'rejected' && (
        <section
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-5 text-red-950 sm:p-6 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-100"
        >
          <div className="flex items-start gap-3">
            <XCircle className="mt-0.5 h-6 w-6 shrink-0 text-red-700 dark:text-red-400" aria-hidden="true" />
            <div className="space-y-2">
              <h2 className="text-lg font-bold">Restaurant approval was rejected</h2>
              {restaurant.rejectionReason && (
                <p className="text-sm font-bold">Reason: {restaurant.rejectionReason}</p>
              )}
              {restaurant.rejectedAt && (
                <p className="text-xs opacity-80">
                  Reviewed on {formatShortDate(restaurant.rejectedAt)}
                </p>
              )}
              <p className="text-sm opacity-90">
                Your restaurant is not publicly visible to customers. Approval status is controlled strictly by administrators — please contact support if you require further review.
              </p>
              <div className="pt-2">
                <Link
                  to="/vendor/restaurant"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-red-300 bg-white px-4 text-sm font-bold text-red-800 transition-colors hover:bg-red-100 dark:border-red-800 dark:bg-stone-900 dark:text-red-300 dark:hover:bg-stone-800"
                >
                  <Store className="h-4 w-4" aria-hidden="true" />
                  View restaurant details
                </Link>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Stats */}
      {statsError ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-200"
        >
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div className="flex-1">
            <p className="font-bold">{statsError}</p>
            <button
              type="button"
              onClick={() => loadDashboardData({ targetDays: days, force: true })}
              className="mt-2 inline-flex min-h-[44px] items-center gap-1.5 text-xs font-bold underline"
            >
              Try again
            </button>
          </div>
        </div>
      ) : loadingStats && !stats ? (
        <div className="flex min-h-[24vh] items-center justify-center rounded-xl border border-stone-200 bg-white p-8 dark:border-stone-800 dark:bg-stone-900">
          <Loader2 className="h-6 w-6 animate-spin text-orange-700 dark:text-orange-400" aria-hidden="true" />
        </div>
      ) : (
        <VendorStats
          stats={stats}
          itemCounts={itemCounts}
          days={days}
          loadingDays={loadingStats}
          onDaysChange={(nextDays) => setDays(nextDays)}
        />
      )}

      {/* Recent Orders */}
      <section className="rounded-xl border border-stone-200 bg-white p-4 sm:p-6 dark:border-stone-800 dark:bg-stone-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-4 dark:border-stone-800">
          <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
            Recent orders
          </h2>
          <Link
            to="/vendor/orders"
            className="inline-flex min-h-[44px] items-center gap-1 text-sm font-bold text-orange-700 hover:underline dark:text-orange-400"
          >
            View all orders
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        {!stats || stats.recentOrders.length === 0 ? (
          <div className="py-10 text-center">
            <ClipboardList className="mx-auto h-8 w-8 text-stone-500 dark:text-stone-400" aria-hidden="true" />
            <p className="mt-2 text-sm font-bold text-stone-800 dark:text-stone-200">
              No orders yet
            </p>
            <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
              Recent orders for your restaurant will appear here.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-stone-200 dark:divide-stone-800">
            {stats.recentOrders.map((order) => (
              <li
                key={order._id}
                className="flex flex-col justify-between gap-2 py-3.5 sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-stone-900 dark:text-stone-100">
                      #{order._id ? order._id.slice(-6).toUpperCase() : 'ORDER'}
                    </span>
                    <VendorOrderStatusBadge status={order.status} />
                    <VendorPaymentStatusBadge status={order.paymentStatus} />
                  </div>
                  <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                    {order.user?.username || 'Customer'} · {order.items.length}{' '}
                    {order.items.length === 1 ? 'item' : 'items'} · {formatOrderTime(order.createdAt)}
                  </p>
                </div>
                <span className="text-sm font-bold tabular-nums text-stone-900 dark:text-stone-100">
                  {formatCurrency(order.totalAmount)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Quick actions */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <m.div
          whileTap={prefersReducedMotion ? undefined : { scale: 0.975 }}
          transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
        >
          <Link
            to="/vendor/items"
            className="group flex h-full flex-col justify-between rounded-xl border border-stone-200 bg-white p-5 active:bg-stone-50 hover:shadow-sm dark:border-stone-800 dark:bg-stone-900 dark:active:bg-stone-800/70 motion-safe:transition-[background-color,box-shadow] motion-reduce:transition-none"
          >
            <div>
              <UtensilsCrossed className="h-5 w-5 text-orange-700 dark:text-orange-400" aria-hidden="true" />
              <h3 className="mt-3 text-base font-bold text-stone-900 dark:text-stone-100">
                Food Items
              </h3>
              <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                Add dishes, upload photos, and manage availability.
              </p>
            </div>
            <span className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-orange-700 dark:text-orange-400">
              Manage menu <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none motion-reduce:transition-none" aria-hidden="true" />
            </span>
          </Link>
        </m.div>

        <m.div
          whileTap={prefersReducedMotion ? undefined : { scale: 0.975 }}
          transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
        >
          <Link
            to="/vendor/orders"
            className="group flex h-full flex-col justify-between rounded-xl border border-stone-200 bg-white p-5 active:bg-stone-50 hover:shadow-sm dark:border-stone-800 dark:bg-stone-900 dark:active:bg-stone-800/70 motion-safe:transition-[background-color,box-shadow] motion-reduce:transition-none"
          >
            <div>
              <ClipboardList className="h-5 w-5 text-orange-700 dark:text-orange-400" aria-hidden="true" />
              <h3 className="mt-3 text-base font-bold text-stone-900 dark:text-stone-100">
                Orders
              </h3>
              <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                Review authorized orders and item details.
              </p>
            </div>
            <span className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-orange-700 dark:text-orange-400">
              View orders <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none motion-reduce:transition-none" aria-hidden="true" />
            </span>
          </Link>
        </m.div>

        <m.div
          whileTap={prefersReducedMotion ? undefined : { scale: 0.975 }}
          transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
        >
          <Link
            to="/vendor/payments"
            className="group flex h-full flex-col justify-between rounded-xl border border-stone-200 bg-white p-5 active:bg-stone-50 hover:shadow-sm dark:border-stone-800 dark:bg-stone-900 dark:active:bg-stone-800/70 motion-safe:transition-[background-color,box-shadow] motion-reduce:transition-none"
          >
            <div>
              <CreditCard className="h-5 w-5 text-orange-700 dark:text-orange-400" aria-hidden="true" />
              <h3 className="mt-3 text-base font-bold text-stone-900 dark:text-stone-100">
                Payments
              </h3>
              <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                Track collected, pending COD, and refunded totals.
              </p>
            </div>
            <span className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-orange-700 dark:text-orange-400">
              View payments <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none motion-reduce:transition-none" aria-hidden="true" />
            </span>
          </Link>
        </m.div>
      </div>
    </div>
  );
}
