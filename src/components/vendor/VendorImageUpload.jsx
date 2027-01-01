import React, { useEffect, useId, useRef, useState } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import { ALLOWED_IMAGE_MIME_TYPES, validateImageFile } from '../../api/vendorApi';
import FoodImage from '../FoodImage';

export default function VendorImageUpload({
  label = 'Image',
  file,
  existingUrl = '',
  required = false,
  error = '',
  onChange,
  onError,
  disabled = false,
  fallbackTitle = 'Preview',
}) {
  const inputId = useId();
  const errorId = `${inputId}-error`;
  const inputRef = useRef(null);
  const [previewUrl, setPreviewUrl] = useState('');

  // Create & cleanly revoke object URL whenever selected file changes or component unmounts
  useEffect(() => {
    if (!file) {
      setPreviewUrl('');
      return undefined;
    }
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      return undefined;
    }
    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);

    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  const handleFileChange = (event) => {
    const selected = event.target.files?.[0] || null;
    if (!selected) return;

    const validationError = validateImageFile(selected, { required });
    if (validationError) {
      onError?.(validationError);
      if (inputRef.current) inputRef.current.value = '';
      return;
    }

    onError?.('');
    onChange?.(selected);
  };

  const handleClearFile = () => {
    onChange?.(null);
    onError?.('');
    if (inputRef.current) inputRef.current.value = '';
  };

  const displaySrc = previewUrl || existingUrl;

  return (
    <div>
      <label
        htmlFor={inputId}
        className="mb-1.5 block text-sm font-bold text-stone-800 dark:text-stone-200"
      >
        {label} {required && <span className="text-red-700 dark:text-red-400">*</span>}
      </label>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <div className="h-24 w-32 shrink-0 overflow-hidden rounded-lg border border-stone-200 bg-stone-100 dark:border-stone-700 dark:bg-stone-800">
          {displaySrc ? (
            previewUrl ? (
              <img
                src={previewUrl}
                alt={fallbackTitle}
                width={128}
                height={96}
                className="h-full w-full object-cover"
              />
            ) : (
              <FoodImage
                src={existingUrl}
                alt={fallbackTitle}
                fallbackTitle={fallbackTitle}
                width={128}
                height={96}
                className="h-full w-full object-cover"
              />
            )
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-stone-500 dark:text-stone-400">
              <ImagePlus className="h-5 w-5" aria-hidden="true" />
              <span className="text-xs font-bold">No image</span>
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={inputRef}
              id={inputId}
              type="file"
              accept={ALLOWED_IMAGE_MIME_TYPES.join(',')}
              onChange={handleFileChange}
              disabled={disabled}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? errorId : `${inputId}-hint`}
              className="block w-full max-w-xs cursor-pointer rounded-lg border border-stone-300 bg-stone-50 text-xs text-stone-700 file:mr-3 file:min-h-[44px] file:cursor-pointer file:border-0 file:bg-orange-700 file:px-4 file:text-xs file:font-bold file:text-white hover:file:bg-orange-800 disabled:cursor-not-allowed disabled:opacity-60 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-300 dark:file:bg-orange-600 dark:hover:file:bg-orange-500"
            />

            {file && (
              <button
                type="button"
                onClick={handleClearFile}
                disabled={disabled}
                aria-label="Remove selected image"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-xs font-bold text-stone-700 transition-colors hover:bg-stone-100 disabled:opacity-60 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200 dark:hover:bg-stone-700"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Clear
              </button>
            )}
          </div>

          <p id={`${inputId}-hint`} className="text-xs text-stone-600 dark:text-stone-400">
            JPG, PNG, or WEBP only. Max file size: 2 MB.
            {file ? ` Selected: ${file.name} (${(file.size / 1024).toFixed(0)} KB)` : ''}
          </p>

          {error && (
            <p id={errorId} role="alert" className="text-xs font-bold text-red-700 dark:text-red-400">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
