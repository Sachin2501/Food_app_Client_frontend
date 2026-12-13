import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import apiClient, {
  AUTH_TOKEN_KEY,
  LEGACY_AUTH_TOKEN_KEY,
  AUTH_USER_KEY,
  getStoredToken,
} from '../api/client';
import { cachedGet, DEFAULT_SWR_MS } from '../api/dataCache';
import { poller, POLLER_BASE_INTERVAL_MS, POLLER_MAX_INTERVAL_MS } from '../realtime/poller';
import {
  socketClient,
  HIDDEN_DISCONNECT_MS,
  isRealtimeEligibleRoute,
} from '../realtime/socketClient';
import { ThemeProvider } from '../context/ThemeContext';
import { ToastProvider } from '../context/ToastContext';
import { AuthProvider } from '../context/AuthContext';
import { CartProvider } from '../context/CartContext';
import { VendorProvider } from '../context/VendorContext';
import Login from '../suby/pages/Login';
import Orders from '../suby/pages/Orders';
import OrderSuccess from '../suby/pages/OrderSuccess';
import Checkout from '../suby/pages/Checkout';

function setDocumentVisibility(state) {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value: state,
  });
  document.dispatchEvent(new Event('visibilitychange'));
}

function createFakeSocket() {
  const handlers = new Map();
  const fake = {
    connected: false,
    disconnected: false,
    on: vi.fn((event, fn) => {
      if (!handlers.has(event)) handlers.set(event, new Set());
      handlers.get(event).add(fn);
    }),
    off: vi.fn(() => {
      handlers.clear();
    }),
    removeAllListeners: vi.fn(() => {
      handlers.clear();
    }),
    disconnect: vi.fn(() => {
      fake.connected = false;
      fake.disconnected = true;
    }),
    trigger(event, payload) {
      if (event === 'connect') fake.connected = true;
      if (event === 'disconnect') fake.connected = false;
      for (const fn of handlers.get(event) || []) {
        fn(payload);
      }
    },
  };
  return fake;
}

function renderWithProviders(initialEntries, routesElement) {
  return render(
    <MemoryRouter
      initialEntries={initialEntries}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <CartProvider>
              <VendorProvider>{routesElement}</VendorProvider>
            </CartProvider>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </MemoryRouter>
  );
}

describe('Shared dataCache (dedupe, SWR, ETag/304) and token migration', () => {
  afterEach(() => {
    vi.useRealTimers();
    setDocumentVisibility('visible');
  });

  it('deduplicates concurrent GET requests and serves fresh cache within 30s SWR window', async () => {
    let resolveRequest;
    const getSpy = vi.spyOn(apiClient, 'get').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRequest = resolve;
        })
    );

    const p1 = cachedGet('/api/vendors', { params: { order: 'desc' } });
    const p2 = cachedGet('/api/vendors', { params: { order: 'desc' } });

    expect(getSpy).toHaveBeenCalledTimes(1);

    resolveRequest({
      status: 200,
      headers: { etag: 'W/"vendors-v1"' },
      data: { success: true, data: { vendors: [{ _id: 'v1', firmName: 'Spice House' }] } },
    });

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toEqual(r2);

    // Subsequent call within 30s serves fresh cache with zero network requests
    const r3 = await cachedGet('/api/vendors', { params: { order: 'desc' } });
    expect(r3).toEqual(r1);
    expect(getSpy).toHaveBeenCalledTimes(1);
  });

  it('serves stale data after 30s, sends If-None-Match, and treats HTTP 304 as cache hit', async () => {
    vi.useFakeTimers();
    const initialPayload = { success: true, data: { vendors: [{ _id: 'v1', firmName: 'Kitchen One' }] } };
    const getSpy = vi
      .spyOn(apiClient, 'get')
      .mockResolvedValueOnce({
        status: 200,
        headers: { etag: 'W/"v1-etag"' },
        data: initialPayload,
      })
      .mockResolvedValueOnce({
        status: 304,
        headers: { etag: 'W/"v1-etag"' },
        data: '',
      });

    const first = await cachedGet('/api/vendors', { params: { order: 'desc' } });
    expect(first).toEqual(initialPayload);

    // Advance past 30s SWR window
    vi.advanceTimersByTime(DEFAULT_SWR_MS + 1000);

    const onUpdate = vi.fn();
    const second = await cachedGet('/api/vendors', {
      params: { order: 'desc' },
      onUpdate,
    });

    // Returns stale data immediately
    expect(second).toEqual(initialPayload);

    await vi.waitFor(() => {
      expect(getSpy).toHaveBeenCalledTimes(2);
      expect(onUpdate).toHaveBeenCalledWith(initialPayload);
    });

    // Second request includes If-None-Match header
    expect(getSpy.mock.calls[1][1].headers).toEqual({ 'If-None-Match': 'W/"v1-etag"' });

    // Cache timestamp refreshed by 304 -> next call within 30s is a pure cache hit
    const third = await cachedGet('/api/vendors', { params: { order: 'desc' } });
    expect(third).toEqual(initialPayload);
    expect(getSpy).toHaveBeenCalledTimes(2);
  });

  it('migrates legacy auth_token to token key once and removes auth_token', () => {
    localStorage.setItem(LEGACY_AUTH_TOKEN_KEY, 'legacy-jwt-999');
    expect(getStoredToken()).toBe('legacy-jwt-999');
    expect(localStorage.getItem(AUTH_TOKEN_KEY)).toBe('legacy-jwt-999');
    expect(localStorage.getItem(LEGACY_AUTH_TOKEN_KEY)).toBeNull();
  });

  it('VendorProvider does not fetch /api/vendors on /login', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValue({
      status: 200,
      data: { data: { vendors: [] } },
    });

    renderWithProviders(
      ['/login'],
      <Routes>
        <Route path="/login" element={<Login />} />
      </Routes>
    );

    expect(screen.getByRole('heading', { name: /sign in to cravelocal/i })).toBeInTheDocument();
    expect(getSpy).not.toHaveBeenCalledWith(expect.stringContaining('/api/vendors'), expect.anything());
  });

  it('Orders page reads contract shape { items, page, limit, total, totalPages } with default limit 20', async () => {
    localStorage.setItem(AUTH_TOKEN_KEY, 'valid-jwt');
    localStorage.setItem(
      AUTH_USER_KEY,
      JSON.stringify({ id: 'u1', username: 'Rahul', email: 'rahul@example.com' })
    );

    const getSpy = vi.spyOn(apiClient, 'get').mockImplementation((url) => {
      if (url.includes('/api/auth/me')) {
        return Promise.resolve({
          status: 200,
          data: { data: { user: { id: 'u1', username: 'Rahul', email: 'rahul@example.com' } } },
        });
      }
      if (url.includes('/api/orders/my')) {
        return Promise.resolve({
          status: 200,
          data: {
            success: true,
            data: {
              items: [
                {
                  _id: 'ORD-V12',
                  restaurantId: 'rest-1',
                  restaurantName: 'Dakshin Spice',
                  items: [{ productId: 'p1', productName: 'Masala Dosa', price: 145, quantity: 1 }],
                  paymentMethod: 'COD',
                  paymentStatus: 'Pending',
                  status: 'Processing',
                  totalAmount: 192,
                },
              ],
              page: 1,
              limit: 20,
              total: 1,
              totalPages: 1,
            },
          },
        });
      }
      return Promise.resolve({ status: 200, data: {} });
    });

    renderWithProviders(
      ['/orders'],
      <Routes>
        <Route path="/orders" element={<Orders />} />
      </Routes>
    );

    expect(await screen.findByText(/dakshin spice/i)).toBeInTheDocument();
    expect(screen.getByText(/1 order placed/i)).toBeInTheDocument();

    const ordersCall = getSpy.mock.calls.find(([url]) => url === '/api/orders/my');
    expect(ordersCall[1].params).toEqual({ page: 1, limit: 20 });
    expect(getSpy.mock.calls.some(([url]) => url.includes('/api/vendors'))).toBe(false);
  });
});

describe('Single shared poller manager', () => {
  afterEach(() => {
    vi.useRealTimers();
    setDocumentVisibility('visible');
  });

  it('uses ONE timer for multiple tasks, backs off 60s -> 120s -> 240s -> 300s, pauses on hidden tab/socket connect, and leaves 0 timers after unregister', async () => {
    vi.useFakeTimers();
    setDocumentVisibility('visible');

    const taskA = vi.fn();
    const taskB = vi.fn();

    const unsubA = poller.register('task-a', taskA);
    const unsubB = poller.register('task-b', taskB);

    // Exactly ONE timer active for both tasks
    expect(vi.getTimerCount()).toBe(1);
    expect(poller.getState().taskCount).toBe(2);
    expect(poller.getState().delayMs).toBe(POLLER_BASE_INTERVAL_MS);

    // Tick 1 at 60s -> backoff to 120s
    await vi.advanceTimersByTimeAsync(POLLER_BASE_INTERVAL_MS);
    expect(taskA).toHaveBeenCalledTimes(1);
    expect(taskB).toHaveBeenCalledTimes(1);
    expect(poller.getState().delayMs).toBe(120_000);

    // Tick 2 at 120s -> backoff to 240s
    await vi.advanceTimersByTimeAsync(120_000);
    expect(taskA).toHaveBeenCalledTimes(2);
    expect(poller.getState().delayMs).toBe(240_000);

    // Tick 3 at 240s -> capped at 300s (5 min)
    await vi.advanceTimersByTimeAsync(240_000);
    expect(taskA).toHaveBeenCalledTimes(3);
    expect(poller.getState().delayMs).toBe(POLLER_MAX_INTERVAL_MS);

    // Hidden tab clears timer immediately and does not fire
    setDocumentVisibility('hidden');
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(POLLER_MAX_INTERVAL_MS);
    expect(taskA).toHaveBeenCalledTimes(3);

    // Visible again schedules timer; socket connect pauses poller and resets backoff
    setDocumentVisibility('visible');
    expect(vi.getTimerCount()).toBe(1);
    poller.setSocketConnected(true);
    expect(vi.getTimerCount()).toBe(0);
    expect(poller.getState().delayMs).toBe(POLLER_BASE_INTERVAL_MS);

    // Socket disconnect resumes fallback polling
    poller.setSocketConnected(false);
    expect(vi.getTimerCount()).toBe(1);

    // Unregistering all tasks leaves 0 timers and removes visibility listener
    unsubA();
    unsubB();
    expect(vi.getTimerCount()).toBe(0);
    expect(poller.getState().taskCount).toBe(0);
    expect(poller.getState().visibilityAttached).toBe(false);
  });
});

describe('Socket.IO client lifecycle and hidden-tab disconnect', () => {
  afterEach(() => {
    vi.useRealTimers();
    setDocumentVisibility('visible');
  });

  it('checks route eligibility, disconnects after 60s hidden tab, and emits reconnected when visible again', async () => {
    vi.useFakeTimers();
    setDocumentVisibility('visible');

    expect(isRealtimeEligibleRoute('/')).toBe(true);
    expect(isRealtimeEligibleRoute('/products/r1/Spice')).toBe(true);
    expect(isRealtimeEligibleRoute('/checkout')).toBe(true);
    expect(isRealtimeEligibleRoute('/orders')).toBe(true);
    expect(isRealtimeEligibleRoute('/login')).toBe(false);
    expect(isRealtimeEligibleRoute('/register')).toBe(false);
    expect(isRealtimeEligibleRoute('/dashboard')).toBe(false);

    const sockets = [];
    const ioFactory = vi.fn(() => {
      const s = createFakeSocket();
      sockets.push(s);
      return s;
    });
    socketClient.setSocketFactoryForTests(ioFactory);

    const onReconnected = vi.fn();
    const unsubReconnect = socketClient.subscribe('reconnected', onReconnected);

    socketClient.syncConnection({ active: true, token: 'jwt-abc' });
    await vi.waitFor(() => {
      expect(ioFactory).toHaveBeenCalledTimes(1);
    });

    // Verify websocket-only transport and auth handshake
    expect(ioFactory.mock.calls[0][1]).toMatchObject({
      path: '/socket.io',
      transports: ['websocket'],
      upgrade: false,
      auth: { token: 'jwt-abc' },
    });

    // Initial connect pauses fallback poller
    sockets[0].trigger('connect');
    expect(poller.getState().socketConnected).toBe(true);
    expect(onReconnected).not.toHaveBeenCalled();

    // Hide tab for 59s -> still connected
    setDocumentVisibility('hidden');
    await vi.advanceTimersByTimeAsync(HIDDEN_DISCONNECT_MS - 1000);
    expect(sockets[0].disconnect).not.toHaveBeenCalled();

    // Cross 60s hidden threshold -> disconnects cleanly
    await vi.advanceTimersByTimeAsync(1500);
    expect(sockets[0].disconnect).toHaveBeenCalledTimes(1);
    expect(poller.getState().socketConnected).toBe(false);

    // Tab becomes visible again -> reconnects and fires reconnected event
    setDocumentVisibility('visible');
    await vi.waitFor(() => {
      expect(ioFactory).toHaveBeenCalledTimes(2);
    });
    sockets[1].trigger('connect');
    expect(onReconnected).toHaveBeenCalledTimes(1);

    // Leaving eligible route disconnects and leaves no timers
    socketClient.syncConnection({ active: false, token: 'jwt-abc' });
    expect(sockets[1].disconnect).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);

    unsubReconnect();
  });
});

describe('OrderSuccess realtime tracking and no leaked timers on unmount', () => {
  afterEach(() => {
    vi.useRealTimers();
    setDocumentVisibility('visible');
  });

  it('does not refetch immediately when location.state.order is passed, updates tracking bar instantly on order:updated, and leaves 0 timers on unmount', async () => {
    const getSpy = vi.spyOn(apiClient, 'get');
    const passedOrder = {
      _id: 'ORD-LIVE-1',
      restaurantId: 'rest-1',
      restaurantName: 'Dakshin Spice',
      items: [{ productId: 'p1', productName: 'Masala Dosa', price: 145, quantity: 1 }],
      address: { name: 'Rahul', phone: '9876543210', line1: 'Boring Road', city: 'Patna', pincode: '800001' },
      paymentMethod: 'COD',
      paymentStatus: 'Pending',
      status: 'Processing',
      totalAmount: 192,
    };

    const { unmount } = renderWithProviders(
      [{ pathname: '/order-success/ORD-LIVE-1', state: { order: passedOrder } }],
      <Routes>
        <Route path="/order-success/:orderId" element={<OrderSuccess />} />
      </Routes>
    );

    expect(screen.getByText(/yay! your order is on its way/i)).toBeInTheDocument();
    // Zero immediate refetch when order was passed in navigation state
    expect(getSpy).not.toHaveBeenCalled();
    expect(poller.getState().taskCount).toBe(1);

    // Push instant socket order:updated event -> tracking bar & headline update immediately
    act(() => {
      socketClient.emitMockEvent('order:updated', {
        orderId: 'ORD-LIVE-1',
        status: 'Out for Delivery',
        paymentStatus: 'Pending',
        ts: Date.now(),
      });
    });

    expect(await screen.findByRole('heading', { name: /your rider is on the way/i })).toBeInTheDocument();
    expect(getSpy).not.toHaveBeenCalled();

    // Unmount leaves zero tasks and zero timers in shared poller
    unmount();
    expect(poller.getState().taskCount).toBe(0);
    expect(poller.getState().running).toBe(false);
  });
});

describe('Live cart updates on catalog:changed', () => {
  it('updates cart price & unavailable items live on catalog:changed, shows toast, and blocks checkout until resolved', async () => {
    localStorage.setItem(AUTH_TOKEN_KEY, 'valid-jwt');
    localStorage.setItem(
      AUTH_USER_KEY,
      JSON.stringify({ id: 'u1', username: 'Rahul', email: 'rahul@example.com' })
    );
    localStorage.setItem(
      'food_cart_v1',
      JSON.stringify({
        restaurantId: 'rest-1',
        restaurantName: 'Dakshin Spice',
        items: [
          { productId: 'p1', productName: 'Masala Dosa', price: 150, quantity: 1 },
          { productId: 'p2', productName: 'Medu Vada', price: 90, quantity: 1 },
        ],
      })
    );

    vi.spyOn(apiClient, 'get').mockImplementation((url) => {
      if (url.includes('/api/auth/me')) {
        return Promise.resolve({
          status: 200,
          data: { data: { user: { id: 'u1', username: 'Rahul', email: 'rahul@example.com' } } },
        });
      }
      if (url.includes('/api/products/rest-1')) {
        return Promise.resolve({
          status: 200,
          data: {
            success: true,
            data: {
              products: [
                { _id: 'p1', productName: 'Masala Dosa', price: 180, isAvailable: true },
                { _id: 'p2', productName: 'Medu Vada', price: 90, isAvailable: false },
              ],
            },
          },
        });
      }
      return Promise.resolve({ status: 200, data: {} });
    });

    const user = userEvent.setup();
    renderWithProviders(
      ['/checkout'],
      <Routes>
        <Route path="/" element={<div>Home</div>} />
        <Route path="/checkout" element={<Checkout />} />
      </Routes>
    );

    // Emit catalog:changed for rest-1
    act(() => {
      socketClient.emitMockEvent('catalog:changed', {
        entity: 'product',
        action: 'updated',
        id: 'p1',
        vendorId: 'rest-1',
        ts: Date.now(),
      });
    });

    // Checkout becomes blocked with alert banner & live updated price/unavailable state
    expect(
      await screen.findByText(/menu updated — please review before placing your order/i)
    ).toBeInTheDocument();

    const blockedBtn = screen.getByRole('button', { name: /resolve cart updates to continue/i });
    expect(blockedBtn).toBeDisabled();

    // Remove unavailable item + confirm updated prices unblocks checkout
    await user.click(screen.getByRole('button', { name: /remove unavailable items/i }));
    await user.click(screen.getByRole('button', { name: /confirm updated prices/i }));

    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: /resolve cart updates to continue/i })
      ).not.toBeInTheDocument();
    });

    // New live price (₹180 + ₹40 delivery + ₹9 GST = ₹229) reflected on enabled checkout button
    const payBtn = screen.getByRole('button', { name: /(pay ₹229 online|place cod order · ₹229)/i });
    expect(payBtn).toBeEnabled();
  });
});
