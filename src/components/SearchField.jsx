import React, { useRef } from 'react';
import { Search, X } from 'lucide-react';

export default function SearchField({
  value,
  onChange,
  onClear,
  placeholder,
  ariaLabel,
  inputClassName = '',
}) {
  const inputRef = useRef(null);

  const handleClear = () => {
    onClear();
    inputRef.current?.focus();
  };

  return (
    <div className="relative w-full min-w-0">
      <Search
        className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-stone-500 dark:text-stone-400"
        aria-hidden="true"
      />
      <input
        ref={inputRef}
        type="text"
        inputMode="search"
        role="searchbox"
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className={`min-h-[44px] w-full rounded-lg border border-stone-300 bg-stone-50 pl-10 pr-11 text-sm text-stone-900 placeholder:text-stone-500 caret-orange-700 transition-colors focus:border-orange-700 focus:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 dark:placeholder:text-stone-400 dark:caret-orange-400 dark:focus:border-orange-400 dark:focus:bg-stone-800 ${inputClassName}`}
      />
      {value && (
        <button
          type="button"
          onClick={handleClear}
          aria-label="Clear search"
          title="Clear search"
          className="absolute right-0.5 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-stone-500 transition-colors hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
