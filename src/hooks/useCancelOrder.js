import { useCallback, useRef, useState } from 'react';
import apiClient from '../api/client';
import { ENDPOINTS } from '../api/endpoints';
import { unwrapApiResponse, normalizeOrder, extractErrorMessage } from '../api/adapters';
import { useToast } from '../context/ToastContext';

/**
 * Shared order-cancellation hook used by Orders and OrderSuccess pages.
 */
export function useCancelOrder({ onCancelled } = {}) {
  const toast = useToast();
  const [cancelling, setCancelling] = useState(false);
  const cancellingRef = useRef(false);

  const cancelOrder = useCallback(
    async (order, successMessage) => {
      if (!order?._id || cancellingRef.current) return null;
      cancellingRef.current = true;
      setCancelling(true);
      try {
        const response = await apiClient.patch(ENDPOINTS.ORDERS.CANCEL(order._id));
        const data = unwrapApiResponse(response.data);
        const updated = normalizeOrder(data.order || { ...order, status: 'Cancelled' });
        onCancelled?.(updated);
        toast.info(successMessage || `Order ${order._id} has been cancelled.`);
        return updated;
      } catch (err) {
        toast.error(extractErrorMessage(err, 'Could not cancel this order.'));
        return null;
      } finally {
        cancellingRef.current = false;
        setCancelling(false);
      }
    },
    [onCancelled, toast]
  );

  return { cancelOrder, cancelling };
}
