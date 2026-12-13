import React, { useRef } from 'react';
import { m } from 'framer-motion';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { itemData } from '../data';
import { useVendors } from '../../context/VendorContext';
import FoodImage from '../../components/FoodImage';

const ItemsDisplay = () => {
  const { selectedCategoryItem, setSelectedCategoryItem } = useVendors();
  const sliderRef = useRef(null);

  const handleToggleItem = (item) => {
    if (selectedCategoryItem?.id === item.id) {
      setSelectedCategoryItem(null);
    } else {
      setSelectedCategoryItem(item);
    }
  };

  const scrollSlider = (direction) => {
    const el = sliderRef.current;
    if (!el) return;
    el.scrollTo({
      left: direction === 'left' ? el.scrollLeft - 320 : el.scrollLeft + 320,
      behavior: 'smooth',
    });
  };

  return (
    <section aria-labelledby="cravings-heading" className="py-8">
      <div className="mb-4 flex items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <h2
            id="cravings-heading"
            className="font-[var(--font-display)] text-xl font-bold text-stone-900 sm:text-2xl dark:text-stone-100"
          >
            What&apos;s on your mind?
          </h2>
          {selectedCategoryItem && (
            <button
              type="button"
              onClick={() => setSelectedCategoryItem(null)}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-lg px-2 text-xs font-bold text-orange-700 transition-colors hover:text-orange-800 sm:text-sm dark:text-orange-400 dark:hover:text-orange-300"
            >
              Clear {selectedCategoryItem.name}
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="hidden items-center gap-2 sm:flex">
          <button
            type="button"
            onClick={() => scrollSlider('left')}
            aria-label="Scroll categories left"
            title="Scroll left"
            className="flex h-11 w-11 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-700 transition-colors hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => scrollSlider('right')}
            aria-label="Scroll categories right"
            title="Scroll right"
            className="flex h-11 w-11 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-700 transition-colors hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div ref={sliderRef} className="no-scrollbar flex gap-4 overflow-x-auto pb-2">
        {itemData.map((item) => {
          const isSelected = selectedCategoryItem?.id === item.id;
          return (
            <m.button
              key={item.id}
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => handleToggleItem(item)}
              aria-pressed={isSelected}
              className={`group flex w-24 shrink-0 flex-col items-center gap-2 rounded-xl border p-2 transition-colors sm:w-28 ${
                isSelected
                  ? 'border-orange-700 bg-orange-50 dark:border-orange-400 dark:bg-orange-950/40'
                  : 'border-transparent hover:bg-stone-100 dark:hover:bg-stone-900'
              }`}
            >
              <div className="h-20 w-20 overflow-hidden rounded-full border border-stone-200 bg-white sm:h-24 sm:w-24 dark:border-stone-700 dark:bg-stone-900">
                <FoodImage
                  src={item.item_img}
                  alt={item.name}
                  fallbackTitle={item.name}
                  width={288}
                  height={360}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                />
              </div>
              <span
                className={`text-sm transition-colors ${
                  isSelected
                    ? 'font-bold text-orange-700 dark:text-orange-400'
                    : 'font-normal text-stone-700 dark:text-stone-300'
                }`}
              >
                {item.name}
              </span>
            </m.button>
          );
        })}
      </div>
    </section>
  );
};

export default ItemsDisplay;