import React from 'react';
import { ChefHat, PackageCheck, Bike, CheckCircle2, XCircle, Clock, AlertCircle } from 'lucide-react';

const STEPS = [
  {
    key: 'Processing',
    label: 'Received',
    description: 'Order sent to kitchen',
    Icon: Clock,
  },
  {
    key: 'Preparing',
    label: 'Preparing',
    description: 'Kitchen is preparing your meal',
    Icon: ChefHat,
  },
  {
    key: 'Ready',
    label: 'Ready',
    description: 'Packed and ready for pickup',
    Icon: PackageCheck,
  },
  {
    key: 'Out for Delivery',
    label: 'Out for Delivery',
    description: 'Rider is heading to your address',
    Icon: Bike,
  },
  {
    key: 'Delivered',
    label: 'Delivered',
    description: 'Order delivered to your doorstep',
    Icon: CheckCircle2,
  },
];

const STEP_INDEX_MAP = {
  Processing: 0,
  Preparing: 1,
  Ready: 2,
  'Out for Delivery': 3,
  Delivered: 4,
};

function getStepIndex(status) {
  return Object.prototype.hasOwnProperty.call(STEP_INDEX_MAP, status)
    ? STEP_INDEX_MAP[status]
    : -1;
}

export default function OrderTrackingBar({ status = 'Processing' }) {
  if (status === 'Cancelled') {
    return (
      <div
        role="status"
        className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
      >
        <XCircle className="h-6 w-6 shrink-0 text-red-700 dark:text-red-400" aria-hidden="true" />
        <div>
          <p className="text-sm font-bold">Order Cancelled</p>
          <p className="text-xs opacity-90">
            This order was cancelled. If you paid online, any refund will reflect within 5–7 business days.
          </p>
        </div>
      </div>
    );
  }

  const activeIdx = getStepIndex(status);

  // Neutral fallback for unknown future statuses (v1.3 §1.6)
  if (activeIdx === -1) {
    return (
      <div
        role="status"
        className="flex items-center gap-3 rounded-xl border border-stone-300 bg-stone-100 p-4 text-stone-800 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
      >
        <AlertCircle className="h-6 w-6 shrink-0 text-stone-600 dark:text-stone-400" aria-hidden="true" />
        <div>
          <p className="text-sm font-bold">{status ? String(status) : 'Status update pending'}</p>
          <p className="text-xs opacity-90">
            We are checking the latest update for this order.
          </p>
        </div>
      </div>
    );
  }

  const progressPercent = (activeIdx / (STEPS.length - 1)) * 100;

  return (
    <div aria-label={`Order tracking status: ${status}`} className="py-2">
      {/* Progress Line */}
      <div className="relative mx-auto mb-6 mt-2 px-2 sm:px-6">
        <div
          aria-hidden="true"
          className="absolute left-[10%] right-[10%] top-[15px] h-1.5 rounded-lg bg-stone-200 dark:bg-stone-800"
        >
          <div
            className="h-full rounded-lg bg-orange-700 ease-out motion-safe:transition-all motion-safe:duration-500 motion-reduce:transition-none dark:bg-orange-400"
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        <div className="relative flex items-start justify-between gap-1">
          {STEPS.map((step, idx) => {
            const isCompleted = idx <= activeIdx;
            const isCurrent = idx === activeIdx;
            const StepIcon = step.Icon;

            return (
              <div key={step.key} className="flex min-w-0 flex-1 flex-col items-center text-center">
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-lg border-2 motion-safe:transition-colors motion-reduce:transition-none ${
                    isCompleted
                      ? 'border-orange-700 bg-orange-700 text-white dark:border-orange-400 dark:bg-orange-600'
                      : 'border-stone-300 bg-white text-stone-500 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-400'
                  } ${isCurrent ? 'ring-2 ring-orange-700/30 dark:ring-orange-400/30' : ''}`}
                >
                  <StepIcon className="h-4 w-4" aria-hidden="true" />
                </div>
                <p
                  className={`mt-2.5 break-words text-[11px] font-bold leading-tight sm:text-sm ${
                    isCompleted
                      ? 'text-stone-900 dark:text-stone-100'
                      : 'text-stone-500 dark:text-stone-400'
                  }`}
                >
                  {step.label}
                </p>
                <p className="mt-0.5 hidden max-w-[140px] text-xs text-stone-600 sm:block dark:text-stone-400">
                  {step.description}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
