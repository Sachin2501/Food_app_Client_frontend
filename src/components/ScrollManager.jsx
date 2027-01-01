import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

const MAX_SAVED_ENTRIES = 50;

function savePosition(map, key, y) {
  if (!key) return;
  if (map.has(key)) {
    map.delete(key);
  }
  map.set(key, y);
  if (map.size > MAX_SAVED_ENTRIES) {
    const oldestKey = map.keys().next().value;
    map.delete(oldestKey);
  }
}

/**
 * Route-level scroll manager for BrowserRouter:
 * - Saves scrollY per history entry key.
 * - Scrolls to the top immediately on PUSH/REPLACE route changes without a hash.
 * - Leaves hash navigations (e.g. /#restaurants) to the destination page's hash handler.
 * - Restores saved scroll positions on browser Back/Forward (POP) when no hash is present.
 * - Ignores same-pathname REPLACE updates (e.g. query param toggles on /register).
 */
export default function ScrollManager() {
  const { key, pathname, hash } = useLocation();
  const navigationType = useNavigationType();

  const positionsRef = useRef(new Map());
  const activeKeyRef = useRef(key);
  const activePathnameRef = useRef(pathname);
  const mountedRef = useRef(false);

  // Prevent browser native scroll restoration from racing React Router transitions
  useEffect(() => {
    if (typeof window === 'undefined' || !('scrollRestoration' in window.history)) {
      return undefined;
    }
    const previousRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    return () => {
      window.history.scrollRestoration = previousRestoration;
    };
  }, []);

  // Continuously record the active route's scroll position
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const recordActiveScroll = () => {
      savePosition(positionsRef.current, activeKeyRef.current, window.scrollY);
    };

    window.addEventListener('scroll', recordActiveScroll, { passive: true });
    // Capture scrollY before React Router commits a shorter route (which clamps scrollY)
    document.addEventListener('click', recordActiveScroll, true);
    return () => {
      window.removeEventListener('scroll', recordActiveScroll);
      document.removeEventListener('click', recordActiveScroll, true);
    };
  }, []);

  useLayoutEffect(() => {
    if (typeof window === 'undefined') return;

    const isInitialMount = !mountedRef.current;
    const prevKey = activeKeyRef.current;
    const prevPathname = activePathnameRef.current;
    const isSameEntry = prevKey === key;
    const pathnameChanged = prevPathname !== pathname;

    // Only seed outgoing entry if no scroll position was recorded yet;
    // do not overwrite with window.scrollY here because a shorter incoming route clamps it before useLayoutEffect runs.
    if (!isInitialMount && !isSameEntry && !positionsRef.current.has(prevKey)) {
      savePosition(positionsRef.current, prevKey, window.scrollY);
    }

    activeKeyRef.current = key;
    activePathnameRef.current = pathname;
    mountedRef.current = true;

    // Initial load: start at top unless navigating to a hash target
    if (isInitialMount) {
      if (!hash) {
        window.scrollTo(0, 0);
      }
      return;
    }

    // StrictMode / non-navigation re-runs on the same history entry
    if (isSameEntry) {
      return;
    }

    // Hash links (e.g. /#restaurants) are scrolled by their target page
    if (hash) {
      return;
    }

    // Browser Back/Forward: restore the saved scroll position if recorded
    if (navigationType === 'POP') {
      const savedY = positionsRef.current.get(key);
      window.scrollTo(0, typeof savedY === 'number' ? savedY : 0);
      return;
    }

    // Same-pathname REPLACE updates (e.g. ?role=vendor toggle) should not jump the viewport
    if (navigationType === 'REPLACE' && !pathnameChanged) {
      return;
    }

    // Forward route transitions open at the top immediately before paint
    window.scrollTo(0, 0);
  }, [key, pathname, hash, navigationType]);

  return null;
}
