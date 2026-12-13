import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { FEES_CONFIG, formatCurrency } from '../config/fees';
import { scrollToRestaurants } from '../utils/scrollToRestaurants';

export default function Footer() {
  const { isAuthenticated } = useAuth();
  const { openDrawer } = useCart();
  const location = useLocation();
  const navigate = useNavigate();

  const handleRestaurantsClick = (e) => {
    e.preventDefault();
    if (location.pathname === '/') {
      if (window.location.hash !== '#restaurants') {
        window.history.replaceState(null, '', '/#restaurants');
      }
      scrollToRestaurants();
      return;
    }
    navigate('/#restaurants');
  };

  return (
    <footer className="mt-16 border-t border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
          <div className="md:col-span-5">
            <Link
              to="/"
              className="inline-flex min-h-[44px] items-center font-[var(--font-display)] text-xl font-bold tracking-tight text-stone-900 dark:text-stone-100"
            >
              Crave<span className="text-orange-700 dark:text-orange-400">Local</span>
            </Link>
            <p className="mt-2 max-w-sm text-sm leading-relaxed text-stone-600 dark:text-stone-400">
              Fresh tiffins &amp; meals from local kitchens, delivered hot with clear pricing and live order updates.
            </p>
          </div>

          <div className="md:col-span-3">
            <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
              Explore
            </h3>
            <ul className="mt-2 space-y-1 text-sm text-stone-600 dark:text-stone-400">
              <li>
                <a
                  href="/#restaurants"
                  onClick={handleRestaurantsClick}
                  className="inline-flex min-h-[44px] items-center transition-colors hover:text-orange-700 dark:hover:text-orange-400"
                >
                  Restaurants
                </a>
              </li>
              <li>
                <button
                  type="button"
                  onClick={openDrawer}
                  className="inline-flex min-h-[44px] items-center transition-colors hover:text-orange-700 dark:hover:text-orange-400"
                >
                  Open Cart
                </button>
              </li>
              {isAuthenticated ? (
                <>
                  <li>
                    <Link
                      to="/orders"
                      className="inline-flex min-h-[44px] items-center transition-colors hover:text-orange-700 dark:hover:text-orange-400"
                    >
                      Order History
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/dashboard"
                      className="inline-flex min-h-[44px] items-center transition-colors hover:text-orange-700 dark:hover:text-orange-400"
                    >
                      My Account
                    </Link>
                  </li>
                </>
              ) : (
                <>
                  <li>
                    <Link
                      to="/login"
                      className="inline-flex min-h-[44px] items-center transition-colors hover:text-orange-700 dark:hover:text-orange-400"
                    >
                      Sign In
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/register"
                      className="inline-flex min-h-[44px] items-center transition-colors hover:text-orange-700 dark:hover:text-orange-400"
                    >
                      Create Account
                    </Link>
                  </li>
                </>
              )}
            </ul>
          </div>

          <div className="md:col-span-4">
            <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
              Delivery &amp; Pricing
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-stone-600 dark:text-stone-400">
              <li>Daily hours: 7:00 AM – 11:30 PM</li>
              <li className="tabular-nums">
                Standard delivery: {formatCurrency(FEES_CONFIG.DELIVERY_FEE)} (Free above{' '}
                {formatCurrency(FEES_CONFIG.FREE_DELIVERY_THRESHOLD)})
              </li>
              <li>
                Payments:{' '}
                {import.meta.env.VITE_RAZORPAY_KEY_ID
                  ? 'Razorpay Online & Cash on Delivery'
                  : 'Cash on Delivery'}
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-center justify-between gap-3 border-t border-stone-200 pt-6 text-xs text-stone-500 sm:flex-row dark:border-stone-800 dark:text-stone-400">
          <p>&copy; {new Date().getFullYear()} CraveLocal</p>
          <p>Serving Patna &amp; nearby neighborhoods</p>
        </div>
      </div>
    </footer>
  );
}
