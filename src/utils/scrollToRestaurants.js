/**
 * Scrolls to the #restaurants section respecting prefers-reduced-motion,
 * then moves keyboard focus to the section heading (or section fallback).
 */
export function scrollToRestaurants() {
  if (typeof document === 'undefined') return false;
  const section = document.getElementById('restaurants');
  if (!section) return false;

  const prefersReduced = Boolean(
    typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)')?.matches
  );

  if (typeof section.scrollIntoView === 'function') {
    section.scrollIntoView({
      behavior: prefersReduced ? 'auto' : 'smooth',
      block: 'start',
    });
  }

  const heading = document.getElementById('restaurants-heading');
  const focusTarget = heading || section;
  if (typeof focusTarget.focus === 'function') {
    focusTarget.focus({ preventScroll: true });
  }
  return true;
}
