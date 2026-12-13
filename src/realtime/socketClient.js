import { API_BASE_URL, USE_MOCK } from '../api/endpoints';
import { poller } from './poller';

export const HIDDEN_DISCONNECT_MS = 60_000;

const listeners = new Map();
let socketInstance = null;
let connectingPromise = null;
let currentToken = '';
let isActiveDemand = false;
let hasConnectedOnce = false;
let disconnectedByHiddenTab = false;
let hiddenDisconnectTimer = null;
let visibilityAttached = false;
let testSocketFactory = null;
let connectionEpoch = 0;

/**
 * Returns true only for routes that need live catalog or order updates.
 * Excludes /login, /register, /dashboard, and 404 routes.
 */
export function isRealtimeEligibleRoute(pathname = '') {
  if (!pathname) return false;
  if (pathname === '/') return true;
  if (pathname.startsWith('/products/')) return true;
  if (pathname === '/checkout') return true;
  if (pathname === '/orders' || pathname.startsWith('/orders/')) return true;
  if (pathname.startsWith('/order-success/')) return true;
  return false;
}

function emitEvent(eventName, payload) {
  const set = listeners.get(eventName);
  if (!set || set.size === 0) return;
  for (const handler of Array.from(set)) {
    try {
      handler(payload);
    } catch {
      // Isolate individual subscriber failures
    }
  }
}

function clearHiddenTimer() {
  if (hiddenDisconnectTimer !== null) {
    clearTimeout(hiddenDisconnectTimer);
    hiddenDisconnectTimer = null;
  }
}

function attachVisibilityListener() {
  if (visibilityAttached || typeof document === 'undefined') return;
  document.addEventListener('visibilitychange', handleVisibilityChange);
  visibilityAttached = true;
}

function detachVisibilityListener() {
  if (!visibilityAttached || typeof document === 'undefined') return;
  document.removeEventListener('visibilitychange', handleVisibilityChange);
  visibilityAttached = false;
}

function teardownSocket() {
  connectionEpoch += 1;
  clearHiddenTimer();
  connectingPromise = null;

  if (socketInstance) {
    try {
      socketInstance.off?.();
      socketInstance.removeAllListeners?.();
      socketInstance.disconnect?.();
    } catch {
      // Ignore cleanup errors
    }
    socketInstance = null;
  }

  poller.setSocketConnected(false);
}

async function loadIoFactory() {
  if (typeof testSocketFactory === 'function') {
    return testSocketFactory;
  }
  const mod = await import('socket.io-client');
  return mod.io || mod.default;
}

async function connectSocket() {
  // Never open live network sockets in mock mode (unless unit tests inject a mock factory)
  if (USE_MOCK && typeof testSocketFactory !== 'function') {
    poller.setSocketConnected(false);
    return;
  }

  if (!isActiveDemand) return;
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
    return;
  }
  if (socketInstance || connectingPromise) return;

  const epoch = ++connectionEpoch;

  connectingPromise = (async () => {
    try {
      const ioFactory = await loadIoFactory();
      // Abort if demand changed or disconnect() was called while dynamically importing
      if (epoch !== connectionEpoch || !isActiveDemand) {
        return;
      }

      const authPayload = currentToken ? { token: currentToken } : {};
      const socket = ioFactory(API_BASE_URL, {
        path: '/socket.io',
        transports: ['websocket'],
        upgrade: false,
        auth: authPayload,
        reconnection: true,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 30_000,
        randomizationFactor: 0.5,
      });

      socketInstance = socket;
      attachVisibilityListener();

      socket.on('connect', () => {
        if (socketInstance !== socket) return;
        const wasReconnect = hasConnectedOnce || disconnectedByHiddenTab;
        hasConnectedOnce = true;
        disconnectedByHiddenTab = false;
        poller.setSocketConnected(true);
        if (wasReconnect) {
          emitEvent('reconnected', { ts: Date.now() });
        }
      });

      socket.on('disconnect', () => {
        if (socketInstance !== socket) return;
        poller.setSocketConnected(false);
      });

      socket.on('connect_error', () => {
        if (socketInstance !== socket) return;
        poller.setSocketConnected(false);
      });

      socket.on('catalog:changed', (payload) => {
        emitEvent('catalog:changed', payload || {});
      });

      socket.on('order:updated', (payload) => {
        emitEvent('order:updated', payload || {});
      });
    } catch {
      poller.setSocketConnected(false);
    } finally {
      if (epoch === connectionEpoch) {
        connectingPromise = null;
      }
    }
  })();

  await connectingPromise;
}

function handleVisibilityChange() {
  if (typeof document === 'undefined') return;

  if (document.visibilityState === 'hidden') {
    if (!socketInstance && !connectingPromise) return;
    clearHiddenTimer();
    hiddenDisconnectTimer = setTimeout(() => {
      hiddenDisconnectTimer = null;
      if (document.visibilityState === 'hidden') {
        disconnectedByHiddenTab = true;
        teardownSocket();
      }
    }, HIDDEN_DISCONNECT_MS);
    return;
  }

  // Tab became visible again
  clearHiddenTimer();
  if (isActiveDemand && !socketInstance && !connectingPromise) {
    connectSocket();
  }
}

export const socketClient = {
  /**
   * Synchronizes the WebSocket connection with the active route/drawer and auth token.
   */
  syncConnection({ active, token = '' }) {
    const nextActive = Boolean(active);
    const nextToken = String(token || '');
    const tokenChanged = nextToken !== currentToken;

    isActiveDemand = nextActive;
    currentToken = nextToken;

    if (!nextActive) {
      disconnectedByHiddenTab = false;
      teardownSocket();
      detachVisibilityListener();
      return;
    }

    if (tokenChanged && (socketInstance || connectingPromise)) {
      // Reconnect with fresh handshake auth so server joins/leaves user:<id> room
      teardownSocket();
    }

    connectSocket();
  },

  /**
   * Immediately disconnects the socket (called on logout or app unmount).
   */
  disconnect() {
    isActiveDemand = false;
    currentToken = '';
    hasConnectedOnce = false;
    disconnectedByHiddenTab = false;
    teardownSocket();
    detachVisibilityListener();
  },

  /**
   * Subscribes to 'catalog:changed', 'order:updated', or 'reconnected'.
   * Returns an unsubscribe function.
   */
  subscribe(eventName, handler) {
    if (!eventName || typeof handler !== 'function') {
      return () => {};
    }
    if (!listeners.has(eventName)) {
      listeners.set(eventName, new Set());
    }
    listeners.get(eventName).add(handler);
    return () => {
      const set = listeners.get(eventName);
      if (!set) return;
      set.delete(handler);
      if (set.size === 0) {
        listeners.delete(eventName);
      }
    };
  },

  getState() {
    return {
      connected: Boolean(socketInstance?.connected),
      hasSocket: Boolean(socketInstance),
      activeDemand: isActiveDemand,
      hasHiddenTimer: hiddenDisconnectTimer !== null,
      token: currentToken,
    };
  },
};

if (import.meta.env.MODE === 'test' || import.meta.env.VITE_USE_MOCK === 'true') {
  socketClient.emitMockEvent = (eventName, payload = {}) => {
    emitEvent(eventName, payload);
  };
  socketClient.setSocketFactoryForTests = (factory) => {
    testSocketFactory = factory;
  };
  socketClient.resetForTests = () => {
    socketClient.disconnect();
    listeners.clear();
    testSocketFactory = null;
  };
}

export default socketClient;
