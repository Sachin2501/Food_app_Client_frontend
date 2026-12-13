import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ThemeProvider } from '../context/ThemeContext';
import { ToastProvider } from '../context/ToastContext';
import { AuthProvider } from '../context/AuthContext';
import { CartProvider } from '../context/CartContext';
import { VendorProvider } from '../context/VendorContext';
import Login from '../suby/pages/Login';
import Register from '../suby/pages/Register';
import Dashboard from '../suby/pages/Dashboard';
import ProtectedRoute from '../components/ProtectedRoute';
import apiClient, { AUTH_TOKEN_KEY, AUTH_USER_KEY } from '../api/client';

function renderWithProviders(initialEntries = ['/login']) {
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
                <Routes>
                  <Route path="/" element={<div>Home Page</div>} />
                  <Route path="/login" element={<Login />} />
                  <Route path="/register" element={<Register />} />
                  <Route
                    path="/dashboard"
                    element={
                      <ProtectedRoute>
                        <Dashboard />
                      </ProtectedRoute>
                    }
                  />
                </Routes>
              </VendorProvider>
            </CartProvider>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </MemoryRouter>
  );
}

describe('Auth flows, form validation, and expired token handling', () => {
  it('validates Login fields and blocks empty submission', async () => {
    const user = userEvent.setup();
    const postSpy = vi.spyOn(apiClient, 'post');
    vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { data: { vendors: [] } } });

    renderWithProviders(['/login']);

    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(screen.getByText(/please enter your email address/i)).toBeInTheDocument();
    expect(screen.getByText(/please enter your password/i)).toBeInTheDocument();
    expect(postSpy).not.toHaveBeenCalled();
  });

  it('validates Register fields and submits valid signup', async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { data: { vendors: [] } } });
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue({
      data: {
        success: true,
        message: 'Account created!',
        data: {
          token: 'jwt-test-123',
          user: { id: 'u1', username: 'Rahul', email: 'rahul@example.com', role: 'customer' },
        },
      },
    });

    renderWithProviders(['/register']);

    await user.click(screen.getByRole('button', { name: /create account/i }));
    expect(screen.getByText(/please enter your full name/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/full name/i), 'Rahul');
    await user.type(screen.getByLabelText(/email address/i), 'rahul@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'secret123');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith(
        '/api/auth/register',
        expect.objectContaining({
          username: 'Rahul',
          email: 'rahul@example.com',
          password: 'secret123',
          hp: '',
          formTs: expect.any(Number),
        })
      );
    });

    expect(await screen.findByText(/hello, rahul/i)).toBeInTheDocument();
  });

  it('auto-logs out and redirects to /login when token expires (auth:expired)', async () => {
    localStorage.setItem(AUTH_TOKEN_KEY, 'expired-jwt');
    localStorage.setItem(
      AUTH_USER_KEY,
      JSON.stringify({ id: 'u1', username: 'Rahul', email: 'rahul@example.com' })
    );

    vi.spyOn(apiClient, 'get').mockImplementation((url) => {
      if (url.includes('/api/auth/me')) {
        return Promise.resolve({
          data: {
            data: { user: { id: 'u1', username: 'Rahul', email: 'rahul@example.com' } },
          },
        });
      }
      return Promise.resolve({ data: { data: { vendors: [] } } });
    });

    renderWithProviders(['/dashboard']);

    expect(await screen.findByText(/hello, rahul/i)).toBeInTheDocument();

    act(() => {
      window.dispatchEvent(
        new CustomEvent('auth:expired', {
          detail: { message: 'Your session expired. Please sign in again.' },
        })
      );
    });

    expect(await screen.findByRole('heading', { name: /sign in to cravelocal/i })).toBeInTheDocument();
    expect(localStorage.getItem(AUTH_TOKEN_KEY)).toBeNull();
  });
});
