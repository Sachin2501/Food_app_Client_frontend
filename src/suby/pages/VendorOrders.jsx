import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Loader2,
  Lock,
  MapPin,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useVendorOwner } from '../../components/vendor/VendorOwnerContext';
import VendorRestaurantForm from '../../components/vendor/VendorRestaurantForm';
import VendorOrderCard from '../../components/vendor/VendorOrderCard';
import {
  VendorOrderStatusBadge,
  VendorPaymentStatusBadge,
} from '../../components/vendor/VendorStatusBadge';
import SearchField from '../../components/SearchField';
import FeeBreakdown from '../../components/FeeBreakdown';
import {
  getMyVendorOrders,
  getVendorOrderById,
  isVendorOrderStatusUpdatesEnabled,
  ORDER_STATUSES,
  updateVendorOrderStatus,
} from '../../api/vendorApi';
import { extractErrorMessage } from '../../api/adapters';
import { formatCurrency } from '../../config/fees';
import { socketClient } from '../../realtime/socketClient';
import { poller } from '../../realtime/poller';
import { useToast } from '../../context/ToastContext';

const STATUS_FILTERS = ['All', ...ORDER_STATUSES];
const PAGE_LIMIT = 20;

export default function VendorOrders() {
  const toast = useToast();
  const {
    restaurant,
    setRestaurant,
    loading: restLoading,
    error: restError,
    refreshRestaurant,
  } = useVendorOwner();

  const [orders, setOrders] = useState([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: PAGE_LIMIT, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState('All');

  const [updatingKey, setUpdatingKey] = useState('');
  // Runtime kill-switch if backend responds 403 while client flag was enabled
  const [serverDisabledUpdates, setServerDisabledUpdates] = useState(false);
  const statusUpdatesEnabled = isVendorOrderStatusUpdatesEnabled() && !serverDisabledUpdates;

  const [selectedOrder, setSelectedOrder] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const loadOrders = useCallback(
    async ({ targetPage = page, force = false, silent = false } = {}) => {
      if (!restaurant) return;
      if (!silent) setLoading(true);
      setError('');
      try {
        const result = await getMyVendorOrders({
          page: targetPage,
          limit: PAGE_LIMIT,
          force,
          skipColdStartNotice: silent,
          onUpdate: (fresh) => {
            setOrders(fresh.items);
            setPagination(fresh.pagination);
          },
        });
        setOrders(result.items);
        setPagination(result.pagination);
      } catch (err) {
        if (err?.code === 'ERR_CANCELED') return;
        if (!silent) {
          setError(extractErrorMessage(err, 'Could not load restaurant orders.'));
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [restaurant, page]
  );

  useEffect(() => {
    if (restaurant) {
      loadOrders({ targetPage: page });
    } else {
      setOrders([]);
    }
  }, [restaurant, page, loadOrders]);

  const refreshTimerRef = useRef(null);
  const selectedOrderIdRef = useRef('');
  selectedOrderIdRef.current = selectedOrder?._id || '';

  // Realtime invalidation (coalesced) + single shared fallback poller
  useEffect(() => {
    if (!restaurant) return undefined;
    const refreshSilent = () => loadOrders({ targetPage: page, force: true, silent: true });
    const scheduleRefresh = () => {
      if (refreshTimerRef.current) return;
      refreshTimerRef.current = setTimeout(() => {
        refreshTimerRef.current = null;
        refreshSilent();
      }, 250);
    };

    const unsubNew = socketClient.subscribe('order:new', scheduleRefresh);
    const unsubUpdated = socketClient.subscribe('order:updated', (payload) => {
      scheduleRefresh();
      if (
        payload?.orderId &&
        selectedOrderIdRef.current &&
        String(payload.orderId) === String(selectedOrderIdRef.current)
      ) {
        getVendorOrderById(selectedOrderIdRef.current, { force: true, skipColdStartNotice: true })
          .then((fresh) => {
            if (fresh && String(fresh._id) === String(selectedOrderIdRef.current)) {
              setSelectedOrder(fresh);
            }
          })
          .catch(() => {
            // Keep existing row data if refresh fails
          });
      }
    });
    const unsubReconnect = socketClient.subscribe('reconnected', refreshSilent);
    const unregisterPoller = poller.register(`vendor-orders:${restaurant._id}`, refreshSilent);

    return () => {
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
      unsubNew();
      unsubUpdated();
      unsubReconnect();
      unregisterPoller();
    };
  }, [restaurant, page, loadOrders]);

  useEffect(() => {
    if (!selectedOrder) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setSelectedOrder(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedOrder]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((order) => {
      if (activeFilter !== 'All' && order.status !== activeFilter) {
        return false;
      }
      if (q) {
        const itemsText = order.items.map((i) => i.productName).join(' ');
        const haystack = `${order._id} ${order.user?.username || ''} ${order.address?.name || ''} ${itemsText}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [orders, activeFilter, searchQuery]);

  const handleStatusChange = async (order, nextStatus) => {
    if (!statusUpdatesEnabled || !order?._id || updatingKey) return;
    setUpdatingKey(`${order._id}:${nextStatus}`);
    try {
      const updated = await updateVendorOrderStatus(order._id, nextStatus);
      if (updated) {
        setOrders((prev) => prev.map((it) => (it._id === order._id ? updated : it)));
        if (selectedOrder?._id === order._id) setSelectedOrder(updated);
      } else {
        await loadOrders({ targetPage: page, force: true, silent: true });
      }
      toast.success(`Order marked as ${nextStatus}.`);
    } catch (err) {
      if (err?.response?.status === 403) {
        // Policy gate: switch to read-only WITHOUT logging out a valid vendor
        setServerDisabledUpdates(true);
        toast.warning(
          extractErrorMessage(
            err,
            'Vendor order status updates are currently disabled by server policy.'
          )
        );
      } else {
        toast.error(extractErrorMessage(err, `Could not update order to ${nextStatus}.`));
      }
    } finally {
      setUpdatingKey('');
    }
  };

  const handleOpenDetail = async (order) => {
    setSelectedOrder(order);
    setLoadingDetail(true);
    try {
      const fresh = await getVendorOrderById(order._id, { force: true, skipColdStartNotice: true });
      if (fresh) setSelectedOrder(fresh);
    } catch {
      // Keep already authorized row data displayed
    } finally {
      setLoadingDetail(false);
    }
  };

  if (restLoading && !restaurant) {
    return (
      <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 rounded-xl border border-stone-200 bg-white p-8 dark:border-stone-800 dark:bg-stone-900">
        <Loader2 className="h-7 w-7 animate-spin text-orange-700 dark:text-orange-400" aria-hidden="true" />
        <p className="text-sm text-stone-600 dark:text-stone-400">Loading orders...</p>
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

  if (!restaurant) {
    return (
      <VendorRestaurantForm
        restaurant={null}
        onSaved={(saved) => {
          setRestaurant(saved);
          refreshRestaurant({ silent: true });
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-[var(--font-display)] text-2xl font-bold text-stone-900 dark:text-stone-100">
            Orders
          </h1>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
            Orders for your restaurant. Customer contact details are limited to delivery info.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadOrders({ targetPage: page, force: true })}
          disabled={loading}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-stone-200 bg-white px-4 text-sm font-bold text-stone-800 transition-colors hover:bg-stone-100 disabled:opacity-60 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 dark:hover:bg-stone-800"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {/* Read-only feature flag notice */}
      {!statusUpdatesEnabled && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-stone-300 bg-stone-100 px-4 py-3 text-xs font-bold text-stone-800 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
        >
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-orange-700 dark:text-orange-400" aria-hidden="true" />
          <span>
            Order status updates are currently disabled (read-only mode). Order progression is managed by administrators until vendor updates are enabled.
          </span>
        </div>
      )}

      {/* Search + Status filters (filtered on loaded page) */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="w-full sm:max-w-xs">
            <SearchField
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onClear={() => setSearchQuery('')}
              placeholder="Search ID, customer, or dish..."
              ariaLabel="Search orders on this page"
            />
          </div>
          {pagination.totalPages > 1 && (
            <p className="text-xs text-stone-600 dark:text-stone-400">
              Filters apply to page {pagination.page} of {pagination.totalPages}.
            </p>
          )}
        </div>

        <div
          role="group"
          aria-label="Filter orders by status"
          className="no-scrollbar flex gap-2 overflow-x-auto pb-1"
        >
          {STATUS_FILTERS.map((filter) => {
            const active = activeFilter === filter;
            return (
              <button
                key={filter}
                type="button"
                aria-pressed={active}
                onClick={() => setActiveFilter(filter)}
                className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-lg border px-4 text-sm font-bold transition-colors ${
                  active
                    ? 'border-orange-700 bg-orange-700 text-white dark:border-orange-600 dark:bg-orange-600'
                    : 'border-stone-200 bg-white text-stone-700 hover:border-orange-700 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300 dark:hover:border-orange-400'
                }`}
              >
                {filter}
              </button>
            );
          })}
        </div>
      </div>

      {/* Order list */}
      {loading && orders.length === 0 ? (
        <div className="flex min-h-[30vh] flex-col items-center justify-center gap-3 rounded-xl border border-stone-200 bg-white p-8 dark:border-stone-800 dark:bg-stone-900">
          <Loader2 className="h-6 w-6 animate-spin text-orange-700 dark:text-orange-400" aria-hidden="true" />
          <p className="text-sm text-stone-600 dark:text-stone-400">Loading orders...</p>
        </div>
      ) : error ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-900 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-bold">{error}</p>
              <button
                type="button"
                onClick={() => loadOrders({ targetPage: page, force: true })}
                className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-orange-700 px-4 text-sm font-bold text-white"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-stone-200 bg-white px-6 py-12 text-center dark:border-stone-800 dark:bg-stone-900">
          <ClipboardList className="h-9 w-9 text-stone-500 dark:text-stone-400" aria-hidden="true" />
          <p className="mt-3 text-base font-bold text-stone-900 dark:text-stone-100">
            {orders.length === 0 ? 'No orders yet' : 'No matching orders on this page'}
          </p>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
            {orders.length === 0
              ? 'Customer orders placed for your restaurant will appear here.'
              : 'Try adjusting your search or status filter.'}
          </p>
        </div>
      ) : (
        <>
          <div className="space-y-4">
            {filteredOrders.map((order) => (
              <VendorOrderCard
                key={order._id}
                order={order}
                statusUpdatesEnabled={statusUpdatesEnabled}
                updatingKey={updatingKey}
                onStatusChange={handleStatusChange}
                onViewDetails={handleOpenDetail}
              />
            ))}
          </div>

          {pagination.totalPages > 1 && (
            <nav aria-label="Orders pagination" className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-4 text-sm font-bold text-stone-700 disabled:opacity-40 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                Previous
              </button>
              <span className="text-xs font-bold tabular-nums text-stone-600 dark:text-stone-400">
                Page {pagination.page} of {pagination.totalPages} ({pagination.total} orders)
              </span>
              <button
                type="button"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-4 text-sm font-bold text-stone-700 disabled:opacity-40 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
              >
                Next
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </nav>
          )}
        </>
      )}

      {/* Privacy-safe Order Detail Dialog */}
      {selectedOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Order details"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            onClick={() => setSelectedOrder(null)}
            className="fixed inset-0 bg-stone-950/60"
            aria-hidden="true"
          />
          <div className="relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-stone-200 bg-white p-5 shadow-lg sm:p-6 dark:border-stone-700 dark:bg-stone-900">
            <div className="flex items-start justify-between gap-3 border-b border-stone-200 pb-4 dark:border-stone-800">
              <div className="min-w-0">
                <h2 className="font-[var(--font-display)] text-lg font-bold text-stone-900 dark:text-stone-100">
                  Order #{selectedOrder._id.slice(-6).toUpperCase()}
                </h2>
                <p className="mt-0.5 break-all font-mono text-xs text-stone-600 dark:text-stone-400">
                  {selectedOrder._id}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                aria-label="Close order details"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {loadingDetail && (
              <p className="mt-3 flex items-center gap-2 text-xs text-stone-600 dark:text-stone-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Refreshing latest order data...
              </p>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <VendorOrderStatusBadge status={selectedOrder.status} />
              <VendorPaymentStatusBadge status={selectedOrder.paymentStatus} />
              <span className="rounded-md border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-bold text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300">
                {selectedOrder.paymentMethod}
              </span>
            </div>

            <div className="mt-5">
              <h3 className="text-xs font-bold text-stone-600 dark:text-stone-400">Customer</h3>
              <p className="mt-1 text-sm font-bold text-stone-900 dark:text-stone-100">
                {selectedOrder.user?.username || selectedOrder.address?.name || 'Customer'}
              </p>
            </div>

            <div className="mt-4">
              <h3 className="flex items-center gap-1.5 text-xs font-bold text-stone-600 dark:text-stone-400">
                <MapPin className="h-3.5 w-3.5 text-orange-700 dark:text-orange-400" aria-hidden="true" />
                Delivery address
              </h3>
              <p className="mt-1 text-sm text-stone-800 dark:text-stone-200">
                {[selectedOrder.address?.name, selectedOrder.address?.phone].filter(Boolean).join(' · ')}
              </p>
              <p className="text-sm text-stone-600 dark:text-stone-400">
                {[selectedOrder.address?.line1, selectedOrder.address?.city, selectedOrder.address?.pincode]
                  .filter(Boolean)
                  .join(', ') || '—'}
              </p>
            </div>

            <div className="mt-5 border-t border-stone-200 pt-4 dark:border-stone-800">
              <h3 className="mb-2 text-xs font-bold text-stone-600 dark:text-stone-400">Items</h3>
              <ul className="space-y-2 text-sm text-stone-800 dark:text-stone-200">
                {selectedOrder.items.map((item, idx) => (
                  <li key={`${item.productId}-${idx}`} className="flex items-center justify-between gap-2">
                    <span>
                      <span className="font-bold tabular-nums">{item.quantity}&times;</span> {item.productName}
                    </span>
                    <span className="tabular-nums">
                      {formatCurrency(item.price * item.quantity)}
                    </span>
                  </li>
                ))}
              </ul>

              <FeeBreakdown
                subtotal={selectedOrder.subtotal}
                deliveryFee={selectedOrder.deliveryFee}
                gstAmount={selectedOrder.gst}
                total={selectedOrder.totalAmount}
                totalLabel="Order Total"
                hideZeroSubtotal
                hideZeroGst
                className="mt-4 border-t border-stone-200 pt-4 dark:border-stone-800"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
