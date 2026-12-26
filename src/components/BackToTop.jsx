import React, { useEffect, useState } from 'react';
import { ArrowUp } from 'lucide-react';

const SCROLL_THRESHOLD = 300;

export default function BackToTop({ threshold = SCROLL_THRESHOLD }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    let frameId = null;
    const updateVisibility = () => {
      frameId = null;
      const shouldShow = window.scrollY > threshold;
      setVisible((prev) => (prev === shouldShow ? prev : shouldShow));
    };

    const handleScroll = () => {
      if (frameId === null) {
        frameId = window.requestAnimationFrame(updateVisibility);
      }
    };

    updateVisibility();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
      }
    };
  }, [threshold]);

  const handleClick = () => {
    if (typeof window === 'undefined') return;
    const prefersReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    window.scrollTo({
      top: 0,
      behavior: prefersReduced ? 'auto' : 'smooth',
    });
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label="Back to top"
      title="Back to top"
      aria-hidden={!visible}
      tabIndex={visible ? 0 : -1}
      className={`fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-[calc(1rem+env(safe-area-inset-right))] z-30 flex h-11 w-11 items-center justify-center rounded-full border border-stone-200 bg-white text-stone-800 shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-700 sm:bottom-[calc(1.5rem+env(safe-area-inset-bottom))] sm:right-[calc(1.5rem+env(safe-area-inset-right))] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 dark:focus-visible:outline-orange-400 motion-safe:transition-all motion-safe:duration-200 motion-reduce:transition-none motion-reduce:transform-none ${
        visible
          ? 'visible translate-y-0 scale-100 opacity-100 hover:border-orange-700 hover:bg-orange-700 hover:text-white active:scale-95 motion-safe:hover:-translate-y-0.5 motion-safe:hover:scale-105 dark:hover:border-orange-400 dark:hover:bg-orange-500 dark:hover:text-stone-950'
          : 'pointer-events-none invisible translate-y-2 scale-95 opacity-0'
      }`}
    >
      <ArrowUp className="h-4 w-4 shrink-0" aria-hidden="true" />
    </button>
  );
}
