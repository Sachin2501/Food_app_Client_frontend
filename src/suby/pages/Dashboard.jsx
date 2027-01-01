import React from 'react';
import { Link } from 'react-router-dom';
import { LogOut, ShoppingBag, UtensilsCrossed, Mail, User as UserIcon, ClipboardList, KeyRound, Store } from 'lucide-react';
import TopBar from '../components/TopBar';
import Footer from '../../components/Footer';
import PageTransition from '../../components/PageTransition';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';

const Dashboard = () => {
  const { user, role, isVendor, logout } = useAuth();
  const { itemCount, openDrawer } = useCart();

  return (
    <div className="flex min-h-screen flex-col bg-stone-50 dark:bg-stone-950">
      <TopBar />

      <PageTransition className="flex-1">
        <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
          <div className="rounded-xl border border-stone-200 bg-white p-4 sm:p-6 dark:border-stone-700 dark:bg-stone-900">
            <div className="flex flex-col justify-between gap-4 border-b border-stone-200 pb-6 sm:flex-row sm:items-center dark:border-stone-800">
              <div>
                <p className="text-xs font-bold text-orange-700 dark:text-orange-400">
                  {isVendor ? 'Customer & Restaurant Account' : 'Customer Account'}
                </p>
                <h1 className="mt-1 font-[var(--font-display)] text-2xl font-bold text-stone-900 sm:text-3xl dark:text-stone-100">
                  Hello, {user?.username || 'there'}
                </h1>
              </div>

              <button
                type="button"
                onClick={() => logout('/')}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-red-200 px-4 py-2.5 text-sm font-bold text-red-700 active:scale-95 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sign out
              </button>
            </div>

            <dl className="mt-6 grid grid-cols-1 gap-6 border-b border-stone-200 pb-6 sm:grid-cols-2 dark:border-stone-800">
              <div>
                <dt className="flex items-center gap-2 text-xs text-stone-600 dark:text-stone-400">
                  <UserIcon className="h-4 w-4" aria-hidden="true" />
                  Full Name
                </dt>
                <dd className="mt-1.5 text-base font-bold text-stone-900 dark:text-stone-100">
                  {user?.username || '—'}
                </dd>
              </div>

              <div className="min-w-0">
                <dt className="flex items-center gap-2 text-xs text-stone-600 dark:text-stone-400">
                  <Mail className="h-4 w-4" aria-hidden="true" />
                  Email Address
                </dt>
                <dd className="mt-1.5 truncate text-base font-bold text-stone-900 dark:text-stone-100">
                  {user?.email || '—'}
                </dd>
              </div>
            </dl>

            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                to="/#restaurants"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-orange-700 px-5 py-2.5 text-sm font-bold text-white active:scale-95 hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
              >
                <UtensilsCrossed className="h-4 w-4" aria-hidden="true" />
                Browse restaurants
              </Link>
              <Link
                to="/orders"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-stone-200 bg-white px-5 py-2.5 text-sm font-bold text-stone-800 active:scale-95 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100 dark:hover:bg-stone-700 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
              >
                <ClipboardList className="h-4 w-4" aria-hidden="true" />
                Your orders
              </Link>
              <button
                type="button"
                onClick={openDrawer}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-stone-200 bg-white px-5 py-2.5 text-sm font-bold text-stone-800 active:scale-95 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100 dark:hover:bg-stone-700 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
              >
                <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                View cart ({itemCount})
              </button>
              <Link
                to="/account"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-stone-200 bg-white px-5 py-2.5 text-sm font-bold text-stone-800 active:scale-95 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100 dark:hover:bg-stone-700 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
              >
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                Change password
              </Link>
              {isVendor ? (
                <Link
                  to="/vendor"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-orange-200 bg-orange-50 px-5 py-2.5 text-sm font-bold text-orange-800 active:scale-95 hover:bg-orange-100 dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-300 dark:hover:bg-orange-950/60 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
                >
                  <Store className="h-4 w-4" aria-hidden="true" />
                  Restaurant Dashboard
                </Link>
              ) : role === 'user' ? (
                <Link
                  to="/register?role=vendor"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-stone-200 bg-white px-5 py-2.5 text-sm font-bold text-stone-800 active:scale-95 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100 dark:hover:bg-stone-700 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
                >
                  <Store className="h-4 w-4" aria-hidden="true" />
                  Become a restaurant owner
                </Link>
              ) : null}
            </div>
          </div>
        </main>
      </PageTransition>

      <Footer />
    </div>
  );
};

export default Dashboard;
