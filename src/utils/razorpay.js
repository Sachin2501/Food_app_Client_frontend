const RAZORPAY_SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';

let scriptPromise = null;

/**
 * Lazily loads the Razorpay Checkout SDK only when the user chooses Online Payment.
 * Returns a Promise that resolves to window.Razorpay or rejects with a clear error.
 */
export function loadRazorpayScript() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Razorpay checkout can only run in a browser.'));
  }

  if (window.Razorpay) {
    return Promise.resolve(window.Razorpay);
  }

  if (scriptPromise) {
    return scriptPromise;
  }

  scriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${RAZORPAY_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener('load', () => {
        if (window.Razorpay) resolve(window.Razorpay);
        else {
          scriptPromise = null;
          reject(new Error('Razorpay loaded, but checkout SDK was unavailable.'));
        }
      });
      existing.addEventListener('error', () => {
        scriptPromise = null;
        reject(new Error('Failed to load Razorpay payment gateway. Check your connection or switch to COD.'));
      });
      return;
    }

    const script = document.createElement('script');
    script.src = RAZORPAY_SCRIPT_URL;
    script.async = true;
    script.onload = () => {
      if (window.Razorpay) {
        resolve(window.Razorpay);
      } else {
        scriptPromise = null;
        reject(new Error('Razorpay script loaded without initializing checkout.'));
      }
    };
    script.onerror = () => {
      script.remove();
      scriptPromise = null;
      reject(new Error('Could not load Razorpay checkout. Please check your internet connection or switch to COD.'));
    };
    document.body.appendChild(script);
  });

  return scriptPromise;
}
