import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  MapPin,
  RefreshCw,
  ShoppingBag,
  ArrowLeft,
  XCircle,
  RotateCcw,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import TopBar from '../components/TopBar';
import Footer from '../../components/Footer';
import PageTransition from '../../components/PageTransition';
import OrderTrackingBar from '../../components/OrderTrackingBar';
import {
  PaymentStatusBadge,
  OrderStatusBadge,
  formatCustomerPaymentStatus,
} from '../../components/PaymentStatusBadge';
import ConfirmDialog from '../../components/ConfirmDialog';
import FoodImage from '../../components/FoodImage';
import FeeBreakdown from '../../components/FeeBreakdown';
import { ENDPOINTS } from '../../api/endpoints';
import { cachedGet, seedCache, invalidateCache } from '../../api/dataCache';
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
  isPaymentUnderReviewStatus,
  isRefundPendingStatus,
  readPendingPaymentContext,
} from '../../utils/paymentRecovery';
import { socketClient } from '../../realtime/socketClient';
import { poller } from '../../realtime/poller';

function isTerminalStatus(status) {
  return status === 'Delivered' || status === 'Cancelled';
}

const OrderSuccess = () => {
  const { orderId } = useParams();
  const location = useLocation();
  const { user } = useAuth();
  const userId = user?.id || user?._id || '';
  const { replaceCartWithOrder } = useCart();

  const [initialOrder] = useState(() =>
    location.state?.order ? normalizeOrder(location.state.order) : null
  );

  const [order, setOrder] = useState(initialOrder);
  const [attemptState, setAttemptState] = useState(() => {
    if (location.state?.paymentVerifying) return 'verifying_pending';
    const saved = readPendingPaymentContext(userId);
    if (saved && saved.orderId === orderId) return saved.attemptState;
    return '';
  });
  const [loading, setLoading] = useState(!initialOrder);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [showCancelDialog, setShowCancelDialog] = useState(false);
  const refetchInFlightRef = useRef(false);

  const syncPendingContext = useCallback(
    (normalized) => {
      if (!normalized?._id) return;
      if (isOrderPaymentResolved(normalized)) {
        clearPendingPaymentContext(normalized._id);
        setAttemptState('');
      }
    },
    []
  );

  const { cancelOrder, cancelling } = useCancelOrder({
    onCancelled: (updated) => {
      setOrder(updated);
      syncPendingContext(updated);
      if (orderId) {
        seedCache(ENDPOINTS.ORDERS.BY_ID(orderId), { order: updated });
      }
      invalidateCache(ENDPOINTS.ORDERS.MY_ORDERS);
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
      setOrder(updated);
      syncPendingContext(updated);
    },
    onAttemptStateChange: (targetId, nextState) => {
      if (String(targetId) === String(orderId)) {
        setAttemptState(nextState);
      }
    },
  });

  const fetchOrder = useCallback(
    async ({ silent = false, force = false, signal } = {}) => {
      if (!orderId) return;
      if (silent && refetchInFlightRef.current) return;
      if (silent) {
        refetchInFlightRef.current = true;
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError('');

      try {
        const rawData = await cachedGet(ENDPOINTS.ORDERS.BY_ID(orderId), {
          signal,
          force,
          skipColdStartNotice: silent,
          onUpdate: (freshData) => {
            const unwrapped = unwrapApiResponse(freshData);
            const normalized = normalizeOrder(unwrapped.order || unwrapped);
            if (normalized) {
              setOrder(normalized);
              syncPendingContext(normalized);
            }
          },
        });
        const data = unwrapApiResponse(rawData);
        const normalized = normalizeOrder(data.order || data);
        if (normalized) {
          setOrder(normalized);
          syncPendingContext(normalized);
        }
      } catch (err) {
        if (err.code === 'ERR_CANCELED') return;
        if (!silent) {
          setError(extractErrorMessage(err, 'Could not load order details.'));
        }
      } finally {
        if (silent) {
          refetchInFlightRef.current = false;
        }
        setLoading(false);
        setRefreshing(false);
      }
    },
    [orderId, syncPendingContext]
  );

  // Sync attemptState if userId resolves after mount
  useEffect(() => {
    if (!orderId || !userId) return;
    const saved = readPendingPaymentContext(userId);
    if (saved && saved.orderId === orderId && saved.attemptState) {
      setAttemptState((prev) => prev || saved.attemptState);
    }
  }, [orderId, userId]);

  // If order was passed via navigation state AND already resolved (e.g. COD or Paid), seed cache
  // without immediate refetch. If RAZORPAY payment is still Pending/Failed, always revalidate!
  useEffect(() => {
    if (!orderId) return undefined;

    if (initialOrder && String(initialOrder._id) === String(orderId)) {
      seedCache(ENDPOINTS.ORDERS.BY_ID(orderId), { order: initialOrder });
      syncPendingContext(initialOrder);
      const needsRevalidation =
        initialOrder.paymentMethod === 'RAZORPAY' &&
        (initialOrder.paymentStatus === 'Pending' || initialOrder.paymentStatus === 'Failed');
      if (!needsRevalidation) {
        return undefined;
      }
      fetchOrder({ silent: true, force: true });
      return undefined;
    }

    const controller = new AbortController();
    fetchOrder({ silent: false, signal: controller.signal });
    return () => controller.abort();
  }, [orderId, initialOrder, fetchOrder, syncPendingContext]);

  // Instant tracking bar updates via Socket.IO order:updated and authoritative re-fetch when payment metadata may be incomplete
  useEffect(() => {
    if (!orderId) return undefined;

    const unsubOrder = socketClient.subscribe('order:updated', (payload) => {
      if (!payload?.orderId || String(payload.orderId) !== String(orderId)) {
        return;
      }
      setOrder((prev) => {
        if (!prev) return prev;
        const nextOrder = {
          ...prev,
          ...(payload.status ? { status: payload.status } : {}),
          ...(payload.paymentStatus ? { paymentStatus: payload.paymentStatus } : {}),
          ...(payload.paymentMethod ? { paymentMethod: payload.paymentMethod } : {}),
          ...(payload.razorpayPaymentId ? { razorpayPaymentId: payload.razorpayPaymentId } : {}),
          updatedAt: payload.ts ? new Date(payload.ts).toISOString() : new Date().toISOString(),
        };
        seedCache(ENDPOINTS.ORDERS.BY_ID(orderId), { order: nextOrder });
        syncPendingContext(nextOrder);
        return nextOrder;
      });
      invalidateCache(ENDPOINTS.ORDERS.MY_ORDERS);

      // Partial socket payload lacks full payment metadata (e.g. paidAt, razorpayPaymentId, totals)
      const lacksFullMetadata = !payload.order || (!payload.razorpayPaymentId && payload.paymentStatus === 'Paid');
      if (lacksFullMetadata) {
        fetchOrder({ silent: true, force: true });
      }
    });

    const unsubReconnect = socketClient.subscribe('reconnected', () => {
      setOrder((current) => {
        if (current && (!isTerminalStatus(current.status) || !isOrderPaymentResolved(current))) {
          fetchOrder({ silent: true, force: true });
        }
        return current;
      });
    });

    return () => {
      unsubOrder();
      unsubReconnect();
    };
  }, [orderId, fetchOrder, syncPendingContext]);

  // Shared fallback poller ONLY (paused while socket is connected; 60s + backoff to 5 min)
  const orderStatus = order?.status;
  const orderPaymentStatus = order?.paymentStatus;
  const orderPaymentMethod = order?.paymentMethod;
  useEffect(() => {
    const needsPaymentPoll =
      orderPaymentMethod === 'RAZORPAY' && orderPaymentStatus === 'Pending';
    if (!orderId || !orderStatus || (isTerminalStatus(orderStatus) && !needsPaymentPoll)) {
      return undefined;
    }

    const unregister = poller.register(`order:${orderId}`, () =>
      fetchOrder({ silent: true, force: true })
    );

    return () => {
      unregister();
    };
  }, [orderId, orderStatus, orderPaymentStatus, orderPaymentMethod, fetchOrder]);

  const handleCancelOrder = async () => {
    if (!order) return;
    await cancelOrder(order, 'Your order has been cancelled.');
    setShowCancelDialog(false);
  };

  const isOnlineUnpaid =
    order?.paymentMethod === 'RAZORPAY' && order?.paymentStatus === 'Pending';
  const isPaymentFailed = order?.paymentStatus === 'Failed';
  const isPaymentRefunded = order?.paymentStatus === 'Refunded';
  const isRefundPending = isRefundPendingStatus(order?.paymentStatus);
  const isUnderReview = isPaymentUnderReviewStatus(order?.paymentStatus);
  const isVerifyingPending =
    isOnlineUnpaid && (attemptState === 'verifying_pending' || attemptState === 'ambiguous');
  const showRetryAction =
    onlinePaymentEnabled && canRetryOnlinePayment(order, attemptState);
  const showCodSwitchAction = canSwitchOrderToCod(order, attemptState);
  const isBusyThisOrder = Boolean(order?._id && busyOrderId === order._id);

  // Separate order state from payment state: Processing alone NEVER proves online payment succeeded
  const headline =
    order?.status === 'Delivered'
      ? isPaymentRefunded
        ? 'Order delivered — payment refunded'
        : 'Order delivered'
      : order?.status === 'Cancelled'
        ? isPaymentRefunded
          ? 'Order cancelled — payment refunded'
          : isRefundPending
            ? 'Order cancelled — refund pending'
            : 'This order was cancelled'
        : order?.status === 'Out for Delivery'
          ? 'Your rider is on the way'
          : order?.status === 'Ready'
            ? 'Your order is ready for pickup'
            : order?.status === 'Preparing'
              ? 'Kitchen is preparing your meal'
              : order?.status === 'Processing'
                ? isUnderReview
                  ? 'Payment under review'
                  : isPaymentRefunded
                    ? 'Order payment refunded'
                    : isRefundPending
                      ? 'Order created — refund pending'
                      : isPaymentFailed
                        ? 'Payment failed — action needed'
                        : isOnlineUnpaid
                          ? isVerifyingPending
                            ? 'Payment verification pending'
                            : 'Order created — payment pending'
                          : 'Your order is confirmed'
                : 'Order status updated';

  return (
    <div className="flex min-h-screen flex-col bg-stone-50 dark:bg-stone-950">
      <TopBar />

      <PageTransition className="flex-1">
        <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <Link
              to="/orders"
              className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-bold text-stone-600 transition-colors hover:text-orange-700 dark:text-stone-400 dark:hover:text-orange-400"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              All orders
            </Link>

            {order && !isTerminalStatus(order.status) && (
              <button
                type="button"
                onClick={() => fetchOrder({ silent: true, force: true })}
                disabled={refreshing}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 transition-colors hover:bg-stone-100 disabled:opacity-60 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
                Refresh status
              </button>
            )}
          </div>

          {loading ? (
            <div className="animate-pulse space-y-6 rounded-xl border border-stone-200 bg-white p-8 dark:border-stone-700 dark:bg-stone-900">
              <div className="h-7 w-2/3 rounded-lg bg-stone-200 dark:bg-stone-800" />
              <div className="h-4 w-1/3 rounded-lg bg-stone-200 dark:bg-stone-800" />
              <div className="h-24 w-full rounded-xl bg-stone-200 dark:bg-stone-800" />
            </div>
          ) : error || !order ? (
            <div className="rounded-xl border border-stone-200 bg-white p-8 text-center dark:border-stone-700 dark:bg-stone-900">
              <XCircle className="mx-auto h-10 w-10 text-red-700 dark:text-red-400" aria-hidden="true" />
              <h1 className="mt-4 font-[var(--font-display)] text-xl font-bold text-stone-900 dark:text-stone-100">
                Couldn&apos;t find this order
              </h1>
              <p className="mt-1.5 text-sm text-stone-600 dark:text-stone-400">
                {error || 'The order ID may be invalid or no longer available.'}
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => fetchOrder({ force: true })}
                  className="inline-flex min-h-[44px] items-center rounded-lg bg-orange-700 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500"
                >
                  Try again
                </button>
                <Link
                  to="/orders"
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-stone-200 px-4 py-2.5 text-sm font-bold text-stone-700 transition-colors hover:bg-stone-100 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
                >
                  View my orders
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Hero Status Card */}
              <section className="rounded-xl border border-stone-200 bg-white p-4 sm:p-6 dark:border-stone-700 dark:bg-stone-900">
                <div className="flex flex-col justify-between gap-4 border-b border-stone-200 pb-6 sm:flex-row sm:items-start dark:border-stone-800">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <OrderStatusBadge status={order.status} />
                      <PaymentStatusBadge
                        status={order.paymentStatus}
                        paymentMethod={order.paymentMethod}
                      />
                    </div>
                    <h1 className="mt-3 font-[var(--font-display)] text-2xl font-bold text-stone-900 sm:text-3xl dark:text-stone-100">
                      {headline}
                    </h1>
                    <p className="mt-1.5 break-words text-sm text-stone-600 dark:text-stone-400">
                      Order <span className="break-all font-mono font-bold text-stone-800 dark:text-stone-200">{order._id}</span> · {order.restaurantName}
                    </p>
                  </div>

                  {!isTerminalStatus(order.status) && (
                    <div className="rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-left sm:text-right dark:border-orange-900/60 dark:bg-orange-950/30">
                      <p className="flex items-center gap-1.5 text-xs font-bold text-orange-800 sm:justify-end dark:text-orange-400">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        Estimated delivery
                      </p>
                      <p className="mt-0.5 text-lg font-bold tabular-nums text-stone-900 dark:text-stone-100">
                        {order.estimatedDelivery}
                      </p>
                    </div>
                  )}
                </div>

                {/* Payment state recovery banner (never conflate order creation with paid) */}
                {(isOnlineUnpaid || isPaymentFailed || isPaymentRefunded || isRefundPending || isUnderReview) && (
                  <div
                    role="status"
                    className={`mt-5 rounded-xl border p-4 ${
                      isPaymentFailed
                        ? 'border-red-200 bg-red-50 text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200'
                        : isPaymentRefunded || isRefundPending
                          ? 'border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-200'
                          : 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      {isPaymentFailed ? (
                        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                      ) : isPaymentRefunded || isRefundPending ? (
                        <RotateCcw className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                      ) : (
                        <Clock className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold">
                          {isUnderReview
                            ? 'Your payment is under review. Please check back shortly.'
                            : isPaymentRefunded
                              ? 'Your payment has been refunded.'
                              : isRefundPending
                                ? 'Your refund is pending and will reflect within 5–7 business days.'
                                : isPaymentFailed
                                  ? 'Payment was not completed for this order.'
                                  : isVerifyingPending
                                    ? 'Payment verification is still processing. We have not confirmed payment yet.'
                                    : 'Your order was created, but payment is still pending.'}
                        </p>
                        {(showRetryAction || showCodSwitchAction) && (
                          <div className="mt-3 flex flex-wrap items-center gap-2.5">
                            {showRetryAction && (
                              <button
                                type="button"
                                disabled={isBusyThisOrder}
                                onClick={() => retryPayment(order)}
                                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-orange-700 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-orange-800 disabled:opacity-60 sm:text-sm dark:bg-orange-600 dark:hover:bg-orange-500"
                              >
                                {isBusyThisOrder && (busyAction === 'retry' || busyAction === 'verify') ? (
                                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                ) : (
                                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                                )}
                                Retry payment
                              </button>
                            )}
                            {showCodSwitchAction && (
                              <button
                                type="button"
                                disabled={isBusyThisOrder}
                                onClick={() => switchToCod(order)}
                                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-bold text-stone-800 transition-colors hover:bg-stone-100 disabled:opacity-60 sm:text-sm dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 dark:hover:bg-stone-800"
                              >
                                {isBusyThisOrder && busyAction === 'cod' && (
                                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                )}
                                Switch to Cash on Delivery
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Visual Live Order Tracking Bar */}
                <div className="mt-6">
                  <OrderTrackingBar status={order.status} />
                  {!isTerminalStatus(order.status) && (
                    <p className="mt-2 text-center text-xs text-stone-600 dark:text-stone-400">
                      Live tracking active — order updates appear automatically.
                    </p>
                  )}
                </div>

                {/* Quick Actions */}
                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 pt-5 dark:border-stone-800">
                  <div className="flex flex-wrap gap-3">
                    <Link
                      to="/"
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-orange-700 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500"
                    >
                      <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                      Order more food
                    </Link>
                    <button
                      type="button"
                      onClick={() =>
                        replaceCartWithOrder(order.restaurantId, order.restaurantName, order.items)
                      }
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-stone-200 bg-white px-4 py-2.5 text-sm font-bold text-stone-800 transition-colors hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100 dark:hover:bg-stone-700"
                    >
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      Reorder items
                    </button>
                  </div>

                  {order.status === 'Processing' && (
                    <button
                      type="button"
                      onClick={() => setShowCancelDialog(true)}
                      className="inline-flex min-h-[44px] items-center rounded-lg border border-red-200 px-4 py-2.5 text-sm font-bold text-red-700 transition-colors hover:bg-red-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
                    >
                      Cancel order
                    </button>
                  )}
                </div>
              </section>

              {/* Details Grid: Items & Delivery Info */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
                <section className="rounded-xl border border-stone-200 bg-white p-4 sm:p-6 md:col-span-7 dark:border-stone-700 dark:bg-stone-900">
                  <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                    Items Ordered
                  </h2>
                  <ul className="mt-4 divide-y divide-stone-200 dark:divide-stone-800">
                    {order.items.map((item) => (
                      <li key={item.productId} className="flex items-center gap-3 py-3">
                        <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-stone-100 dark:bg-stone-800">
                          <FoodImage
                            src={item.image}
                            alt={item.productName}
                            fallbackTitle={item.productName}
                            variant="card"
                            width={48}
                            height={48}
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold text-stone-900 dark:text-stone-100">
                            {item.productName}
                          </p>
                          <p className="text-xs tabular-nums text-stone-600 dark:text-stone-400">
                            Qty {item.quantity} × {formatCurrency(item.price)}
                          </p>
                        </div>
                        <span className="text-sm font-bold tabular-nums text-stone-900 dark:text-stone-100">
                          {formatCurrency(item.price * item.quantity)}
                        </span>
                      </li>
                    ))}
                  </ul>

                  <FeeBreakdown
                    subtotal={order.subtotal}
                    deliveryFee={order.deliveryFee}
                    gstAmount={order.gstAmount}
                    total={order.totalAmount}
                    totalLabel="Total"
                    hideZeroSubtotal
                    hideZeroGst
                    className="mt-4 border-t border-stone-200 pt-4 dark:border-stone-800"
                  />
                </section>

                <section className="space-y-4 rounded-xl border border-stone-200 bg-white p-4 sm:p-6 md:col-span-5 dark:border-stone-700 dark:bg-stone-900">
                  <div>
                    <h2 className="flex items-center gap-2 text-base font-bold text-stone-900 dark:text-stone-100">
                      <MapPin className="h-4 w-4 text-orange-700 dark:text-orange-400" aria-hidden="true" />
                      Delivery Address
                    </h2>
                    <div className="mt-3 space-y-1 text-sm text-stone-600 dark:text-stone-300">
                      <p className="font-bold text-stone-900 dark:text-stone-100">
                        {order.address?.name || 'Customer'}
                      </p>
                      <p>{order.address?.line1}</p>
                      <p>
                        {[order.address?.city, order.address?.pincode].filter(Boolean).join(' - ')}
                      </p>
                      {order.address?.phone && (
                        <p className="tabular-nums text-xs text-stone-600 dark:text-stone-400">
                          Phone: {order.address.phone}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="border-t border-stone-200 pt-4 dark:border-stone-800">
                    <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900 dark:text-stone-100">
                      <CheckCircle2 className="h-4 w-4 text-orange-700 dark:text-orange-400" aria-hidden="true" />
                      Payment Details
                    </h3>
                    <dl className="mt-2.5 space-y-1.5 text-sm">
                      <div className="flex justify-between gap-2">
                        <dt className="text-stone-600 dark:text-stone-400">Method</dt>
                        <dd className="text-right font-bold text-stone-900 dark:text-stone-100">
                          {order.paymentMethod === 'RAZORPAY' ? 'Online (Razorpay)' : 'Cash on Delivery'}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-stone-600 dark:text-stone-400">Status</dt>
                        <dd className="text-right font-bold text-stone-900 dark:text-stone-100">
                          {formatCustomerPaymentStatus(order.paymentStatus, order.paymentMethod)}
                        </dd>
                      </div>
                      {order.razorpayPaymentId && (
                        <div className="flex justify-between gap-2">
                          <dt className="text-stone-600 dark:text-stone-400">Payment Ref</dt>
                          <dd className="truncate font-mono text-xs text-stone-700 dark:text-stone-300">
                            {order.razorpayPaymentId}
                          </dd>
                        </div>
                      )}
                    </dl>
                  </div>
                </section>
              </div>
            </div>
          )}
        </main>
      </PageTransition>

      <Footer />

      <ConfirmDialog
        open={showCancelDialog}
        title="Cancel this order?"
        message="Are you sure you want to cancel this order? Once cancelled, the kitchen will stop preparing your meal."
        confirmLabel={cancelling ? 'Cancelling...' : 'Yes, cancel order'}
        cancelLabel="Keep order"
        destructive
        onConfirm={handleCancelOrder}
        onCancel={() => setShowCancelDialog(false)}
      />
    </div>
  );
};

export default OrderSuccess;
