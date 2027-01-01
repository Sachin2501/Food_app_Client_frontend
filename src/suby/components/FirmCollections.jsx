import React from 'react';
import { Link } from 'react-router-dom';
import { m, useReducedMotion } from 'framer-motion';
import { RefreshCw, SearchX } from 'lucide-react';
import { useVendors } from '../../context/VendorContext';
import FoodImage from '../../components/FoodImage';

const REGIONS = [
  { label: 'All', value: 'All' },
  { label: 'South Indian', value: 'South-Indian' },
  { label: 'North Indian', value: 'North-Indian' },
  { label: 'Chinese', value: 'Chinese' },
  { label: 'Bakery', value: 'Bakery' },
];

const FirmCollections = () => {
  const prefersReducedMotion = useReducedMotion();
  const {
    filteredVendors,
    vendors,
    loading,
    error,
    selectedRegion,
    setSelectedRegion,
    selectedCategoryItem,
    searchQuery,
    clearFilters,
    refetch,
  } = useVendors();

  const hasActiveFilters =
    selectedRegion !== 'All' || Boolean(selectedCategoryItem) || searchQuery.trim().length > 0;

  return (
    <section
      id="restaurants"
      tabIndex={-1}
      aria-labelledby="restaurants-heading"
      className="scroll-mt-36 py-8 outline-none xl:scroll-mt-20"
    >
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h2
            id="restaurants-heading"
            tabIndex={-1}
            className="font-[var(--font-display)] text-xl font-bold text-stone-900 outline-none sm:text-2xl dark:text-stone-100"
          >
            Restaurants with online delivery
          </h2>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
            {loading
              ? 'Loading local kitchens...'
              : `${filteredVendors.length} ${filteredVendors.length === 1 ? 'restaurant' : 'restaurants'} ready to serve`}
          </p>
        </div>

        {/* Region Filter Controls */}
        <div
          role="group"
          aria-label="Filter by cuisine region"
          className="no-scrollbar flex max-w-full items-center gap-2 overflow-x-auto py-0.5"
        >
          {REGIONS.map((region) => {
            const isActive = selectedRegion.toLowerCase() === region.value.toLowerCase();
            return (
              <button
                key={region.value}
                type="button"
                onClick={() => setSelectedRegion(region.value)}
                aria-pressed={isActive}
                className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-lg border px-3.5 py-2 text-xs font-bold active:scale-95 sm:text-sm motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none ${
                  isActive
                    ? 'border-orange-700 bg-orange-700 text-white dark:border-orange-600 dark:bg-orange-600'
                    : 'border-stone-200 bg-white text-stone-700 hover:border-orange-700 hover:text-stone-900 active:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300 dark:hover:border-orange-400 dark:hover:text-stone-100 dark:active:bg-stone-800'
                }`}
              >
                {region.label}
              </button>
            );
          })}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((id) => (
            <div
              key={id}
              className="animate-pulse overflow-hidden rounded-xl border border-stone-200 bg-white dark:border-stone-700 dark:bg-stone-900"
            >
              <div className="aspect-[4/3] w-full bg-stone-200 dark:bg-stone-800" />
              <div className="space-y-2.5 p-5">
                <div className="h-4 w-3/4 rounded-lg bg-stone-200 dark:bg-stone-800" />
                <div className="h-3 w-1/2 rounded-lg bg-stone-200 dark:bg-stone-800" />
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-stone-200 bg-white px-6 py-12 text-center dark:border-stone-700 dark:bg-stone-900">
          <p className="text-base font-bold text-stone-900 dark:text-stone-100">
            We couldn&apos;t connect to the kitchen right now.
          </p>
          <p className="mt-1.5 max-w-md text-sm text-stone-600 dark:text-stone-400">{error}</p>
          <button
            type="button"
            onClick={refetch}
            className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-orange-700 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Retry loading restaurants
          </button>
        </div>
      ) : filteredVendors.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-stone-200 bg-white px-6 py-12 text-center dark:border-stone-700 dark:bg-stone-900">
          <SearchX className="h-10 w-10 text-stone-500 dark:text-stone-400" aria-hidden="true" />
          <p className="mt-3 text-base font-bold text-stone-900 dark:text-stone-100">
            {vendors.length === 0
              ? 'No restaurants found yet'
              : 'No matching restaurants found'}
          </p>
          <p className="mt-1 max-w-md text-sm text-stone-600 dark:text-stone-400">
            {hasActiveFilters
              ? 'Try clearing your search or switching cuisine filters to see more options.'
              : 'No restaurants are listed right now. Please check back shortly.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="mt-4 inline-flex min-h-[44px] items-center rounded-lg bg-orange-700 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500"
            >
              Reset filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filteredVendors.map((item) => (
            <m.div
              key={item._id}
              whileHover={prefersReducedMotion ? undefined : { y: -2 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.975 }}
              transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
            >
              <Link
                to={`/products/${encodeURIComponent(item._id)}/${encodeURIComponent(item.firmName)}`}
                className="group flex h-full flex-col overflow-hidden rounded-xl border border-stone-200 bg-white active:bg-stone-50 hover:border-orange-300 hover:shadow-sm dark:border-stone-700 dark:bg-stone-900 dark:hover:border-orange-700/70 dark:active:bg-stone-800/80 motion-safe:transition-[background-color,border-color,box-shadow] motion-safe:duration-200 motion-reduce:transition-none"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-stone-100 dark:bg-stone-800">
                  <FoodImage
                    src={item.image}
                    alt={item.firmName}
                    fallbackTitle={item.firmName}
                    variant="card"
                    width={400}
                    height={300}
                    className="h-full w-full object-cover group-hover:scale-105 motion-safe:transition-transform motion-safe:duration-300 motion-reduce:transform-none motion-reduce:transition-none"
                  />
                  {item.offer && (
                    <div className="absolute inset-x-0 bottom-0 bg-stone-950/75 px-4 py-2.5">
                      <span className="text-sm font-bold tracking-tight text-white">
                        {item.offer}
                      </span>
                    </div>
                  )}
                </div>
                <div className="flex flex-1 flex-col justify-between p-4 sm:p-6">
                  <div>
                    <h3 className="truncate text-base font-bold text-stone-900 dark:text-stone-100">
                      {item.firmName}
                    </h3>
                    <p className="mt-1 truncate text-xs text-stone-600 dark:text-stone-400">
                      {item.region.length > 0 ? item.region.join(' · ') : 'Multi-cuisine'}
                    </p>
                  </div>
                  <div className="mt-3.5 flex items-center justify-between border-t border-stone-200 pt-3 text-xs text-stone-600 dark:border-stone-800 dark:text-stone-400">
                    <span className="truncate">{item.area || 'Nearby'}</span>
                    <span className="shrink-0 font-bold tabular-nums text-stone-800 dark:text-stone-200">
                      {item.deliveryTime}
                    </span>
                  </div>
                </div>
              </Link>
            </m.div>
          ))}
        </div>
      )}
    </section>
  );
};

export default FirmCollections;
