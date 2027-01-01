import React from 'react';
import { Link } from 'react-router-dom';
import { m } from 'framer-motion';
import { ArrowDown, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useVendors } from '../context/VendorContext';
import { itemData } from '../suby/data';
import { getMealTimeContext } from '../utils/mealSuggestions';
import { FEES_CONFIG, formatCurrency } from '../config/fees';
import { scrollToRestaurants } from '../utils/scrollToRestaurants';
import FoodImage from './FoodImage';

export default function HeroSection() {
  const { user, isAuthenticated } = useAuth();
  const { selectedCategoryItem, setSelectedCategoryItem } = useVendors();
  const mealCtx = getMealTimeContext();

  const firstName = user?.username ? user.username.trim().split(/\s+/)[0] : '';
  const headline =
    isAuthenticated && firstName
      ? `${mealCtx.greeting}, ${firstName}. Fresh meals from local kitchens.`
      : 'Fresh tiffins & meals from local kitchens';

  const handleQuickPick = (pickName) => {
    const match = itemData.find((i) => i.name.toLowerCase() === pickName.toLowerCase());
    if (match) {
      setSelectedCategoryItem(selectedCategoryItem?.id === match.id ? null : match);
      scrollToRestaurants();
    }
  };

  const handleBrowseClick = (e) => {
    e.preventDefault();
    if (window.location.hash !== '#restaurants') {
      window.history.replaceState(null, '', '/#restaurants');
    }
    scrollToRestaurants();
  };

  return (
    <section
      aria-label="Welcome hero"
      className="grid grid-cols-1 items-stretch gap-6 py-8 lg:grid-cols-12"
    >
      {/* Left Copy Column */}
      <m.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        className="flex flex-col justify-between rounded-xl border border-stone-200 bg-white p-4 sm:p-6 lg:col-span-6 lg:p-8 dark:border-stone-700 dark:bg-stone-900"
      >
        <div>
          <p className="text-xs font-bold tracking-wide text-orange-700 dark:text-orange-400">
            {mealCtx.kicker}
          </p>

          <h1
            className="mt-3 max-w-xl font-[var(--font-display)] text-3xl font-bold leading-[1.15] tracking-tight text-stone-900 sm:text-4xl lg:text-[2.6rem] dark:text-stone-100"
            style={{ textWrap: 'balance' }}
          >
            {headline}
          </h1>

          <p className="mt-4 max-w-lg text-sm leading-relaxed text-stone-600 sm:text-base dark:text-stone-400">
            {mealCtx.suggestion}
          </p>

          {/* Contextual Time-Based Meal Suggestions */}
          <div className="mt-6">
            <p className="text-xs font-bold text-stone-600 dark:text-stone-400">
              Popular right now
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {mealCtx.quickPicks.map((pick) => {
                const isActive = selectedCategoryItem?.name?.toLowerCase() === pick.toLowerCase();
                return (
                  <m.button
                    key={pick}
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={() => handleQuickPick(pick)}
                    aria-pressed={isActive}
                    className={`min-h-[44px] whitespace-nowrap rounded-lg border px-3.5 py-2 text-xs font-bold active:scale-95 sm:text-sm motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none ${
                      isActive
                        ? 'border-orange-700 bg-orange-700 text-white hover:bg-orange-800 dark:border-orange-600 dark:bg-orange-600 dark:hover:border-orange-500 dark:hover:bg-orange-500'
                        : 'border-stone-200 bg-stone-50 text-stone-800 hover:border-orange-700 hover:bg-stone-100 active:bg-stone-200/80 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200 dark:hover:border-orange-400 dark:hover:bg-stone-700 dark:hover:text-stone-100 dark:active:bg-stone-700'
                    }`}
                  >
                    {pick}
                  </m.button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Primary & Secondary Actions */}
        <div className="mt-8 flex flex-wrap items-center gap-4 border-t border-stone-200 pt-6 dark:border-stone-800">
          <a
            href="#restaurants"
            onClick={handleBrowseClick}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-orange-700 px-5 py-3 text-sm font-bold text-white active:scale-95 hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
          >
            Browse restaurants
            <ArrowDown className="h-4 w-4" aria-hidden="true" />
          </a>

          {isAuthenticated ? (
            <Link
              to="/orders"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2 text-sm font-bold text-stone-700 active:scale-95 hover:text-orange-700 dark:text-stone-300 dark:hover:text-orange-400 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
            >
              Track your orders
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          ) : (
            <Link
              to="/register"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2 text-sm font-bold text-stone-700 active:scale-95 hover:text-orange-700 dark:text-stone-300 dark:hover:text-orange-400 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
            >
              Create free account
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          )}
        </div>
      </m.div>

      {/* Right Editorial Food Photography Column */}
      <m.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        className="relative min-h-[240px] overflow-hidden rounded-xl border border-stone-200 bg-stone-200 sm:min-h-[340px] lg:col-span-6 dark:border-stone-700 dark:bg-stone-900"
      >
        <FoodImage
          src="/assets/hero_indian_feast.webp"
          alt="Fresh Indian meal spread featuring golden masala dosa, stuffed paratha, steamed idlis, chutneys, and orange juice"
          fallbackTitle="Fresh Local Kitchens"
          variant="detail"
          width={960}
          height={536}
          loading="eager"
          fetchPriority="high"
          decoding="sync"
          className="h-full w-full object-cover"
        />
        <div className="absolute inset-x-0 bottom-0 bg-stone-950/75 px-4 py-4 text-white sm:px-6">
          <p className="text-sm font-bold sm:text-base">
            Delivered hot in 25–35 mins
          </p>
          <p className="mt-1 text-xs text-stone-200 tabular-nums">
            Free delivery above {formatCurrency(FEES_CONFIG.FREE_DELIVERY_THRESHOLD)} ·{' '}
            {import.meta.env.VITE_RAZORPAY_KEY_ID
              ? 'Pay via Razorpay or Cash on Delivery'
              : 'Cash on Delivery available'}
          </p>
        </div>
      </m.div>
    </section>
  );
}
