import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { m } from 'framer-motion';
import { ShoppingBag, Sun, Moon, User, LogOut, Menu, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useTheme } from '../../context/ThemeContext';
import { useVendors } from '../../context/VendorContext';
import SearchField from '../../components/SearchField';
import { scrollToRestaurants } from '../../utils/scrollToRestaurants';

const TopBar = () => {
  const { user, role, isAuthenticated, isVendor, logout } = useAuth();
  const { itemCount, openDrawer } = useCart();
  const { isDark, toggleTheme } = useTheme();
  const { searchQuery, setSearchQuery } = useVendors();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Close mobile navigation drawer on route change
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname, location.hash]);

  const handleSearchChange = (e) => {
    const val = e.target.value;
    setSearchQuery(val);
    if (location.pathname !== '/' && val.trim().length > 0) {
      navigate('/');
    }
  };

  const handleExploreClick = (e) => {
    e.preventDefault();
    setMobileMenuOpen(false);

    if (location.pathname === '/') {
      if (window.location.hash !== '#restaurants') {
        window.history.replaceState(null, '', '/#restaurants');
      }
      scrollToRestaurants();
      return;
    }

    navigate('/#restaurants');
  };

  const isExploreActive = location.pathname === '/' && (!location.hash || location.hash === '#restaurants');
  const isAdmin = Boolean(isAuthenticated && role === 'admin');
  const showRestaurantPartner = !isVendor && !isAdmin;
  const isPartnerActive =
    location.pathname === '/register' &&
    new URLSearchParams(location.search).get('role') === 'vendor';

  return (
    <header className="sticky top-0 z-40 border-b border-stone-200 bg-white transition-colors dark:border-stone-800 dark:bg-stone-950">
      <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between gap-2 sm:gap-4">
          {/* Brand Wordmark */}
          <Link
            to="/"
            className="inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap font-[var(--font-display)] text-lg font-bold tracking-tight text-stone-900 sm:text-xl dark:text-stone-100"
          >
            Crave<span className="text-orange-700 dark:text-orange-400">Local</span>
          </Link>

          {/* Desktop Search (xl+) + Nav Links (md+) */}
          <div className="hidden min-w-0 flex-1 items-center justify-center gap-3 md:flex lg:gap-6">
            <div className="hidden min-w-0 flex-1 max-w-md xl:block">
              <SearchField
                value={searchQuery}
                onChange={handleSearchChange}
                onClear={() => setSearchQuery('')}
                placeholder="Search restaurants, cuisines, or areas..."
                ariaLabel="Search restaurants, cuisines, or areas"
                inputClassName="py-2"
              />
            </div>

            <nav aria-label="Primary navigation" className="flex shrink-0 items-center gap-1.5 text-sm font-bold lg:gap-4">
              <a
                href="/#restaurants"
                onClick={handleExploreClick}
                className={`inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-lg px-1.5 active:scale-95 hover:text-orange-700 lg:px-2 dark:hover:text-orange-400 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none ${
                  isExploreActive
                    ? 'text-orange-700 dark:text-orange-400'
                    : 'text-stone-700 dark:text-stone-300'
                }`}
              >
                Explore
              </a>
              {isAuthenticated && (
                <>
                  <Link
                    to="/orders"
                    className={`inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-lg px-1.5 active:scale-95 hover:text-orange-700 lg:px-2 dark:hover:text-orange-400 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none ${
                      location.pathname.startsWith('/orders') || location.pathname.startsWith('/order-success')
                        ? 'text-orange-700 dark:text-orange-400'
                        : 'text-stone-700 dark:text-stone-300'
                    }`}
                  >
                    Orders
                  </Link>
                  <Link
                    to="/dashboard"
                    className={`hidden min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-lg px-1.5 active:scale-95 hover:text-orange-700 lg:inline-flex lg:px-2 dark:hover:text-orange-400 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none ${
                      location.pathname === '/dashboard'
                        ? 'text-orange-700 dark:text-orange-400'
                        : 'text-stone-700 dark:text-stone-300'
                    }`}
                  >
                    Account
                  </Link>
                </>
              )}
              {isVendor && (
                <Link
                  to="/vendor"
                  className={`inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-lg px-1.5 active:scale-95 hover:text-orange-700 lg:px-2 dark:hover:text-orange-400 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none ${
                    location.pathname.startsWith('/vendor')
                      ? 'text-orange-700 dark:text-orange-400'
                      : 'text-stone-700 dark:text-stone-300'
                  }`}
                >
                  Restaurant Dashboard
                </Link>
              )}
              {showRestaurantPartner && (
                <Link
                  to="/register?role=vendor"
                  className={`inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-lg px-3 text-sm font-bold active:scale-95 hover:bg-stone-100 dark:hover:bg-stone-800 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none ${
                    isPartnerActive
                      ? 'text-orange-700 dark:text-orange-400'
                      : 'text-stone-700 dark:text-stone-200'
                  }`}
                >
                  For Restaurants
                </Link>
              )}
            </nav>
          </div>

          {/* Right Actions (all >= 44px touch targets; clean fit at 320px) */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <m.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="flex h-11 w-11 items-center justify-center rounded-lg border border-stone-200 text-stone-700 active:scale-95 hover:bg-stone-100 hover:text-stone-900 dark:border-stone-800 dark:text-stone-300 dark:hover:bg-stone-800 dark:hover:text-stone-100 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
            >
              {isDark ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
            </m.button>

            <m.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={openDrawer}
              aria-label={`Open cart, ${itemCount} items`}
              title="Open cart"
              className="relative flex h-11 min-w-[44px] items-center justify-center gap-1.5 rounded-lg border border-stone-200 px-2.5 text-sm font-bold text-stone-800 active:scale-95 hover:border-orange-700 hover:bg-stone-50 sm:gap-2 sm:px-3 dark:border-stone-800 dark:text-stone-100 dark:hover:border-orange-400 dark:hover:bg-stone-900 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
            >
              <ShoppingBag className="h-4 w-4 shrink-0 text-orange-700 dark:text-orange-400" aria-hidden="true" />
              <span className="hidden whitespace-nowrap sm:inline md:hidden lg:inline">Cart</span>
              <m.span
                key={itemCount}
                initial={{ scale: 1.35 }}
                animate={{ scale: 1 }}
                transition={{ duration: 0.18 }}
                className="min-w-[1rem] text-center text-xs font-bold tabular-nums text-orange-700 dark:text-orange-400"
              >
                {itemCount}
              </m.span>
            </m.button>

            {/* Desktop Auth Actions */}
            {isAuthenticated ? (
              <div className="hidden items-center gap-2 md:flex">
                <Link
                  to="/dashboard"
                  aria-label="Account dashboard"
                  title="Account dashboard"
                  className="flex h-11 min-w-[44px] items-center justify-center gap-2 rounded-lg bg-stone-100 px-3 text-sm font-bold text-stone-800 active:scale-95 hover:bg-stone-200 dark:bg-stone-800 dark:text-stone-100 dark:hover:bg-stone-700 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
                >
                  <User className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="max-w-[76px] truncate lg:max-w-[96px]">{user?.username || 'Account'}</span>
                </Link>
                <button
                  type="button"
                  onClick={() => logout('/')}
                  aria-label="Sign out"
                  title="Sign out"
                  className="flex h-11 w-11 items-center justify-center rounded-lg border border-stone-200 text-stone-700 active:scale-95 hover:border-red-300 hover:bg-red-50 hover:text-red-700 dark:border-stone-800 dark:text-stone-300 dark:hover:border-red-800 dark:hover:bg-red-950/40 dark:hover:text-red-400 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <div className="hidden items-center gap-2 md:flex">
                <Link
                  to="/login"
                  className="inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-lg px-3 text-sm font-bold text-stone-700 active:scale-95 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
                >
                  Sign in
                </Link>
                <Link
                  to="/register"
                  className="inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-lg bg-orange-700 px-3.5 text-sm font-bold text-white active:scale-95 hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
                >
                  Sign up
                </Link>
              </div>
            )}

            {/* Mobile Menu Toggle */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-menu"
              className="flex h-11 w-11 items-center justify-center rounded-lg border border-stone-200 text-stone-700 active:scale-95 hover:bg-stone-100 md:hidden dark:border-stone-800 dark:text-stone-200 dark:hover:bg-stone-800 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
            </button>
          </div>
        </div>

        {/* Below-xl Search Bar (keeps search spacious and prevents md/lg nav overflow) */}
        <div className="pb-3 xl:hidden">
          <SearchField
            value={searchQuery}
            onChange={handleSearchChange}
            onClear={() => setSearchQuery('')}
            placeholder="Search restaurants or cuisines..."
            ariaLabel="Search restaurants or cuisines"
            inputClassName="py-2.5"
          />
        </div>

        {/* Mobile Navigation Menu */}
        {mobileMenuOpen && (
          <nav
            id="mobile-nav-menu"
            aria-label="Mobile navigation"
            className="border-t border-stone-200 py-3 md:hidden dark:border-stone-800"
          >
            <div className="flex flex-col gap-1">
              <a
                href="/#restaurants"
                onClick={handleExploreClick}
                className={`flex min-h-[44px] items-center rounded-lg px-3 text-sm font-bold transition-colors hover:bg-stone-100 dark:hover:bg-stone-900 ${
                  isExploreActive
                    ? 'text-orange-700 dark:text-orange-400'
                    : 'text-stone-800 dark:text-stone-200'
                }`}
              >
                Explore
              </a>

              {isAuthenticated ? (
                <>
                  <Link
                    to="/orders"
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex min-h-[44px] items-center rounded-lg px-3 text-sm font-bold transition-colors hover:bg-stone-100 dark:hover:bg-stone-900 ${
                      location.pathname.startsWith('/orders') || location.pathname.startsWith('/order-success')
                        ? 'text-orange-700 dark:text-orange-400'
                        : 'text-stone-800 dark:text-stone-200'
                    }`}
                  >
                    Orders
                  </Link>
                  <Link
                    to="/dashboard"
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex min-h-[44px] items-center rounded-lg px-3 text-sm font-bold transition-colors hover:bg-stone-100 dark:hover:bg-stone-900 ${
                      location.pathname === '/dashboard'
                        ? 'text-orange-700 dark:text-orange-400'
                        : 'text-stone-800 dark:text-stone-200'
                    }`}
                  >
                    Account ({user?.username || 'Profile'})
                  </Link>
                  {isVendor && (
                    <Link
                      to="/vendor"
                      onClick={() => setMobileMenuOpen(false)}
                      className={`flex min-h-[44px] items-center rounded-lg px-3 text-sm font-bold active:scale-[0.98] hover:bg-stone-100 active:bg-stone-200/80 dark:hover:bg-stone-900 dark:active:bg-stone-800 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none ${
                        location.pathname.startsWith('/vendor')
                          ? 'text-orange-700 dark:text-orange-400'
                          : 'text-stone-800 dark:text-stone-200'
                      }`}
                    >
                      Restaurant Dashboard
                    </Link>
                  )}
                  {showRestaurantPartner && (
                    <Link
                      to="/register?role=vendor"
                      onClick={() => setMobileMenuOpen(false)}
                      className={`flex min-h-[44px] items-center rounded-lg px-3 text-sm font-bold active:scale-[0.98] hover:bg-stone-100 active:bg-stone-200/80 dark:hover:bg-stone-900 dark:active:bg-stone-800 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none ${
                        isPartnerActive
                          ? 'text-orange-700 dark:text-orange-400'
                          : 'text-stone-800 dark:text-stone-200'
                      }`}
                    >
                      For Restaurants
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      logout('/');
                    }}
                    className="flex min-h-[44px] w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-bold text-red-700 active:scale-[0.98] hover:bg-red-50 active:bg-red-100 dark:text-red-400 dark:hover:bg-red-950/40 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    Sign out
                  </button>
                </>
              ) : (
                <>
                  {showRestaurantPartner && (
                    <Link
                      to="/register?role=vendor"
                      onClick={() => setMobileMenuOpen(false)}
                      className={`flex min-h-[44px] items-center rounded-lg px-3 text-sm font-bold active:scale-[0.98] hover:bg-stone-100 active:bg-stone-200/80 dark:hover:bg-stone-900 dark:active:bg-stone-800 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none ${
                        isPartnerActive
                          ? 'text-orange-700 dark:text-orange-400'
                          : 'text-stone-800 dark:text-stone-200'
                      }`}
                    >
                      For Restaurants
                    </Link>
                  )}
                  <div className="mt-2 grid grid-cols-2 gap-2 border-t border-stone-200 pt-2 dark:border-stone-800">
                  <Link
                    to="/login"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex min-h-[44px] items-center justify-center rounded-lg border border-stone-300 px-3 text-sm font-bold text-stone-800 transition-colors hover:bg-stone-100 dark:border-stone-700 dark:text-stone-100 dark:hover:bg-stone-800"
                  >
                    Sign in
                  </Link>
                  <Link
                    to="/register"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex min-h-[44px] items-center justify-center rounded-lg bg-orange-700 px-3 text-sm font-bold text-white transition-colors hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500"
                  >
                    Sign up
                  </Link>
                </div>
                </>
              )}
            </div>
          </nav>
        )}
      </div>
    </header>
  );
};

export default TopBar;