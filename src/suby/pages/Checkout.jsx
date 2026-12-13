import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  CreditCard,
  Banknote,
  MapPin,
  Loader2,
  ShieldCheck,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import TopBar from '../components/TopBar';
import Footer from '../../components/Footer';
import PageTransition from '../../components/PageTransition';
import FoodImage from '../../components/FoodImage';
import FeeBreakdown from '../../components/FeeBreakdown';
import apiClient from '../../api/client';

const MockRazorpayModal =
  import.meta.env.VITE_USE_MOCK === 'true'
    ? lazy(() => import('../../components/MockRazorpayModal'))
    : null;
import { ENDPOINTS, USE_MOCK } from '../../api/endpoints';
import { invalidateCache } from '../../api/dataCache';
import { unwrapApiResponse, normalizeOrder, extractErrorMessage } from '../../api/adapters';
import { formatCurrency } from '../../config/fees';
import { loadRazorpayScript } from '../../utils/razorpay';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';

const SAVED_ADDRESS_KEY = 'saved_delivery_address_v1';

const INPUT_BASE =
  'min-h-[44px] w-full rounded-lg border bg-stone-50 px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-500 caret-orange-700 transition-colors focus:bg-stone-100 dark:bg-stone-950 dark:text-stone-100 dark:placeholder:text-stone-400 dark:caret-orange-400 dark:focus:bg-stone-800';

function readSavedAddress(defaultName = '') {
  try {
    const raw = localStorage.getItem(SAVED_ADDRESS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        name: parsed.name || defaultName || '',
        phone: parsed.phone || '',
        line1: parsed.line1 || '',
        city: parsed.city || '',
        pincode: parsed.pincode || '',
      };
    }
  } catch {
    // Ignore storage parse error
  }
  return {
    name: defaultName || '',
    phone: '',
    line1: '',
    city: '',
    pincode: '',
  };
}

function saveAddress(address) {
  try {
    localStorage.setItem(SAVED_ADDRESS_KEY, JSON.stringify(address));
  } catch {
    // Ignore storage write error
  }
}

function createIdempotencyKey() {
  return `ord-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const Checkout = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const {
    items,
    restaurantId,
    restaurantName,
    totals,
    clearCart,
    hasUnavailableItems,
    hasPriceChanges,
    hasBlockingIssues,
    removeUnavailableItems,
    confirmPriceChanges,
  } = useCart();
  const toast = useToast();

  const razorpayKeyId = String(import.meta.env.VITE_RAZORPAY_KEY_ID || '').trim();
  const onlinePaymentEnabled = Boolean(razorpayKeyId);

  const [address, setAddress] = useState(() => readSavedAddress(user?.username || ''));
  const [fieldErrors, setFieldErrors] = useState({});
  const [paymentMethod, setPaymentMethod] = useState(() =>
    onlinePaymentEnabled ? 'RAZORPAY' : 'COD'
  );

  const [submitting, setSubmitting] = useState(false);
  const [verifyingPayment, setVerifyingPayment] = useState(false);
  const [switchingToCod, setSwitchingToCod] = useState(false);

  // Stores an order created on backend if Razorpay payment fails/cancels so Retry never duplicates orders
  const [pendingPaymentOrder, setPendingPaymentOrder] = useState(null);
  const [paymentIssue, setPaymentIssue] = useState('');
  const [mockRazorpaySession, setMockRazorpaySession] = useState(null);

  const submitLockRef = useRef(false);
  const orderCompletedRef = useRef(false);
  const idempotencyKeyRef = useRef(createIdempotencyKey());

  // Redirect away if cart is empty (unless we just completed checkout)
  useEffect(() => {
    if (items.length === 0 && !orderCompletedRef.current && !pendingPaymentOrder) {
      toast.info('Your cart is empty. Add dishes to check out.');
      navigate('/', { replace: true });
    }
  }, [items.length, pendingPaymentOrder, navigate, toast]);

  const handleFieldChange = (e) => {
    const { name, value } = e.target;
    let nextValue = value;
    if (name === 'phone') {
      nextValue = value.replace(/\D/g, '').slice(0, 10);
    } else if (name === 'pincode') {
      nextValue = value.replace(/\D/g, '').slice(0, 6);
    }

    setAddress((prev) => ({ ...prev, [name]: nextValue }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: '' }));
    }
  };

  const validateAddress = () => {
    const errs = {};
    if (!address.name.trim() || address.name.trim().length < 2) {
      errs.name = 'Please enter the recipient full name (at least 2 characters).';
    }
    if (!/^\d{10}$/.test(address.phone.trim())) {
      errs.phone = 'Please enter a valid 10-digit mobile number.';
    }
    if (!address.line1.trim() || address.line1.trim().length < 5) {
      errs.line1 = 'Please enter your house/flat number and street address.';
    }
    if (!address.city.trim() || address.city.trim().length < 2) {
      errs.city = 'Please enter your city.';
    }
    if (!/^\d{6}$/.test(address.pincode.trim())) {
      errs.pincode = 'Please enter a valid 6-digit pincode.';
    }

    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const finishOrderAndNavigate = (confirmedOrder) => {
    orderCompletedRef.current = true;
    setPendingPaymentOrder(null);
    setPaymentIssue('');
    invalidateCache(ENDPOINTS.ORDERS.MY_ORDERS);
    clearCart();
    toast.success('Order placed. Preparing your meal.');
    navigate(`/order-success/${encodeURIComponent(confirmedOrder._id)}`, {
      replace: true,
      state: { order: confirmedOrder },
    });
  };

  // Verify payment strictly on the backend — never mark an order paid on the frontend
  const verifyRazorpayPayment = async (orderId, rzpResponse) => {
    setVerifyingPayment(true);
    setPaymentIssue('');
    try {
      const response = await apiClient.post(ENDPOINTS.PAYMENT.VERIFY, {
        orderId,
        razorpay_order_id: rzpResponse.razorpay_order_id,
        razorpay_payment_id: rzpResponse.razorpay_payment_id,
        razorpay_signature: rzpResponse.razorpay_signature,
      });
      const data = unwrapApiResponse(response.data);
      const verifiedOrder = normalizeOrder(data.order || data);
      if (!verifiedOrder || !verifiedOrder._id) {
        throw new Error('Could not confirm payment verification with the server.');
      }
      finishOrderAndNavigate(verifiedOrder);
    } catch (err) {
      const msg = extractErrorMessage(
        err,
        'We could not verify your payment due to a network issue. Please retry or switch to COD.'
      );
      setPaymentIssue(msg);
      toast.error("Payment didn't go through. Please retry or switch to COD.");
    } finally {
      setVerifyingPayment(false);
    }
  };

  const launchRazorpayCheckout = async (order, razorpayOrder) => {
    if (!razorpayOrder?.id) {
      const msg = 'Payment gateway order details were missing from server response.';
      setPaymentIssue(msg);
      toast.error(msg);
      return;
    }

    // In mock mode with a configured public key, open the interactive Razorpay simulator
    if (USE_MOCK && razorpayKeyId) {
      setMockRazorpaySession({
        order,
        razorpayOrder,
      });
      return;
    }

    if (!razorpayKeyId) {
      const msg =
        'Online payment is currently unavailable. You can complete your order with Cash on Delivery.';
      setPaymentIssue(msg);
      toast.error(msg);
      return;
    }

    try {
      const RazorpayCtor = await loadRazorpayScript();

      const options = {
        key: razorpayKeyId,
        amount: razorpayOrder.amount,
        currency: razorpayOrder.currency || 'INR',
        name: 'CraveLocal',
        description: `Order from ${restaurantName || 'Local Kitchen'}`,
        order_id: razorpayOrder.id,
        prefill: {
          name: address.name.trim(),
          email: user?.email || '',
          contact: address.phone.trim(),
        },
        theme: {
          color: '#c2410c',
        },
        handler: (response) => {
          verifyRazorpayPayment(order._id, response);
        },
        modal: {
          ondismiss: () => {
            setPaymentIssue(
              'Payment window closed before finishing. You can retry payment or switch to Cash on Delivery.'
            );
            toast.warning("Payment didn't go through. Please retry or switch to COD.");
          },
        },
      };

      const rzp = new RazorpayCtor(options);
      rzp.on('payment.failed', (failureResp) => {
        const reason =
          failureResp?.error?.description ||
          failureResp?.error?.reason ||
          'Your bank declined the transaction.';
        setPaymentIssue(
          `Payment failed: ${reason} You can retry or switch to Cash on Delivery.`
        );
        toast.error("Payment didn't go through. Please retry or switch to COD.");
      });
      rzp.open();
    } catch (err) {
      const msg = extractErrorMessage(
        err,
        'Could not load Razorpay checkout. You can retry or switch to Cash on Delivery.'
      );
      setPaymentIssue(msg);
      toast.error(msg);
    }
  };

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    if (submitLockRef.current || submitting || verifyingPayment) return;

    if (items.length === 0) {
      toast.info('Your cart is empty. Add dishes to check out.');
      navigate('/', { replace: true });
      return;
    }

    if (hasBlockingIssues) {
      toast.warning('Please review the menu updates in your cart before placing your order.');
      return;
    }

    if (!validateAddress()) {
      toast.error('Please fix the highlighted address fields before continuing.');
      return;
    }

    const cleanedAddress = {
      name: address.name.trim(),
      phone: address.phone.trim(),
      line1: address.line1.trim(),
      city: address.city.trim(),
      pincode: address.pincode.trim(),
    };
    saveAddress(cleanedAddress);

    // If an unpaid Razorpay order was already created on this checkout, reuse it instead of duplicating
    if (pendingPaymentOrder && paymentMethod === 'RAZORPAY') {
      await handleRetryPayment();
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    setPaymentIssue('');

    try {
      const effectiveMethod = onlinePaymentEnabled ? paymentMethod : 'COD';
      const payload = {
        restaurantId,
        items: items.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
        })),
        address: cleanedAddress,
        paymentMethod: effectiveMethod,
      };

      const response = await apiClient.post(ENDPOINTS.ORDERS.CREATE, payload, {
        headers: {
          'Idempotency-Key': idempotencyKeyRef.current,
        },
      });
      const data = unwrapApiResponse(response.data);
      const createdOrder = normalizeOrder(data.order || data);

      if (!createdOrder || !createdOrder._id) {
        throw new Error('Server did not return a valid order.');
      }

      if (effectiveMethod === 'COD') {
        finishOrderAndNavigate(createdOrder);
        return;
      }

      // Online payment (Razorpay): keep reference so retry/switch-to-COD never duplicates orders
      setPendingPaymentOrder(createdOrder);
      await launchRazorpayCheckout(createdOrder, data.razorpayOrder);
    } catch (err) {
      const msg = extractErrorMessage(err, 'Could not place your order. Please try again.');
      setPaymentIssue(msg);
      toast.error(msg);
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const handleRetryPayment = async () => {
    if (!pendingPaymentOrder || submitLockRef.current || submitting || verifyingPayment) return;
    submitLockRef.current = true;
    setSubmitting(true);
    setPaymentIssue('');

    try {
      const response = await apiClient.post(ENDPOINTS.PAYMENT.RETRY, {
        orderId: pendingPaymentOrder._id,
      });
      const data = unwrapApiResponse(response.data);
      const refreshedOrder = normalizeOrder(data.order || pendingPaymentOrder);
      setPendingPaymentOrder(refreshedOrder);
      await launchRazorpayCheckout(refreshedOrder, data.razorpayOrder);
    } catch (err) {
      const msg = extractErrorMessage(
        err,
        'Could not restart payment right now. You can try again or switch to Cash on Delivery.'
      );
      setPaymentIssue(msg);
      toast.error(msg);
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const handleSwitchToCod = async () => {
    if (!pendingPaymentOrder || switchingToCod || verifyingPayment) return;
    setSwitchingToCod(true);
    setPaymentIssue('');

    try {
      const response = await apiClient.patch(
        ENDPOINTS.ORDERS.SWITCH_TO_COD(pendingPaymentOrder._id),
        { paymentMethod: 'COD' }
      );
      const data = unwrapApiResponse(response.data);
      const updatedOrder = normalizeOrder(data.order || { ...pendingPaymentOrder, paymentMethod: 'COD' });
      finishOrderAndNavigate(updatedOrder);
    } catch (err) {
      const msg = extractErrorMessage(err, 'Could not switch to Cash on Delivery. Please try again.');
      setPaymentIssue(msg);
      toast.error(msg);
    } finally {
      setSwitchingToCod(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-stone-50 dark:bg-stone-950">
      <TopBar />

      <PageTransition className="flex-1">
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
          <div className="mb-6">
            <Link
              to="/"
              className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-bold text-stone-600 transition-colors hover:text-orange-700 dark:text-stone-400 dark:hover:text-orange-400"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Continue browsing
            </Link>
            <h1 className="mt-2 font-[var(--font-display)] text-2xl font-bold text-stone-900 dark:text-stone-100 sm:text-3xl">
              Checkout
            </h1>
            <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
              Confirm your delivery address and payment method.
            </p>
          </div>

          {/* Live Catalog Change Blocking Alert */}
          {hasBlockingIssues && (
            <div
              role="alert"
              className="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-5 dark:border-amber-800 dark:bg-amber-950/40"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-800 dark:text-amber-400" aria-hidden="true" />
                <div className="flex-1">
                  <h2 className="text-sm font-bold text-amber-950 dark:text-amber-200">
                    Menu updated — please review before placing your order
                  </h2>
                  <p className="mt-1 text-sm text-amber-900 dark:text-amber-300">
                    {hasUnavailableItems && hasPriceChanges
                      ? 'Some items in your cart became unavailable and others changed price.'
                      : hasUnavailableItems
                        ? 'One or more items in your cart are no longer available.'
                        : 'One or more items in your cart have updated prices.'}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2.5">
                    {hasUnavailableItems && (
                      <button
                        type="button"
                        onClick={removeUnavailableItems}
                        className="inline-flex min-h-[44px] items-center rounded-lg bg-amber-700 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-amber-800"
                      >
                        Remove unavailable items
                      </button>
                    )}
                    {hasPriceChanges && (
                      <button
                        type="button"
                        onClick={confirmPriceChanges}
                        className="inline-flex min-h-[44px] items-center rounded-lg border border-amber-700/40 bg-white px-4 py-2 text-xs font-bold text-amber-900 transition-colors hover:bg-amber-100 dark:bg-stone-900 dark:text-amber-200"
                      >
                        Confirm updated prices
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Payment Recovery Alert (shown on failed, cancelled, popup closed, or verify network error) */}
          {paymentIssue && (
            <div
              role="alert"
              className="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-5 dark:border-amber-800 dark:bg-amber-950/40"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-800 dark:text-amber-400" aria-hidden="true" />
                <div className="flex-1">
                  <h2 className="text-sm font-bold text-amber-950 dark:text-amber-200">
                    Payment didn&apos;t go through. No worries, let&apos;s try again!
                  </h2>
                  <p className="mt-1 text-sm text-amber-900 dark:text-amber-300">
                    {paymentIssue}
                  </p>

                  {pendingPaymentOrder && (
                    <div className="mt-4 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        disabled={submitting || verifyingPayment || switchingToCod}
                        onClick={handleRetryPayment}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-orange-700 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-orange-800 disabled:opacity-60 dark:bg-orange-600 dark:hover:bg-orange-500"
                      >
                        <RefreshCw className={`h-4 w-4 ${submitting ? 'animate-spin' : ''}`} aria-hidden="true" />
                        Retry payment
                      </button>
                      <button
                        type="button"
                        disabled={submitting || verifyingPayment || switchingToCod}
                        onClick={handleSwitchToCod}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-bold text-stone-800 transition-colors hover:bg-stone-100 disabled:opacity-60 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 dark:hover:bg-stone-800"
                      >
                        {switchingToCod && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                        Switch to Cash on Delivery
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          <form onSubmit={handlePlaceOrder} noValidate className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8">
            {/* Left Column: Address + Payment Method */}
            <div className="space-y-6 lg:col-span-7">
              {/* Delivery Address */}
              <section className="rounded-xl border border-stone-200 bg-white p-4 sm:p-6 dark:border-stone-800 dark:bg-stone-900">
                <div className="mb-5 flex items-center gap-2.5">
                  <MapPin className="h-5 w-5 text-orange-700 dark:text-orange-400" aria-hidden="true" />
                  <h2 className="text-lg font-bold text-stone-900 dark:text-stone-100">
                    Delivery Address
                  </h2>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="addr-name" className="mb-1.5 block text-sm font-bold text-stone-800 dark:text-stone-200">
                      Full Name
                    </label>
                    <input
                      id="addr-name"
                      type="text"
                      name="name"
                      autoComplete="name"
                      value={address.name}
                      onChange={handleFieldChange}
                      aria-invalid={Boolean(fieldErrors.name)}
                      aria-describedby={fieldErrors.name ? 'addr-name-err' : undefined}
                      placeholder="Rahul Sharma"
                      className={`${INPUT_BASE} ${
                        fieldErrors.name
                          ? 'border-red-600 focus:border-red-600 dark:border-red-500 dark:focus:border-red-400'
                          : 'border-stone-300 focus:border-orange-700 dark:border-stone-700 dark:focus:border-orange-400'
                      }`}
                    />
                    {fieldErrors.name && (
                      <p id="addr-name-err" className="mt-1.5 text-xs font-bold text-red-700 dark:text-red-400">
                        {fieldErrors.name}
                      </p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="addr-phone" className="mb-1.5 block text-sm font-bold text-stone-800 dark:text-stone-200">
                      Mobile Number (10 digits)
                    </label>
                    <input
                      id="addr-phone"
                      type="tel"
                      inputMode="numeric"
                      name="phone"
                      autoComplete="tel"
                      value={address.phone}
                      onChange={handleFieldChange}
                      aria-invalid={Boolean(fieldErrors.phone)}
                      aria-describedby={fieldErrors.phone ? 'addr-phone-err' : undefined}
                      placeholder="9876543210"
                      className={`${INPUT_BASE} tabular-nums ${
                        fieldErrors.phone
                          ? 'border-red-600 focus:border-red-600 dark:border-red-500 dark:focus:border-red-400'
                          : 'border-stone-300 focus:border-orange-700 dark:border-stone-700 dark:focus:border-orange-400'
                      }`}
                    />
                    {fieldErrors.phone && (
                      <p id="addr-phone-err" className="mt-1.5 text-xs font-bold text-red-700 dark:text-red-400">
                        {fieldErrors.phone}
                      </p>
                    )}
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="addr-line1" className="mb-1.5 block text-sm font-bold text-stone-800 dark:text-stone-200">
                      Street Address / Flat / Landmark
                    </label>
                    <input
                      id="addr-line1"
                      type="text"
                      name="line1"
                      autoComplete="street-address"
                      value={address.line1}
                      onChange={handleFieldChange}
                      aria-invalid={Boolean(fieldErrors.line1)}
                      aria-describedby={fieldErrors.line1 ? 'addr-line1-err' : undefined}
                      placeholder="Flat 302, Sunrise Residency, Boring Road"
                      className={`${INPUT_BASE} ${
                        fieldErrors.line1
                          ? 'border-red-600 focus:border-red-600 dark:border-red-500 dark:focus:border-red-400'
                          : 'border-stone-300 focus:border-orange-700 dark:border-stone-700 dark:focus:border-orange-400'
                      }`}
                    />
                    {fieldErrors.line1 && (
                      <p id="addr-line1-err" className="mt-1.5 text-xs font-bold text-red-700 dark:text-red-400">
                        {fieldErrors.line1}
                      </p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="addr-city" className="mb-1.5 block text-sm font-bold text-stone-800 dark:text-stone-200">
                      City
                    </label>
                    <input
                      id="addr-city"
                      type="text"
                      name="city"
                      autoComplete="address-level2"
                      value={address.city}
                      onChange={handleFieldChange}
                      aria-invalid={Boolean(fieldErrors.city)}
                      aria-describedby={fieldErrors.city ? 'addr-city-err' : undefined}
                      placeholder="Patna"
                      className={`${INPUT_BASE} ${
                        fieldErrors.city
                          ? 'border-red-600 focus:border-red-600 dark:border-red-500 dark:focus:border-red-400'
                          : 'border-stone-300 focus:border-orange-700 dark:border-stone-700 dark:focus:border-orange-400'
                      }`}
                    />
                    {fieldErrors.city && (
                      <p id="addr-city-err" className="mt-1.5 text-xs font-bold text-red-700 dark:text-red-400">
                        {fieldErrors.city}
                      </p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="addr-pincode" className="mb-1.5 block text-sm font-bold text-stone-800 dark:text-stone-200">
                      Pincode (6 digits)
                    </label>
                    <input
                      id="addr-pincode"
                      type="text"
                      inputMode="numeric"
                      name="pincode"
                      autoComplete="postal-code"
                      value={address.pincode}
                      onChange={handleFieldChange}
                      aria-invalid={Boolean(fieldErrors.pincode)}
                      aria-describedby={fieldErrors.pincode ? 'addr-pincode-err' : undefined}
                      placeholder="800001"
                      className={`${INPUT_BASE} tabular-nums ${
                        fieldErrors.pincode
                          ? 'border-red-600 focus:border-red-600 dark:border-red-500 dark:focus:border-red-400'
                          : 'border-stone-300 focus:border-orange-700 dark:border-stone-700 dark:focus:border-orange-400'
                      }`}
                    />
                    {fieldErrors.pincode && (
                      <p id="addr-pincode-err" className="mt-1.5 text-xs font-bold text-red-700 dark:text-red-400">
                        {fieldErrors.pincode}
                      </p>
                    )}
                  </div>
                </div>
              </section>

              {/* Payment Method */}
              <section className="rounded-xl border border-stone-200 bg-white p-4 sm:p-6 dark:border-stone-800 dark:bg-stone-900">
                <div className="mb-5 flex items-center gap-2.5">
                  <ShieldCheck className="h-5 w-5 text-orange-700 dark:text-orange-400" aria-hidden="true" />
                  <h2 className="text-lg font-bold text-stone-900 dark:text-stone-100">
                    Payment Method
                  </h2>
                </div>

                <div
                  role="radiogroup"
                  aria-label="Choose payment method"
                  className={`grid grid-cols-1 gap-3 ${onlinePaymentEnabled ? 'sm:grid-cols-2' : ''}`}
                >
                  {onlinePaymentEnabled && (
                    <label
                      className={`flex min-h-[44px] cursor-pointer items-start gap-3 rounded-lg border p-4 transition-colors ${
                        paymentMethod === 'RAZORPAY'
                          ? 'border-orange-700 bg-orange-50/70 dark:border-orange-400 dark:bg-orange-950/30'
                          : 'border-stone-200 hover:bg-stone-50 dark:border-stone-800 dark:hover:bg-stone-800/60'
                      }`}
                    >
                      <input
                        type="radio"
                        name="paymentMethod"
                        value="RAZORPAY"
                        checked={paymentMethod === 'RAZORPAY'}
                        onChange={() => setPaymentMethod('RAZORPAY')}
                        className="mt-1 h-4 w-4 accent-orange-700 dark:accent-orange-400"
                      />
                      <div>
                        <div className="flex items-center gap-2 text-sm font-bold text-stone-900 dark:text-stone-100">
                          <CreditCard className="h-4 w-4 text-orange-700 dark:text-orange-400" aria-hidden="true" />
                          Pay Online (Razorpay)
                        </div>
                        <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                          UPI, Credit/Debit Cards, Netbanking &amp; Wallets
                        </p>
                      </div>
                    </label>
                  )}

                  <label
                    className={`flex min-h-[44px] cursor-pointer items-start gap-3 rounded-lg border p-4 transition-colors ${
                      !onlinePaymentEnabled || paymentMethod === 'COD'
                        ? 'border-orange-700 bg-orange-50/70 dark:border-orange-400 dark:bg-orange-950/30'
                        : 'border-stone-200 hover:bg-stone-50 dark:border-stone-800 dark:hover:bg-stone-800/60'
                    }`}
                  >
                    <input
                      type="radio"
                      name="paymentMethod"
                      value="COD"
                      checked={!onlinePaymentEnabled || paymentMethod === 'COD'}
                      onChange={() => setPaymentMethod('COD')}
                      className="mt-1 h-4 w-4 accent-orange-700 dark:accent-orange-400"
                    />
                    <div>
                      <div className="flex items-center gap-2 text-sm font-bold text-stone-900 dark:text-stone-100">
                        <Banknote className="h-4 w-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                        Cash on Delivery
                      </div>
                      <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                        Pay in cash or UPI at your doorstep
                      </p>
                    </div>
                  </label>
                </div>

                {!onlinePaymentEnabled && (
                  <p className="mt-3 text-xs text-stone-600 dark:text-stone-400">
                    Online payment is currently unavailable. Cash on Delivery is enabled for your order.
                  </p>
                )}
              </section>
            </div>

            {/* Right Column: Order Summary */}
            <div className="lg:col-span-5">
              <aside className="rounded-xl border border-stone-200 bg-white p-4 sm:p-6 lg:sticky lg:top-24 dark:border-stone-800 dark:bg-stone-900">
                <h2 className="text-lg font-bold text-stone-900 dark:text-stone-100">
                  Order Summary
                </h2>
                {restaurantName && (
                  <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                    From <span className="font-bold text-stone-800 dark:text-stone-200">{restaurantName}</span>
                  </p>
                )}

                <ul className="mt-4 max-h-64 divide-y divide-stone-100 overflow-y-auto dark:divide-stone-800">
                  {items.map((item) => (
                    <li key={item.productId} className="flex items-center gap-3 py-3">
                      <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-stone-100 dark:bg-stone-800">
                        <FoodImage
                          src={item.image}
                          alt={item.productName}
                          fallbackTitle={item.productName}
                          variant="card"
                          width={48}
                          height={48}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-stone-900 dark:text-stone-100">
                          {item.productName}
                        </p>
                        {item.unavailable ? (
                          <p className="text-xs font-bold text-red-700 dark:text-red-400">
                            Unavailable
                          </p>
                        ) : (
                          <p className="text-xs tabular-nums text-stone-600 dark:text-stone-400">
                            {item.quantity} ×{' '}
                            {item.priceChanged && item.previousPrice != null && (
                              <span className="mr-1 text-stone-400 line-through">
                                {formatCurrency(item.previousPrice)}
                              </span>
                            )}
                            {formatCurrency(item.price)}
                          </p>
                        )}
                      </div>
                      <span className="text-sm font-bold tabular-nums text-stone-900 dark:text-stone-100">
                        {item.unavailable ? '—' : formatCurrency(item.price * item.quantity)}
                      </span>
                    </li>
                  ))}
                </ul>

                <FeeBreakdown
                  subtotal={totals.subtotal}
                  deliveryFee={totals.deliveryFee}
                  isFreeDelivery={totals.isFreeDelivery}
                  gstAmount={totals.gstAmount}
                  gstRate={totals.gstRate}
                  total={totals.estimatedTotal}
                  totalLabel="Estimated Total"
                  className="mt-4 border-t border-stone-200 pt-4 dark:border-stone-800"
                />

                <p className="mt-2 text-xs text-stone-600 dark:text-stone-400">
                  Final payable total is calculated and verified when your order is placed.
                </p>

                <button
                  type="submit"
                  disabled={
                    submitting ||
                    verifyingPayment ||
                    switchingToCod ||
                    items.length === 0 ||
                    hasBlockingIssues
                  }
                  className="mt-5 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-orange-700 px-5 py-3.5 text-sm font-bold text-white transition-colors hover:bg-orange-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-orange-600 dark:hover:bg-orange-500"
                >
                  {(submitting || verifyingPayment) && (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  )}
                  {hasBlockingIssues
                    ? 'Resolve cart updates to continue'
                    : verifyingPayment
                      ? 'Verifying payment...'
                      : submitting
                        ? paymentMethod === 'RAZORPAY'
                          ? 'Preparing payment...'
                          : 'Placing order...'
                        : paymentMethod === 'RAZORPAY'
                          ? `Pay ${formatCurrency(totals.estimatedTotal)} Online`
                          : `Place COD Order · ${formatCurrency(totals.estimatedTotal)}`}
                </button>
              </aside>
            </div>
          </form>
        </main>
      </PageTransition>

      <Footer />

      {/* Mock Razorpay Popup Simulator (dynamically loaded only in VITE_USE_MOCK=true without a live key) */}
      {MockRazorpayModal && mockRazorpaySession && (
        <Suspense fallback={null}>
          <MockRazorpayModal
            open={Boolean(mockRazorpaySession)}
            amountRupees={mockRazorpaySession?.order?.totalAmount || totals.estimatedTotal}
            razorpayOrderId={mockRazorpaySession?.razorpayOrder?.id || ''}
            customerName={address.name}
            onSuccess={(rzpPayload) => {
              const orderId = mockRazorpaySession?.order?._id;
              setMockRazorpaySession(null);
              if (orderId) {
                verifyRazorpayPayment(orderId, rzpPayload);
              }
            }}
            onFailure={(reason) => {
              setMockRazorpaySession(null);
              setPaymentIssue(
                `Payment failed: ${reason} You can retry payment or switch to Cash on Delivery.`
              );
              toast.error("Payment didn't go through. Please retry or switch to COD.");
            }}
            onDismiss={() => {
              setMockRazorpaySession(null);
              setPaymentIssue(
                'Payment popup was closed before completing payment. You can retry payment or switch to Cash on Delivery.'
              );
              toast.warning("Payment didn't go through. Please retry or switch to COD.");
            }}
          />
        </Suspense>
      )}
    </div>
  );
};

export default Checkout;
