import React from 'react';
import { CheckCircle2, ChefHat, Eye, Loader2, MapPin, Lock } from 'lucide-react';
import { getAllowedVendorTransitions } from '../../api/vendorApi';
import { formatCurrency } from '../../config/fees';
import { VendorOrderStatusBadge, VendorPaymentStatusBadge } from './VendorStatusBadge';

function formatOrderTime(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/**
 * Privacy-safe VendorOrder card (API Contract v1.3 §3.1):
 * Displays ONLY authorized fields (never user.email, razorpayOrderId,
 * razorpayPaymentId, or refundReason).
 */
export default function VendorOrderCard({
  order,
  statusUpdatesEnabled = false,
  updatingKey = '',
  onStatusChange,
  onViewDetails,
}) {
  const shortId = order._id ? `#${order._id.slice(-6).toUpperCase()}` : '#ORDER';
  const allowedNext = statusUpdatesEnabled ? getAllowedVendorTransitions(order.status) : [];
  const busy = Boolean(updatingKey);
  const customerDisplay = order.user?.username || order.address?.name || 'Customer';

  return (
    <article className="rounded-xl border border-stone-200 bg-white p-4 sm:p-5 dark:border-stone-800 dark:bg-stone-900">
      <div className="flex flex-col justify-between gap-3 border-b border-stone-200 pb-4 sm:flex-row sm:items-start dark:border-stone-800">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-bold tabular-nums text-stone-900 dark:text-stone-100">
              Order {shortId}
            </h3>
            <VendorOrderStatusBadge status={order.status} />
            <VendorPaymentStatusBadge status={order.paymentStatus} />
          </div>
          <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
            {formatOrderTime(order.createdAt)} · {customerDisplay} · {order.paymentMethod}
          </p>
        </div>

        <p className="text-lg font-bold tabular-nums text-stone-900 dark:text-stone-100">
          {formatCurrency(order.totalAmount)}
        </p>
      </div>

      {/* Ordered items */}
      <ul className="mt-4 space-y-1.5 text-sm text-stone-700 dark:text-stone-300">
        {order.items.map((item, idx) => (
          <li key={`${item.productId}-${idx}`} className="flex items-center justify-between gap-3">
            <span className="min-w-0 truncate">
              <span className="font-bold tabular-nums">{item.quantity}&times;</span> {item.productName}
            </span>
            <span className="shrink-0 tabular-nums text-stone-600 dark:text-stone-400">
              {formatCurrency(item.price * item.quantity)}
            </span>
          </li>
        ))}
      </ul>

      {/* Fulfilment address */}
      {(order.address?.name || order.address?.line1 || order.address?.city) && (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2.5 text-xs text-stone-700 dark:border-stone-800 dark:bg-stone-950 dark:text-stone-300">
          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-orange-700 dark:text-orange-400" aria-hidden="true" />
          <span className="min-w-0 break-words">
            {[order.address.name, order.address.phone].filter(Boolean).join(' · ')}
            {(order.address.name || order.address.phone) && order.address.line1 ? ' — ' : ''}
            {[order.address.line1, order.address.city, order.address.pincode].filter(Boolean).join(', ')}
          </span>
        </div>
      )}

      {/* Actions */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          {allowedNext.includes('Preparing') && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onStatusChange?.(order, 'Preparing')}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-orange-700 bg-white px-4 text-sm font-bold text-orange-700 active:scale-95 hover:bg-orange-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-orange-400 dark:bg-stone-900 dark:text-orange-400 dark:hover:bg-stone-800 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
            >
              {updatingKey === `${order._id}:Preparing` ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <ChefHat className="h-4 w-4" aria-hidden="true" />
              )}
              Mark Preparing
            </button>
          )}

          {allowedNext.includes('Ready') && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onStatusChange?.(order, 'Ready')}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-orange-700 px-4 text-sm font-bold text-white active:scale-95 hover:bg-orange-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-orange-600 dark:hover:bg-orange-500 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
            >
              {updatingKey === `${order._id}:Ready` ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              )}
              Mark Ready
            </button>
          )}

          {!statusUpdatesEnabled && (
            <span className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-bold text-stone-600 dark:text-stone-400">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Read-only status
            </span>
          )}
        </div>

        {onViewDetails && (
          <button
            type="button"
            onClick={() => onViewDetails(order)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3.5 text-xs font-bold text-stone-800 active:scale-95 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100 dark:hover:bg-stone-700 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
          >
            <Eye className="h-4 w-4" aria-hidden="true" />
            Details
          </button>
        )}
      </div>
    </article>
  );
}
