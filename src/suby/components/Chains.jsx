import React, { useRef } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { useVendors } from '../../context/VendorContext';
import FoodImage from '../../components/FoodImage';

const Chains = () => {
  const { vendors, loading, error, isColdStarting, refetch } = useVendors();
  const galleryRef = useRef(null);

  const handleScroll = (direction) => {
    const gallery = galleryRef.current;
    if (!gallery) return;
    const scrollAmount = 380;
    const nextLeft =
      direction === 'left'
        ? gallery.scrollLeft - scrollAmount
        : gallery.scrollLeft + scrollAmount;

    gallery.scrollTo({
      left: nextLeft,
      behavior: 'smooth',
    });
  };

  return (
    <section aria-labelledby="chains-heading" className="py-8">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2
          id="chains-heading"
          className="font-[var(--font-display)] text-xl font-bold text-stone-900 sm:text-2xl dark:text-stone-100"
        >
          Top restaurants near you
        </h2>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => handleScroll('left')}
            aria-label="Scroll restaurants left"
            className="flex h-11 w-11 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-700 transition-colors hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => handleScroll('right')}
            aria-label="Scroll restaurants right"
            className="flex h-11 w-11 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-700 transition-colors hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {loading ? (
        <div>
          {isColdStarting && (
            <p className="mb-3 text-sm text-stone-600 dark:text-stone-400">
              Connecting to the kitchen server — loading nearby restaurants.
            </p>
          )}
          <div className="no-scrollbar flex gap-6 overflow-x-auto pb-2">
            {[1, 2, 3, 4].map((skeletonId) => (
              <div
                key={skeletonId}
                className="w-72 shrink-0 animate-pulse overflow-hidden rounded-xl border border-stone-200 bg-white dark:border-stone-700 dark:bg-stone-900"
              >
                <div className="h-44 w-full bg-stone-200 dark:bg-stone-800" />
                <div className="space-y-2 p-4">
                  <div className="h-4 w-2/3 rounded-lg bg-stone-200 dark:bg-stone-800" />
                  <div className="h-3 w-1/2 rounded-lg bg-stone-200 dark:bg-stone-800" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : error ? (
        <div className="flex flex-col items-center justify-between gap-4 rounded-xl border border-stone-200 bg-white p-6 text-center sm:flex-row sm:text-left dark:border-stone-700 dark:bg-stone-900">
          <div>
            <p className="font-bold text-stone-900 dark:text-stone-100">
              Couldn&apos;t load featured kitchens
            </p>
            <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">{error}</p>
          </div>
          <button
            type="button"
            onClick={refetch}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg bg-orange-700 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Try again
          </button>
        </div>
      ) : vendors.length === 0 ? (
        <div className="rounded-xl border border-stone-200 bg-white p-8 text-center text-sm text-stone-600 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-400">
          No featured restaurants available yet. Check back shortly.
        </div>
      ) : (
        <div
          ref={galleryRef}
          className="no-scrollbar flex gap-4 overflow-x-auto pb-2 sm:gap-6"
        >
          {vendors.slice(0, 10).map((item) => (
            <Link
              key={item._id}
              to={`/products/${encodeURIComponent(item._id)}/${encodeURIComponent(item.firmName)}`}
              className="group w-64 shrink-0 overflow-hidden rounded-xl border border-stone-200 bg-white transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm sm:w-72 dark:border-stone-700 dark:bg-stone-900"
            >
              <div className="relative h-44 w-full overflow-hidden bg-stone-100 dark:bg-stone-800">
                <FoodImage
                  src={item.image}
                  alt={item.firmName}
                  fallbackTitle={item.firmName}
                  variant="card"
                  width={400}
                  height={300}
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
                {item.offer && (
                  <div className="absolute inset-x-0 bottom-0 bg-stone-950/75 px-3.5 py-2">
                    <span className="text-sm font-bold tracking-tight text-white">
                      {item.offer}
                    </span>
                  </div>
                )}
              </div>
              <div className="p-4">
                <h3 className="truncate text-base font-bold text-stone-900 dark:text-stone-100">
                  {item.firmName}
                </h3>
                <p className="mt-1 truncate text-xs text-stone-600 dark:text-stone-400">
                  {[item.region.join(', '), item.area].filter(Boolean).join(' · ') || 'Local kitchen'}
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
};

export default Chains;
