import React, { useEffect, useRef, useState } from 'react';
import { Loader2, ShieldAlert, Store } from 'lucide-react';
import {
  createMyRestaurant,
  updateMyRestaurant,
  validateImageFile,
} from '../../api/vendorApi';
import { extractErrorMessage } from '../../api/adapters';
import { useToast } from '../../context/ToastContext';
import VendorImageUpload from './VendorImageUpload';

const INPUT_BASE =
  'min-h-[44px] w-full rounded-lg border bg-stone-50 px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-500 caret-orange-700 transition-colors focus:bg-stone-100 dark:bg-stone-950 dark:text-stone-100 dark:placeholder:text-stone-400 dark:caret-orange-400 dark:focus:bg-stone-800';

/**
 * Restaurant setup & edit form strictly matching API Contract v1.3:
 * POST/PUT /api/vendor/restaurant -> firmName, area, region, offer, image (multipart file).
 * Never exposes ownerId, isApproved, approvalStatus, or internal fields.
 */
export default function VendorRestaurantForm({ restaurant, onSaved, onCancel }) {
  const toast = useToast();
  const isEditing = Boolean(restaurant);
  const submitLockRef = useRef(false);

  const [formData, setFormData] = useState({
    firmName: restaurant?.firmName || '',
    area: restaurant?.area || '',
    region: Array.isArray(restaurant?.region) ? restaurant.region.join(', ') : '',
    offer: restaurant?.offer || '',
  });
  const [imageFile, setImageFile] = useState(null);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setFormData({
      firmName: restaurant?.firmName || '',
      area: restaurant?.area || '',
      region: Array.isArray(restaurant?.region) ? restaurant.region.join(', ') : '',
      offer: restaurant?.offer || '',
    });
    setImageFile(null);
    setErrors({});
    setServerError('');
  }, [restaurant]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: '' }));
    }
    if (serverError) {
      setServerError('');
    }
  };

  const validate = () => {
    const nextErrors = {};
    const firmName = formData.firmName.trim();
    const area = formData.area.trim();
    const offer = formData.offer.trim();

    if (!firmName) {
      nextErrors.firmName = 'Please enter your restaurant name.';
    } else if (firmName.length < 2 || firmName.length > 120) {
      nextErrors.firmName = 'Restaurant name must be between 2 and 120 characters.';
    }

    if (!area) {
      nextErrors.area = 'Please enter your area or locality.';
    } else if (area.length < 2 || area.length > 120) {
      nextErrors.area = 'Area must be between 2 and 120 characters.';
    }

    if (offer.length > 120) {
      nextErrors.offer = 'Offer text must be 120 characters or fewer.';
    }

    const imageError = validateImageFile(imageFile, { required: !isEditing });
    if (imageError) {
      nextErrors.image = imageError;
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitLockRef.current || submitting) return;
    if (!validate()) return;

    submitLockRef.current = true;
    setSubmitting(true);
    setServerError('');

    try {
      const payload = {
        firmName: formData.firmName,
        area: formData.area,
        region: formData.region,
        offer: formData.offer,
        imageFile,
      };
      const result = isEditing
        ? await updateMyRestaurant(payload)
        : await createMyRestaurant(payload);

      toast.success(
        isEditing
          ? 'Restaurant details updated.'
          : 'Your restaurant has been submitted for admin approval.'
      );
      onSaved?.(result.restaurant, { isCreate: !isEditing });
    } catch (err) {
      const message = extractErrorMessage(
        err,
        isEditing
          ? 'Could not update restaurant details.'
          : 'Could not submit your restaurant.'
      );
      setServerError(message);
      toast.error(message);
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-labelledby="vendor-restaurant-form-heading"
      className="rounded-xl border border-stone-200 bg-white p-4 sm:p-6 dark:border-stone-800 dark:bg-stone-900"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-500/30 dark:bg-orange-500/15 dark:text-orange-400">
          <Store className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <h2
            id="vendor-restaurant-form-heading"
            className="font-[var(--font-display)] text-lg font-bold text-stone-900 sm:text-xl dark:text-stone-100"
          >
            {isEditing ? 'Update restaurant details' : 'Set up your restaurant'}
          </h2>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
            {isEditing
              ? 'Edit your restaurant name, area, cuisines/regions, offer, or cover image. Approval status is managed by admins.'
              : 'Submit your restaurant details and cover photo for admin approval.'}
          </p>
        </div>
      </div>

      {serverError && (
        <div
          role="alert"
          className="mt-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>{serverError}</p>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="vendor-firm-name"
            className="mb-1.5 block text-sm font-bold text-stone-800 dark:text-stone-200"
          >
            Restaurant name <span className="text-red-700 dark:text-red-400">*</span>
          </label>
          <input
            id="vendor-firm-name"
            type="text"
            name="firmName"
            value={formData.firmName}
            onChange={handleChange}
            maxLength={120}
            aria-invalid={Boolean(errors.firmName)}
            aria-describedby={errors.firmName ? 'vendor-firm-name-error' : undefined}
            placeholder="Spice Garden Kitchen"
            className={`${INPUT_BASE} ${
              errors.firmName
                ? 'border-red-600 focus:border-red-600 dark:border-red-500 dark:focus:border-red-400'
                : 'border-stone-300 focus:border-orange-700 dark:border-stone-700 dark:focus:border-orange-400'
            }`}
          />
          {errors.firmName && (
            <p id="vendor-firm-name-error" role="alert" className="mt-1.5 text-xs font-bold text-red-700 dark:text-red-400">
              {errors.firmName}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="vendor-area"
            className="mb-1.5 block text-sm font-bold text-stone-800 dark:text-stone-200"
          >
            Area / Locality <span className="text-red-700 dark:text-red-400">*</span>
          </label>
          <input
            id="vendor-area"
            type="text"
            name="area"
            value={formData.area}
            onChange={handleChange}
            maxLength={120}
            aria-invalid={Boolean(errors.area)}
            aria-describedby={errors.area ? 'vendor-area-error' : undefined}
            placeholder="Indiranagar, Bengaluru"
            className={`${INPUT_BASE} ${
              errors.area
                ? 'border-red-600 focus:border-red-600 dark:border-red-500 dark:focus:border-red-400'
                : 'border-stone-300 focus:border-orange-700 dark:border-stone-700 dark:focus:border-orange-400'
            }`}
          />
          {errors.area && (
            <p id="vendor-area-error" role="alert" className="mt-1.5 text-xs font-bold text-red-700 dark:text-red-400">
              {errors.area}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="vendor-region"
            className="mb-1.5 block text-sm font-bold text-stone-800 dark:text-stone-200"
          >
            Region / Cuisine tags
          </label>
          <input
            id="vendor-region"
            type="text"
            name="region"
            value={formData.region}
            onChange={handleChange}
            placeholder="South-Indian, North-Indian"
            className={`${INPUT_BASE} border-stone-300 focus:border-orange-700 dark:border-stone-700 dark:focus:border-orange-400`}
          />
          <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
            Optional, comma-separated.
          </p>
        </div>

        <div>
          <label
            htmlFor="vendor-offer"
            className="mb-1.5 block text-sm font-bold text-stone-800 dark:text-stone-200"
          >
            Offer label
          </label>
          <input
            id="vendor-offer"
            type="text"
            name="offer"
            value={formData.offer}
            onChange={handleChange}
            maxLength={120}
            aria-invalid={Boolean(errors.offer)}
            aria-describedby={errors.offer ? 'vendor-offer-error' : undefined}
            placeholder="20% OFF above ₹299"
            className={`${INPUT_BASE} ${
              errors.offer
                ? 'border-red-600 focus:border-red-600 dark:border-red-500 dark:focus:border-red-400'
                : 'border-stone-300 focus:border-orange-700 dark:border-stone-700 dark:focus:border-orange-400'
            }`}
          />
          {errors.offer && (
            <p id="vendor-offer-error" role="alert" className="mt-1.5 text-xs font-bold text-red-700 dark:text-red-400">
              {errors.offer}
            </p>
          )}
        </div>

        <div className="sm:col-span-2">
          <VendorImageUpload
            label="Restaurant image"
            file={imageFile}
            existingUrl={restaurant?.image || ''}
            required={!isEditing}
            error={errors.image}
            disabled={submitting}
            fallbackTitle={formData.firmName || 'Restaurant cover'}
            onChange={(file) => {
              setImageFile(file);
              if (errors.image) setErrors((prev) => ({ ...prev, image: '' }));
            }}
            onError={(msg) => setErrors((prev) => ({ ...prev, image: msg }))}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2 sm:col-span-2">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-orange-700 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-orange-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-orange-600 dark:hover:bg-orange-500"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {isEditing
              ? submitting
                ? 'Saving changes...'
                : 'Save changes'
              : submitting
                ? 'Submitting...'
                : 'Submit for approval'}
          </button>

          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              disabled={submitting}
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-stone-300 bg-white px-4 py-2.5 text-sm font-bold text-stone-800 transition-colors hover:bg-stone-100 disabled:opacity-60 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100 dark:hover:bg-stone-700"
            >
              Cancel
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
