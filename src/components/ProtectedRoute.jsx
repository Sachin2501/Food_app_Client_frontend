import React from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { Loader2, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function ProtectedRoute({ children, allowedRoles }) {
  const { isAuthenticated, authLoading, role } = useAuth();
  const location = useLocation();

  if (authLoading) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-4 text-center">
        <Loader2 className="h-7 w-7 animate-spin text-orange-700 dark:text-orange-400" aria-hidden="true" />
        <p className="text-sm text-stone-600 dark:text-stone-400">
          Checking your session...
        </p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (Array.isArray(allowedRoles) && allowedRoles.length > 0 && !allowedRoles.includes(role)) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-stone-50 px-4 py-12 text-center dark:bg-stone-950">
        <div className="w-full max-w-md rounded-xl border border-stone-200 bg-white p-6 sm:p-8 dark:border-stone-800 dark:bg-stone-900">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 font-[var(--font-display)] text-2xl font-bold text-stone-900 dark:text-stone-100">
            Restaurant owner access only
          </h1>
          <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">
            This area is reserved for restaurant owner accounts. Sign in with a vendor account or return to your customer dashboard.
          </p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Link
              to="/dashboard"
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-orange-700 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500"
            >
              Go to dashboard
            </Link>
            <Link
              to="/"
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-stone-200 bg-white px-5 py-2.5 text-sm font-bold text-stone-800 transition-colors hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100 dark:hover:bg-stone-700"
            >
              Back to home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return children;
}
