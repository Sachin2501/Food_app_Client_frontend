import React, { Suspense, lazy, useEffect } from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';
import { LazyMotion, MotionConfig, domAnimation } from 'framer-motion';
import { Loader2 } from 'lucide-react';
import ProtectedRoute from './components/ProtectedRoute';
import VendorProtectedRoute from './routes/VendorProtectedRoute';
import ConfirmDialog from './components/ConfirmDialog';
import CartDrawer from './components/CartDrawer';
import ScrollManager from './components/ScrollManager';
import { useAuth } from './context/AuthContext';
import { useCart } from './context/CartContext';
import { socketClient, isRealtimeEligibleRoute } from './realtime/socketClient';

const LandingPage = lazy(() => import('./suby/pages/LandingPage'));
const ProductMenu = lazy(() => import('./suby/components/ProductMenu'));
const Register = lazy(() => import('./suby/pages/Register'));
const Login = lazy(() => import('./suby/pages/Login'));
const Dashboard = lazy(() => import('./suby/pages/Dashboard'));
const Checkout = lazy(() => import('./suby/pages/Checkout'));
const OrderSuccess = lazy(() => import('./suby/pages/OrderSuccess'));
const Orders = lazy(() => import('./suby/pages/Orders'));
const ForgotPasswordPage = lazy(() => import('./suby/pages/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('./suby/pages/ResetPasswordPage'));
const AccountPage = lazy(() => import('./suby/pages/AccountPage'));
const VendorLayout = lazy(() => import('./components/vendor/VendorLayout'));
const VendorDashboard = lazy(() => import('./suby/pages/VendorDashboard'));
const VendorRestaurant = lazy(() => import('./pages/vendor/VendorRestaurant'));
const VendorItems = lazy(() => import('./suby/pages/VendorItems'));
const VendorOrders = lazy(() => import('./suby/pages/VendorOrders'));
const VendorPayments = lazy(() => import('./pages/vendor/VendorPayments'));
const VendorProfile = lazy(() => import('./pages/vendor/VendorProfile'));
const NotFound = lazy(() => import('./suby/pages/NotFound'));

function RouteFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-screen items-center justify-center bg-stone-50 px-4 dark:bg-stone-950"
    >
      <div className="flex flex-col items-center gap-3 text-center">
        <Loader2 className="h-7 w-7 animate-spin text-orange-700 dark:text-orange-400" aria-hidden="true" />
        <p className="text-sm text-stone-600 dark:text-stone-400">
          Loading kitchen...
        </p>
      </div>
    </div>
  );
}

const App = () => {
  const { pathname } = useLocation();
  const { token } = useAuth();
  const { isDrawerOpen, pendingSwitch, confirmRestaurantSwitch, cancelRestaurantSwitch } = useCart();

  // Connect Socket.IO ONLY on eligible routes (or while cart drawer is open), disconnect on leave/unmount
  useEffect(() => {
    const active = isRealtimeEligibleRoute(pathname) || isDrawerOpen;
    socketClient.syncConnection({ active, token });
  }, [pathname, isDrawerOpen, token]);

  useEffect(() => () => socketClient.disconnect(), []);

  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={domAnimation} strict>
        <ScrollManager />
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/products/:firmId/:firmName" element={<ProductMenu />} />
            <Route path="/register" element={<Register />} />
            <Route path="/login" element={<Login />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route
              path="/account"
              element={
                <ProtectedRoute>
                  <AccountPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/checkout"
              element={
                <ProtectedRoute>
                  <Checkout />
                </ProtectedRoute>
              }
            />
            <Route
              path="/orders"
              element={
                <ProtectedRoute>
                  <Orders />
                </ProtectedRoute>
              }
            />
            <Route
              path="/orders/:orderId"
              element={
                <ProtectedRoute>
                  <OrderSuccess />
                </ProtectedRoute>
              }
            />
            <Route
              path="/order-success/:orderId"
              element={
                <ProtectedRoute>
                  <OrderSuccess />
                </ProtectedRoute>
              }
            />
            <Route
              path="/vendor"
              element={
                <VendorProtectedRoute>
                  <VendorLayout />
                </VendorProtectedRoute>
              }
            >
              <Route index element={<VendorDashboard />} />
              <Route path="restaurant" element={<VendorRestaurant />} />
              <Route path="items" element={<VendorItems />} />
              <Route path="orders" element={<VendorOrders />} />
              <Route path="payments" element={<VendorPayments />} />
              <Route path="profile" element={<VendorProfile />} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>

        {/* Global slide-in Cart Drawer */}
        <CartDrawer />

        {/* Single-restaurant cart conflict confirmation */}
        <ConfirmDialog
          open={Boolean(pendingSwitch)}
          title="Replace cart items?"
          message={
            pendingSwitch
              ? `Your cart has items from ${pendingSwitch.currentRestaurantName}. Clear it and add from ${pendingSwitch.restaurant.name}?`
              : ''
          }
          confirmLabel="Clear & Add"
          cancelLabel="Keep current cart"
          onConfirm={confirmRestaurantSwitch}
          onCancel={cancelRestaurantSwitch}
        />
      </LazyMotion>
    </MotionConfig>
  );
};

export default App;
