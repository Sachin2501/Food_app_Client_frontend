import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, m } from 'framer-motion';
import { X, Plus, Minus, Trash2, ShoppingBag, ArrowRight, Truck, AlertTriangle } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, FEES_CONFIG } from '../config/fees';
import FoodImage from './FoodImage';
import FeeBreakdown from './FeeBreakdown';
import ConfirmDialog from './ConfirmDialog';

export default function CartDrawer() {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const {
    items,
    restaurantName,
    itemCount,
    totals,
    isDrawerOpen,
    closeDrawer,
    incrementItem,
    decrementItem,
    removeItem,
    clearCart,
    hasUnavailableItems,
    hasPriceChanges,
    hasBlockingIssues,
    removeUnavailableItems,
    confirmPriceChanges,
  } = useCart();

  const [showClearConfirm, setShowClearConfirm] = useState(false);

  useEffect(() => {
    if (!isDrawerOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !showClearConfirm) {
        closeDrawer();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isDrawerOpen, showClearConfirm, closeDrawer]);

  const handleProceedToCheckout = () => {
    if (hasBlockingIssues) return;
    closeDrawer();
    if (!isAuthenticated) {
      navigate('/login', { state: { from: { pathname: '/checkout' } } });
      return;
    }
    navigate('/checkout');
  };

  return (
    <>
      <AnimatePresence>
        {isDrawerOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Shopping cart"
            className="fixed inset-0 z-50 flex justify-end"
          >
            {/* Backdrop */}
            <m.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={closeDrawer}
              className="fixed inset-0 bg-stone-950/60"
            />

            {/* Slide-in Panel */}
            <m.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 flex h-full w-full max-w-md flex-col overflow-x-hidden border-l border-stone-200 bg-white shadow-md dark:border-stone-700 dark:bg-stone-900"
            >
              {/* Header */}
              <div className="flex items-center justify-between gap-2 border-b border-stone-200 px-4 py-3 sm:px-5 sm:py-4 dark:border-stone-800">
                <div className="min-w-0">
                  <h2 className="font-[var(--font-display)] text-lg font-bold text-stone-900 dark:text-stone-100">
                    Your Cart
                  </h2>
                  {restaurantName && items.length > 0 && (
                    <p className="truncate text-xs text-stone-600 dark:text-stone-400">
                      Ordering from <span className="font-bold text-stone-800 dark:text-stone-200">{restaurantName}</span>
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {items.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowClearConfirm(true)}
                      className="inline-flex min-h-[44px] items-center rounded-lg px-3 text-xs font-bold text-stone-600 transition-colors hover:bg-red-50 hover:text-red-700 dark:text-stone-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={closeDrawer}
                    aria-label="Close cart"
                    className="flex h-11 w-11 items-center justify-center rounded-lg text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
                  >
                    <X className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Body */}
              {items.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-orange-700 dark:border-stone-700 dark:bg-stone-800 dark:text-orange-400">
                    <ShoppingBag className="h-7 w-7" aria-hidden="true" />
                  </div>
                  <h3 className="mt-5 font-[var(--font-display)] text-xl font-bold text-stone-900 dark:text-stone-100">
                    Your cart is empty
                  </h3>
                  <p className="mt-2 max-w-xs text-sm text-stone-600 dark:text-stone-400">
                    Browse nearby kitchens and add dishes to begin your order.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      closeDrawer();
                      navigate('/');
                    }}
                    className="mt-6 inline-flex min-h-[44px] items-center rounded-lg bg-orange-700 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500"
                  >
                    Browse restaurants
                  </button>
                </div>
              ) : (
                <>
                  {/* Free Delivery Notice */}
                  <div className="border-b border-stone-200 bg-stone-50 px-4 py-2.5 sm:px-5 dark:border-stone-800 dark:bg-stone-950">
                    <div className="flex items-center gap-2 text-xs text-stone-700 dark:text-stone-300">
                      <Truck className="h-4 w-4 shrink-0 text-orange-700 dark:text-orange-400" aria-hidden="true" />
                      {totals.isFreeDelivery ? (
                        <span className="font-bold text-emerald-700 dark:text-emerald-400">
                          Free delivery unlocked on this order.
                        </span>
                      ) : (
                        <span>
                          Add <strong className="font-bold tabular-nums">{formatCurrency(totals.freeDeliveryRemaining)}</strong> more for free delivery (orders above {formatCurrency(FEES_CONFIG.FREE_DELIVERY_THRESHOLD)}).
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Live Catalog Change Warning */}
                  {hasBlockingIssues && (
                    <div
                      role="alert"
                      className="border-b border-amber-200 bg-amber-50 px-4 py-3 sm:px-5 dark:border-amber-900/60 dark:bg-amber-950/40"
                    >
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle
                          className="mt-0.5 h-4 w-4 shrink-0 text-amber-800 dark:text-amber-400"
                          aria-hidden="true"
                        />
                        <div className="flex-1 text-xs text-amber-950 dark:text-amber-200">
                          <p className="font-bold">Menu updated — review required</p>
                          <p className="mt-0.5 text-amber-900 dark:text-amber-300">
                            {hasUnavailableItems && hasPriceChanges
                              ? 'Some dishes became unavailable and others changed price.'
                              : hasUnavailableItems
                                ? 'One or more dishes in your cart are no longer available.'
                                : 'One or more dishes in your cart have updated prices.'}
                          </p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            {hasUnavailableItems && (
                              <button
                                type="button"
                                onClick={removeUnavailableItems}
                                className="min-h-[44px] rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-amber-800"
                              >
                                Remove unavailable
                              </button>
                            )}
                            {hasPriceChanges && (
                              <button
                                type="button"
                                onClick={confirmPriceChanges}
                                className="min-h-[44px] rounded-lg border border-amber-700/40 bg-white px-3 py-1.5 text-xs font-bold text-amber-900 transition-colors hover:bg-amber-100 dark:bg-stone-900 dark:text-amber-200"
                              >
                                Confirm updated prices
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Items List */}
                  <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-5">
                    {items.map((item) => (
                      <div
                        key={item.productId}
                        className={`flex items-center gap-3.5 rounded-xl border p-3 ${
                          item.unavailable
                            ? 'border-red-200 bg-red-50/40 opacity-80 dark:border-red-900/50 dark:bg-red-950/20'
                            : item.priceChanged
                              ? 'border-amber-300 bg-amber-50/40 dark:border-amber-800/70 dark:bg-amber-950/20'
                              : 'border-stone-200 bg-white dark:border-stone-700 dark:bg-stone-950'
                        }`}
                      >
                        <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-stone-100 dark:bg-stone-800">
                          <FoodImage
                            src={item.image}
                            alt={item.productName}
                            fallbackTitle={item.productName}
                            variant="card"
                            width={64}
                            height={64}
                            className={`h-full w-full object-cover ${item.unavailable ? 'grayscale' : ''}`}
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <h3 className="truncate text-sm font-bold text-stone-900 dark:text-stone-100">
                            {item.productName}
                          </h3>
                          {item.unavailable ? (
                            <p className="mt-0.5 text-xs font-bold text-red-700 dark:text-red-400">
                              Currently unavailable
                            </p>
                          ) : (
                            <p className="mt-0.5 text-xs tabular-nums text-stone-600 dark:text-stone-400">
                              {item.priceChanged && item.previousPrice != null && (
                                <span className="mr-1.5 text-stone-500 line-through dark:text-stone-400">
                                  {formatCurrency(item.previousPrice)}
                                </span>
                              )}
                              <span className={item.priceChanged ? 'font-bold text-amber-800 dark:text-amber-300' : ''}>
                                {formatCurrency(item.price)} each
                              </span>
                            </p>
                          )}

                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                            <div className="inline-flex items-center rounded-lg border border-stone-200 bg-stone-50 dark:border-stone-700 dark:bg-stone-900">
                              <button
                                type="button"
                                onClick={() => decrementItem(item.productId)}
                                aria-label={`Decrease quantity of ${item.productName}`}
                                className="flex h-11 w-11 items-center justify-center text-stone-700 transition-colors hover:text-orange-700 dark:text-stone-200 dark:hover:text-orange-400"
                              >
                                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <span className="w-7 text-center text-xs font-bold tabular-nums text-stone-900 dark:text-stone-100">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                disabled={item.unavailable}
                                onClick={() => incrementItem(item.productId)}
                                aria-label={`Increase quantity of ${item.productName}`}
                                className="flex h-11 w-11 items-center justify-center text-stone-700 transition-colors hover:text-orange-700 disabled:cursor-not-allowed disabled:opacity-40 dark:text-stone-200 dark:hover:text-orange-400"
                              >
                                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-bold tabular-nums text-stone-900 dark:text-stone-100">
                                {item.unavailable ? '—' : formatCurrency(item.price * item.quantity)}
                              </span>
                              <button
                                type="button"
                                onClick={() => removeItem(item.productId)}
                                aria-label={`Remove ${item.productName} from cart`}
                                className="flex h-11 w-11 items-center justify-center rounded-lg text-stone-500 transition-colors hover:bg-red-50 hover:text-red-700 dark:text-stone-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Fee Breakdown + Checkout CTA */}
                  <div className="border-t border-stone-200 bg-stone-50 px-4 py-4 sm:px-5 dark:border-stone-800 dark:bg-stone-950">
                    <FeeBreakdown
                      subtotal={totals.subtotal}
                      subtotalLabel={`Item subtotal (${itemCount} ${itemCount === 1 ? 'item' : 'items'})`}
                      deliveryFee={totals.deliveryFee}
                      isFreeDelivery={totals.isFreeDelivery}
                      gstAmount={totals.gstAmount}
                      gstRate={totals.gstRate}
                      total={totals.estimatedTotal}
                      totalLabel="Estimated total"
                    />

                    <p className="mt-2 text-xs text-stone-600 dark:text-stone-400">
                      Final total is verified by the server at checkout.
                    </p>

                    <button
                      type="button"
                      disabled={hasBlockingIssues}
                      onClick={handleProceedToCheckout}
                      className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-orange-700 px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-orange-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-orange-600 dark:hover:bg-orange-500"
                    >
                      {hasBlockingIssues
                        ? 'Resolve cart updates to continue'
                        : isAuthenticated
                          ? 'Proceed to checkout'
                          : 'Sign in to checkout'}
                      {!hasBlockingIssues && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                    </button>
                  </div>
                </>
              )}
            </m.aside>
          </div>
        )}
      </AnimatePresence>

      <ConfirmDialog
        open={showClearConfirm}
        title="Clear your cart?"
        message="This will remove all items currently in your cart. You can always add them again."
        confirmLabel="Clear cart"
        cancelLabel="Keep items"
        destructive
        onConfirm={() => {
          clearCart();
          setShowClearConfirm(false);
        }}
        onCancel={() => setShowClearConfirm(false)}
      />
    </>
  );
}
