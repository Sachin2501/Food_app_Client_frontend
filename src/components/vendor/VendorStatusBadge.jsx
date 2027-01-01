import React from 'react';
import {
  CheckCircle2,
  Clock,
  XCircle,
  ChefHat,
  PackageCheck,
  Bike,
  AlertCircle,
  RotateCcw,
} from 'lucide-react';

const APPROVAL_STYLES = {
  approved: {
    label: 'Approved',
    classes:
      'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300',
    Icon: CheckCircle2,
  },
  pending: {
    label: 'Pending approval',
    classes:
      'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300',
    Icon: Clock,
  },
  rejected: {
    label: 'Rejected',
    classes:
      'border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300',
    Icon: XCircle,
  },
};

const ORDER_STYLES = {
  Processing: {
    classes:
      'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300',
    Icon: Clock,
  },
  Preparing: {
    classes:
      'border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-900/60 dark:bg-orange-950/50 dark:text-orange-300',
    Icon: ChefHat,
  },
  Ready: {
    classes:
      'border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-900/60 dark:bg-teal-950/50 dark:text-teal-300',
    Icon: PackageCheck,
  },
  'Out for Delivery': {
    classes:
      'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-900/60 dark:bg-sky-950/50 dark:text-sky-300',
    Icon: Bike,
  },
  Delivered: {
    classes:
      'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300',
    Icon: CheckCircle2,
  },
  Cancelled: {
    classes:
      'border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300',
    Icon: XCircle,
  },
};

const NEUTRAL_ORDER_STYLE = {
  classes:
    'border-stone-300 bg-stone-100 text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300',
  Icon: AlertCircle,
};

const PAYMENT_STYLES = {
  Paid: {
    label: 'Paid',
    classes:
      'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300',
    Icon: CheckCircle2,
  },
  Pending: {
    label: 'Pending',
    classes:
      'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300',
    Icon: Clock,
  },
  Failed: {
    label: 'Failed',
    classes:
      'border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300',
    Icon: XCircle,
  },
  Refunded: {
    label: 'Refunded',
    classes:
      'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-900/60 dark:bg-sky-950/50 dark:text-sky-300',
    Icon: RotateCcw,
  },
};

export function VendorApprovalBadge({ status = 'pending' }) {
  const key = String(status || 'pending').toLowerCase();
  const cfg = APPROVAL_STYLES[key] || APPROVAL_STYLES.pending;
  const Icon = cfg.Icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold ${cfg.classes}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {cfg.label}
    </span>
  );
}

export function VendorOrderStatusBadge({ status }) {
  const label = status ? String(status) : 'Unknown';
  const cfg = ORDER_STYLES[label] || NEUTRAL_ORDER_STYLE;
  const Icon = cfg.Icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold ${cfg.classes}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {label}
    </span>
  );
}

const INTERNAL_PAYMENT_EXCEPTION_CODES = new Set([
  'CAPTURED_ON_CANCELLED',
  'CAPTURED_AFTER_COD_SWITCH',
]);

export function VendorPaymentStatusBadge({ status }) {
  const key = status ? String(status).trim() : 'Unknown';
  const isInternalException = INTERNAL_PAYMENT_EXCEPTION_CODES.has(key);
  const cfg = isInternalException
    ? {
        label: 'Payment under review',
        classes: NEUTRAL_ORDER_STYLE.classes,
        Icon: AlertCircle,
      }
    : PAYMENT_STYLES[key] || {
        label: key || 'Unknown',
        classes: NEUTRAL_ORDER_STYLE.classes,
        Icon: AlertCircle,
      };
  const Icon = cfg.Icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold ${cfg.classes}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {cfg.label}
    </span>
  );
}

export default function VendorStatusBadge({ type = 'order', status }) {
  if (type === 'approval') return <VendorApprovalBadge status={status} />;
  if (type === 'payment') return <VendorPaymentStatusBadge status={status} />;
  return <VendorOrderStatusBadge status={status} />;
}
