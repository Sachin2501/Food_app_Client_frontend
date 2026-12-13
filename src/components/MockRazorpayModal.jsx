import React from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { ShieldCheck, X, CheckCircle2, XCircle, WifiOff } from 'lucide-react';
import { formatCurrency } from '../config/fees';

/**
 * Interactive Razorpay checkout simulator used ONLY when VITE_USE_MOCK=true
 * and no live VITE_RAZORPAY_KEY_ID is configured yet.
 * Dynamically imported so it is excluded from production bundles.
 */
export default function MockRazorpayModal({
  open,
  amountRupees = 0,
  razorpayOrderId = '',
  customerName = '',
  onSuccess,
  onFailure,
  onDismiss,
}) {
  return (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mock-rzp-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <m.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onDismiss}
            className="fixed inset-0 bg-stone-950/60"
          />

          <m.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-md overflow-hidden rounded-xl border border-stone-200 bg-white shadow-md dark:border-stone-700 dark:bg-stone-900"
          >
            <div className="flex items-center justify-between bg-stone-900 px-5 py-4 text-white dark:bg-stone-950">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-5 w-5 text-orange-400" aria-hidden="true" />
                <div>
                  <h2 id="mock-rzp-title" className="text-sm font-bold">
                    Razorpay Test Checkout (Mock Mode)
                  </h2>
                  <p className="text-xs text-stone-300">
                    CraveLocal · {customerName || 'Customer'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onDismiss}
                aria-label="Close payment popup"
                className="flex h-11 w-11 items-center justify-center rounded-lg text-stone-300 transition-colors hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5">
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 dark:border-stone-700 dark:bg-stone-950">
                <p className="text-xs text-stone-600 dark:text-stone-400">
                  Amount Payable
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-stone-900 dark:text-stone-100">
                  {formatCurrency(amountRupees)}
                </p>
                {razorpayOrderId && (
                  <p className="mt-1 truncate font-mono text-xs text-stone-600 dark:text-stone-400">
                    Order ref: {razorpayOrderId}
                  </p>
                )}
              </div>

              <p className="mt-4 text-xs leading-relaxed text-stone-600 dark:text-stone-400">
                Add <code className="font-mono">VITE_RAZORPAY_KEY_ID</code> to open the live Razorpay popup. In mock mode, choose an outcome below to test verification and error recovery:
              </p>

              <div className="mt-4 space-y-2.5">
                <button
                  type="button"
                  onClick={() =>
                    onSuccess({
                      razorpay_order_id: razorpayOrderId,
                      razorpay_payment_id: `pay_mock_${Date.now()}`,
                      razorpay_signature: `sig_mock_${Math.random().toString(36).slice(2, 12)}`,
                    })
                  }
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Pay {formatCurrency(amountRupees)} (Simulate Success)
                </button>

                <button
                  type="button"
                  onClick={() => onFailure('Bank declined the test transaction.')}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-bold text-red-700 transition-colors hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/70"
                >
                  <XCircle className="h-4 w-4" aria-hidden="true" />
                  Simulate Payment Failed
                </button>

                <button
                  type="button"
                  onClick={onDismiss}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-stone-200 px-4 py-2.5 text-sm font-bold text-stone-700 transition-colors hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
                >
                  <WifiOff className="h-4 w-4" aria-hidden="true" />
                  Cancel / Close Popup
                </button>
              </div>
            </div>
          </m.div>
        </div>
      )}
    </AnimatePresence>
  );
}
