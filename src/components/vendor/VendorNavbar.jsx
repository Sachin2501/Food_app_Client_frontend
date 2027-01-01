import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { LogOut, Menu, Moon, Sun, User } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { VENDOR_NAV_ITEMS } from './VendorSidebar';

function getPageTitle(pathname) {
  const exact = VENDOR_NAV_ITEMS.find((item) => item.exact && pathname === item.to);
  if (exact) return exact.label;
  const nested = VENDOR_NAV_ITEMS.find((item) => !item.exact && pathname.startsWith(item.to));
  return nested ? nested.label : 'Restaurant Dashboard';
}

export default function VendorNavbar({ onOpenMobile, onLogout }) {
  const { pathname } = useLocation();
  const { isDark, toggleTheme } = useTheme();
  const { user } = useAuth();
  const title = getPageTitle(pathname);

  return (
    <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur-sm dark:border-stone-800 dark:bg-stone-900/95">
      <div className="flex h-16 items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onOpenMobile}
            aria-label="Open navigation menu"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-stone-200 text-stone-700 transition-colors hover:bg-stone-100 lg:hidden dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <p className="truncate font-[var(--font-display)] text-base font-bold text-stone-900 sm:text-lg dark:text-stone-100">
            {title}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="flex h-11 w-11 items-center justify-center rounded-lg border border-stone-200 text-stone-700 transition-colors hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
          >
            {isDark ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
          </button>

          <Link
            to="/vendor/profile"
            className="hidden h-11 min-w-[44px] items-center gap-2 rounded-lg border border-stone-200 bg-stone-50 px-3 text-sm font-bold text-stone-800 transition-colors hover:bg-stone-100 sm:inline-flex dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100 dark:hover:bg-stone-700"
          >
            <User className="h-4 w-4 shrink-0 text-orange-700 dark:text-orange-400" aria-hidden="true" />
            <span className="max-w-[120px] truncate">{user?.username || 'Owner'}</span>
          </Link>

          <button
            type="button"
            onClick={onLogout}
            aria-label="Sign out"
            title="Sign out"
            className="flex h-11 w-11 items-center justify-center rounded-lg border border-stone-200 text-stone-700 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-700 dark:border-stone-700 dark:text-stone-300 dark:hover:border-red-800 dark:hover:bg-red-950/40 dark:hover:text-red-400"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
