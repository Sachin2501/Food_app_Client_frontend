import React from 'react';
import {
  CheckCircle2,
  Clock,
  XCircle,
  Bike,
  RotateCcw,
  ChefHat,
  PackageCheck,
  AlertCircle,
} from 'lucide-react';

const NEUTRAL_STYLE = {
  classes:
    'border-stone-300 bg-stone-100 text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300',
  Icon: AlertCircle,
};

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
  Refunded: {
    classes: 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300',
    Icon: RotateCcw,
    label: 'Refunded',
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
  'Refund Pending': {
    classes: 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300',
    Icon: RotateCcw,
    label: 'Refund Pending',
  },
};

const ORDER_STATUS_STYLES = {
  Processing: {
    classes: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300',
    Icon: Clock,
  },
  Preparing: {
    classes: 'border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-900/60 dark:bg-orange-950/40 dark:text-orange-300',
    Icon: ChefHat,
  },
  Ready: {
    classes: 'border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-900/60 dark:bg-teal-950/40 dark:text-teal-300',
    Icon: PackageCheck,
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

const INTERNAL_PAYMENT_EXCEPTION_CODES = new Set([
  'CAPTURED_ON_CANCELLED',
  'CAPTURED_AFTER_COD_SWITCH',
]);

export function formatCustomerPaymentStatus(status = 'Pending', paymentMethod = 'COD') {
  const raw = status ? String(status).trim() : '';
  if (!raw) return 'Unknown';
  if (INTERNAL_PAYMENT_EXCEPTION_CODES.has(raw)) {
    return 'Payment under review';
  }
  if (raw === 'Pending' && paymentMethod === 'COD') {
    return 'Pay on Delivery';
  }
  return PAYMENT_STYLES[raw]?.label || raw;
}

export function PaymentStatusBadge({ status = 'Pending', paymentMethod = 'COD' }) {
  const raw = status ? String(status).trim() : '';
  const isInternalException = INTERNAL_PAYMENT_EXCEPTION_CODES.has(raw);
  const label = formatCustomerPaymentStatus(status, paymentMethod);
  const config = isInternalException
    ? NEUTRAL_STYLE
    : PAYMENT_STYLES[raw] || NEUTRAL_STYLE;
  const Icon = config.Icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold ${config.classes}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {label}
    </span>
  );
}

export function OrderStatusBadge({ status = 'Processing' }) {
  const config = ORDER_STATUS_STYLES[status] || NEUTRAL_STYLE;
  const Icon = config.Icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold ${config.classes}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {status ? String(status) : 'Unknown'}
    </span>
  );
}
