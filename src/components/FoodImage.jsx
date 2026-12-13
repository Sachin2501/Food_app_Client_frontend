import React, { useState, useEffect } from 'react';
import { UtensilsCrossed } from 'lucide-react';
import { resolveImageUrl } from '../api/endpoints';
import {
  transformCloudinaryUrl,
  buildCloudinarySrcSet,
  getImageVariantConfig,
} from '../utils/cloudinary';

export default function FoodImage({
  src,
  alt = 'Food item',
  className = '',
  fallbackTitle = '',
  variant = 'card',
  width,
  height,
  sizes,
  loading = 'lazy',
  fetchPriority,
  decoding = 'async',
}) {
  const variantCfg = getImageVariantConfig(variant);
  const rawResolved = resolveImageUrl(src);
  const resolvedUrl = transformCloudinaryUrl(rawResolved, variantCfg.width);
  const srcSet = buildCloudinarySrcSet(rawResolved, variant);
  const resolvedWidth = width ?? variantCfg.width;
  const resolvedHeight = height ?? variantCfg.height;
  const resolvedSizes = srcSet ? sizes || variantCfg.sizes : undefined;

  const [hasError, setHasError] = useState(!resolvedUrl);

  useEffect(() => {
    setHasError(!resolvedUrl);
  }, [resolvedUrl]);

  if (hasError || !resolvedUrl) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center gap-2 bg-stone-100 p-4 text-center text-stone-500 dark:bg-stone-800 dark:text-stone-400 ${className}`}
      >
        <UtensilsCrossed className="h-6 w-6 text-stone-400 dark:text-stone-500" aria-hidden="true" />
        {(fallbackTitle || alt) && (
          <span className="line-clamp-2 max-w-[14ch] text-xs font-bold">
            {fallbackTitle || alt}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={resolvedUrl}
      srcSet={srcSet}
      sizes={resolvedSizes}
      alt={alt}
      width={resolvedWidth}
      height={resolvedHeight}
      loading={loading}
      decoding={decoding}
      {...(fetchPriority ? { fetchpriority: fetchPriority } : {})}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={className}
    />
  );
}
