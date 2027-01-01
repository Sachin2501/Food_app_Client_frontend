import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  RefreshCw,
  RotateCcw,
  ShoppingBag,
  ArrowUpRight,
  Loader2,
} from 'lucide-react';
import TopBar from '../components/TopBar';
import Footer from '../../components/Footer';
import PageTransition from '../../components/PageTransition';
import { PaymentStatusBadge, OrderStatusBadge } from '../../components/PaymentStatusBadge';
import ConfirmDialog from '../../components/ConfirmDialog';
import { ENDPOINTS } from '../../api/endpoints';
import { cachedGet, getCachedData, invalidateCache } from '../../api/dataCache';
import { unwrapApiResponse, normalizeOrder, extractErrorMessage } from '../../api/adapters';
import { formatCurrency } from '../../config/fees';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useCancelOrder } from '../../hooks/useCancelOrder';
import { useOrderPaymentActions } from '../../hooks/useOrderPaymentActions';
import {
  canRetryOnlinePayment,
  canSwitchOrderToCod,
  clearPendingPaymentContext,
  isOrderPaymentResolved,
  readPendingPaymentContext,
} from '../../utils/paymentRecovery';
import { socketClient } from '../../realtime/socketClient';
import { poller } from '../../realtime/poller';

const PAGE_LIMIT = 20;

function formatOrderDate(isoString) {
  try {
    return new Date(isoString).toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function parseOrdersResponse(rawResponse, targetPage) {
  const data = unwrapApiResponse(rawResponse);

  // Contract v1.2 shape: { items, page, limit, total, totalPages }
  if (Array.isArray(data.items)) {
    const normalized = data.items.map(normalizeOrder).filter(Boolean);
    const limit = Number(data.limit) || PAGE_LIMIT;
    const total = Number(data.total ?? normalized.length);
    const totalPages = Math.max(1, Number(data.totalPages) || Math.ceil(total / limit) || 1);
    return {
      orders: normalized,
      pagination: {
        page: Number(data.page) || targetPage,
        limit,
        total,
        totalPages,
      },
    };
  }

  // Legacy fallback: { orders, pagination } or flat array
  const rawList = Array.isArray(data)
    ? data
    : Array.isArray(data.orders)
      ? data.orders
      : [];
  const normalized = rawList.map(normalizeOrder).filter(Boolean);

  if (data.pagination) {
    return {
      orders: normalized,
      pagination: {
        page: Number(data.pagination.page) || targetPage,
        limit: Number(data.pagination.limit) || PAGE_LIMIT,
        total: Number(data.pagination.total) || normalized.length,
        totalPages: Math.max(1, Number(data.pagination.totalPages) || 1),
      },
    };
  }

  const total = normalized.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT));
  const safePage = Math.min(targetPage, totalPages);
  const start = (safePage - 1) * PAGE_LIMIT;
  return {
    orders: normalized.slice(start, start + PAGE_LIMIT),
    pagination: { page: safePage, limit: PAGE_LIMIT, total, totalPages },
  };
}

const Orders = () => {
  const { user } = useAuth();
  const userId = user?.id || user?._id || '';
  const { replaceCartWithOrder } = useCart();

  const [orders, setOrders] = useState([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: PAGE_LIMIT, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attemptStates, setAttemptStates] = useState(() => {
    const saved = readPendingPaymentContext(userId);
    return saved?.orderId ? { [saved.orderId]: saved.attemptState } : {};
  });

  const [orderToCancel, setOrderToCancel] = useState(null);
  const silentRefreshTimerRef = useRef(null);
  const silentFetchInFlightRef = useRef(false);

  const syncResolvedOrders = useCallback((orderList) => {
    orderList.forEach((o) => {
      if (o?._id && isOrderPaymentResolved(o)) {
        clearPendingPaymentContext(o._id);
      }
    });
  }, []);

  const { cancelOrder, cancelling } = useCancelOrder({
    onCancelled: (updated) => {
      setOrders((prev) => prev.map((o) => (o._id === updated._id ? updated : o)));
      if (isOrderPaymentResolved(updated)) {
        clearPendingPaymentContext(updated._id);
        setAttemptStates((prev) => {
          if (!(updated._id in prev)) return prev;
          const next = { ...prev };
          delete next[updated._id];
          return next;
        });
      }
      invalidateCache(ENDPOINTS.ORDERS.MY_ORDERS);
      invalidateCache(ENDPOINTS.ORDERS.BY_ID(updated._id));
    },
  });

  const {
    onlinePaymentEnabled,
    busyOrderId,
    busyAction,
    retryPayment,
    switchToCod,
  } = useOrderPaymentActions({
    onOrderUpdated: (updated) => {
      setOrders((prev) => prev.map((o) => (o._id === updated._id ? updated : o)));
      if (isOrderPaymentResolved(updated)) {
        clearPendingPaymentContext(updated._id);
      }
    },
    onAttemptStateChange: (orderId, nextState) => {
      setAttemptStates((prev) => {
        if (!nextState) {
          if (!(orderId in prev)) return prev;
          const next = { ...prev };
          delete next[orderId];
          return next;
        }
        return { ...prev, [orderId]: nextState };
      });
    },
  });

  const fetchOrders = useCallback(
    async ({ targetPage = page, signal, force = false, silent = false } = {}) => {
      if (silent && silentFetchInFlightRef.current) return;
      const params = { page: targetPage, limit: PAGE_LIMIT };
      const hasCached = Boolean(getCachedData(ENDPOINTS.ORDERS.MY_ORDERS, params));
      if (!silent && !hasCached) {
        setLoading(true);
      }
      if (silent) {
        silentFetchInFlightRef.current = true;
      }
      setError('');
      try {
        const rawData = await cachedGet(ENDPOINTS.ORDERS.MY_ORDERS, {
          params,
          signal,
          force,
          skipColdStartNotice: silent,
          onUpdate: (freshData) => {
            const parsed = parseOrdersResponse(freshData, targetPage);
            setOrders(parsed.orders);
            setPagination(parsed.pagination);
            syncResolvedOrders(parsed.orders);
          },
        });
        const parsed = parseOrdersResponse(rawData, targetPage);
        setOrders(parsed.orders);
        setPagination(parsed.pagination);
        syncResolvedOrders(parsed.orders);
      } catch (err) {
        if (err.code === 'ERR_CANCELED') return;
        if (!silent) {
          setError(extractErrorMessage(err, 'Could not load your order history.'));
        }
      } finally {
        if (silent) {
          silentFetchInFlightRef.current = false;
        } else {
          setLoading(false);
        }
      }
    },
    [page, syncResolvedOrders]
  );

  useEffect(() => {
    const saved = readPendingPaymentContext(userId);
    setAttemptStates(saved?.orderId ? { [saved.orderId]: saved.attemptState } : {});
  }, [userId]);

  useEffect(() => {
    const controller = new AbortController();
    fetchOrders({ targetPage: page, signal: controller.signal });
    return () => controller.abort();
  }, [page, fetchOrders]);

  // Live updates via Socket.IO order:updated (debounced full re-fetch so payment metadata never goes stale)
  useEffect(() => {
    const scheduleSilentRefresh = () => {
      if (silentRefreshTimerRef.current) {
        clearTimeout(silentRefreshTimerRef.current);
      }
      silentRefreshTimerRef.current = setTimeout(() => {
        silentRefreshTimerRef.current = null;
        fetchOrders({ targetPage: page, force: true, silent: true });
      }, 250);
    };

    const unsubOrder = socketClient.subscribe('order:updated', (payload) => {
      if (!payload?.orderId) return;
      const targetId = String(payload.orderId);
      invalidateCache(ENDPOINTS.ORDERS.MY_ORDERS);
      invalidateCache(ENDPOINTS.ORDERS.BY_ID(targetId));

      setOrders((prev) =>
        prev.map((o) =>
          o._id === targetId
            ? {
                ...o,
                ...(payload.status ? { status: payload.status } : {}),
                ...(payload.paymentStatus ? { paymentStatus: payload.paymentStatus } : {}),
                ...(payload.paymentMethod ? { paymentMethod: payload.paymentMethod } : {}),
                ...(payload.razorpayPaymentId ? { razorpayPaymentId: payload.razorpayPaymentId } : {}),
                updatedAt: payload.ts ? new Date(payload.ts).toISOString() : new Date().toISOString(),
              }
            : o
        )
      );

      // Re-fetch authoritative order list when socket payload is partial
      const lacksFullMetadata = !payload.order || (!payload.razorpayPaymentId && payload.paymentStatus === 'Paid');
      if (lacksFullMetadata) {
        scheduleSilentRefresh();
      }
    });

    const unsubReconnect = socketClient.subscribe('reconnected', () => {
      fetchOrders({ targetPage: page, force: true, silent: true });
    });

    return () => {
      if (silentRefreshTimerRef.current) {
        clearTimeout(silentRefreshTimerRef.current);
        silentRefreshTimerRef.current = null;
      }
      unsubOrder();
      unsubReconnect();
    };
  }, [page, fetchOrders]);

  // Single shared fallback poller ONLY when at least one order on the page is active or payment-pending
  const hasRecoverableOrActiveOrders = useMemo(
    () =>
      orders.some(
        (o) =>
          (o.status !== 'Delivered' && o.status !== 'Cancelled') ||
          (o.paymentMethod === 'RAZORPAY' && o.paymentStatus === 'Pending')
      ),
    [orders]
  );

  useEffect(() => {
    if (!hasRecoverableOrActiveOrders) return undefined;
    const unregister = poller.register('orders-list', () =>
      fetchOrders({ targetPage: page, force: true, silent: true })
    );
    return () => {
      unregister();
    };
  }, [hasRecoverableOrActiveOrders, page, fetchOrders]);

  const handleConfirmCancel = async () => {
    if (!orderToCancel) return;
    await cancelOrder(orderToCancel, `Order ${orderToCancel._id} has been cancelled.`);
    setOrderToCancel(null);
  };

  return (
    <div className="flex min-h-screen flex-col bg-stone-50 dark:bg-stone-950">
      <TopBar />

      <PageTransition className="flex-1">
        <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
          <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <h1 className="font-[var(--font-display)] text-2xl font-bold text-stone-900 sm:text-3xl dark:text-stone-100">
                Your Orders
              </h1>
              <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
                {loading
                  ? 'Loading your past and active orders...'
                  : `${pagination.total} ${pagination.total === 1 ? 'order' : 'orders'} placed`}
              </p>
            </div>

            <button
              type="button"
              onClick={() => fetchOrders({ targetPage: page, force: true })}
              disabled={loading}
              className="inline-flex min-h-[44px] items-center gap-2 self-start rounded-lg border border-stone-200 bg-white px-4 py-2 text-xs font-bold text-stone-700 active:scale-95 hover:bg-stone-100 disabled:opacity-60 sm:self-auto dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh
            </button>
          </div>

          {loading ? (
            <div className="space-y-4">
              {[1, 2, 3].map((id) => (
                <div
                  key={id}
                  className="animate-pulse rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-700 dark:bg-stone-900"
                >
                  <div className="flex justify-between">
                    <div className="h-5 w-44 rounded-lg bg-stone-200 dark:bg-stone-800" />
                    <div className="h-5 w-24 rounded-lg bg-stone-200 dark:bg-stone-800" />
                  </div>
                  <div className="mt-3 h-4 w-2/3 rounded-lg bg-stone-200 dark:bg-stone-800" />
                  <div className="mt-5 h-9 w-40 rounded-lg bg-stone-200 dark:bg-stone-800" />
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="rounded-xl border border-stone-200 bg-white p-8 text-center dark:border-stone-700 dark:bg-stone-900">
              <p className="font-bold text-stone-900 dark:text-stone-100">
                Couldn&apos;t load your orders
              </p>
              <p className="mt-1.5 text-sm text-stone-600 dark:text-stone-400">{error}</p>
              <button
                type="button"
                onClick={() => fetchOrders({ targetPage: page, force: true })}
                className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-orange-700 px-5 py-2.5 text-sm font-bold text-white active:scale-95 hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Try again
              </button>
            </div>
          ) : orders.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-stone-200 bg-white px-6 py-14 text-center dark:border-stone-700 dark:bg-stone-900">
              <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-orange-700 dark:border-stone-700 dark:bg-stone-800 dark:text-orange-400">
                <ShoppingBag className="h-7 w-7" aria-hidden="true" />
              </div>
              <h2 className="mt-5 font-[var(--font-display)] text-xl font-bold text-stone-900 dark:text-stone-100">
                No orders yet
              </h2>
              <p className="mt-2 max-w-sm text-sm text-stone-600 dark:text-stone-400">
                Browse local kitchens and place your first order.
              </p>
              <Link
                to="/"
                className="mt-6 inline-flex min-h-[44px] items-center rounded-lg bg-orange-700 px-5 py-2.5 text-sm font-bold text-white active:scale-95 hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
              >
                Explore restaurants
              </Link>
            </div>
          ) : (
            <>
              <div className="space-y-4">
                {orders.map((order) => {
                  const itemsPreview = order.items
                    .map((i) => `${i.quantity}× ${i.productName}`)
                    .join(', ');
                  const orderAttemptState = attemptStates[order._id] || '';
                  const isVerifying =
                    order.paymentMethod === 'RAZORPAY' &&
                    order.paymentStatus === 'Pending' &&
                    (orderAttemptState === 'verifying_pending' || orderAttemptState === 'ambiguous');
                  const showRetry =
                    onlinePaymentEnabled && canRetryOnlinePayment(order, orderAttemptState);
                  const showSwitchCod = canSwitchOrderToCod(order, orderAttemptState);
                  const isBusyRow = busyOrderId === order._id;

                  return (
                    <article
                      key={order._id}
                      className="rounded-xl border border-stone-200 bg-white p-4 hover:border-stone-300 hover:shadow-sm sm:p-6 dark:border-stone-700 dark:bg-stone-900 dark:hover:border-stone-600 motion-safe:transition-all motion-reduce:transition-none"
                    >
                      <div className="flex flex-col justify-between gap-3 border-b border-stone-200 pb-4 sm:flex-row sm:items-start dark:border-stone-800">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="break-words text-base font-bold text-stone-900 sm:text-lg dark:text-stone-100">
                              {order.restaurantName}
                            </h2>
                            <span className="break-all font-mono text-xs text-stone-500 dark:text-stone-400">
                              #{order._id}
                            </span>
                          </div>
                          <p className="mt-1 flex items-center gap-1.5 text-xs text-stone-600 dark:text-stone-400">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            {formatOrderDate(order.createdAt)}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <OrderStatusBadge status={order.status} />
                          <PaymentStatusBadge
                            status={order.paymentStatus}
                            paymentMethod={order.paymentMethod}
                          />
                        </div>
                      </div>

                      {isVerifying && (
                        <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                          Payment verification is still processing. Check order status before trying again.
                        </p>
                      )}

                      <div className="mt-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-sm text-stone-700 dark:text-stone-300">
                            {itemsPreview || 'Order items'}
                          </p>
                          <p className="mt-1.5 text-sm font-bold tabular-nums text-stone-900 dark:text-stone-100">
                            Total: {formatCurrency(order.totalAmount)} ·{' '}
                            <span className="font-normal text-stone-600 dark:text-stone-400">
                              {order.paymentMethod === 'RAZORPAY' ? 'Online (Razorpay)' : 'Cash on Delivery'}
                            </span>
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                          <Link
                            to={`/orders/${encodeURIComponent(order._id)}`}
                            state={{ order, paymentVerifying: isVerifying }}
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-orange-700 px-4 py-2.5 text-xs font-bold text-white active:scale-95 hover:bg-orange-800 sm:text-sm dark:bg-orange-600 dark:hover:bg-orange-500 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
                          >
                            Track order
                            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                          </Link>

                          {showRetry && (
                            <button
                              type="button"
                              disabled={isBusyRow}
                              onClick={() => retryPayment(order)}
                              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-orange-700 bg-white px-4 py-2.5 text-xs font-bold text-orange-700 active:scale-95 hover:bg-orange-50 disabled:opacity-60 sm:text-sm dark:border-orange-400 dark:bg-stone-900 dark:text-orange-400 dark:hover:bg-stone-800 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
                            >
                              {isBusyRow && (busyAction === 'retry' || busyAction === 'verify') ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              Retry payment
                            </button>
                          )}

                          {showSwitchCod && (
                            <button
                              type="button"
                              disabled={isBusyRow}
                              onClick={() => switchToCod(order)}
                              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-4 py-2.5 text-xs font-bold text-stone-800 active:scale-95 hover:bg-stone-100 disabled:opacity-60 sm:text-sm dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100 dark:hover:bg-stone-700 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
                            >
                              {isBusyRow && busyAction === 'cod' && (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                              )}
                              Switch to COD
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              replaceCartWithOrder(
                                order.restaurantId,
                                order.restaurantName,
                                order.items
                              )
                            }
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-4 py-2.5 text-xs font-bold text-stone-800 active:scale-95 hover:bg-stone-100 sm:text-sm dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100 dark:hover:bg-stone-700 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            Reorder
                          </button>

                          {order.status === 'Processing' && (
                            <button
                              type="button"
                              onClick={() => setOrderToCancel(order)}
                              className="inline-flex min-h-[44px] items-center rounded-lg border border-red-200 px-4 py-2.5 text-xs font-bold text-red-700 active:scale-95 hover:bg-red-50 sm:text-sm dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* Pagination */}
              {pagination.totalPages > 1 && (
                <nav
                  aria-label="Order history pagination"
                  className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 pt-5 dark:border-stone-800"
                >
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-4 py-2 text-sm font-bold text-stone-700 active:scale-95 hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    Previous
                  </button>

                  <span className="text-sm tabular-nums text-stone-600 dark:text-stone-400">
                    Page {pagination.page} of {pagination.totalPages}
                  </span>

                  <button
                    type="button"
                    disabled={page >= pagination.totalPages}
                    onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-4 py-2 text-sm font-bold text-stone-700 active:scale-95 hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
                  >
                    Next
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </nav>
              )}
            </>
          )}
        </main>
      </PageTransition>

      <Footer />

      <ConfirmDialog
        open={Boolean(orderToCancel)}
        title="Cancel this order?"
        message={
          orderToCancel
            ? `Are you sure you want to cancel order #${orderToCancel._id} from ${orderToCancel.restaurantName}?`
            : ''
        }
        confirmLabel={cancelling ? 'Cancelling...' : 'Yes, cancel order'}
        cancelLabel="Keep order"
        destructive
        onConfirm={handleConfirmCancel}
        onCancel={() => setOrderToCancel(null)}
      />
    </div>
  );
};

export default Orders;
