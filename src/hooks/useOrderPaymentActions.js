import { useCallback, useRef, useState } from 'react';
import apiClient from '../api/client';
import { ENDPOINTS } from '../api/endpoints';
import { invalidateCache, seedCache } from '../api/dataCache';
import { unwrapApiResponse, normalizeOrder } from '../api/adapters';
import { loadRazorpayScript } from '../utils/razorpay';
import {
  clearPendingPaymentContext,
  formatSafePaymentError,
  isAmbiguousRequestError,
  isOrderPaymentResolved,
  writePendingPaymentContext,
} from '../utils/paymentRecovery';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

/**
 * Shared customer payment-recovery actions for Orders and OrderSuccess pages.
 * Handles HTTP 200, HTTP 202 (pending verification), HTTP 409, already-paid,
 * missing razorpayOrder, ambiguous network outcomes, and safe COD switching
 * without ever creating a duplicate order or auto-retrying financial POSTs.
 */
export function useOrderPaymentActions({ onOrderUpdated, onAttemptStateChange } = {}) {
  const { user } = useAuth();
  const toast = useToast();
  const userId = user?.id || user?._id || '';

  const razorpayKeyId = String(import.meta.env.VITE_RAZORPAY_KEY_ID || '').trim();
  const onlinePaymentEnabled = Boolean(razorpayKeyId);

  const actionLockRef = useRef(false);
  const [busyOrderId, setBusyOrderId] = useState('');
  const [busyAction, setBusyAction] = useState(''); // 'retry' | 'verify' | 'cod'

  const publishOrder = useCallback(
    (order) => {
      if (!order?._id) return;
      seedCache(ENDPOINTS.ORDERS.BY_ID(order._id), { order });
      invalidateCache(ENDPOINTS.ORDERS.MY_ORDERS);
      onOrderUpdated?.(order);
    },
    [onOrderUpdated]
  );

  const refetchAuthoritativeOrder = useCallback(
    async (orderId) => {
      if (!orderId) return null;
      try {
        const res = await apiClient.get(ENDPOINTS.ORDERS.BY_ID(orderId), {
          _skipColdStartNotice: true,
        });
        const unwrapped = unwrapApiResponse(res.data);
        const fresh = normalizeOrder(unwrapped.order || unwrapped);
        if (fresh && fresh._id) {
          publishOrder(fresh);
          if (isOrderPaymentResolved(fresh)) {
            clearPendingPaymentContext(fresh._id);
            onAttemptStateChange?.(fresh._id, '');
          }
          return fresh;
        }
      } catch {
        // Keep last known authoritative server payload
      }
      return null;
    },
    [publishOrder, onAttemptStateChange]
  );

  const verifyPayment = useCallback(
    async (order, rzpResponse) => {
      if (!order?._id) return null;
      setBusyOrderId(order._id);
      setBusyAction('verify');
      try {
        const response = await apiClient.post(ENDPOINTS.PAYMENT.VERIFY, {
          orderId: order._id,
          razorpay_order_id: rzpResponse.razorpay_order_id,
          razorpay_payment_id: rzpResponse.razorpay_payment_id,
          razorpay_signature: rzpResponse.razorpay_signature,
        });
        const data = unwrapApiResponse(response.data);
        const normalized = normalizeOrder(data.order || data) || order;

        // HTTP 202 = authorized/uncaptured or verification still processing (NOT paid)
        if (response.status === 202) {
          writePendingPaymentContext({
            userId,
            orderId: normalized._id,
            restaurantId: normalized.restaurantId,
            paymentMethod: normalized.paymentMethod || 'RAZORPAY',
            attemptState: 'verifying_pending',
          });
          onAttemptStateChange?.(normalized._id, 'verifying_pending');
          publishOrder(normalized);
          toast.info(
            'Payment verification is still processing. Please check your order status in a moment.'
          );
          return { outcome: 'pending', order: normalized };
        }

        if (normalized.paymentStatus === 'Paid') {
          clearPendingPaymentContext(normalized._id);
          onAttemptStateChange?.(normalized._id, '');
          publishOrder(normalized);
          toast.success('Payment verified successfully.');
          return { outcome: 'paid', order: normalized };
        }

        // Any non-Paid HTTP 200 outcome: do NOT claim payment success
        if (isOrderPaymentResolved(normalized)) {
          clearPendingPaymentContext(normalized._id);
          onAttemptStateChange?.(normalized._id, '');
        } else {
          writePendingPaymentContext({
            userId,
            orderId: normalized._id,
            restaurantId: normalized.restaurantId,
            paymentMethod: normalized.paymentMethod || 'RAZORPAY',
            attemptState: normalized.paymentStatus === 'Failed' ? 'failed' : 'verifying_pending',
          });
          onAttemptStateChange?.(
            normalized._id,
            normalized.paymentStatus === 'Failed' ? 'failed' : 'verifying_pending'
          );
        }
        publishOrder(normalized);
        toast.warning('Payment could not be confirmed yet. Please review your order status.');
        return { outcome: 'unresolved', order: normalized };
      } catch (err) {
        const msg = formatSafePaymentError(err, 'verify');
        if (isAmbiguousRequestError(err)) {
          writePendingPaymentContext({
            userId,
            orderId: order._id,
            restaurantId: order.restaurantId,
            paymentMethod: order.paymentMethod || 'RAZORPAY',
            attemptState: 'ambiguous',
          });
          onAttemptStateChange?.(order._id, 'ambiguous');
        }
        toast.error(msg);
        await refetchAuthoritativeOrder(order._id);
        return { outcome: 'error', message: msg };
      } finally {
        setBusyOrderId('');
        setBusyAction('');
      }
    },
    [userId, publishOrder, onAttemptStateChange, refetchAuthoritativeOrder, toast]
  );

  const retryPayment = useCallback(
    async (order) => {
      if (!order?._id || actionLockRef.current) return null;
      if (!onlinePaymentEnabled) {
        toast.error('Online payment is currently unavailable. You can switch to Cash on Delivery.');
        return { outcome: 'unavailable' };
      }

      actionLockRef.current = true;
      setBusyOrderId(order._id);
      setBusyAction('retry');

      try {
        const response = await apiClient.post(ENDPOINTS.PAYMENT.RETRY, {
          orderId: order._id,
        });
        const data = unwrapApiResponse(response.data);
        const refreshed = normalizeOrder(data.order || order) || order;

        // HTTP 202: verification/attempt still processing — do not launch another modal
        if (response.status === 202) {
          writePendingPaymentContext({
            userId,
            orderId: refreshed._id,
            restaurantId: refreshed.restaurantId,
            paymentMethod: refreshed.paymentMethod || 'RAZORPAY',
            attemptState: 'verifying_pending',
          });
          onAttemptStateChange?.(refreshed._id, 'verifying_pending');
          publishOrder(refreshed);
          toast.info(
            'Payment verification is still processing. Please check your order status before trying again.'
          );
          return { outcome: 'pending', order: refreshed };
        }

        // Already paid — never start another payment attempt
        if (refreshed.paymentStatus === 'Paid' || data.alreadyPaid === true) {
          clearPendingPaymentContext(refreshed._id);
          onAttemptStateChange?.(refreshed._id, '');
          publishOrder(refreshed);
          toast.success('Your order already has a successful payment.');
          return { outcome: 'already_paid', order: refreshed };
        }

        // Defensive check: missing razorpayOrder must not crash
        if (!data.razorpayOrder?.id) {
          toast.error('Payment gateway details were unavailable. Please check your order status before trying again.');
          publishOrder(refreshed);
          return { outcome: 'missing_gateway_order', order: refreshed };
        }

        publishOrder(refreshed);
        const RazorpayCtor = await loadRazorpayScript();

        const rzp = new RazorpayCtor({
          key: razorpayKeyId,
          amount: data.razorpayOrder.amount,
          currency: data.razorpayOrder.currency || 'INR',
          name: 'CraveLocal',
          description: `Order from ${refreshed.restaurantName || 'Local Kitchen'}`,
          order_id: data.razorpayOrder.id,
          prefill: {
            name: refreshed.address?.name || user?.username || '',
            email: user?.email || '',
            contact: refreshed.address?.phone || '',
          },
          theme: { color: '#c2410c' },
          handler: (rzpResp) => {
            verifyPayment(refreshed, rzpResp);
          },
          modal: {
            ondismiss: () => {
              writePendingPaymentContext({
                userId,
                orderId: refreshed._id,
                restaurantId: refreshed.restaurantId,
                paymentMethod: refreshed.paymentMethod || 'RAZORPAY',
                attemptState: 'awaiting_payment',
              });
              onAttemptStateChange?.(refreshed._id, 'awaiting_payment');
              toast.warning('Payment window closed before finishing. You can retry or switch to COD.');
            },
          },
        });

        rzp.on('payment.failed', () => {
          writePendingPaymentContext({
            userId,
            orderId: refreshed._id,
            restaurantId: refreshed.restaurantId,
            paymentMethod: refreshed.paymentMethod || 'RAZORPAY',
            attemptState: 'failed',
          });
          onAttemptStateChange?.(refreshed._id, 'failed');
          toast.error('Payment could not be completed. You can retry or switch to Cash on Delivery.');
        });
        rzp.open();
        return { outcome: 'opened', order: refreshed };
      } catch (err) {
        const msg = formatSafePaymentError(err, 'retry');
        if (isAmbiguousRequestError(err)) {
          writePendingPaymentContext({
            userId,
            orderId: order._id,
            restaurantId: order.restaurantId,
            paymentMethod: order.paymentMethod || 'RAZORPAY',
            attemptState: 'ambiguous',
          });
          onAttemptStateChange?.(order._id, 'ambiguous');
        }
        toast.error(msg);
        await refetchAuthoritativeOrder(order._id);
        return { outcome: 'error', message: msg };
      } finally {
        actionLockRef.current = false;
        setBusyOrderId('');
        setBusyAction('');
      }
    },
    [
      onlinePaymentEnabled,
      razorpayKeyId,
      userId,
      user,
      publishOrder,
      onAttemptStateChange,
      refetchAuthoritativeOrder,
      verifyPayment,
      toast,
    ]
  );

  const switchToCod = useCallback(
    async (order) => {
      if (!order?._id || actionLockRef.current) return null;
      actionLockRef.current = true;
      setBusyOrderId(order._id);
      setBusyAction('cod');

      try {
        const response = await apiClient.patch(ENDPOINTS.ORDERS.SWITCH_TO_COD(order._id), {
          paymentMethod: 'COD',
        });
        const data = unwrapApiResponse(response.data);
        const fallbackOrder = normalizeOrder(
          data.order || { ...order, paymentMethod: 'COD' }
        );
        // Re-fetch authoritative order state after successful method switch
        const freshOrder = (await refetchAuthoritativeOrder(order._id)) || fallbackOrder;
        if (freshOrder) {
          publishOrder(freshOrder);
          if (freshOrder.paymentMethod === 'COD') {
            clearPendingPaymentContext(freshOrder._id);
            onAttemptStateChange?.(freshOrder._id, '');
          }
        }
        toast.success('Order switched to Cash on Delivery.');
        return { outcome: 'switched', order: freshOrder };
      } catch (err) {
        const msg = formatSafePaymentError(err, 'cod_switch');
        toast.error(msg);
        await refetchAuthoritativeOrder(order._id);
        return { outcome: 'error', message: msg };
      } finally {
        actionLockRef.current = false;
        setBusyOrderId('');
        setBusyAction('');
      }
    },
    [publishOrder, onAttemptStateChange, refetchAuthoritativeOrder, toast]
  );

  return {
    onlinePaymentEnabled,
    busyOrderId,
    busyAction,
    retryPayment,
    switchToCod,
  };
}
