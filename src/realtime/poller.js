export const POLLER_BASE_INTERVAL_MS = 60_000;
export const POLLER_MAX_INTERVAL_MS = 300_000;

/**
 * Single shared fallback poller manager.
 *
 * Guarantees at most ONE active timer across the entire app:
 * - Only runs when Socket.IO is disconnected (fallback only)
 * - Only runs while document.visibilityState === 'visible'
 * - Starts at 60 s and backs off exponentially up to 5 min (300 s)
 * - Stops immediately and cleans up listeners when all tasks unregister or on logout
 */
class SharedPollerManager {
  constructor() {
    this.tasks = new Map();
    this.timerId = null;
    this.currentDelayMs = POLLER_BASE_INTERVAL_MS;
    this.socketConnected = false;
    this.visibilityAttached = false;
    this.runningCycle = false;

    this.handleVisibilityChange = this.handleVisibilityChange.bind(this);
  }

  isDocumentVisible() {
    if (typeof document === 'undefined') return true;
    return document.visibilityState !== 'hidden';
  }

  attachVisibilityListener() {
    if (this.visibilityAttached || typeof document === 'undefined') return;
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.visibilityAttached = true;
  }

  detachVisibilityListener() {
    if (!this.visibilityAttached || typeof document === 'undefined') return;
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.visibilityAttached = false;
  }

  clearTimer() {
    if (this.timerId !== null) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
  }

  canSchedule() {
    return this.tasks.size > 0 && !this.socketConnected && this.isDocumentVisible();
  }

  scheduleNext() {
    if (!this.canSchedule()) {
      this.clearTimer();
      return;
    }
    if (this.timerId !== null) {
      return;
    }

    const delay = this.currentDelayMs;
    this.timerId = setTimeout(() => {
      this.timerId = null;
      this.runTick();
    }, delay);
  }

  async runTick() {
    if (!this.canSchedule()) {
      return;
    }

    this.runningCycle = true;
    const snapshot = Array.from(this.tasks.values());
    try {
      await Promise.allSettled(
        snapshot.map((fn) => {
          try {
            return Promise.resolve(fn());
          } catch {
            return Promise.resolve();
          }
        })
      );
    } finally {
      this.runningCycle = false;
    }

    // Exponential backoff up to 5 minutes while socket remains unavailable
    this.currentDelayMs = Math.min(this.currentDelayMs * 2, POLLER_MAX_INTERVAL_MS);

    if (this.canSchedule()) {
      this.scheduleNext();
    }
  }

  handleVisibilityChange() {
    if (!this.isDocumentVisible()) {
      this.clearTimer();
      return;
    }

    if (this.canSchedule()) {
      this.scheduleNext();
    }
  }

  /**
   * Registers a fallback polling task. Returns an unregister function.
   */
  register(id, taskFn) {
    if (!id || typeof taskFn !== 'function') {
      return () => {};
    }

    this.tasks.set(id, taskFn);
    this.attachVisibilityListener();

    if (this.canSchedule()) {
      this.scheduleNext();
    }

    return () => {
      this.unregister(id);
    };
  }

  unregister(id) {
    this.tasks.delete(id);
    if (this.tasks.size === 0) {
      this.clearTimer();
      this.detachVisibilityListener();
      this.currentDelayMs = POLLER_BASE_INTERVAL_MS;
    }
  }

  /**
   * Called by socketClient whenever WebSocket connection state changes.
   * When connected, polling pauses and backoff resets to 60 s.
   */
  setSocketConnected(connected) {
    const next = Boolean(connected);
    if (this.socketConnected === next) return;
    this.socketConnected = next;

    if (next) {
      this.clearTimer();
      this.currentDelayMs = POLLER_BASE_INTERVAL_MS;
    } else if (this.canSchedule()) {
      this.currentDelayMs = POLLER_BASE_INTERVAL_MS;
      this.scheduleNext();
    }
  }

  /**
   * Stops all active polling immediately (used on logout).
   */
  stopAll() {
    this.clearTimer();
    this.tasks.clear();
    this.detachVisibilityListener();
    this.currentDelayMs = POLLER_BASE_INTERVAL_MS;
  }

  /**
   * Resets internal state completely (used between tests).
   */
  reset() {
    this.stopAll();
    this.socketConnected = false;
    this.runningCycle = false;
  }

  getState() {
    return {
      running: this.timerId !== null,
      delayMs: this.currentDelayMs,
      taskCount: this.tasks.size,
      socketConnected: this.socketConnected,
      visibilityAttached: this.visibilityAttached,
    };
  }
}

export const poller = new SharedPollerManager();
export default poller;
