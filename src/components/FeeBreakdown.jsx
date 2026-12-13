import React from 'react';
import { formatCurrency } from '../config/fees';

export default function FeeBreakdown({
  subtotal = 0,
  deliveryFee = 0,
  isFreeDelivery,
  gstAmount = 0,
  gstRate,
  total = 0,
  subtotalLabel = 'Subtotal',
  totalLabel = 'Estimated Total',
  hideZeroSubtotal = false,
  hideZeroGst = false,
  className = '',
}) {
  const freeDelivery = isFreeDelivery ?? deliveryFee === 0;
  const gstLabel = gstRate ? `GST (${Math.round(gstRate * 100)}%)` : 'GST';

  return (
    <dl className={`space-y-2 text-sm ${className}`}>
      {(!hideZeroSubtotal || subtotal > 0) && (
        <div className="flex items-center justify-between text-stone-600 dark:text-stone-400">
          <dt>{subtotalLabel}</dt>
          <dd className="tabular-nums text-stone-900 dark:text-stone-100">
            {formatCurrency(subtotal)}
          </dd>
        </div>
      )}
      <div className="flex items-center justify-between text-stone-600 dark:text-stone-400">
        <dt>Delivery fee</dt>
        <dd className="tabular-nums text-stone-900 dark:text-stone-100">
          {freeDelivery ? (
            <span className="font-bold text-emerald-700 dark:text-emerald-400">FREE</span>
          ) : (
            formatCurrency(deliveryFee)
          )}
        </dd>
      </div>
      {(!hideZeroGst || gstAmount > 0) && (
        <div className="flex items-center justify-between text-stone-600 dark:text-stone-400">
          <dt>{gstLabel}</dt>
          <dd className="tabular-nums text-stone-900 dark:text-stone-100">
            {formatCurrency(gstAmount)}
          </dd>
        </div>
      )}
      <div className="flex items-center justify-between border-t border-stone-200 pt-2.5 text-base font-bold text-stone-900 dark:border-stone-800 dark:text-stone-100">
        <dt>{totalLabel}</dt>
        <dd className="tabular-nums">{formatCurrency(total)}</dd>
      </div>
    </dl>
  );
}
