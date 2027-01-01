import React from 'react';
import { Loader2, Pencil, Trash2 } from 'lucide-react';
import FoodImage from '../FoodImage';
import { formatCurrency } from '../../config/fees';

export default function VendorItemCard({
  item,
  onEdit,
  onDelete,
  onToggleAvailability,
  toggling = false,
  disabled = false,
}) {
  return (
    <article
      className={`flex flex-col gap-4 rounded-xl border border-stone-200 bg-white p-4 transition-shadow hover:shadow-sm sm:flex-row dark:border-stone-800 dark:bg-stone-900 ${
        item.isAvailable ? '' : 'opacity-85'
      }`}
    >
      <div className="aspect-[4/3] w-full shrink-0 overflow-hidden rounded-lg border border-stone-200 bg-stone-100 sm:aspect-square sm:h-24 sm:w-24 dark:border-stone-700 dark:bg-stone-800">
        <FoodImage
          src={item.image}
          alt={item.productName}
          fallbackTitle={item.productName}
          variant="card"
          width={96}
          height={96}
          className={`h-full w-full object-cover ${item.isAvailable ? '' : 'grayscale'}`}
        />
      </div>

      <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
        <div>
          <div className="flex items-start justify-between gap-2">
            <h3 className="truncate text-base font-bold text-stone-900 dark:text-stone-100">
              {item.productName}
            </h3>
            <span className="shrink-0 text-sm font-bold tabular-nums text-orange-700 dark:text-orange-400">
              {formatCurrency(item.price)}
            </span>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
            {item.category && (
              <span className="font-bold text-stone-600 dark:text-stone-400">
                {item.category}
              </span>
            )}
            <span
              className={`rounded-md border px-2 py-0.5 font-bold ${
                item.isAvailable
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'border-stone-300 bg-stone-100 text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300'
              }`}
            >
              {item.isAvailable ? 'Available' : 'Unavailable'}
            </span>
          </div>

          {item.description && (
            <p className="mt-1.5 line-clamp-2 text-sm text-stone-600 dark:text-stone-400">
              {item.description}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={disabled || toggling}
            onClick={() => onToggleAvailability?.(item)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-3 text-xs font-bold text-stone-800 active:scale-95 hover:border-orange-700 hover:text-orange-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100 dark:hover:border-orange-400 dark:hover:text-orange-400 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
          >
            {toggling && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            {item.isAvailable ? 'Mark unavailable' : 'Mark available'}
          </button>

          <button
            type="button"
            disabled={disabled || toggling}
            onClick={() => onEdit?.(item)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-xs font-bold text-stone-800 active:scale-95 hover:border-orange-700 hover:text-orange-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100 dark:hover:border-orange-400 dark:hover:text-orange-400 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            Edit
          </button>

          <button
            type="button"
            disabled={disabled || toggling}
            onClick={() => onDelete?.(item)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 text-xs font-bold text-red-700 active:scale-95 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-900/60 dark:bg-stone-800 dark:text-red-400 dark:hover:bg-red-950/40 motion-safe:transition-all motion-reduce:transform-none motion-reduce:transition-none"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Delete
          </button>
        </div>
      </div>
    </article>
  );
}
