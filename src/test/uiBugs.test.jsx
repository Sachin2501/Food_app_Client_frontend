import React, { useState } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ThemeProvider } from '../context/ThemeContext';
import { ToastProvider } from '../context/ToastContext';
import { AuthProvider } from '../context/AuthContext';
import { CartProvider } from '../context/CartContext';
import { VendorProvider } from '../context/VendorContext';
import Login from '../suby/pages/Login';
import Register from '../suby/pages/Register';
import LandingPage from '../suby/pages/LandingPage';
import TopBar from '../suby/components/TopBar';
import SearchField from '../components/SearchField';
import apiClient from '../api/client';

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

function ControlledSearchHarness() {
  const [value, setValue] = useState('');
  return (
    <SearchField
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onClear={() => setValue('')}
      placeholder="Search restaurants..."
      ariaLabel="Search restaurants"
    />
  );
}

describe('UI bug fixes: dark mode forms, search box, and Explore navigation', () => {
  beforeEach(() => {
    vi.spyOn(apiClient, 'get').mockResolvedValue({
      data: {
        success: true,
        data: {
          vendors: [
            {
              _id: 'v1',
              firmName: 'Dakshin Spice Tiffins',
              area: 'Boring Road',
              region: ['South-Indian'],
              deliveryTime: '25-30 mins',
              image: '',
            },
          ],
        },
      },
      headers: {},
    });
  });

  it('syncs colorScheme on theme toggle and ensures dark-mode focus/placeholder classes on Login & Register inputs', async () => {
    const user = userEvent.setup();

    renderWithProviders(
      ['/login'],
      <Routes>
        <Route
          path="/login"
          element={
            <>
              <TopBar />
              <Login />
            </>
          }
        />
        <Route path="/register" element={<Register />} />
      </Routes>
    );

    const toggleBtn = screen.getByRole('button', { name: /switch to dark mode/i });
    await user.click(toggleBtn);

    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe('dark');

    const emailInput = screen.getByLabelText(/email address/i);
    const passwordInput = screen.getByLabelText(/^password$/i);

    for (const input of [emailInput, passwordInput]) {
      expect(input.className).not.toContain('focus:bg-white');
      expect(input.className).toContain('dark:focus:bg-stone-800');
      expect(input.className).toContain('dark:text-stone-100');
      expect(input.className).toContain('dark:placeholder:text-stone-400');
    }

    await user.click(screen.getByRole('link', { name: /create an account/i }));
    const nameInput = await screen.findByLabelText(/full name/i);
    expect(nameInput.className).not.toContain('focus:bg-white');
    expect(nameInput.className).toContain('dark:focus:bg-stone-800');
  });

  it('renders SearchField as type="text" role="searchbox" with single Search icon and single Clear button that refocuses', async () => {
    const user = userEvent.setup();
    const { container } = render(<ControlledSearchHarness />);

    const searchbox = screen.getByRole('searchbox', { name: /search restaurants/i });
    expect(searchbox).toHaveAttribute('type', 'text');
    expect(searchbox).toHaveAttribute('inputmode', 'search');

    // Single left search icon (svg with aria-hidden)
    const svgsBefore = container.querySelectorAll('svg[aria-hidden="true"]');
    expect(svgsBefore.length).toBe(1);

    // Clear button hidden when empty
    expect(screen.queryByRole('button', { name: /clear search/i })).not.toBeInTheDocument();

    await user.type(searchbox, 'dosa');
    expect(searchbox).toHaveValue('dosa');

    const clearButtons = screen.getAllByRole('button', { name: /clear search/i });
    expect(clearButtons).toHaveLength(1);

    await user.click(clearButtons[0]);
    expect(searchbox).toHaveValue('');
    expect(document.activeElement).toBe(searchbox);
    expect(screen.queryByRole('button', { name: /clear search/i })).not.toBeInTheDocument();
  });

  it('scrolls to #restaurants and focuses its heading when clicking Explore on home page', async () => {
    const user = userEvent.setup();
    const scrollIntoViewMock = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoViewMock;

    renderWithProviders(
      ['/'],
      <Routes>
        <Route path="/" element={<LandingPage />} />
      </Routes>
    );

    const heading = await screen.findByRole('heading', { name: /restaurants with online delivery/i });
    expect(heading).toHaveAttribute('id', 'restaurants-heading');
    expect(heading).toHaveAttribute('tabindex', '-1');

    const exploreLink = screen.getByRole('link', { name: /^explore$/i });
    expect(exploreLink).toHaveAttribute('href', '/#restaurants');

    await user.click(exploreLink);

    expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(heading);
  });

  it('navigates from another page to /#restaurants, scrolls, focuses heading, and closes mobile menu', async () => {
    const user = userEvent.setup();
    const scrollIntoViewMock = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoViewMock;

    renderWithProviders(
      ['/other'],
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route
          path="/other"
          element={
            <>
              <TopBar />
              <div>Other Page</div>
            </>
          }
        />
      </Routes>
    );

    // Open mobile menu and click Explore inside it
    const menuBtn = screen.getByRole('button', { name: /open menu/i });
    await user.click(menuBtn);
    expect(screen.getByRole('navigation', { name: /mobile navigation/i })).toBeInTheDocument();

    const mobileExplore = screen
      .getByRole('navigation', { name: /mobile navigation/i })
      .querySelector('a[href="/#restaurants"]');
    expect(mobileExplore).not.toBeNull();

    await user.click(mobileExplore);

    const heading = await screen.findByRole('heading', { name: /restaurants with online delivery/i });
    await waitFor(() => {
      expect(scrollIntoViewMock).toHaveBeenCalled();
      expect(document.activeElement).toBe(heading);
    });
    expect(screen.queryByRole('navigation', { name: /mobile navigation/i })).not.toBeInTheDocument();
  });
});
