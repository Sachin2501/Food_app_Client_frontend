import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

/**
 * Route guard exclusively for authenticated restaurant owners (role === 'vendor').
 * - Unauthenticated users -> /login (preserving intended route)
 * - Customers (role === 'user') -> /dashboard
 * - Admins (role === 'admin') -> / (admins must never be treated as vendors)
 */
export default function VendorProtectedRoute({ children }) {
  const { isAuthenticated, authLoading, role } = useAuth();
  const location = useLocation();

  if (authLoading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-screen flex-col items-center justify-center gap-3 bg-stone-50 px-4 text-center dark:bg-stone-950"
      >
        <Loader2 className="h-7 w-7 animate-spin text-orange-700 dark:text-orange-400" aria-hidden="true" />
        <p className="text-sm text-stone-600 dark:text-stone-400">
          Checking vendor session...
        </p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (role === 'admin') {
    return <Navigate to="/" replace />;
  }

  if (role !== 'vendor') {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
}
