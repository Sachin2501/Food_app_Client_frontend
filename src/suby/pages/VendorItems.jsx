import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  ShieldAlert,
  UtensilsCrossed,
  X,
  XCircle,
} from 'lucide-react';
import { useVendorOwner } from '../../components/vendor/VendorOwnerContext';
import VendorRestaurantForm from '../../components/vendor/VendorRestaurantForm';
import VendorImageUpload from '../../components/vendor/VendorImageUpload';
import VendorItemCard from '../../components/vendor/VendorItemCard';
import ConfirmDialog from '../../components/ConfirmDialog';
import SearchField from '../../components/SearchField';
import {
  createVendorItem,
  deleteVendorItem,
  getMyItems,
  PRODUCT_CATEGORIES,
  updateVendorItem,
  validateImageFile,
} from '../../api/vendorApi';
import { extractErrorMessage } from '../../api/adapters';
import { socketClient } from '../../realtime/socketClient';
import { poller } from '../../realtime/poller';
import { useToast } from '../../context/ToastContext';

const INPUT_BASE =
  'min-h-[44px] w-full rounded-lg border bg-stone-50 px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-500 caret-orange-700 transition-colors focus:bg-stone-100 dark:bg-stone-950 dark:text-stone-100 dark:placeholder:text-stone-400 dark:caret-orange-400 dark:focus:bg-stone-800';

const EMPTY_FORM = {
  productName: '',
  price: '',
  category: PRODUCT_CATEGORIES[0],
  description: '',
  isAvailable: true,
};

const PAGE_LIMIT = 50;

export default function VendorItems() {
  const toast = useToast();
  const {
    restaurant,
    setRestaurant,
    loading: restLoading,
    error: restError,
    refreshRestaurant,
  } = useVendorOwner();
  const submitLockRef = useRef(false);

  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: PAGE_LIMIT, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');

  const [formData, setFormData] = useState(EMPTY_FORM);
  const [imageFile, setImageFile] = useState(null);
  const [existingImageUrl, setExistingImageUrl] = useState('');
  const [formErrors, setFormErrors] = useState({});
  const [formServerError, setFormServerError] = useState('');
  const [editingId, setEditingId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [togglingId, setTogglingId] = useState('');
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadItems = useCallback(
    async ({ targetPage = page, force = false, silent = false } = {}) => {
      if (!restaurant) return;
      if (!silent) setLoading(true);
      setError('');
      try {
        const result = await getMyItems({
          page: targetPage,
          limit: PAGE_LIMIT,
          force,
          skipColdStartNotice: silent,
          onUpdate: (fresh) => {
            setItems(fresh.items);
            setPagination(fresh.pagination);
          },
        });
        setItems(result.items);
        setPagination(result.pagination);
      } catch (err) {
        if (err?.code === 'ERR_CANCELED') return;
        if (!silent) {
          setError(extractErrorMessage(err, 'Could not load your food items.'));
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [restaurant, page]
  );

  useEffect(() => {
    if (restaurant) {
      loadItems({ targetPage: page });
    } else {
      setItems([]);
    }
  }, [restaurant, page, loadItems]);

  const refreshTimerRef = useRef(null);

  useEffect(() => {
    if (!restaurant) return undefined;
    const refreshSilent = () => loadItems({ targetPage: page, force: true, silent: true });
    const scheduleRefresh = () => {
      if (refreshTimerRef.current) return;
      refreshTimerRef.current = setTimeout(() => {
        refreshTimerRef.current = null;
        refreshSilent();
      }, 250);
    };

    const unsubCatalog = socketClient.subscribe('catalog:changed', (payload) => {
      if (payload?.entity !== 'product') return;
      if (payload.vendorId && String(payload.vendorId) !== String(restaurant._id)) return;
      scheduleRefresh();
    });
    const unsubReconnect = socketClient.subscribe('reconnected', refreshSilent);
    const unregisterPoller = poller.register(`vendor-items:${restaurant._id}`, refreshSilent);

    return () => {
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
      unsubCatalog();
      unsubReconnect();
      unregisterPoller();
    };
  }, [restaurant, page, loadItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'All' && item.category !== categoryFilter) {
        return false;
      }
      if (q) {
        const haystack = `${item.productName} ${item.description} ${item.category}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [items, searchQuery, categoryFilter]);

  const resetForm = () => {
    setFormData(EMPTY_FORM);
    setImageFile(null);
    setExistingImageUrl('');
    setFormErrors({});
    setFormServerError('');
    setEditingId('');
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
    if (formErrors[name]) setFormErrors((prev) => ({ ...prev, [name]: '' }));
    if (formServerError) setFormServerError('');
  };

  const validate = () => {
    const nextErrors = {};
    const name = formData.productName.trim();
    if (!name) {
      nextErrors.productName = 'Please enter a food item name.';
    } else if (name.length < 2 || name.length > 140) {
      nextErrors.productName = 'Item name must be between 2 and 140 characters.';
    }

    const priceStr = String(formData.price).trim();
    const priceNum = Number(priceStr);
    if (!priceStr) {
      nextErrors.price = 'Please enter a price.';
    } else if (!Number.isFinite(priceNum) || priceNum < 0) {
      nextErrors.price = 'Price must be 0 or greater.';
    }

    if (!PRODUCT_CATEGORIES.includes(formData.category)) {
      nextErrors.category = 'Please choose a valid category.';
    }

    if (formData.description.length > 500) {
      nextErrors.description = 'Description must be 500 characters or fewer.';
    }

    const imageError = validateImageFile(imageFile, { required: !editingId });
    if (imageError) {
      nextErrors.image = imageError;
    }

    setFormErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitLockRef.current || submitting) return;
    if (!validate()) return;

    submitLockRef.current = true;
    setSubmitting(true);
    setFormServerError('');
    try {
      const payload = {
        productName: formData.productName,
        price: formData.price,
        category: formData.category,
        description: formData.description,
        isAvailable: formData.isAvailable,
        imageFile,
      };

      if (editingId) {
        const updated = await updateVendorItem(editingId, payload);
        if (updated) {
          setItems((prev) => prev.map((it) => (it._id === editingId ? updated : it)));
        } else {
          await loadItems({ targetPage: page, force: true });
        }
        toast.success('Food item updated.');
      } else {
        await createVendorItem(payload);
        await loadItems({ targetPage: 1, force: true });
        setPage(1);
        toast.success('Food item added.');
      }
      resetForm();
    } catch (err) {
      const message = extractErrorMessage(
        err,
        editingId ? 'Could not update food item.' : 'Could not add food item.'
      );
      setFormServerError(message);
      toast.error(message);
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const startEdit = (item) => {
    setEditingId(item._id);
    setFormData({
      productName: item.productName || '',
      price: String(item.price ?? ''),
      category: PRODUCT_CATEGORIES.includes(item.category)
        ? item.category
        : PRODUCT_CATEGORIES[0],
      description: item.description || '',
      isAvailable: item.isAvailable !== false,
    });
    setImageFile(null);
    setExistingImageUrl(item.image || '');
    setFormErrors({});
    setFormServerError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleAvailability = async (item) => {
    if (togglingId) return;
    setTogglingId(item._id);
    try {
      const updated = await updateVendorItem(item._id, {
        isAvailable: !item.isAvailable,
      });
      if (updated) {
        setItems((prev) => prev.map((it) => (it._id === item._id ? updated : it)));
      } else {
        await loadItems({ targetPage: page, force: true });
      }
      toast.success(
        `${item.productName} marked ${!item.isAvailable ? 'available' : 'unavailable'}.`
      );
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not update availability.'));
    } finally {
      setTogglingId('');
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete || deleting) return;
    setDeleting(true);
    try {
      await deleteVendorItem(pendingDelete._id);
      setItems((prev) => prev.filter((item) => item._id !== pendingDelete._id));
      setPagination((prev) => ({ ...prev, total: Math.max(0, prev.total - 1) }));
      if (editingId === pendingDelete._id) resetForm();
      toast.success('Food item deleted.');
      setPendingDelete(null);
    } catch (err) {
      const status = err?.response?.status;
      const fallback =
        status === 409
          ? 'This item is part of an active order and cannot be deleted right now.'
          : 'Could not delete food item.';
      toast.error(extractErrorMessage(err, fallback));
    } finally {
      setDeleting(false);
    }
  };

  if (restLoading && !restaurant) {
    return (
      <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 rounded-xl border border-stone-200 bg-white p-8 dark:border-stone-800 dark:bg-stone-900">
        <Loader2 className="h-7 w-7 animate-spin text-orange-700 dark:text-orange-400" aria-hidden="true" />
        <p className="text-sm text-stone-600 dark:text-stone-400">Loading menu...</p>
      </div>
    );
  }

  if (restError && !restaurant) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-red-200 bg-red-50 p-6 text-red-900 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200"
      >
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="text-sm font-bold">{restError}</p>
            <button
              type="button"
              onClick={() => refreshRestaurant()}
              className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-orange-700 px-4 text-sm font-bold text-white transition-colors hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Try again
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!restaurant) {
    return (
      <VendorRestaurantForm
        restaurant={null}
        onSaved={(saved) => {
          setRestaurant(saved);
          refreshRestaurant({ silent: true });
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-[var(--font-display)] text-2xl font-bold text-stone-900 dark:text-stone-100">
            Food Items
          </h1>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
            Add, edit, toggle availability, and upload JPG/PNG/WEBP photos for your restaurant menu.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadItems({ targetPage: page, force: true })}
          disabled={loading}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-stone-200 bg-white px-4 text-sm font-bold text-stone-800 transition-colors hover:bg-stone-100 disabled:opacity-60 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 dark:hover:bg-stone-800"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {/* Approval visibility notice */}
      {restaurant.approvalStatus === 'pending' && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-bold text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <Clock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          Your restaurant is pending approval. Menu items will not be publicly visible to customers until an admin approves your restaurant.
        </div>
      )}

      {restaurant.approvalStatus === 'rejected' && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
        >
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          Your restaurant is currently rejected and hidden from customers.
        </div>
      )}

      {/* Add / Edit form */}
      <section
        aria-labelledby="vendor-item-form-heading"
        className="rounded-xl border border-stone-200 bg-white p-4 sm:p-6 dark:border-stone-800 dark:bg-stone-900"
      >
        <div className="flex items-center justify-between gap-4">
          <h2
            id="vendor-item-form-heading"
            className="font-[var(--font-display)] text-lg font-bold text-stone-900 dark:text-stone-100"
          >
            {editingId ? 'Edit food item' : 'Add food item'}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-stone-200 px-3 text-sm font-bold text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              Cancel edit
            </button>
          )}
        </div>

        {formServerError && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200"
          >
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>{formServerError}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="item-product-name" className="mb-1.5 block text-sm font-bold text-stone-800 dark:text-stone-200">
              Item name <span className="text-red-700 dark:text-red-400">*</span>
            </label>
            <input
              id="item-product-name"
              type="text"
              name="productName"
              maxLength={140}
              value={formData.productName}
              onChange={handleChange}
              placeholder="Paneer Butter Masala"
              aria-invalid={Boolean(formErrors.productName)}
              aria-describedby={formErrors.productName ? 'item-product-name-error' : undefined}
              className={`${INPUT_BASE} ${
                formErrors.productName
                  ? 'border-red-600 dark:border-red-500'
                  : 'border-stone-300 focus:border-orange-700 dark:border-stone-700 dark:focus:border-orange-400'
              }`}
            />
            {formErrors.productName && (
              <p id="item-product-name-error" role="alert" className="mt-1 text-xs font-bold text-red-700 dark:text-red-400">{formErrors.productName}</p>
            )}
          </div>

          <div>
            <label htmlFor="item-price" className="mb-1.5 block text-sm font-bold text-stone-800 dark:text-stone-200">
              Price (₹) <span className="text-red-700 dark:text-red-400">*</span>
            </label>
            <input
              id="item-price"
              type="number"
              min="0"
              step="any"
              name="price"
              value={formData.price}
              onChange={handleChange}
              placeholder="240"
              aria-invalid={Boolean(formErrors.price)}
              aria-describedby={formErrors.price ? 'item-price-error' : undefined}
              className={`${INPUT_BASE} tabular-nums ${
                formErrors.price
                  ? 'border-red-600 dark:border-red-500'
                  : 'border-stone-300 focus:border-orange-700 dark:border-stone-700 dark:focus:border-orange-400'
              }`}
            />
            {formErrors.price && (
              <p id="item-price-error" role="alert" className="mt-1 text-xs font-bold text-red-700 dark:text-red-400">{formErrors.price}</p>
            )}
          </div>

          <div>
            <label htmlFor="item-category" className="mb-1.5 block text-sm font-bold text-stone-800 dark:text-stone-200">
              Category <span className="text-red-700 dark:text-red-400">*</span>
            </label>
            <select
              id="item-category"
              name="category"
              value={formData.category}
              onChange={handleChange}
              aria-invalid={Boolean(formErrors.category)}
              aria-describedby={formErrors.category ? 'item-category-error' : undefined}
              className={`${INPUT_BASE} ${
                formErrors.category
                  ? 'border-red-600 dark:border-red-500'
                  : 'border-stone-300 focus:border-orange-700 dark:border-stone-700 dark:focus:border-orange-400'
              }`}
            >
              {PRODUCT_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
            {formErrors.category && (
              <p id="item-category-error" role="alert" className="mt-1 text-xs font-bold text-red-700 dark:text-red-400">{formErrors.category}</p>
            )}
          </div>

          <div className="flex items-end">
            <label className="flex min-h-[44px] w-full cursor-pointer items-center gap-2.5 rounded-lg border border-stone-300 bg-stone-50 px-3.5 text-sm font-bold text-stone-800 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-200">
              <input
                type="checkbox"
                name="isAvailable"
                checked={formData.isAvailable}
                onChange={handleChange}
                className="h-4 w-4 accent-orange-700 dark:accent-orange-400"
              />
              Available for ordering
            </label>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="item-description" className="mb-1.5 block text-sm font-bold text-stone-800 dark:text-stone-200">
              Description
            </label>
            <textarea
              id="item-description"
              name="description"
              rows={2}
              maxLength={500}
              value={formData.description}
              onChange={handleChange}
              placeholder="Cottage cheese cubes simmered in a rich tomato-butter gravy."
              aria-invalid={Boolean(formErrors.description)}
              aria-describedby={formErrors.description ? 'item-description-error' : undefined}
              className={`${INPUT_BASE} resize-y ${
                formErrors.description
                  ? 'border-red-600 dark:border-red-500'
                  : 'border-stone-300 focus:border-orange-700 dark:border-stone-700 dark:focus:border-orange-400'
              }`}
            />
            {formErrors.description && (
              <p id="item-description-error" role="alert" className="mt-1 text-xs font-bold text-red-700 dark:text-red-400">{formErrors.description}</p>
            )}
          </div>

          <div className="sm:col-span-2">
            <VendorImageUpload
              label="Food image"
              file={imageFile}
              existingUrl={existingImageUrl}
              required={!editingId}
              error={formErrors.image}
              disabled={submitting}
              fallbackTitle={formData.productName || 'Food item'}
              onChange={(file) => {
                setImageFile(file);
                if (formErrors.image) setFormErrors((prev) => ({ ...prev, image: '' }));
              }}
              onError={(msg) => setFormErrors((prev) => ({ ...prev, image: msg }))}
            />
          </div>

          <div className="pt-1 sm:col-span-2">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-orange-700 px-5 text-sm font-bold text-white transition-colors hover:bg-orange-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-orange-600 dark:hover:bg-orange-500"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : editingId ? (
                <Pencil className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Plus className="h-4 w-4" aria-hidden="true" />
              )}
              {editingId
                ? submitting
                  ? 'Saving...'
                  : 'Save changes'
                : submitting
                  ? 'Adding...'
                  : 'Add item'}
            </button>
          </div>
        </form>
      </section>

      {/* Filters */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="w-full sm:max-w-xs">
            <SearchField
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onClear={() => setSearchQuery('')}
              placeholder="Search menu items..."
              ariaLabel="Search menu items"
            />
          </div>
          {pagination.totalPages > 1 && (
            <p className="text-xs text-stone-600 dark:text-stone-400">
              Filters apply to page {pagination.page} of {pagination.totalPages}.
            </p>
          )}
        </div>

        <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Filter items by category">
          {['All', ...PRODUCT_CATEGORIES].map((cat) => {
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                aria-pressed={active}
                onClick={() => setCategoryFilter(cat)}
                className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-lg border px-3 text-xs font-bold transition-colors ${
                  active
                    ? 'border-orange-700 bg-orange-700 text-white dark:border-orange-600 dark:bg-orange-600'
                    : 'border-stone-200 bg-white text-stone-700 hover:border-orange-700 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      {/* Items List */}
      {loading && items.length === 0 ? (
        <div className="flex min-h-[28vh] flex-col items-center justify-center gap-3 rounded-xl border border-stone-200 bg-white p-8 dark:border-stone-800 dark:bg-stone-900">
          <Loader2 className="h-6 w-6 animate-spin text-orange-700 dark:text-orange-400" aria-hidden="true" />
          <p className="text-sm text-stone-600 dark:text-stone-400">Loading dishes...</p>
        </div>
      ) : error ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-900 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200">
          <p className="font-bold">{error}</p>
          <button
            type="button"
            onClick={() => loadItems({ targetPage: page, force: true })}
            className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-orange-700 px-4 text-sm font-bold text-white"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Try again
          </button>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-stone-200 bg-white px-6 py-12 text-center dark:border-stone-800 dark:bg-stone-900">
          <UtensilsCrossed className="h-9 w-9 text-stone-500 dark:text-stone-400" aria-hidden="true" />
          <p className="mt-3 text-base font-bold text-stone-900 dark:text-stone-100">
            {items.length === 0 ? 'No food items yet' : 'No matching items found'}
          </p>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
            {items.length === 0
              ? 'Use the form above to add your first dish.'
              : 'Try clearing your search or category filter.'}
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredItems.map((item) => (
              <VendorItemCard
                key={item._id}
                item={item}
                toggling={togglingId === item._id}
                disabled={submitting || deleting}
                onEdit={startEdit}
                onDelete={setPendingDelete}
                onToggleAvailability={handleToggleAvailability}
              />
            ))}
          </div>

          {pagination.totalPages > 1 && (
            <nav aria-label="Food items pagination" className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-4 text-sm font-bold text-stone-700 disabled:opacity-40 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                Previous
              </button>
              <span className="text-xs font-bold tabular-nums text-stone-600 dark:text-stone-400">
                Page {pagination.page} of {pagination.totalPages} ({pagination.total} items)
              </span>
              <button
                type="button"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-4 text-sm font-bold text-stone-700 disabled:opacity-40 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
              >
                Next
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </nav>
          )}
        </>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete food item?"
        message={
          pendingDelete
            ? `Remove "${pendingDelete.productName}" from your menu? Items in active orders cannot be deleted.`
            : ''
        }
        confirmLabel={deleting ? 'Deleting...' : 'Delete item'}
        cancelLabel="Cancel"
        destructive
        onConfirm={confirmDelete}
        onCancel={() => {
          if (!deleting) setPendingDelete(null);
        }}
      />
    </div>
  );
}
