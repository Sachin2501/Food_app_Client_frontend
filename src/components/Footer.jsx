import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Bike,
  ChevronDown,
  Clock,
  CreditCard,
  MapPin,
  ShoppingBag,
  UtensilsCrossed,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { FEES_CONFIG, formatCurrency } from '../config/fees';
import { scrollToRestaurants } from '../utils/scrollToRestaurants';
import BackToTop from './BackToTop';

const LINK_CLASS =
  'group relative inline-flex min-h-[44px] items-center gap-1.5 text-sm text-stone-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-700 hover:text-orange-700 dark:text-stone-300 dark:hover:text-orange-400 dark:focus-visible:outline-orange-400 motion-safe:transition-colors motion-safe:duration-200 motion-reduce:transition-none';

const LINK_LABEL_CLASS =
  'relative inline-block py-0.5 after:absolute after:bottom-0 after:left-0 after:h-[1.5px] after:w-full after:origin-left after:scale-x-0 after:bg-orange-700 group-hover:after:scale-x-100 dark:after:bg-orange-400 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:translate-x-0.5 motion-safe:after:transition-transform motion-safe:after:duration-200 motion-reduce:transform-none motion-reduce:transition-none motion-reduce:after:transition-none';

function FooterSection({ id, title, isOpen, onToggle, className = '', children }) {
  return (
    <div className={`border-b border-stone-200 md:border-b-0 dark:border-stone-800 ${className}`}>
      {/* Mobile accordion trigger */}
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-controls={`footer-section-${id}`}
        className="flex min-h-[52px] w-full items-center justify-between gap-3 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-700 md:hidden dark:focus-visible:outline-orange-400"
      >
        <span className="text-sm font-bold text-stone-900 dark:text-stone-100">
          {title}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-stone-600 dark:text-stone-400 motion-safe:transition-transform motion-safe:duration-200 motion-reduce:transition-none ${
            isOpen ? 'rotate-180 text-orange-700 dark:text-orange-400' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {/* Desktop/tablet heading */}
      <h3 className="hidden text-sm font-bold text-stone-900 md:block dark:text-stone-100">
        {title}
      </h3>

      {/* Section body: collapsible on mobile, always visible on md+ */}
      <div
        id={`footer-section-${id}`}
        className={`${isOpen ? 'block pb-4' : 'hidden'} md:mt-3 md:block md:pb-0`}
      >
        {children}
      </div>
    </div>
  );
}

export default function Footer() {
  const { isAuthenticated } = useAuth();
  const { itemCount, openDrawer } = useCart();
  const location = useLocation();
  const navigate = useNavigate();
  const [openSections, setOpenSections] = useState({
    explore: false,
    account: false,
    delivery: false,
  });

  const currentYear = new Date().getFullYear();
  const hasRazorpay = Boolean(import.meta.env.VITE_RAZORPAY_KEY_ID);

  const toggleSection = (key) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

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
    <>
      <footer className="mt-16 overflow-x-clip border-t border-stone-200 bg-stone-100 text-stone-900 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-100">
        <div className="mx-auto max-w-7xl px-4 pt-10 pb-[calc(4.75rem+env(safe-area-inset-bottom))] sm:px-6 sm:pb-8 lg:px-8">
          <div className="grid grid-cols-1 gap-2 md:grid-cols-12 md:gap-8">
            {/* Brand column */}
            <div className="pb-6 md:col-span-4 md:pb-0">
              <Link
                to="/"
                className="group inline-flex min-h-[44px] items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-700 dark:focus-visible:outline-orange-400"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-orange-200 bg-orange-50 text-orange-700 group-active:scale-95 dark:border-orange-500/30 dark:bg-orange-500/15 dark:text-orange-400 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-105 motion-reduce:transform-none motion-reduce:transition-none">
                  <UtensilsCrossed className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="font-[var(--font-display)] text-xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
                  Crave<span className="text-orange-700 dark:text-orange-400">Local</span>
                </span>
              </Link>

              <p className="mt-3 max-w-sm text-sm leading-relaxed text-stone-600 dark:text-stone-400">
                Fresh tiffins &amp; meals from local kitchens.
              </p>

              {/* Quick actions (strictly real actions, no placeholder links) */}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <a
                  href="/#restaurants"
                  onClick={handleRestaurantsClick}
                  className="group inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-stone-300 bg-white px-3.5 text-sm font-bold text-stone-800 hover:border-orange-700 hover:text-orange-700 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100 dark:hover:border-orange-400 dark:hover:text-orange-400 dark:focus-visible:outline-orange-400 motion-safe:transition-all motion-safe:duration-200 motion-reduce:transform-none motion-reduce:transition-none"
                >
                  <MapPin
                    className="h-4 w-4 shrink-0 text-orange-700 dark:text-orange-400 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-110 motion-reduce:transform-none motion-reduce:transition-none"
                    aria-hidden="true"
                  />
                  <span>Browse kitchens</span>
                </a>

                <button
                  type="button"
                  onClick={openDrawer}
                  aria-label={`Open cart${itemCount > 0 ? `, ${itemCount} items` : ''}`}
                  className="group inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-stone-300 bg-white px-3.5 text-sm font-bold text-stone-800 hover:border-orange-700 hover:text-orange-700 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100 dark:hover:border-orange-400 dark:hover:text-orange-400 dark:focus-visible:outline-orange-400 motion-safe:transition-all motion-safe:duration-200 motion-reduce:transform-none motion-reduce:transition-none"
                >
                  <ShoppingBag
                    className="h-4 w-4 shrink-0 text-orange-700 dark:text-orange-400 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-110 motion-reduce:transform-none motion-reduce:transition-none"
                    aria-hidden="true"
                  />
                  <span>Cart</span>
                  {itemCount > 0 && (
                    <span className="rounded-lg bg-orange-700 px-1.5 py-0.5 text-xs font-bold tabular-nums text-white dark:bg-orange-500 dark:text-stone-950">
                      {itemCount}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {/* Explore links */}
            <FooterSection
              id="explore"
              title="Explore"
              isOpen={openSections.explore}
              onToggle={() => toggleSection('explore')}
              className="border-t md:col-span-2 md:border-t-0"
            >
              <ul className="space-y-0.5">
                <li>
                  <Link to="/" className={LINK_CLASS}>
                    <span className={LINK_LABEL_CLASS}>Home</span>
                  </Link>
                </li>
                <li>
                  <a
                    href="/#restaurants"
                    onClick={handleRestaurantsClick}
                    className={LINK_CLASS}
                  >
                    <span className={LINK_LABEL_CLASS}>Restaurants</span>
                  </a>
                </li>
                <li>
                  <button type="button" onClick={openDrawer} className={LINK_CLASS}>
                    <span className={LINK_LABEL_CLASS}>Open Cart</span>
                  </button>
                </li>
              </ul>
            </FooterSection>

            {/* Account links (auth-aware, real routes only) */}
            <FooterSection
              id="account"
              title="Account"
              isOpen={openSections.account}
              onToggle={() => toggleSection('account')}
              className="md:col-span-3"
            >
              <ul className="space-y-0.5">
                {isAuthenticated ? (
                  <>
                    <li>
                      <Link to="/orders" className={LINK_CLASS}>
                        <span className={LINK_LABEL_CLASS}>Order History</span>
                      </Link>
                    </li>
                    <li>
                      <Link to="/dashboard" className={LINK_CLASS}>
                        <span className={LINK_LABEL_CLASS}>Account Dashboard</span>
                      </Link>
                    </li>
                    <li>
                      <Link to="/account" className={LINK_CLASS}>
                        <span className={LINK_LABEL_CLASS}>Profile &amp; Password</span>
                      </Link>
                    </li>
                    <li>
                      <Link to="/checkout" className={LINK_CLASS}>
                        <span className={LINK_LABEL_CLASS}>Checkout</span>
                      </Link>
                    </li>
                  </>
                ) : (
                  <>
                    <li>
                      <Link to="/login" className={LINK_CLASS}>
                        <span className={LINK_LABEL_CLASS}>Sign In</span>
                      </Link>
                    </li>
                    <li>
                      <Link to="/register" className={LINK_CLASS}>
                        <span className={LINK_LABEL_CLASS}>Create Account</span>
                      </Link>
                    </li>
                    <li>
                      <Link to="/forgot-password" className={LINK_CLASS}>
                        <span className={LINK_LABEL_CLASS}>Forgot Password</span>
                      </Link>
                    </li>
                  </>
                )}
              </ul>
            </FooterSection>

            {/* Delivery Info block (live values from config) */}
            <FooterSection
              id="delivery"
              title="Delivery Info"
              isOpen={openSections.delivery}
              onToggle={() => toggleSection('delivery')}
              className="md:col-span-3"
            >
              <ul className="space-y-2.5 text-sm text-stone-700 dark:text-stone-300">
                <li className="flex items-start gap-2.5">
                  <MapPin
                    className="mt-0.5 h-4 w-4 shrink-0 text-orange-700 dark:text-orange-400"
                    aria-hidden="true"
                  />
                  <span>Serving Patna &amp; nearby neighborhoods</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Clock
                    className="mt-0.5 h-4 w-4 shrink-0 text-orange-700 dark:text-orange-400"
                    aria-hidden="true"
                  />
                  <span>Daily hours: 7:00 AM – 11:30 PM</span>
                </li>
                <li className="flex items-start gap-2.5 tabular-nums">
                  <Bike
                    className="mt-0.5 h-4 w-4 shrink-0 text-orange-700 dark:text-orange-400"
                    aria-hidden="true"
                  />
                  <span>
                    Standard delivery: {formatCurrency(FEES_CONFIG.DELIVERY_FEE)} (Free above{' '}
                    {formatCurrency(FEES_CONFIG.FREE_DELIVERY_THRESHOLD)})
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CreditCard
                    className="mt-0.5 h-4 w-4 shrink-0 text-orange-700 dark:text-orange-400"
                    aria-hidden="true"
                  />
                  <span>
                    Payments: {hasRazorpay ? 'Razorpay Online & Cash on Delivery' : 'Cash on Delivery'}
                  </span>
                </li>
              </ul>
            </FooterSection>
          </div>

          {/* Bottom bar */}
          <div className="mt-6 flex flex-col items-start justify-between gap-3 pt-4 text-xs text-stone-600 sm:flex-row sm:items-center sm:pr-14 md:mt-8 md:border-t md:border-stone-200 md:pt-6 dark:text-stone-400 dark:md:border-stone-800">
            <p className="tabular-nums">&copy; {currentYear} CraveLocal. All rights reserved.</p>
            <nav aria-label="Footer quick links" className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <Link
                to="/"
                className="inline-flex min-h-[44px] min-w-[44px] items-center hover:text-orange-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-700 sm:min-h-[32px] dark:hover:text-orange-400 dark:focus-visible:outline-orange-400 motion-safe:transition-colors motion-safe:duration-200 motion-reduce:transition-none"
              >
                Home
              </Link>
              <a
                href="/#restaurants"
                onClick={handleRestaurantsClick}
                className="inline-flex min-h-[44px] items-center hover:text-orange-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-700 sm:min-h-[32px] dark:hover:text-orange-400 dark:focus-visible:outline-orange-400 motion-safe:transition-colors motion-safe:duration-200 motion-reduce:transition-none"
              >
                Restaurants
              </a>
              <Link
                to={isAuthenticated ? '/account' : '/login'}
                className="inline-flex min-h-[44px] min-w-[44px] items-center hover:text-orange-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-700 sm:min-h-[32px] dark:hover:text-orange-400 dark:focus-visible:outline-orange-400 motion-safe:transition-colors motion-safe:duration-200 motion-reduce:transition-none"
              >
                {isAuthenticated ? 'Account' : 'Sign In'}
              </Link>
            </nav>
          </div>
        </div>
      </footer>

      <BackToTop />
    </>
  );
}
