import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ThemeProvider } from '../context/ThemeContext';
import { ToastProvider } from '../context/ToastContext';
import { AuthProvider } from '../context/AuthContext';
import { CartProvider } from '../context/CartContext';
import { VendorProvider } from '../context/VendorContext';
import Checkout from '../suby/pages/Checkout';
import OrderSuccess from '../suby/pages/OrderSuccess';
import apiClient, { AUTH_TOKEN_KEY, AUTH_USER_KEY } from '../api/client';

function seedAuthenticatedUser() {
  localStorage.setItem(AUTH_TOKEN_KEY, 'valid-jwt');
  localStorage.setItem(
    AUTH_USER_KEY,
    JSON.stringify({ id: 'u1', username: 'Rahul', email: 'rahul@example.com' })
  );
}

function seedCart() {
  localStorage.setItem(
    'food_cart_v1',
    JSON.stringify({
      restaurantId: 'rest-1',
      restaurantName: 'Dakshin Spice',
      items: [{ productId: 'p1', productName: 'Masala Dosa', price: 150, quantity: 2 }],
    })
  );
}

function renderCheckout() {
  return render(
    <MemoryRouter
      initialEntries={['/checkout']}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <CartProvider>
              <VendorProvider>
                <Routes>
                  <Route path="/" element={<div>Home Redirect Target</div>} />
                  <Route path="/checkout" element={<Checkout />} />
                  <Route path="/order-success/:orderId" element={<OrderSuccess />} />
                </Routes>
              </VendorProvider>
            </CartProvider>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </MemoryRouter>
  );
}

describe('Checkout validation, duplicate click protection, and Razorpay/COD flows', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_RAZORPAY_KEY_ID', 'rzp_test_mock_key');
    seedAuthenticatedUser();
    vi.spyOn(apiClient, 'get').mockImplementation((url) => {
      if (url.includes('/api/auth/me')) {
        return Promise.resolve({
          data: { data: { user: { id: 'u1', username: 'Rahul', email: 'rahul@example.com' } } },
        });
      }
      if (url.includes('/api/orders/')) {
        return Promise.resolve({
          data: {
            data: {
              order: {
                _id: 'ORD-100',
                restaurantId: 'rest-1',
                restaurantName: 'Dakshin Spice',
                items: [{ productId: 'p1', productName: 'Masala Dosa', price: 150, quantity: 2 }],
                address: { name: 'Rahul', phone: '9876543210', line1: 'Boring Road', city: 'Patna', pincode: '800001' },
                paymentMethod: 'COD',
                paymentStatus: 'Pending',
                status: 'Processing',
                totalAmount: 315,
              },
            },
          },
        });
      }
      return Promise.resolve({ data: { data: { vendors: [] } } });
    });
  });

  it('redirects empty cart checkout to home page', async () => {
    renderCheckout();
    expect(await screen.findByText('Home Redirect Target')).toBeInTheDocument();
  });

  it('shows inline validation errors for invalid delivery address', async () => {
    seedCart();
    const user = userEvent.setup();
    const postSpy = vi.spyOn(apiClient, 'post');

    renderCheckout();

    await user.clear(screen.getByLabelText(/full name/i));
    await user.type(screen.getByLabelText(/mobile number/i), '12345');
    await user.type(screen.getByLabelText(/pincode/i), '800');
    await user.click(screen.getByRole('button', { name: /pay ₹315 online/i }));

    expect(await screen.findByText(/recipient full name/i)).toBeInTheDocument();
    expect(screen.getByText(/valid 10-digit mobile number/i)).toBeInTheDocument();
    expect(screen.getByText(/house\/flat number/i)).toBeInTheDocument();
    expect(screen.getByText(/enter your city/i)).toBeInTheDocument();
    expect(screen.getByText(/valid 6-digit pincode/i)).toBeInTheDocument();
    expect(postSpy).not.toHaveBeenCalled();
  });

  it('prevents duplicate order creation on rapid double-click', async () => {
    seedCart();
    const user = userEvent.setup();

    let resolvePost;
    const postSpy = vi.spyOn(apiClient, 'post').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePost = resolve;
        })
    );

    renderCheckout();

    await user.type(screen.getByLabelText(/mobile number/i), '9876543210');
    await user.type(screen.getByLabelText(/street address/i), 'Flat 12, Boring Road');
    await user.type(screen.getByLabelText(/city/i), 'Patna');
    await user.type(screen.getByLabelText(/pincode/i), '800001');
    await user.click(screen.getByLabelText(/cash on delivery/i));

    const placeBtn = screen.getByRole('button', { name: /place cod order/i });
    await user.dblClick(placeBtn);

    expect(postSpy).toHaveBeenCalledTimes(1);

    resolvePost({
      data: {
        success: true,
        data: {
          order: {
            _id: 'ORD-100',
            restaurantName: 'Dakshin Spice',
            items: [{ productId: 'p1', productName: 'Masala Dosa', price: 150, quantity: 2 }],
            address: { name: 'Rahul', phone: '9876543210', line1: 'Flat 12, Boring Road', city: 'Patna', pincode: '800001' },
            paymentMethod: 'COD',
            paymentStatus: 'Pending',
            status: 'Processing',
            totalAmount: 315,
          },
        },
      },
    });

    expect(
      await screen.findByRole('heading', { name: /yay! your order is on its way/i })
    ).toBeInTheDocument();
  });

  it('handles Razorpay payment failure & popup cancel with Retry and Switch to COD recovery', async () => {
    seedCart();
    const user = userEvent.setup();

    vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          order: {
            _id: 'ORD-RZP-1',
            restaurantName: 'Dakshin Spice',
            items: [{ productId: 'p1', productName: 'Masala Dosa', price: 150, quantity: 2 }],
            paymentMethod: 'RAZORPAY',
            paymentStatus: 'Pending',
            status: 'Processing',
            totalAmount: 315,
          },
          razorpayOrder: { id: 'order_mock_1', amount: 31500, currency: 'INR' },
        },
      },
    });

    const patchSpy = vi.spyOn(apiClient, 'patch').mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          order: {
            _id: 'ORD-RZP-1',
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

    renderCheckout();

    await user.type(screen.getByLabelText(/mobile number/i), '9876543210');
    await user.type(screen.getByLabelText(/street address/i), 'Flat 12, Boring Road');
    await user.type(screen.getByLabelText(/city/i), 'Patna');
    await user.type(screen.getByLabelText(/pincode/i), '800001');
    await user.click(screen.getByRole('button', { name: /pay ₹315 online/i }));

    // In mock mode, MockRazorpayModal opens — simulate a payment failure
    const failBtn = await screen.findByRole('button', { name: /simulate payment failed/i });
    await user.click(failBtn);

    expect(
      await screen.findByRole('heading', {
        name: /payment didn't go through\. no worries, let's try again!/i,
      })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /retry payment/i })).toBeInTheDocument();

    // Switch to COD recovers seamlessly without duplicating the order
    await user.click(screen.getByRole('button', { name: /switch to cash on delivery/i }));

    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalledWith('/api/orders/ORD-RZP-1/payment-method', {
        paymentMethod: 'COD',
      });
    });

    expect(
      await screen.findByRole('heading', { name: /yay! your order is on its way/i })
    ).toBeInTheDocument();
  });

  it('verifies Razorpay payment via backend before marking order Paid and clearing cart', async () => {
    seedCart();
    const user = userEvent.setup();

    const postSpy = vi
      .spyOn(apiClient, 'post')
      .mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            order: {
              _id: 'ORD-RZP-PAID',
              restaurantName: 'Dakshin Spice',
              items: [{ productId: 'p1', productName: 'Masala Dosa', price: 150, quantity: 2 }],
              paymentMethod: 'RAZORPAY',
              paymentStatus: 'Pending',
              status: 'Processing',
              totalAmount: 315,
            },
            razorpayOrder: { id: 'order_mock_ok', amount: 31500, currency: 'INR' },
          },
        },
      })
      .mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            order: {
              _id: 'ORD-RZP-PAID',
              restaurantName: 'Dakshin Spice',
              items: [{ productId: 'p1', productName: 'Masala Dosa', price: 150, quantity: 2 }],
              paymentMethod: 'RAZORPAY',
              paymentStatus: 'Paid',
              status: 'Processing',
              totalAmount: 315,
            },
          },
        },
      });

    renderCheckout();

    await user.type(screen.getByLabelText(/mobile number/i), '9876543210');
    await user.type(screen.getByLabelText(/street address/i), 'Flat 12, Boring Road');
    await user.type(screen.getByLabelText(/city/i), 'Patna');
    await user.type(screen.getByLabelText(/pincode/i), '800001');
    await user.click(screen.getByRole('button', { name: /pay ₹315 online/i }));

    const paySuccessBtn = await screen.findByRole('button', { name: /simulate success/i });
    await user.click(paySuccessBtn);

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith(
        '/api/payment/verify',
        expect.objectContaining({
          orderId: 'ORD-RZP-PAID',
          razorpay_order_id: 'order_mock_ok',
        })
      );
    });

    expect(
      await screen.findByRole('heading', { name: /yay! your order is on its way/i })
    ).toBeInTheDocument();
  });
});
