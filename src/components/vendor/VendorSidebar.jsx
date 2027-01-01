import React, { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowLeft,
  ClipboardList,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Store,
  User,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import FoodImage from '../FoodImage';
import { VendorApprovalBadge } from './VendorStatusBadge';

export const VENDOR_NAV_ITEMS = [
  { to: '/vendor', label: 'Dashboard', icon: LayoutDashboard, exact: true },
  { to: '/vendor/restaurant', label: 'My Restaurant', icon: Store, exact: false },
  { to: '/vendor/items', label: 'Food Items', icon: UtensilsCrossed, exact: false },
  { to: '/vendor/orders', label: 'Orders', icon: ClipboardList, exact: false },
  { to: '/vendor/payments', label: 'Payments', icon: CreditCard, exact: false },
  { to: '/vendor/profile', label: 'Profile', icon: User, exact: false },
];

function SidebarContent({ restaurant, onNavigate, onLogout, showCloseButton, onClose }) {
  const { pathname } = useLocation();

  return (
    <div className="flex h-full flex-col bg-white dark:bg-stone-900">
      {/* Brand + Restaurant identity */}
      <div className="flex items-center justify-between gap-2 border-b border-stone-200 px-4 py-4 dark:border-stone-800">
        <Link
          to="/vendor"
          onClick={onNavigate}
          className="inline-flex min-h-[44px] min-w-0 items-center gap-2 font-[var(--font-display)] text-lg font-bold tracking-tight text-stone-900 dark:text-stone-100"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-700 text-white dark:bg-orange-600">
            <Store className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="truncate">
            Crave<span className="text-orange-700 dark:text-orange-400">Partner</span>
          </span>
        </Link>
        {showCloseButton && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-900 lg:hidden dark:text-stone-300 dark:hover:bg-stone-800 dark:hover:text-stone-100"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Restaurant summary */}
      <div className="border-b border-stone-200 px-4 py-4 dark:border-stone-800">
        {restaurant ? (
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-stone-200 bg-stone-100 dark:border-stone-700 dark:bg-stone-800">
              <FoodImage
                src={restaurant.image}
                alt={restaurant.firmName}
                fallbackTitle={restaurant.firmName}
                width={44}
                height={44}
                className="h-full w-full object-cover"
              />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-stone-900 dark:text-stone-100">
                {restaurant.firmName}
              </p>
              <div className="mt-1">
                <VendorApprovalBadge status={restaurant.approvalStatus} />
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 dark:border-stone-700 dark:bg-stone-950">
            <p className="text-xs font-bold text-stone-800 dark:text-stone-200">
              No restaurant linked yet
            </p>
            <p className="mt-0.5 text-xs text-stone-600 dark:text-stone-400">
              Complete setup to submit for approval.
            </p>
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav aria-label="Vendor sidebar navigation" className="flex-1 overflow-y-auto px-3 py-4">
        <ul className="space-y-1">
          {VENDOR_NAV_ITEMS.map(({ to, label, icon: Icon, exact }) => {
            const active = exact ? pathname === to : pathname.startsWith(to);
            return (
              <li key={to}>
                <Link
                  to={to}
                  onClick={onNavigate}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-[44px] items-center gap-3 rounded-lg px-3 text-sm font-bold transition-colors ${
                    active
                      ? 'bg-orange-700 text-white dark:bg-orange-600'
                      : 'text-stone-700 hover:bg-stone-100 hover:text-stone-900 dark:text-stone-300 dark:hover:bg-stone-800 dark:hover:text-stone-100'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Bottom Actions */}
      <div className="space-y-1 border-t border-stone-200 px-3 py-4 dark:border-stone-800">
        <Link
          to="/"
          onClick={onNavigate}
          className="flex min-h-[44px] items-center gap-3 rounded-lg px-3 text-sm font-bold text-stone-700 transition-colors hover:bg-stone-100 hover:text-orange-700 dark:text-stone-300 dark:hover:bg-stone-800 dark:hover:text-orange-400"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Customer Website</span>
        </Link>
        <button
          type="button"
          onClick={() => {
            onNavigate?.();
            onLogout?.();
          }}
          className="flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-bold text-red-700 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
        >
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );
}

export default function VendorSidebar({ restaurant, mobileOpen, onCloseMobile, onLogout }) {
  useEffect(() => {
    if (!mobileOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onCloseMobile?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-stone-200 lg:sticky lg:top-0 lg:block lg:h-screen dark:border-stone-800">
        <SidebarContent restaurant={restaurant} onLogout={onLogout} />
      </aside>

      {/* Mobile slide-in drawer */}
      {mobileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Vendor navigation menu"
          className="fixed inset-0 z-50 flex lg:hidden"
        >
          <div
            onClick={onCloseMobile}
            className="fixed inset-0 bg-stone-950/60"
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-stone-200 shadow-lg dark:border-stone-800">
            <SidebarContent
              restaurant={restaurant}
              onNavigate={onCloseMobile}
              onLogout={onLogout}
              showCloseButton
              onClose={onCloseMobile}
            />
          </aside>
        </div>
      )}
    </>
  );
}
