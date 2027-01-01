import React from 'react';
import { formatCurrency } from '../../config/fees';

function formatShortDate(isoDate) {
  if (!isoDate) return '';
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return String(isoDate).slice(5);
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

export default function VendorStats({ stats, itemCounts, days = 7, onDaysChange, loadingDays = false }) {
  const safeStats = stats || {
    totalOrders: 0,
    activeOrders: 0,
    totalRevenue: 0,
    pendingCodAmount: 0,
    refundedAmount: 0,
    paymentMethodSplit: { COD: 0, RAZORPAY: 0 },
    ordersByDay: [],
    topItems: [],
  };

  const maxOrders = Math.max(1, ...safeStats.ordersByDay.map((d) => d.orders || 0));

  return (
    <div className="space-y-6">
      {/* KPI cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-stone-200 bg-white p-4 sm:p-5 dark:border-stone-800 dark:bg-stone-900">
          <p className="text-xs font-bold text-stone-600 dark:text-stone-400">Total orders</p>
          <p className="mt-2 font-[var(--font-display)] text-3xl font-bold tabular-nums text-stone-900 dark:text-stone-100">
            {safeStats.totalOrders}
          </p>
          <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
            Active now: <span className="font-bold tabular-nums text-orange-700 dark:text-orange-400">{safeStats.activeOrders}</span>
          </p>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-4 sm:p-5 dark:border-stone-800 dark:bg-stone-900">
          <p className="text-xs font-bold text-stone-600 dark:text-stone-400">Paid revenue</p>
          <p className="mt-2 font-[var(--font-display)] text-3xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatCurrency(safeStats.totalRevenue)}
          </p>
          <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
            COD {safeStats.paymentMethodSplit.COD} · Online {safeStats.paymentMethodSplit.RAZORPAY}
          </p>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-4 sm:p-5 dark:border-stone-800 dark:bg-stone-900">
          <p className="text-xs font-bold text-stone-600 dark:text-stone-400">Pending COD</p>
          <p className="mt-2 font-[var(--font-display)] text-3xl font-bold tabular-nums text-amber-700 dark:text-amber-400">
            {formatCurrency(safeStats.pendingCodAmount)}
          </p>
          <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
            Refunded: <span className="font-bold tabular-nums">{formatCurrency(safeStats.refundedAmount)}</span>
          </p>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-4 sm:p-5 dark:border-stone-800 dark:bg-stone-900">
          <p className="text-xs font-bold text-stone-600 dark:text-stone-400">Food items</p>
          <p className="mt-2 font-[var(--font-display)] text-3xl font-bold tabular-nums text-stone-900 dark:text-stone-100">
            {itemCounts?.total ?? '—'}
          </p>
          <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
            {itemCounts
              ? `${itemCounts.available} available · ${itemCounts.unavailable} unavailable`
              : 'From menu catalog'}
          </p>
        </div>
      </div>

      {/* Orders by day + Top items */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section
          aria-labelledby="vendor-orders-trend-heading"
          className="rounded-xl border border-stone-200 bg-white p-4 sm:p-5 lg:col-span-7 dark:border-stone-800 dark:bg-stone-900"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3
              id="vendor-orders-trend-heading"
              className="text-sm font-bold text-stone-900 dark:text-stone-100"
            >
              Orders trend (UTC)
            </h3>
            {onDaysChange && (
              <div className="inline-flex rounded-lg border border-stone-200 p-0.5 dark:border-stone-700" role="group" aria-label="Stats time range">
                {[7, 30].map((option) => {
                  const active = days === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      disabled={loadingDays}
                      aria-pressed={active}
                      onClick={() => onDaysChange(option)}
                      className={`min-h-[44px] rounded-md px-3 text-xs font-bold transition-colors ${
                        active
                          ? 'bg-orange-700 text-white dark:bg-orange-600'
                          : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
                      }`}
                    >
                      {option}d
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {safeStats.ordersByDay.length === 0 ? (
            <p className="mt-6 text-sm text-stone-600 dark:text-stone-400">
              No order activity recorded for this period yet.
            </p>
          ) : (
            <div className="mt-5 flex h-40 items-end gap-1.5 overflow-x-auto pb-1">
              {safeStats.ordersByDay.map((entry) => {
                const heightPct = entry.orders > 0 ? Math.max(8, Math.round((entry.orders / maxOrders) * 100)) : 2;
                return (
                  <div
                    key={entry.date}
                    className="flex min-w-[20px] flex-1 flex-col items-center justify-end gap-1"
                    title={`${formatShortDate(entry.date)}: ${entry.orders} orders (${formatCurrency(entry.revenue)})`}
                  >
                    <span className="text-[11px] font-bold tabular-nums text-stone-600 dark:text-stone-400">
                      {entry.orders > 0 ? entry.orders : ''}
                    </span>
                    <div
                      className={`w-full max-w-[32px] rounded-t-md motion-safe:transition-all motion-reduce:transition-none ${
                        entry.orders > 0
                          ? 'bg-orange-700 dark:bg-orange-500'
                          : 'bg-stone-200 dark:bg-stone-800'
                      }`}
                      style={{ height: `${heightPct}%` }}
                    />
                    {safeStats.ordersByDay.length <= 10 && (
                      <span className="text-[11px] text-stone-600 dark:text-stone-400">
                        {formatShortDate(entry.date)}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section
          aria-labelledby="vendor-top-items-heading"
          className="rounded-xl border border-stone-200 bg-white p-4 sm:p-5 lg:col-span-5 dark:border-stone-800 dark:bg-stone-900"
        >
          <h3
            id="vendor-top-items-heading"
            className="text-sm font-bold text-stone-900 dark:text-stone-100"
          >
            Top selling items
          </h3>
          {safeStats.topItems.length === 0 ? (
            <p className="mt-4 text-sm text-stone-600 dark:text-stone-400">
              Top items will appear once orders are placed.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-stone-200 dark:divide-stone-800">
              {safeStats.topItems.slice(0, 5).map((item, idx) => (
                <li key={item.productId || idx} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span className="min-w-0 truncate font-bold text-stone-800 dark:text-stone-200">
                    {idx + 1}. {item.productName}
                  </span>
                  <span className="shrink-0 text-xs font-bold tabular-nums text-orange-700 dark:text-orange-400">
                    {item.quantitySold} sold
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
