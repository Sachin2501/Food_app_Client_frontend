import React from 'react';
import { AnimatePresence, m } from 'framer-motion';

export default function ColdStartBanner({ visible }) {
  return (
    <AnimatePresence>
      {visible && (
        <m.div
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ duration: 0.2 }}
          className="border-b border-stone-200 bg-stone-100 px-4 py-2.5 text-center text-sm text-stone-800 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
        >
          <span>Waking up the kitchen — the first request may take a few seconds.</span>
        </m.div>
      )}
    </AnimatePresence>
  );
}
