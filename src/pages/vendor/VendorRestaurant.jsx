import React, { useState } from 'react';
import { Clock, Loader2, MapPin, Pencil, RefreshCw, ShieldAlert, Tag, XCircle } from 'lucide-react';
import { useVendorOwner } from '../../components/vendor/VendorOwnerContext';
import VendorRestaurantForm from '../../components/vendor/VendorRestaurantForm';
import { VendorApprovalBadge } from '../../components/vendor/VendorStatusBadge';
import FoodImage from '../../components/FoodImage';

function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function VendorRestaurant() {
  const { restaurant, setRestaurant, loading, error, refreshRestaurant } = useVendorOwner();
  const [editing, setEditing] = useState(false);

  if (loading && !restaurant) {
    return (
      <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 rounded-xl border border-stone-200 bg-white p-8 dark:border-stone-800 dark:bg-stone-900">
        <Loader2 className="h-7 w-7 animate-spin text-orange-700 dark:text-orange-400" aria-hidden="true" />
        <p className="text-sm text-stone-600 dark:text-stone-400">Loading restaurant profile...</p>
      </div>
    );
  }

  if (error && !restaurant) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-red-200 bg-red-50 p-6 text-red-900 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200"
      >
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="text-sm font-bold">{error}</p>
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
      <div className="space-y-6">
        <div>
          <h1 className="font-[var(--font-display)] text-2xl font-bold text-stone-900 dark:text-stone-100">
            My Restaurant
          </h1>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
            Submit your restaurant details and cover photo for admin approval.
          </p>
        </div>

        <VendorRestaurantForm
          restaurant={null}
          onSaved={(saved) => {
            setRestaurant(saved);
            refreshRestaurant({ silent: true });
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-[var(--font-display)] text-2xl font-bold text-stone-900 dark:text-stone-100">
            My Restaurant
          </h1>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
            Manage your restaurant profile, area, tags, offer, and cover image.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => refreshRestaurant()}
            disabled={loading}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-stone-200 bg-white px-4 text-sm font-bold text-stone-800 transition-colors hover:bg-stone-100 disabled:opacity-60 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 dark:hover:bg-stone-800"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
          {!editing && (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-orange-700 px-4 text-sm font-bold text-white transition-colors hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
              Edit details
            </button>
          )}
        </div>
      </div>

      {/* Approval status banners (read-only, admin-controlled) */}
      {restaurant.approvalStatus === 'pending' && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <Clock className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="text-sm font-bold">Your restaurant has been submitted for admin approval.</p>
            <p className="mt-1 text-xs opacity-90">
              Pending restaurants are not publicly visible to customers until approved by an admin.
            </p>
          </div>
        </div>
      )}

      {restaurant.approvalStatus === 'rejected' && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
        >
          <XCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div className="space-y-1">
            <p className="text-sm font-bold">Restaurant approval was rejected</p>
            {restaurant.rejectionReason && (
              <p className="text-sm">Reason: {restaurant.rejectionReason}</p>
            )}
            {restaurant.rejectedAt && (
              <p className="text-xs opacity-80">Reviewed on {formatDate(restaurant.rejectedAt)}</p>
            )}
            <p className="text-xs opacity-90">
              This restaurant is hidden from customers. Re-approval is controlled by an administrator; please contact support if you need further review.
            </p>
          </div>
        </div>
      )}

      {editing ? (
        <VendorRestaurantForm
          restaurant={restaurant}
          onSaved={(saved) => {
            setRestaurant(saved);
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <section className="overflow-hidden rounded-xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900">
          <div className="grid grid-cols-1 md:grid-cols-12">
            <div className="h-56 w-full bg-stone-100 md:col-span-5 md:h-auto dark:bg-stone-800">
              <FoodImage
                src={restaurant.image}
                alt={restaurant.firmName}
                fallbackTitle={restaurant.firmName}
                variant="detail"
                width={480}
                height={320}
                className="h-full w-full object-cover"
              />
            </div>

            <div className="p-5 sm:p-6 md:col-span-7">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-[var(--font-display)] text-xl font-bold text-stone-900 sm:text-2xl dark:text-stone-100">
                  {restaurant.firmName}
                </h2>
                <VendorApprovalBadge status={restaurant.approvalStatus} />
              </div>

              <dl className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <dt className="flex items-center gap-1.5 text-xs font-bold text-stone-600 dark:text-stone-400">
                    <MapPin className="h-3.5 w-3.5 text-orange-700 dark:text-orange-400" aria-hidden="true" />
                    Area / Locality
                  </dt>
                  <dd className="mt-1 text-sm font-bold text-stone-900 dark:text-stone-100">
                    {restaurant.area || '—'}
                  </dd>
                </div>

                <div>
                  <dt className="flex items-center gap-1.5 text-xs font-bold text-stone-600 dark:text-stone-400">
                    <Tag className="h-3.5 w-3.5 text-orange-700 dark:text-orange-400" aria-hidden="true" />
                    Offer
                  </dt>
                  <dd className="mt-1 text-sm font-bold text-stone-900 dark:text-stone-100">
                    {restaurant.offer || 'No active offer'}
                  </dd>
                </div>

                <div className="sm:col-span-2">
                  <dt className="text-xs font-bold text-stone-600 dark:text-stone-400">
                    Region / Cuisine tags
                  </dt>
                  <dd className="mt-1.5 flex flex-wrap gap-2">
                    {restaurant.region.length > 0 ? (
                      restaurant.region.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-bold text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300"
                        >
                          {tag}
                        </span>
                      ))
                    ) : (
                      <span className="text-sm text-stone-600 dark:text-stone-400">None added</span>
                    )}
                  </dd>
                </div>

                {restaurant.createdAt && (
                  <div>
                    <dt className="text-xs font-bold text-stone-600 dark:text-stone-400">
                      Submitted on
                    </dt>
                    <dd className="mt-1 text-sm text-stone-800 dark:text-stone-200">
                      {formatDate(restaurant.createdAt)}
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
