import React, { createContext, useContext, useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { AnimatePresence, LazyMotion, domAnimation, m } from 'framer-motion';
import { CheckCircle2, AlertCircle, Info, AlertTriangle, X } from 'lucide-react';

const ToastContext = createContext(null);

const VARIANT_STYLES = {
  success: {
    container:
      'bg-white dark:bg-stone-900 border-emerald-200 dark:border-emerald-800 text-stone-900 dark:text-stone-100',
    icon: 'text-emerald-700 dark:text-emerald-400',
    IconComponent: CheckCircle2,
  },
  error: {
    container:
      'bg-white dark:bg-stone-900 border-red-200 dark:border-red-800 text-stone-900 dark:text-stone-100',
    icon: 'text-red-700 dark:text-red-400',
    IconComponent: AlertCircle,
  },
  warning: {
    container:
      'bg-white dark:bg-stone-900 border-amber-200 dark:border-amber-800 text-stone-900 dark:text-stone-100',
    icon: 'text-amber-700 dark:text-amber-400',
    IconComponent: AlertTriangle,
  },
  info: {
    container:
      'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-900 dark:text-stone-100',
    icon: 'text-orange-700 dark:text-orange-400',
    IconComponent: Info,
  },
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef(new Map());

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timerId) => clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  const dismissToast = useCallback((id) => {
    const existingTimer = timersRef.current.get(id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const addToast = useCallback(
    (message, variant = 'info', duration = 3800) => {
      if (!message) return null;
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      setToasts((prev) => [...prev.slice(-3), { id, message: String(message), variant }]);

      if (duration > 0) {
        const timer = setTimeout(() => {
          dismissToast(id);
        }, duration);
        timersRef.current.set(id, timer);
      }

      return id;
    },
    [dismissToast]
  );

  const toast = useMemo(
    () => ({
      show: (msg, variant = 'info', duration) => addToast(msg, variant, duration),
      success: (msg, duration) => addToast(msg, 'success', duration),
      error: (msg, duration = 4800) => addToast(msg, 'error', duration),
      warning: (msg, duration = 4500) => addToast(msg, 'warning', duration),
      info: (msg, duration) => addToast(msg, 'info', duration),
      dismiss: dismissToast,
    }),
    [addToast, dismissToast]
  );

  return (
    <ToastContext.Provider value={toast}>
      <LazyMotion features={domAnimation}>
        {children}
        <div
          aria-live="polite"
          aria-label="Notifications"
          className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2.5 sm:bottom-6 sm:right-6"
        >
          <AnimatePresence initial={false}>
            {toasts.map((item) => {
              const style = VARIANT_STYLES[item.variant] || VARIANT_STYLES.info;
              const Icon = style.IconComponent;
              return (
                <m.div
                  key={item.id}
                  role="status"
                  initial={{ opacity: 0, y: 14, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 8, scale: 0.96 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  className={`pointer-events-auto flex items-start gap-3 rounded-xl border px-4 py-3 shadow-md ${style.container}`}
                >
                  <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${style.icon}`} aria-hidden="true" />
                  <p className="flex-1 text-sm font-bold leading-snug">{item.message}</p>
                  <button
                    type="button"
                    onClick={() => dismissToast(item.id)}
                    aria-label="Dismiss notification"
                    className="-my-2 -mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </m.div>
              );
            })}
          </AnimatePresence>
        </div>
      </LazyMotion>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used inside a ToastProvider');
  }
  return ctx;
}
