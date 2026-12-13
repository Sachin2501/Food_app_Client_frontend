import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  RefreshCw,
  RotateCcw,
  ShoppingBag,
  ArrowUpRight,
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
import { useCart } from '../../context/CartContext';
import { useCancelOrder } from '../../hooks/useCancelOrder';
import { socketClient } from '../../realtime/socketClient';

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
  const { replaceCartWithOrder } = useCart();

  const [orders, setOrders] = useState([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: PAGE_LIMIT, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [orderToCancel, setOrderToCancel] = useState(null);
  const { cancelOrder, cancelling } = useCancelOrder({
    onCancelled: (updated) => {
      setOrders((prev) => prev.map((o) => (o._id === updated._id ? updated : o)));
      invalidateCache(ENDPOINTS.ORDERS.MY_ORDERS);
      invalidateCache(ENDPOINTS.ORDERS.BY_ID(updated._id));
    },
  });

  const fetchOrders = useCallback(
    async ({ targetPage = page, signal, force = false, silent = false } = {}) => {
      const params = { page: targetPage, limit: PAGE_LIMIT };
      const hasCached = Boolean(getCachedData(ENDPOINTS.ORDERS.MY_ORDERS, params));
      if (!silent && !hasCached) {
        setLoading(true);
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
          },
        });
        const parsed = parseOrdersResponse(rawData, targetPage);
        setOrders(parsed.orders);
        setPagination(parsed.pagination);
      } catch (err) {
        if (err.code === 'ERR_CANCELED') return;
        if (!silent) {
          setError(extractErrorMessage(err, 'Could not load your order history.'));
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [page]
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchOrders({ targetPage: page, signal: controller.signal });
    return () => controller.abort();
  }, [page, fetchOrders]);

  // Live updates via Socket.IO order:updated and reconnect revalidation
  useEffect(() => {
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
                updatedAt: payload.ts ? new Date(payload.ts).toISOString() : new Date().toISOString(),
              }
            : o
        )
      );
    });

    const unsubReconnect = socketClient.subscribe('reconnected', () => {
      fetchOrders({ targetPage: page, force: true, silent: true });
    });

    return () => {
      unsubOrder();
      unsubReconnect();
    };
  }, [page, fetchOrders]);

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
              className="inline-flex min-h-[44px] items-center gap-2 self-start rounded-lg border border-stone-200 bg-white px-4 py-2 text-xs font-bold text-stone-700 transition-colors hover:bg-stone-100 disabled:opacity-60 sm:self-auto dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800"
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
                className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-orange-700 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500"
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
                className="mt-6 inline-flex min-h-[44px] items-center rounded-lg bg-orange-700 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500"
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

                  return (
                    <article
                      key={order._id}
                      className="rounded-xl border border-stone-200 bg-white p-4 transition-shadow hover:shadow-sm sm:p-6 dark:border-stone-700 dark:bg-stone-900"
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

                      <div className="mt-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-sm text-stone-700 dark:text-stone-300">
                            {itemsPreview || 'Order items'}
                          </p>
                          <p className="mt-1.5 text-sm font-bold tabular-nums text-stone-900 dark:text-stone-100">
                            Total: {formatCurrency(order.totalAmount)} ·{' '}
                            <span className="font-normal text-stone-600 dark:text-stone-400">
                              {order.paymentMethod === 'RAZORPAY' ? 'Paid Online' : 'Cash on Delivery'}
                            </span>
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                          <Link
                            to={`/orders/${encodeURIComponent(order._id)}`}
                            state={{ order }}
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-orange-700 px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-orange-800 sm:text-sm dark:bg-orange-600 dark:hover:bg-orange-500"
                          >
                            Track order
                            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                          </Link>

                          <button
                            type="button"
                            onClick={() =>
                              replaceCartWithOrder(
                                order.restaurantId,
                                order.restaurantName,
                                order.items
                              )
                            }
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-4 py-2.5 text-xs font-bold text-stone-800 transition-colors hover:bg-stone-100 sm:text-sm dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100 dark:hover:bg-stone-700"
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            Reorder
                          </button>

                          {order.status === 'Processing' && (
                            <button
                              type="button"
                              onClick={() => setOrderToCancel(order)}
                              className="inline-flex min-h-[44px] items-center rounded-lg border border-red-200 px-4 py-2.5 text-xs font-bold text-red-700 transition-colors hover:bg-red-50 sm:text-sm dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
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
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-4 py-2 text-sm font-bold text-stone-700 transition-colors hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800"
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
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-4 py-2 text-sm font-bold text-stone-700 transition-colors hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800"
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
