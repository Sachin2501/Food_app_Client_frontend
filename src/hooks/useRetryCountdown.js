import { useCallback, useEffect, useState } from 'react';

/**
 * Countdown hook for HTTP 429 Retry-After lockouts.
 * Uses a single per-second timeout and always cleans up on unmount.
 */
export function useRetryCountdown() {
  const [secondsLeft, setSecondsLeft] = useState(0);

  useEffect(() => {
    if (secondsLeft <= 0) return undefined;
    const timer = setTimeout(() => {
      setSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  const startCountdown = useCallback((seconds) => {
    const clean = Math.max(0, Math.ceil(Number(seconds) || 0));
    setSecondsLeft(clean);
  }, []);

  const resetCountdown = useCallback(() => {
    setSecondsLeft(0);
  }, []);

  return {
    secondsLeft,
    isCoolingDown: secondsLeft > 0,
    startCountdown,
    resetCountdown,
  };
}
