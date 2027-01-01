import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Loader2,
  Lock,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { useVendorOwner } from '../../components/vendor/VendorOwnerContext';
import VendorRestaurantForm from '../../components/vendor/VendorRestaurantForm';
import { VendorPaymentStatusBadge } from '../../components/vendor/VendorStatusBadge';
import {
  getMyVendorPayments,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
} from '../../api/vendorApi';
import { extractErrorMessage } from '../../api/adapters';
import { formatCurrency } from '../../config/fees';
import { socketClient } from '../../realtime/socketClient';
import { poller } from '../../realtime/poller';

const STATUS_FILTER_OPTIONS = ['All', ...PAYMENT_STATUSES];
const METHOD_FILTER_OPTIONS = ['All', ...PAYMENT_METHODS];
const PAGE_LIMIT = 20;

const INPUT_BASE =
  'min-h-[44px] w-full rounded-lg border border-stone-300 bg-stone-50 px-3 py-2 text-sm text-stone-900 focus:border-orange-700 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-100 dark:focus:border-orange-400';

function formatPaidAt(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/**
 * Strictly read-only Payments page aligned to GET /api/vendor/payments (v1.3).
 * Displays only authorized fields: orderId, customerName, method, status, amount, paidAt.
 * Never exposes Razorpay secrets/IDs, customer emails, refunds, or mark-paid mutations.
 */
export default function VendorPayments() {
  const {
    restaurant,
    setRestaurant,
    loading: restLoading,
    error: restError,
    refreshRestaurant,
  } = useVendorOwner();

  const [rows, setRows] = useState([]);
  const [totals, setTotals] = useState({ collected: 0, pendingCod: 0, refunded: 0 });
  const [pagination, setPagination] = useState({ page: 1, limit: PAGE_LIMIT, total: 0, totalPages: 1 });
  const [statusFilter, setStatusFilter] = useState('All');
  const [methodFilter, setMethodFilter] = useState('All');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loadPayments = useCallback(
    async ({ force = false, silent = false } = {}) => {
      if (!restaurant) return;
      if (!silent) setLoading(true);
      setError('');

      try {
        const result = await getMyVendorPayments({
          method: methodFilter === 'All' ? '' : methodFilter,
          status: statusFilter === 'All' ? '' : statusFilter,
          from: fromDate,
          to: toDate,
          page,
          limit: PAGE_LIMIT,
          force,
          skipColdStartNotice: silent,
          onUpdate: (fresh) => {
            setRows(fresh.items);
            setTotals(fresh.totals);
            setPagination(fresh.pagination);
          },
        });
        setRows(result.items);
        setTotals(result.totals);
        setPagination(result.pagination);
      } catch (err) {
        if (err?.code === 'ERR_CANCELED') return;
        if (!silent) {
          setError(extractErrorMessage(err, 'Could not load payment records.'));
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [restaurant, methodFilter, statusFilter, fromDate, toDate, page]
  );

  useEffect(() => {
    if (restaurant) {
      loadPayments();
    }
  }, [restaurant, loadPayments]);

  const refreshTimerRef = useRef(null);

  useEffect(() => {
    if (!restaurant) return undefined;
    const refreshSilent = () => loadPayments({ force: true, silent: true });
    const scheduleRefresh = () => {
      if (refreshTimerRef.current) return;
      refreshTimerRef.current = setTimeout(() => {
        refreshTimerRef.current = null;
        refreshSilent();
      }, 250);
    };

    const unsubOrder = socketClient.subscribe('order:updated', scheduleRefresh);
    const unsubStats = socketClient.subscribe('stats:changed', scheduleRefresh);
    const unsubReconnect = socketClient.subscribe('reconnected', refreshSilent);
    const unregisterPoller = poller.register(`vendor-payments:${restaurant._id}`, refreshSilent);

    return () => {
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
      unsubOrder();
      unsubStats();
      unsubReconnect();
      unregisterPoller();
    };
  }, [restaurant, loadPayments]);

  if (restLoading && !restaurant) {
    return (
      <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 rounded-xl border border-stone-200 bg-white p-8 dark:border-stone-800 dark:bg-stone-900">
        <Loader2 className="h-7 w-7 animate-spin text-orange-700 dark:text-orange-400" aria-hidden="true" />
        <p className="text-sm text-stone-600 dark:text-stone-400">Loading payments...</p>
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

  const handleStatusChange = (next) => {
    setStatusFilter(next);
    setPage(1);
  };

  const handleMethodChange = (e) => {
    setMethodFilter(e.target.value);
    setPage(1);
  };

  const handleResetFilters = () => {
    setStatusFilter('All');
    setMethodFilter('All');
    setFromDate('');
    setToDate('');
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-[var(--font-display)] text-2xl font-bold text-stone-900 dark:text-stone-100">
            Payments
          </h1>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-stone-600 dark:text-stone-400">
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Read-only payment overview. Payment verification and refunds are managed by admins.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadPayments({ force: true })}
          disabled={loading}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-stone-200 bg-white px-4 text-sm font-bold text-stone-800 transition-colors hover:bg-stone-100 disabled:opacity-60 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 dark:hover:bg-stone-800"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {/* Totals */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-stone-200 bg-white p-4 sm:p-5 dark:border-stone-800 dark:bg-stone-900">
          <p className="text-xs font-bold text-stone-600 dark:text-stone-400">Collected</p>
          <p className="mt-2 font-[var(--font-display)] text-2xl font-bold tabular-nums text-emerald-700 sm:text-3xl dark:text-emerald-400">
            {formatCurrency(totals.collected)}
          </p>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-4 sm:p-5 dark:border-stone-800 dark:bg-stone-900">
          <p className="text-xs font-bold text-stone-600 dark:text-stone-400">Pending COD</p>
          <p className="mt-2 font-[var(--font-display)] text-2xl font-bold tabular-nums text-amber-700 sm:text-3xl dark:text-amber-400">
            {formatCurrency(totals.pendingCod)}
          </p>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-4 sm:p-5 dark:border-stone-800 dark:bg-stone-900">
          <p className="text-xs font-bold text-stone-600 dark:text-stone-400">Refunded</p>
          <p className="mt-2 font-[var(--font-display)] text-2xl font-bold tabular-nums text-sky-700 sm:text-3xl dark:text-sky-400">
            {formatCurrency(totals.refunded)}
          </p>
        </div>
      </div>

      {/* Filters */}
      <section className="space-y-4 rounded-xl border border-stone-200 bg-white p-4 sm:p-5 dark:border-stone-800 dark:bg-stone-900">
        <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter payments by status">
          {STATUS_FILTER_OPTIONS.map((option) => {
            const active = statusFilter === option;
            return (
              <button
                key={option}
                type="button"
                aria-pressed={active}
                onClick={() => handleStatusChange(option)}
                className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-lg border px-4 text-sm font-bold transition-colors ${
                  active
                    ? 'border-orange-700 bg-orange-700 text-white dark:border-orange-600 dark:bg-orange-600'
                    : 'border-stone-200 bg-white text-stone-700 hover:border-orange-700 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-300 dark:hover:border-orange-400'
                }`}
              >
                {option}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="payment-method-filter" className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
              Payment method
            </label>
            <select
              id="payment-method-filter"
              value={methodFilter}
              onChange={handleMethodChange}
              className={INPUT_BASE}
            >
              {METHOD_FILTER_OPTIONS.map((method) => (
                <option key={method} value={method}>
                  {method}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="payment-from-date" className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
              From date
            </label>
            <input
              id="payment-from-date"
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPage(1);
              }}
              className={INPUT_BASE}
            />
          </div>

          <div>
            <label htmlFor="payment-to-date" className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
              To date
            </label>
            <input
              id="payment-to-date"
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(1);
              }}
              className={INPUT_BASE}
            />
          </div>

          <div className="flex items-end">
            <button
              type="button"
              onClick={handleResetFilters}
              className="min-h-[44px] w-full rounded-lg border border-stone-200 bg-stone-50 px-4 text-sm font-bold text-stone-800 transition-colors hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100 dark:hover:bg-stone-700"
            >
              Clear filters
            </button>
          </div>
        </div>
      </section>

      {/* Results */}
      {loading ? (
        <div className="flex min-h-[28vh] flex-col items-center justify-center gap-3 rounded-xl border border-stone-200 bg-white p-8 dark:border-stone-800 dark:bg-stone-900">
          <Loader2 className="h-6 w-6 animate-spin text-orange-700 dark:text-orange-400" aria-hidden="true" />
          <p className="text-sm text-stone-600 dark:text-stone-400">Loading payment records...</p>
        </div>
      ) : error ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-6 text-red-900 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold">{error}</p>
              <button
                type="button"
                onClick={() => loadPayments({ force: true })}
                className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-orange-700 px-4 text-sm font-bold text-white transition-colors hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-stone-200 bg-white px-6 py-12 text-center dark:border-stone-800 dark:bg-stone-900">
          <CreditCard className="h-9 w-9 text-stone-500 dark:text-stone-400" aria-hidden="true" />
          <p className="mt-3 text-base font-bold text-stone-900 dark:text-stone-100">
            No payment records found
          </p>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
            Adjust the filters above or wait for new customer orders.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900">
          {/* Desktop table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-stone-200 bg-stone-50 text-xs font-bold text-stone-600 dark:border-stone-800 dark:bg-stone-950 dark:text-stone-400">
                <tr>
                  <th className="px-4 py-3">Order ID</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Paid at</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200 dark:divide-stone-800">
                {rows.map((row) => (
                  <tr key={row.orderId} className="hover:bg-stone-50 dark:hover:bg-stone-800/40">
                    <td className="px-4 py-3 font-mono text-xs font-bold text-stone-800 dark:text-stone-200">
                      #{row.orderId ? row.orderId.slice(-6).toUpperCase() : 'ORDER'}
                    </td>
                    <td className="px-4 py-3 font-bold text-stone-900 dark:text-stone-100">
                      {row.customerName}
                    </td>
                    <td className="px-4 py-3 text-stone-700 dark:text-stone-300">
                      {row.method}
                    </td>
                    <td className="px-4 py-3">
                      <VendorPaymentStatusBadge status={row.status} />
                    </td>
                    <td className="px-4 py-3 text-right font-bold tabular-nums text-stone-900 dark:text-stone-100">
                      {formatCurrency(row.amount)}
                    </td>
                    <td className="px-4 py-3 text-xs text-stone-600 dark:text-stone-400">
                      {formatPaidAt(row.paidAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <ul className="divide-y divide-stone-200 md:hidden dark:divide-stone-800">
            {rows.map((row) => (
              <li key={row.orderId} className="space-y-2 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-stone-800 dark:text-stone-200">
                    #{row.orderId ? row.orderId.slice(-6).toUpperCase() : 'ORDER'}
                  </span>
                  <span className="text-sm font-bold tabular-nums text-stone-900 dark:text-stone-100">
                    {formatCurrency(row.amount)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-bold text-stone-800 dark:text-stone-200">
                    {row.customerName}
                  </span>
                  <VendorPaymentStatusBadge status={row.status} />
                </div>
                <p className="text-xs text-stone-600 dark:text-stone-400">
                  {row.method} · Paid: {formatPaidAt(row.paidAt)}
                </p>
              </li>
            ))}
          </ul>

          {/* Pagination */}
          {pagination.totalPages > 1 && (
            <nav
              aria-label="Payments pagination"
              className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 px-4 py-3 dark:border-stone-800"
            >
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-4 text-sm font-bold text-stone-700 hover:bg-stone-100 disabled:opacity-40 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                Previous
              </button>
              <span className="text-xs font-bold tabular-nums text-stone-600 dark:text-stone-400">
                Page {pagination.page} of {pagination.totalPages} ({pagination.total} records)
              </span>
              <button
                type="button"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-4 text-sm font-bold text-stone-700 hover:bg-stone-100 disabled:opacity-40 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
              >
                Next
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </nav>
          )}
        </div>
      )}
    </div>
  );
}
