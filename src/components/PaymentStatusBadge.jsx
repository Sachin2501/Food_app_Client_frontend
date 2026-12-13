import React from 'react';
import { CheckCircle2, Clock, XCircle, Bike, RotateCcw } from 'lucide-react';

const PAYMENT_STYLES = {
  Paid: {
    classes: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300',
    Icon: CheckCircle2,
    label: 'Paid',
  },
  Pending: {
    classes: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300',
    Icon: Clock,
    label: 'Payment Pending',
  },
  Failed: {
    classes: 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300',
    Icon: XCircle,
    label: 'Payment Failed',
  },
  Cancelled: {
    classes: 'border-stone-200 bg-stone-100 text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300',
    Icon: XCircle,
    label: 'Cancelled',
  },
  'Refund Initiated': {
    classes: 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300',
    Icon: RotateCcw,
    label: 'Refund Initiated',
  },
};

const ORDER_STATUS_STYLES = {
  Processing: {
    classes: 'border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-900/60 dark:bg-orange-950/40 dark:text-orange-300',
    Icon: Clock,
  },
  'Out for Delivery': {
    classes: 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300',
    Icon: Bike,
  },
  Delivered: {
    classes: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300',
    Icon: CheckCircle2,
  },
  Cancelled: {
    classes: 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300',
    Icon: XCircle,
  },
};

export function PaymentStatusBadge({ status = 'Pending', paymentMethod = 'COD' }) {
  const effectiveLabel =
    status === 'Pending' && paymentMethod === 'COD' ? 'Pay on Delivery' : undefined;
  const config = PAYMENT_STYLES[status] || PAYMENT_STYLES.Pending;
  const Icon = config.Icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold ${config.classes}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {effectiveLabel || config.label}
    </span>
  );
}

export function OrderStatusBadge({ status = 'Processing' }) {
  const config = ORDER_STATUS_STYLES[status] || ORDER_STATUS_STYLES.Processing;
  const Icon = config.Icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold ${config.classes}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {status}
    </span>
  );
}
