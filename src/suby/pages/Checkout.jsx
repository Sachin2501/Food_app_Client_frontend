import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  Clock,
} from 'lucide-react';
import TopBar from '../components/TopBar';
import Footer from '../../components/Footer';
import PageTransition from '../../components/PageTransition';
import FoodImage from '../../components/FoodImage';
import FeeBreakdown from '../../components/FeeBreakdown';
import apiClient from '../../api/client';
import { ENDPOINTS } from '../../api/endpoints';
import { invalidateCache, seedCache } from '../../api/dataCache';
import { unwrapApiResponse, normalizeOrder } from '../../api/adapters';
import { formatCurrency } from '../../config/fees';
import { loadRazorpayScript } from '../../utils/razorpay';
import {
  canRetryOnlinePayment,
  canSwitchOrderToCod,
  clearPendingPaymentContext,
  computeCheckoutFingerprint,
  createIdempotencyKey,
  formatSafePaymentError,
  isAmbiguousRequestError,
  isOrderPaymentResolved,
  readPendingPaymentContext,
  writePendingPaymentContext,
} from '../../utils/paymentRecovery';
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

const Checkout = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const userId = user?.id || user?._id || '';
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
  const [restoringPending, setRestoringPending] = useState(() =>
    Boolean(readPendingPaymentContext(userId))
  );
  const [checkingPendingStatus, setCheckingPendingStatus] = useState(false);

  // Stores an order created on backend if Razorpay payment fails/cancels/202 so Retry/COD switch never duplicates orders
  const [pendingPaymentOrder, setPendingPaymentOrder] = useState(null);
  const [pendingAttemptState, setPendingAttemptState] = useState(''); // '' | 'awaiting_payment' | 'verifying_pending' | 'failed' | 'ambiguous'
  const [paymentIssue, setPaymentIssue] = useState('');
  const [paymentIssueTitle, setPaymentIssueTitle] = useState('');

  const submitLockRef = useRef(false);
  const orderCompletedRef = useRef(false);
  const idempotencyKeyRef = useRef(createIdempotencyKey());
  const lastOrderFingerprintRef = useRef('');
  const hasAmbiguousCreateRef = useRef(false);
  const activeUserIdRef = useRef(userId);

  const setIssue = useCallback((title, message) => {
    setPaymentIssueTitle(title);
    setPaymentIssue(message);
  }, []);

  const clearIssue = useCallback(() => {
    setPaymentIssueTitle('');
    setPaymentIssue('');
  }, []);

  const persistPending = useCallback(
    (order, attemptState) => {
      if (!order?._id || !userId) return;
      setPendingPaymentOrder(order);
      setPendingAttemptState(attemptState);
      writePendingPaymentContext({
        userId,
        orderId: order._id,
        restaurantId: order.restaurantId || restaurantId,
        paymentMethod: order.paymentMethod || 'RAZORPAY',
        attemptState,
      });
    },
    [userId, restaurantId]
  );

  const clearPending = useCallback((orderId) => {
    setPendingPaymentOrder(null);
    setPendingAttemptState('');
    clearPendingPaymentContext(orderId);
  }, []);

  const fetchAuthoritativeOrder = useCallback(
    async (orderId) => {
      if (!orderId) return null;
      const res = await apiClient.get(ENDPOINTS.ORDERS.BY_ID(orderId), {
        _skipColdStartNotice: true,
      });
      const unwrapped = unwrapApiResponse(res.data);
      const fresh = normalizeOrder(unwrapped.order || unwrapped);
      if (fresh?._id) {
        seedCache(ENDPOINTS.ORDERS.BY_ID(fresh._id), { order: fresh });
        invalidateCache(ENDPOINTS.ORDERS.MY_ORDERS);
      }
      return fresh;
    },
    []
  );

  // Reset checkout recovery state cleanly if authenticated user changes
  useEffect(() => {
    if (activeUserIdRef.current !== userId) {
      activeUserIdRef.current = userId;
      setPendingPaymentOrder(null);
      setPendingAttemptState('');
      clearIssue();
      idempotencyKeyRef.current = createIdempotencyKey();
      lastOrderFingerprintRef.current = '';
      hasAmbiguousCreateRef.current = false;
    }
  }, [userId, clearIssue]);

  // Restore user-scoped pending payment context after refresh & ALWAYS revalidate against backend
  useEffect(() => {
    const saved = readPendingPaymentContext(userId);
    if (!saved) {
      setRestoringPending(false);
      return undefined;
    }

    let cancelled = false;
    setRestoringPending(true);

    (async () => {
      try {
        const fresh = await fetchAuthoritativeOrder(saved.orderId);
        if (cancelled) return;
        if (!fresh || !fresh._id || isOrderPaymentResolved(fresh)) {
          clearPending(saved.orderId);
          return;
        }
        const restoredState =
          fresh.paymentStatus === 'Failed'
            ? 'failed'
            : saved.attemptState === 'verifying_pending' || saved.attemptState === 'ambiguous'
              ? saved.attemptState
              : 'awaiting_payment';
        setPendingPaymentOrder(fresh);
        setPendingAttemptState(restoredState);
        if (restoredState === 'verifying_pending') {
          setIssue(
            'Payment verification is still processing',
            'Your order was created and we are still confirming your payment with the gateway. Please check your order status before trying again.'
          );
        } else if (restoredState === 'ambiguous') {
          setIssue(
            'Please check your order status',
            'We could not confirm the last payment response yet. Check your order status before trying again.'
          );
        } else if (fresh.paymentStatus === 'Failed') {
          setIssue(
            "Payment wasn't completed. You can try again.",
            'Your previous payment attempt failed. You can retry payment or switch this order to Cash on Delivery.'
          );
        } else {
          setIssue(
            'Complete payment for your existing order',
            'An unpaid online order already exists for this session. Retry payment or switch it to Cash on Delivery instead of placing a new order.'
          );
        }
      } catch (err) {
        if (cancelled) return;
        const status = err?.response?.status;
        if (status === 403 || status === 404) {
          clearPending(saved.orderId);
        }
      } finally {
        if (!cancelled) {
          setRestoringPending(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userId, fetchAuthoritativeOrder, clearPending, setIssue]);

  // Redirect away if cart is empty (unless we just completed checkout or are restoring/holding a pending order)
  useEffect(() => {
    if (
      items.length === 0 &&
      !orderCompletedRef.current &&
      !pendingPaymentOrder &&
      !restoringPending
    ) {
      toast.info('Your cart is empty. Add dishes to check out.');
      navigate('/', { replace: true });
    }
  }, [items.length, pendingPaymentOrder, restoringPending, navigate, toast]);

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

  const finishOrderAndNavigate = (confirmedOrder, { toastMessage, navState } = {}) => {
    orderCompletedRef.current = true;
    clearPending(confirmedOrder._id);
    clearIssue();
    hasAmbiguousCreateRef.current = false;
    lastOrderFingerprintRef.current = '';
    idempotencyKeyRef.current = createIdempotencyKey();
    invalidateCache(ENDPOINTS.ORDERS.MY_ORDERS);
    if (confirmedOrder._id) {
      seedCache(ENDPOINTS.ORDERS.BY_ID(confirmedOrder._id), { order: confirmedOrder });
    }
    clearCart();
    toast.success(
      toastMessage ||
        (confirmedOrder.paymentMethod === 'COD'
          ? 'Order placed. Pay on delivery.'
          : 'Payment verified. Preparing your meal.')
    );
    navigate(`/order-success/${encodeURIComponent(confirmedOrder._id)}`, {
      replace: true,
      state: { order: confirmedOrder, ...(navState || {}) },
    });
  };

  const handleCheckPendingOrderStatus = async () => {
    if (!pendingPaymentOrder?._id || checkingPendingStatus) return;
    setCheckingPendingStatus(true);
    try {
      const fresh = await fetchAuthoritativeOrder(pendingPaymentOrder._id);
      if (!fresh) {
        toast.info('Could not refresh status right now. Please try again in a moment.');
        return;
      }
      if (fresh.paymentMethod === 'COD' || fresh.paymentStatus === 'Paid') {
        finishOrderAndNavigate(fresh, {
          toastMessage:
            fresh.paymentStatus === 'Paid'
              ? 'Payment verified. Preparing your meal.'
              : 'Order is confirmed as Cash on Delivery.',
        });
        return;
      }
      if (isOrderPaymentResolved(fresh)) {
        clearPending(fresh._id);
        navigate(`/orders/${encodeURIComponent(fresh._id)}`, {
          replace: true,
          state: { order: fresh },
        });
        return;
      }
      setPendingPaymentOrder(fresh);
      if (fresh.paymentStatus === 'Failed') {
        persistPending(fresh, 'failed');
        setIssue(
          "Payment wasn't completed. You can try again.",
          'Your payment attempt failed. You can retry payment or switch this order to Cash on Delivery.'
        );
      } else {
        toast.info('Payment verification is still processing. Please check again shortly.');
      }
    } catch (err) {
      toast.error(formatSafePaymentError(err, 'verify'));
    } finally {
      setCheckingPendingStatus(false);
    }
  };

  // Verify payment strictly on the backend — NEVER treat HTTP 202 as paid success
  const verifyRazorpayPayment = async (orderId, rzpResponse) => {
    setVerifyingPayment(true);
    clearIssue();
    try {
      const response = await apiClient.post(ENDPOINTS.PAYMENT.VERIFY, {
        orderId,
        razorpay_order_id: rzpResponse.razorpay_order_id,
        razorpay_payment_id: rzpResponse.razorpay_payment_id,
        razorpay_signature: rzpResponse.razorpay_signature,
      });
      const data = unwrapApiResponse(response.data);
      const verifiedOrder = normalizeOrder(data.order || data);

      // HTTP 202 = authorized/uncaptured or verification still processing (NOT paid!)
      if (response.status === 202) {
        const pendingOrder = verifiedOrder?._id ? verifiedOrder : pendingPaymentOrder;
        if (pendingOrder?._id) {
          persistPending(pendingOrder, 'verifying_pending');
          seedCache(ENDPOINTS.ORDERS.BY_ID(pendingOrder._id), { order: pendingOrder });
        }
        invalidateCache(ENDPOINTS.ORDERS.MY_ORDERS);
        setIssue(
          'Payment verification is still processing',
          'Your order exists, but payment has not been confirmed yet. Please check your order status in a moment before trying again.'
        );
        toast.info('Payment verification is still processing.');
        return;
      }

      if (!verifiedOrder || !verifiedOrder._id) {
        throw new Error('Could not confirm payment verification with the server.');
      }

      if (verifiedOrder.paymentStatus === 'Paid') {
        finishOrderAndNavigate(verifiedOrder, {
          toastMessage: 'Payment verified. Preparing your meal.',
        });
        return;
      }

      // HTTP 200 without Paid status: never show paid/confirmed UI
      if (isOrderPaymentResolved(verifiedOrder)) {
        clearPending(verifiedOrder._id);
        seedCache(ENDPOINTS.ORDERS.BY_ID(verifiedOrder._id), { order: verifiedOrder });
        invalidateCache(ENDPOINTS.ORDERS.MY_ORDERS);
        navigate(`/orders/${encodeURIComponent(verifiedOrder._id)}`, {
          replace: true,
          state: { order: verifiedOrder },
        });
        return;
      }

      const nextState = verifiedOrder.paymentStatus === 'Failed' ? 'failed' : 'verifying_pending';
      persistPending(verifiedOrder, nextState);
      setIssue(
        'Payment could not be confirmed yet',
        'Please check your order status before trying again.'
      );
      toast.warning('Payment could not be confirmed yet.');
    } catch (err) {
      const msg = formatSafePaymentError(err, 'verify');
      const isConflict = err?.response?.status === 409;
      if (pendingPaymentOrder?._id && isAmbiguousRequestError(err)) {
        persistPending(pendingPaymentOrder, 'ambiguous');
      } else if (pendingPaymentOrder?._id && isConflict) {
        persistPending(pendingPaymentOrder, 'verifying_pending');
      }
      setIssue(
        isConflict ? 'This payment attempt is no longer active' : 'Payment could not be confirmed yet',
        msg
      );
      toast.error(msg);
    } finally {
      setVerifyingPayment(false);
    }
  };

  const launchRazorpayCheckout = async (order, razorpayOrder) => {
    if (!razorpayOrder?.id) {
      const msg =
        'Payment gateway order details were missing from server response. Please check your order status before trying again.';
      persistPending(order, 'awaiting_payment');
      setIssue('Could not start payment gateway', msg);
      toast.error(msg);
      return;
    }

    if (!razorpayKeyId) {
      const msg =
        'Online payment is currently unavailable. You can switch this order to Cash on Delivery.';
      persistPending(order, 'awaiting_payment');
      setIssue('Online payment unavailable', msg);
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
            persistPending(order, 'awaiting_payment');
            setIssue(
              "Payment wasn't completed. You can try again.",
              'Payment window closed before finishing. You can retry payment or switch this order to Cash on Delivery.'
            );
            toast.warning('Payment window closed. You can retry or switch to COD.');
          },
        },
      };

      const rzp = new RazorpayCtor(options);
      rzp.on('payment.failed', (failureResp) => {
        const reason =
          failureResp?.error?.description ||
          failureResp?.error?.reason ||
          'Your bank declined the transaction.';
        persistPending(order, 'failed');
        setIssue(
          "Payment wasn't completed. You can try again.",
          `Payment failed: ${reason} You can retry or switch this order to Cash on Delivery.`
        );
        toast.error('Payment failed. Please retry or switch to COD.');
      });
      rzp.open();
    } catch (err) {
      const msg = formatSafePaymentError(err, 'retry');
      persistPending(order, 'awaiting_payment');
      setIssue('Could not open payment window', msg);
      toast.error(msg);
    }
  };

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    if (submitLockRef.current || submitting || verifyingPayment || switchingToCod) return;

    if (items.length === 0 && !pendingPaymentOrder) {
      toast.info('Your cart is empty. Add dishes to check out.');
      navigate('/', { replace: true });
      return;
    }

    // If an existing order is already pending, NEVER fall through to POST /api/orders!
    if (pendingPaymentOrder) {
      if (pendingAttemptState === 'verifying_pending' || pendingAttemptState === 'ambiguous') {
        toast.info('Payment verification is still processing. Please check your order status.');
        return;
      }
      if (paymentMethod === 'COD') {
        await handleSwitchToCod();
      } else {
        await handleRetryPayment();
      }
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

    const effectiveMethod = onlinePaymentEnabled ? paymentMethod : 'COD';
    const nextFingerprint = computeCheckoutFingerprint({
      userId,
      restaurantId,
      items,
      address: cleanedAddress,
      paymentMethod: effectiveMethod,
    });

    if (lastOrderFingerprintRef.current && lastOrderFingerprintRef.current !== nextFingerprint) {
      if (hasAmbiguousCreateRef.current) {
        const msg =
          'We could not confirm whether your previous order was created. Please check Your Orders before submitting changed details.';
        setIssue('Please check your order status', msg);
        toast.warning(msg);
        return;
      }
      idempotencyKeyRef.current = createIdempotencyKey();
    }
    lastOrderFingerprintRef.current = nextFingerprint;

    submitLockRef.current = true;
    setSubmitting(true);
    clearIssue();

    try {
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

      hasAmbiguousCreateRef.current = false;
      idempotencyKeyRef.current = createIdempotencyKey();
      lastOrderFingerprintRef.current = '';

      if (effectiveMethod === 'COD') {
        finishOrderAndNavigate(createdOrder, {
          toastMessage: 'Order placed. Pay on delivery.',
        });
        return;
      }

      // Online payment (Razorpay): persist minimal reference so refresh/retry/COD switch never duplicates orders
      persistPending(createdOrder, 'awaiting_payment');
      await launchRazorpayCheckout(createdOrder, data.razorpayOrder);
    } catch (err) {
      const status = err?.response?.status;
      if (isAmbiguousRequestError(err)) {
        // Keep the exact same Idempotency-Key so a safe retry cannot duplicate the order
        hasAmbiguousCreateRef.current = true;
      } else if (status === 400 || status === 422) {
        hasAmbiguousCreateRef.current = false;
      } else if (status === 409) {
        const conflictData = unwrapApiResponse(err.response?.data);
        const existingOrder = conflictData?.order ? normalizeOrder(conflictData.order) : null;
        if (existingOrder?._id && !isOrderPaymentResolved(existingOrder)) {
          persistPending(existingOrder, 'awaiting_payment');
        }
      }
      const msg = formatSafePaymentError(err, 'order_create');
      setIssue(
        status === 409
          ? 'Please check your order status'
          : isAmbiguousRequestError(err)
            ? 'Could not confirm order submission yet'
            : 'Unable to place order',
        msg
      );
      toast.error(msg);
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const handleRetryPayment = async () => {
    if (!pendingPaymentOrder || submitLockRef.current || submitting || verifyingPayment) return;
    if (!canRetryOnlinePayment(pendingPaymentOrder, pendingAttemptState)) {
      toast.info('Payment verification is still processing. Please check your order status.');
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    clearIssue();

    try {
      const response = await apiClient.post(ENDPOINTS.PAYMENT.RETRY, {
        orderId: pendingPaymentOrder._id,
      });
      const data = unwrapApiResponse(response.data);
      const refreshedOrder = normalizeOrder(data.order || pendingPaymentOrder) || pendingPaymentOrder;

      // HTTP 202: verification/attempt still pending — never open another Razorpay popup
      if (response.status === 202) {
        persistPending(refreshedOrder, 'verifying_pending');
        setIssue(
          'Payment verification is still processing',
          'Your previous payment attempt is still being verified. Please check your order status before trying again.'
        );
        toast.info('Payment verification is still processing.');
        return;
      }

      // Already paid — never initiate a second payment
      if (refreshedOrder.paymentStatus === 'Paid' || data.alreadyPaid === true) {
        finishOrderAndNavigate(refreshedOrder, {
          toastMessage: 'Your order already has a successful payment.',
        });
        return;
      }

      persistPending(refreshedOrder, 'awaiting_payment');
      await launchRazorpayCheckout(refreshedOrder, data.razorpayOrder);
    } catch (err) {
      const status = err?.response?.status;
      const msg = formatSafePaymentError(err, 'retry');
      if (status === 409) {
        persistPending(pendingPaymentOrder, 'verifying_pending');
      } else if (isAmbiguousRequestError(err)) {
        persistPending(pendingPaymentOrder, 'ambiguous');
      }
      setIssue(
        status === 409 ? 'This payment attempt is no longer active' : 'Could not restart payment',
        msg
      );
      toast.error(msg);
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const handleSwitchToCod = async () => {
    if (!pendingPaymentOrder || submitLockRef.current || switchingToCod || verifyingPayment) return;
    if (!canSwitchOrderToCod(pendingPaymentOrder, pendingAttemptState)) {
      toast.warning(
        'This order cannot be switched to Cash on Delivery while payment verification is pending.'
      );
      return;
    }

    submitLockRef.current = true;
    setSwitchingToCod(true);
    clearIssue();

    try {
      const response = await apiClient.patch(
        ENDPOINTS.ORDERS.SWITCH_TO_COD(pendingPaymentOrder._id),
        { paymentMethod: 'COD' }
      );
      const data = unwrapApiResponse(response.data);
      const fallbackOrder = normalizeOrder(
        data.order || { ...pendingPaymentOrder, paymentMethod: 'COD' }
      );
      let finalOrder = fallbackOrder;
      try {
        const freshOrder = await fetchAuthoritativeOrder(pendingPaymentOrder._id);
        if (freshOrder?._id) finalOrder = freshOrder;
      } catch {
        // Use authoritative PATCH response if follow-up GET fails
      }
      if (finalOrder?.paymentMethod === 'COD') {
        finishOrderAndNavigate(finalOrder, {
          toastMessage: 'Order switched to Cash on Delivery.',
        });
      } else if (finalOrder?._id) {
        persistPending(finalOrder, 'verifying_pending');
        setIssue(
          'Please check your order status',
          'We refreshed your order after the update. Please check your order status before trying again.'
        );
      }
    } catch (err) {
      const msg = formatSafePaymentError(err, 'cod_switch');
      setIssue('Could not switch to Cash on Delivery', msg);
      toast.error(msg);
    } finally {
      submitLockRef.current = false;
      setSwitchingToCod(false);
    }
  };

  const isPendingVerification =
    pendingAttemptState === 'verifying_pending' || pendingAttemptState === 'ambiguous';
  const showRetryBtn = canRetryOnlinePayment(pendingPaymentOrder, pendingAttemptState);
  const showCodSwitchBtn = canSwitchOrderToCod(pendingPaymentOrder, pendingAttemptState);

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

          {/* Payment / Order Recovery Alert */}
          {paymentIssue && (
            <div
              role="alert"
              className="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-5 dark:border-amber-800 dark:bg-amber-950/40"
            >
              <div className="flex items-start gap-3">
                {isPendingVerification ? (
                  <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-800 dark:text-amber-400" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-800 dark:text-amber-400" aria-hidden="true" />
                )}
                <div className="min-w-0 flex-1">
                  <h2 className="text-sm font-bold text-amber-950 dark:text-amber-200">
                    {paymentIssueTitle || "Payment wasn't completed. You can try again."}
                  </h2>
                  <p className="mt-1 break-words text-sm text-amber-900 dark:text-amber-300">
                    {paymentIssue}
                  </p>
                  {pendingPaymentOrder?._id && (
                    <p className="mt-1.5 break-all font-mono text-xs text-amber-900/80 dark:text-amber-300/80">
                      Order ID: {pendingPaymentOrder._id}
                    </p>
                  )}

                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    {pendingPaymentOrder && showRetryBtn && (
                      <button
                        type="button"
                        disabled={submitting || verifyingPayment || switchingToCod}
                        onClick={handleRetryPayment}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-orange-700 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-orange-800 disabled:opacity-60 dark:bg-orange-600 dark:hover:bg-orange-500"
                      >
                        <RefreshCw className={`h-4 w-4 ${submitting ? 'animate-spin' : ''}`} aria-hidden="true" />
                        Retry payment
                      </button>
                    )}
                    {pendingPaymentOrder && showCodSwitchBtn && (
                      <button
                        type="button"
                        disabled={submitting || verifyingPayment || switchingToCod}
                        onClick={handleSwitchToCod}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-bold text-stone-800 transition-colors hover:bg-stone-100 disabled:opacity-60 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 dark:hover:bg-stone-800"
                      >
                        {switchingToCod && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                        Switch to Cash on Delivery
                      </button>
                    )}
                    {pendingPaymentOrder && isPendingVerification && (
                      <button
                        type="button"
                        disabled={checkingPendingStatus}
                        onClick={handleCheckPendingOrderStatus}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-orange-700 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-orange-800 disabled:opacity-60 dark:bg-orange-600 dark:hover:bg-orange-500"
                      >
                        <RefreshCw className={`h-4 w-4 ${checkingPendingStatus ? 'animate-spin' : ''}`} aria-hidden="true" />
                        Check payment status
                      </button>
                    )}
                    {pendingPaymentOrder?._id ? (
                      <Link
                        to={`/orders/${encodeURIComponent(pendingPaymentOrder._id)}`}
                        state={{
                          order: pendingPaymentOrder,
                          paymentVerifying: isPendingVerification,
                        }}
                        className="inline-flex min-h-[44px] items-center rounded-lg border border-amber-700/40 bg-white px-4 py-2 text-sm font-bold text-amber-950 transition-colors hover:bg-amber-100 dark:border-amber-700 dark:bg-stone-900 dark:text-amber-200 dark:hover:bg-stone-800"
                      >
                        View order status
                      </Link>
                    ) : (
                      (hasAmbiguousCreateRef.current || paymentIssueTitle === 'Please check your order status') && (
                        <Link
                          to="/orders"
                          className="inline-flex min-h-[44px] items-center rounded-lg border border-amber-700/40 bg-white px-4 py-2 text-sm font-bold text-amber-950 transition-colors hover:bg-amber-100 dark:border-amber-700 dark:bg-stone-900 dark:text-amber-200 dark:hover:bg-stone-800"
                        >
                          View my orders
                        </Link>
                      )
                    )}
                  </div>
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
                      <p id="addr-name-err" role="alert" className="mt-1.5 text-xs font-bold text-red-700 dark:text-red-400">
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
                      <p id="addr-phone-err" role="alert" className="mt-1.5 text-xs font-bold text-red-700 dark:text-red-400">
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
                      <p id="addr-line1-err" role="alert" className="mt-1.5 text-xs font-bold text-red-700 dark:text-red-400">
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
                      <p id="addr-city-err" role="alert" className="mt-1.5 text-xs font-bold text-red-700 dark:text-red-400">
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
                      <p id="addr-pincode-err" role="alert" className="mt-1.5 text-xs font-bold text-red-700 dark:text-red-400">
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
                              <span className="mr-1 text-stone-500 line-through dark:text-stone-400">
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
                    restoringPending ||
                    isPendingVerification ||
                    (items.length === 0 && !pendingPaymentOrder) ||
                    (hasBlockingIssues && !pendingPaymentOrder)
                  }
                  className="mt-5 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-orange-700 px-5 py-3.5 text-sm font-bold text-white transition-colors hover:bg-orange-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-orange-600 dark:hover:bg-orange-500"
                >
                  {(submitting || verifyingPayment || switchingToCod) && (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  )}
                  {isPendingVerification
                    ? 'Payment verification pending'
                    : hasBlockingIssues && !pendingPaymentOrder
                      ? 'Resolve cart updates to continue'
                      : verifyingPayment
                        ? 'Verifying payment...'
                        : switchingToCod
                          ? 'Switching to COD...'
                          : pendingPaymentOrder
                            ? paymentMethod === 'COD'
                              ? 'Switch Existing Order to COD'
                              : 'Retry Payment for Existing Order'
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
    </div>
  );
};

export default Checkout;
