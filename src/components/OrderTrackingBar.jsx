import React from 'react';
import { ChefHat, Bike, CheckCircle2, XCircle } from 'lucide-react';

const STEPS = [
  {
    key: 'Processing',
    label: 'Preparing',
    description: 'Kitchen is preparing your meal',
    Icon: ChefHat,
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

function getStepIndex(status) {
  if (status === 'Delivered') return 2;
  if (status === 'Out for Delivery') return 1;
  return 0;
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
  const progressPercent = (activeIdx / (STEPS.length - 1)) * 100;

  return (
    <div aria-label={`Order tracking status: ${status}`} className="py-2">
      {/* Progress Line */}
      <div className="relative mx-auto mb-6 mt-2 px-6 sm:px-10">
        <div className="h-1.5 w-full rounded-lg bg-stone-200 dark:bg-stone-800">
          <div
            className="h-full rounded-lg bg-orange-700 transition-all duration-500 ease-out dark:bg-orange-400"
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        <div className="mt-[-18px] flex items-start justify-between">
          {STEPS.map((step, idx) => {
            const isCompleted = idx <= activeIdx;
            const isCurrent = idx === activeIdx;
            const StepIcon = step.Icon;

            return (
              <div key={step.key} className="flex w-1/3 flex-col items-center text-center">
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-lg border-2 transition-colors ${
                    isCompleted
                      ? 'border-orange-700 bg-orange-700 text-white dark:border-orange-400 dark:bg-orange-600'
                      : 'border-stone-300 bg-white text-stone-500 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-400'
                  } ${isCurrent ? 'ring-2 ring-orange-700/30 dark:ring-orange-400/30' : ''}`}
                >
                  <StepIcon className="h-4 w-4" aria-hidden="true" />
                </div>
                <p
                  className={`mt-2.5 text-xs font-bold sm:text-sm ${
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
