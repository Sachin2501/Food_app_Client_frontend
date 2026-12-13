const TURNSTILE_SCRIPT_URL =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let turnstilePromise = null;

export function getTurnstileSiteKey() {
  return String(import.meta.env.VITE_TURNSTILE_SITE_KEY || '').trim();
}

/**
 * Dynamically loads Cloudflare Turnstile ONLY when called (Register page only,
 * and only when VITE_TURNSTILE_SITE_KEY is configured).
 */
export function loadTurnstileScript() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Turnstile is only available in the browser.'));
  }

  if (window.turnstile && typeof window.turnstile.render === 'function') {
    return Promise.resolve(window.turnstile);
  }

  if (turnstilePromise) {
    return turnstilePromise;
  }

  turnstilePromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${TURNSTILE_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener('load', () => {
        if (window.turnstile) resolve(window.turnstile);
        else reject(new Error('Turnstile widget failed to initialize.'));
      });
      existing.addEventListener('error', () => {
        turnstilePromise = null;
        reject(new Error('Failed to load human verification widget.'));
      });
      return;
    }

    const script = document.createElement('script');
    script.src = TURNSTILE_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.turnstile) {
        resolve(window.turnstile);
      } else {
        turnstilePromise = null;
        reject(new Error('Turnstile widget failed to initialize.'));
      }
    };
    script.onerror = () => {
      turnstilePromise = null;
      reject(new Error('Failed to load human verification widget.'));
    };
    document.head.appendChild(script);
  });

  return turnstilePromise;
}
