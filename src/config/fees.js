export const FEES_CONFIG = {
  DELIVERY_FEE: 40,
  FREE_DELIVERY_THRESHOLD: 299,
  GST_RATE: 0.05,
  CURRENCY_SYMBOL: '₹',
  CURRENCY_CODE: 'INR',
};

/**
 * Calculates estimated order totals on the client.
 * Note: The backend is always the source of truth for the final payable amount.
 */
export function calculateCartTotals(rawSubtotal = 0) {
  const subtotal = Math.max(0, Number(rawSubtotal) || 0);

  if (subtotal === 0) {
    return {
      subtotal: 0,
      deliveryFee: 0,
      freeDeliveryRemaining: FEES_CONFIG.FREE_DELIVERY_THRESHOLD,
      isFreeDelivery: false,
      gstRate: FEES_CONFIG.GST_RATE,
      gstAmount: 0,
      estimatedTotal: 0,
    };
  }

  const isFreeDelivery = subtotal >= FEES_CONFIG.FREE_DELIVERY_THRESHOLD;
  const deliveryFee = isFreeDelivery ? 0 : FEES_CONFIG.DELIVERY_FEE;
  const freeDeliveryRemaining = isFreeDelivery
    ? 0
    : Math.max(0, Number((FEES_CONFIG.FREE_DELIVERY_THRESHOLD - subtotal).toFixed(2)));
  const gstAmount = Number((subtotal * FEES_CONFIG.GST_RATE).toFixed(2));
  const estimatedTotal = Number((subtotal + deliveryFee + gstAmount).toFixed(2));

  return {
    subtotal: Number(subtotal.toFixed(2)),
    deliveryFee,
    freeDeliveryRemaining,
    isFreeDelivery,
    gstRate: FEES_CONFIG.GST_RATE,
    gstAmount,
    estimatedTotal,
  };
}

export function formatCurrency(amount) {
  const num = Number(amount) || 0;
  return `${FEES_CONFIG.CURRENCY_SYMBOL}${num.toLocaleString('en-IN', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}
