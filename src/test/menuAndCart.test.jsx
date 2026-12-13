import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ThemeProvider } from '../context/ThemeContext';
import { ToastProvider } from '../context/ToastContext';
import { AuthProvider } from '../context/AuthContext';
import { CartProvider, useCart } from '../context/CartContext';
import { VendorProvider } from '../context/VendorContext';
import ProductMenu from '../suby/components/ProductMenu';
import LandingPage from '../suby/pages/LandingPage';
import ConfirmDialog from '../components/ConfirmDialog';
import CartDrawer from '../components/CartDrawer';
import apiClient from '../api/client';

function TestShell({ children }) {
  const { pendingSwitch, confirmRestaurantSwitch, cancelRestaurantSwitch } = useCart();
  return (
    <>
      {children}
      <CartDrawer />
      <ConfirmDialog
        open={Boolean(pendingSwitch)}
        title="Replace cart items?"
        message={
          pendingSwitch
            ? `Your cart has items from ${pendingSwitch.currentRestaurantName}. Clear it and add from ${pendingSwitch.restaurant.name}?`
            : ''
        }
        confirmLabel="Clear & Add"
        cancelLabel="Keep current cart"
        onConfirm={confirmRestaurantSwitch}
        onCancel={cancelRestaurantSwitch}
      />
    </>
  );
}

function renderApp(initialEntries) {
  return render(
    <MemoryRouter
      initialEntries={initialEntries}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <CartProvider>
              <VendorProvider>
                <TestShell>
                  <Routes>
                    <Route path="/" element={<LandingPage />} />
                    <Route path="/products/:firmId/:firmName" element={<ProductMenu />} />
                  </Routes>
                </TestShell>
              </VendorProvider>
            </CartProvider>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </MemoryRouter>
  );
}

describe('Menu, cart rules, long names, slow network, and backend down', () => {
  it('disables ADD for unavailable items and handles long dish names cleanly', async () => {
    const longDishName =
      'Super Deluxe Extra Crispy Ghee Roast Mysore Masala Dosa Served With Five Traditional Homemade Chutneys And Drumstick Sambar';

    vi.spyOn(apiClient, 'get').mockImplementation((url) => {
      if (url.includes('/api/products/')) {
        return Promise.resolve({
          data: {
            success: true,
            data: {
              products: [
                {
                  _id: 'p-long',
                  productName: longDishName,
                  price: 185,
                  description: 'Freshly prepared to order',
                  isAvailable: true,
                },
                {
                  _id: 'p-soldout',
                  productName: 'Mysore Bonda',
                  price: 90,
                  description: 'Out of stock',
                  isAvailable: false,
                },
              ],
            },
          },
        });
      }
      return Promise.resolve({ data: { data: { vendors: [] } } });
    });

    const user = userEvent.setup();
    renderApp(['/products/rest-1/Dakshin%20Spice']);

    expect(await screen.findByRole('heading', { name: longDishName })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /unavailable/i })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: /^add$/i }));

    // Cart count updates and persists to localStorage
    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem('food_cart_v1'));
      expect(saved.items).toHaveLength(1);
      expect(saved.items[0].productId).toBe('p-long');
    });
  });

  it('prompts confirmation when adding from a second restaurant (one-restaurant rule)', async () => {
    localStorage.setItem(
      'food_cart_v1',
      JSON.stringify({
        restaurantId: 'rest-a',
        restaurantName: 'Restaurant A',
        items: [{ productId: 'old-1', productName: 'Idli', price: 80, quantity: 1 }],
      })
    );

    vi.spyOn(apiClient, 'get').mockImplementation((url) => {
      if (url.includes('/api/products/rest-b')) {
        return Promise.resolve({
          data: {
            data: {
              products: [{ _id: 'new-1', productName: 'Paneer Paratha', price: 160, isAvailable: true }],
            },
          },
        });
      }
      return Promise.resolve({ data: { data: { vendors: [] } } });
    });

    const user = userEvent.setup();
    renderApp(['/products/rest-b/Restaurant%20B']);

    const addBtn = await screen.findByRole('button', { name: /^add$/i });
    await user.click(addBtn);

    expect(
      await screen.findByText(/your cart has items from restaurant a\. clear it and add from restaurant b\?/i)
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /clear & add/i }));

    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem('food_cart_v1'));
      expect(saved.restaurantId).toBe('rest-b');
      expect(saved.items[0].productId).toBe('new-1');
    });
  });

  it('shows friendly error with Retry when backend is down and shows cold-start notice on slow network', async () => {
    vi.spyOn(apiClient, 'get').mockRejectedValue(new Error('Network Error'));

    renderApp(['/']);

    expect(
      await screen.findByText(/we couldn't connect to the kitchen right now/i)
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /retry loading restaurants/i })).toBeInTheDocument();

    act(() => {
      window.dispatchEvent(new CustomEvent('api:cold-start', { detail: { active: true } }));
    });

    expect(await screen.findByText(/waking up the kitchen/i)).toBeInTheDocument();
  });
});
