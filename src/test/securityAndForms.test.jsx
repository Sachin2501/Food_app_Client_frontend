import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, act, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ThemeProvider } from '../context/ThemeContext';
import { ToastProvider } from '../context/ToastContext';
import { AuthProvider } from '../context/AuthContext';
import { CartProvider } from '../context/CartContext';
import { VendorProvider } from '../context/VendorContext';
import Register from '../suby/pages/Register';
import Login from '../suby/pages/Login';
import Checkout from '../suby/pages/Checkout';
import Dashboard from '../suby/pages/Dashboard';
import apiClient, { AUTH_TOKEN_KEY, AUTH_USER_KEY } from '../api/client';
import { seedCache, getCachedData } from '../api/dataCache';
import { poller } from '../realtime/poller';
import { socketClient } from '../realtime/socketClient';
import { normalizeVendors, normalizeProducts } from '../api/adapters';
import { evaluatePasswordStrength, sanitizeText, sanitizeUrl } from '../utils/security';

function renderRoutes(initialEntries, routesElement) {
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

function make429Error({ message, retryAfter }) {
  const err = new Error(message || 'Too many requests');
  err.response = {
    status: 429,
    headers: retryAfter != null ? { 'retry-after': String(retryAfter) } : {},
    data: {
      success: false,
      message: message || 'Too many attempts. Please try again later.',
    },
  };
  return err;
}

describe('Security forms, honeypot, password rules, 429 countdown, and payment gating', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.querySelectorAll('script[src*="challenges.cloudflare.com"]').forEach((el) => el.remove());
  });

  it('includes off-screen empty honeypot "hp", sends numeric formTs on register, and does not inject Turnstile without site key', async () => {
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', '');
    const user = userEvent.setup();
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue({
      data: {
        success: true,
        data: {
          token: 'jwt-new-user',
          user: { id: 'u2', username: 'Asha', email: 'asha@example.com', role: 'customer' },
        },
      },
    });

    const beforeMount = Date.now();
    const { container } = renderRoutes(
      ['/register'],
      <Routes>
        <Route path="/register" element={<Register />} />
        <Route path="/dashboard" element={<div>Dashboard Target</div>} />
      </Routes>
    );

    const hpInput = container.querySelector('input[name="hp"]');
    expect(hpInput).toBeInTheDocument();
    expect(hpInput).toHaveValue('');
    expect(hpInput).toHaveAttribute('tabindex', '-1');
    expect(hpInput).toHaveAttribute('autocomplete', 'off');
    expect(hpInput.closest('[aria-hidden="true"]')).not.toBeNull();

    // No Turnstile script injected when VITE_TURNSTILE_SITE_KEY is empty
    expect(document.querySelector('script[src*="challenges.cloudflare.com"]')).toBeNull();

    await user.type(screen.getByLabelText(/full name/i), 'Asha Verma');
    await user.type(screen.getByLabelText(/email address/i), 'asha@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'SpiceChef99');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith(
        '/api/auth/register',
        expect.objectContaining({
          username: 'Asha Verma',
          email: 'asha@example.com',
          password: 'SpiceChef99',
          hp: '',
          formTs: expect.any(Number),
        })
      );
    });

    const sentPayload = postSpy.mock.calls[0][1];
    expect(sentPayload.formTs).toBeGreaterThanOrEqual(beforeMount);
    expect(sentPayload.formTs).toBeLessThanOrEqual(Date.now() + 1000);
    expect(sentPayload.turnstileToken).toBeUndefined();
    expect(await screen.findByText('Dashboard Target')).toBeInTheDocument();
  });

  it('enforces password rules (min 8 chars, letters + numbers, no common passwords) and displays strength hint', async () => {
    const user = userEvent.setup();
    const postSpy = vi.spyOn(apiClient, 'post');

    // Unit checks on password evaluator
    expect(evaluatePasswordStrength('short1').valid).toBe(false);
    expect(evaluatePasswordStrength('onlyletters').valid).toBe(false);
    expect(evaluatePasswordStrength('123456789').valid).toBe(false);
    expect(evaluatePasswordStrength('password123').valid).toBe(false);
    expect(evaluatePasswordStrength('CraveLocal9!').valid).toBe(true);

    renderRoutes(
      ['/register'],
      <Routes>
        <Route path="/register" element={<Register />} />
      </Routes>
    );

    await user.type(screen.getByLabelText(/full name/i), 'Asha Verma');
    await user.type(screen.getByLabelText(/email address/i), 'asha@example.com');

    const pwInput = screen.getByLabelText(/^password$/i);
    const submitBtn = screen.getByRole('button', { name: /create account/i });

    // Too short (< 8 chars)
    await user.type(pwInput, 'abc12');
    await user.click(submitBtn);
    expect(screen.getByText(/password must be at least 8 characters/i)).toBeInTheDocument();
    expect(postSpy).not.toHaveBeenCalled();

    // Letters only (no numbers)
    await user.clear(pwInput);
    await user.type(pwInput, 'onlyletters');
    await user.click(submitBtn);
    expect(screen.getByText(/include both letters and numbers/i)).toBeInTheDocument();
    expect(postSpy).not.toHaveBeenCalled();

    // Common password
    await user.clear(pwInput);
    await user.type(pwInput, 'password123');
    await user.click(submitBtn);
    expect(screen.getByText(/too common/i)).toBeInTheDocument();
    expect(postSpy).not.toHaveBeenCalled();

    // Valid strong password shows strength label
    await user.clear(pwInput);
    await user.type(pwInput, 'CraveChef2026!');
    expect(screen.getByText(/^strong$/i)).toBeInTheDocument();
  });

  it('reads Retry-After on 429 Login response, disables submit during countdown, shows lockout message verbatim, and re-enables at 0', async () => {
    vi.useFakeTimers();

    const lockoutMsg = 'Account temporarily locked after failed sign-in attempts. Try again in 3 seconds.';
    vi.spyOn(apiClient, 'post').mockRejectedValueOnce(
      make429Error({ message: lockoutMsg, retryAfter: 3 })
    );

    renderRoutes(
      ['/login'],
      <Routes>
        <Route path="/login" element={<Login />} />
      </Routes>
    );

    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: 'rahul@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: 'WrongPass9' },
    });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    await vi.waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(lockoutMsg);
    });

    const submitBtn = screen.getByRole('button', { name: /try again in 3s/i });
    expect(submitBtn).toBeDisabled();

    // Tick 1s -> 2s remaining, still disabled
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByRole('button', { name: /try again in 2s/i })).toBeDisabled();

    // Tick remaining 2s one second at a time -> re-enabled
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByRole('button', { name: /try again in 1s/i })).toBeDisabled();

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByRole('button', { name: /^sign in$/i })).toBeEnabled();
  });

  it('reads Retry-After on 429 Register response and disables submit until countdown finishes', async () => {
    vi.useFakeTimers();
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', '');

    vi.spyOn(apiClient, 'post').mockRejectedValueOnce(
      make429Error({ message: 'Too many sign-up attempts.', retryAfter: 2 })
    );

    renderRoutes(
      ['/register'],
      <Routes>
        <Route path="/register" element={<Register />} />
      </Routes>
    );

    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: 'Asha' } });
    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: 'asha@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: 'SpiceChef99' },
    });
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));

    await vi.waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/too many sign-up attempts/i);
    });

    expect(screen.getByRole('button', { name: /try again in 2s/i })).toBeDisabled();

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByRole('button', { name: /try again in 1s/i })).toBeDisabled();

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByRole('button', { name: /^create account$/i })).toBeEnabled();
  });

  it('hides Pay Online option when VITE_RAZORPAY_KEY_ID is empty and defaults to COD with note', async () => {
    vi.stubEnv('VITE_RAZORPAY_KEY_ID', '');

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
        items: [{ productId: 'p1', productName: 'Masala Dosa', price: 150, quantity: 2 }],
      })
    );

    vi.spyOn(apiClient, 'get').mockResolvedValue({
      data: { data: { user: { id: 'u1', username: 'Rahul', email: 'rahul@example.com' } } },
    });

    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue({
      data: {
        success: true,
        data: {
          order: {
            _id: 'ORD-COD-ONLY',
            restaurantName: 'Dakshin Spice',
            items: [{ productId: 'p1', productName: 'Masala Dosa', price: 150, quantity: 2 }],
            paymentMethod: 'COD',
            paymentStatus: 'Pending',
            status: 'Processing',
            totalAmount: 315,
          },
        },
      },
    });

    const user = userEvent.setup();
    renderRoutes(
      ['/checkout'],
      <Routes>
        <Route path="/" element={<div>Home</div>} />
        <Route path="/checkout" element={<Checkout />} />
        <Route path="/order-success/:orderId" element={<div>Order Placed Target</div>} />
      </Routes>
    );

    // Pay Online radio is completely hidden
    expect(screen.queryByText(/pay online/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/cash on delivery/i)).toBeChecked();
    expect(screen.getByText(/online payment is currently unavailable/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/mobile number/i), '9876543210');
    await user.type(screen.getByLabelText(/street address/i), 'Flat 12, Boring Road');
    await user.type(screen.getByLabelText(/city/i), 'Patna');
    await user.type(screen.getByLabelText(/pincode/i), '800001');
    await user.click(screen.getByRole('button', { name: /place cod order · ₹315/i }));

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith(
        '/api/orders',
        expect.objectContaining({ paymentMethod: 'COD' }),
        expect.any(Object)
      );
    });
    expect(await screen.findByText('Order Placed Target')).toBeInTheDocument();
  });

  it('clears token, user session data (cart & saved address), data cache, poller, and socket on logout', async () => {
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
        items: [{ productId: 'p1', productName: 'Masala Dosa', price: 150, quantity: 1 }],
      })
    );
    localStorage.setItem(
      'saved_delivery_address_v1',
      JSON.stringify({ name: 'Rahul', phone: '9876543210', line1: 'Boring Road', city: 'Patna', pincode: '800001' })
    );
    seedCache('/api/orders/my', { items: [] });
    poller.register('logout-test', vi.fn());

    const socketDisconnectSpy = vi.spyOn(socketClient, 'disconnect');
    const pollerStopSpy = vi.spyOn(poller, 'stopAll');

    vi.spyOn(apiClient, 'get').mockResolvedValue({
      data: { data: { user: { id: 'u1', username: 'Rahul', email: 'rahul@example.com' } } },
    });

    const user = userEvent.setup();
    renderRoutes(
      ['/dashboard'],
      <Routes>
        <Route path="/" element={<div>Home After Logout</div>} />
        <Route path="/dashboard" element={<Dashboard />} />
      </Routes>
    );

    expect(await screen.findByText(/hello, rahul/i)).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: /sign out/i })[0]);

    expect(await screen.findByText('Home After Logout')).toBeInTheDocument();
    expect(localStorage.getItem(AUTH_TOKEN_KEY)).toBeNull();
    expect(localStorage.getItem(AUTH_USER_KEY)).toBeNull();
    expect(localStorage.getItem('saved_delivery_address_v1')).toBeNull();
    expect(JSON.parse(localStorage.getItem('food_cart_v1') || '{"items":[]}').items).toEqual([]);
    expect(getCachedData('/api/orders/my')).toBeUndefined();
    expect(pollerStopSpy).toHaveBeenCalled();
    expect(socketDisconnectSpy).toHaveBeenCalled();
  });

  it('sanitizes untrusted API text and blocks unsafe URLs', () => {
    expect(sanitizeText('<script>alert(1)</script>Masala Dosa')).toBe('Masala Dosa');
    expect(sanitizeText('<b>Bold</b> & <i>Crisp</i>')).toBe('Bold & Crisp');
    expect(sanitizeUrl('javascript:alert(1)')).toBe('');
    expect(sanitizeUrl('https://res.cloudinary.com/demo/image/upload/dosa.jpg')).toBe(
      'https://res.cloudinary.com/demo/image/upload/dosa.jpg'
    );

    const vendors = normalizeVendors({
      vendors: [
        {
          _id: 'v1',
          firmName: '<img src=x onerror=alert(1)>Royal Biryani',
          area: '<script>x()</script>Patna',
          image: 'javascript:alert(1)',
        },
      ],
    });
    expect(vendors[0].firmName).toBe('Royal Biryani');
    expect(vendors[0].area).toBe('Patna');
    expect(vendors[0].image).toBe('');

    const products = normalizeProducts({
      products: [
        {
          _id: 'p1',
          productName: '<b>Hyderabadi</b> Biryani',
          description: '<iframe src="evil"></iframe>Fragrant rice',
          price: 250,
          image: 'https://res.cloudinary.com/demo/image/upload/biryani.jpg',
        },
      ],
    });
    expect(products[0].productName).toBe('Hyderabadi Biryani');
    expect(products[0].description).toBe('Fragrant rice');
    expect(products[0].image).toContain('res.cloudinary.com');
  });
});
