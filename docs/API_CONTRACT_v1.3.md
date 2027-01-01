# CraveLocal API Contract — v1.3 (Vendor Portal)

> **Status & Provenance:** Vendor Portal contract extending [`API_CONTRACT_v1.1.md`](./API_CONTRACT_v1.1.md) and [`API_CONTRACT_v1.2.md`](./API_CONTRACT_v1.2.md). Consolidated strictly from the verified implementation in this repository (`src/api/endpoints.js`, `src/api/vendorApi.js`, `src/realtime/socketClient.js`, `src/realtime/poller.js`, `src/routes/VendorProtectedRoute.jsx`, `src/components/vendor/*`, `src/suby/pages/Vendor*.jsx`, and `src/pages/vendor/*.jsx`). Earlier uploaded draft files (`public/assets/aistudio/*.md`) were already removed prior to this consolidation, and this workspace has no `.git` history; no undocumented backend internals have been fabricated here.

---

## 1. Access Control & Feature Flag

- **Authorization:** All `/api/vendor/*` endpoints require `Authorization: Bearer <token>` for an account with `role === 'vendor'`.
- **Frontend Route Guard (`VendorProtectedRoute`):**
  - Unauthenticated → redirect to `/login`
  - `role === 'user'` → redirect to `/dashboard`
  - `role === 'admin'` → redirect to `/`
- **Vendor Order Status Flag (Fail-Closed):**
  - Environment flag: `VITE_ENABLE_VENDOR_ORDER_STATUS_UPDATES` (default `'false'`).
  - Enabled **only** when value equals `'true'` (case-insensitive, trimmed).
  - Backend enforces `ENABLE_VENDOR_ORDER_STATUS_UPDATES` authoritatively; HTTP `403` from `PATCH /api/vendor/orders/:id/status` switches the UI into read-only mode.
- **Caching:** Vendor `GET` endpoints use `dataCache.js` with a `15000ms` (`15 s`) TTL plus ETag revalidation; mutations invalidate affected vendor cache keys immediately.

---

## 2. Multipart Image Upload Constraints

Used by `POST/PUT /api/vendor/restaurant` and `POST/PUT /api/vendor/items`:

- **Encoding:** `multipart/form-data` (Axios `Content-Type` header is removed automatically for `FormData` instances).
- **Allowed MIME Types:** `image/jpeg`, `image/png`, `image/webp`
- **Allowed Extensions:** `.jpg`, `.jpeg`, `.png`, `.webp`
- **Max File Size:** `2 * 1024 * 1024` bytes (`2 MB`), non-empty.
- Client-side validation runs before submit; backend validation remains authoritative.

---

## 3. Restaurant Management Endpoints

### `GET /api/vendor/restaurant`
Returns the vendor's owned restaurant profile.

- **Response (`200`):** `{ "data": { "restaurant": OwnedRestaurant } }`
- **Response (`404`):** Treated as no restaurant created yet (returns `null`).
- **Normalized `OwnedRestaurant` Shape:**
  ```json
  {
    "_id": "string",
    "firmName": "string",
    "area": "string",
    "region": ["string"],
    "offer": "string",
    "image": "string",
    "createdAt": "ISO-8601 | null",
    "isApproved": false,
    "approvalStatus": "pending | approved | rejected",
    "rejectionReason": "string | null",
    "rejectedAt": "ISO-8601 | null"
  }
  ```
- **Stripped Fields:** Internal/admin-only fields `ownerId`, `activeOrderLocks`, and `isRevoking` are stripped by `normalizeVendorRestaurant`.
- **Approval Derivation:** Explicit `approvalStatus` (`'pending' | 'approved' | 'rejected'`) takes precedence; legacy `isApproved === true` with missing `approvalStatus` maps to `'approved'`; otherwise `'pending'`. Approval state is strictly admin-controlled.

### `POST /api/vendor/restaurant`
Creates the vendor's restaurant and submits it for admin approval.

- **Request (`multipart/form-data`):**
  - `firmName` (string)
  - `area` (string)
  - `region` (repeated field, one per region value)
  - `offer` (string)
  - `image` (file, **required**, JPG/PNG/WEBP ≤ 2 MB)
- **Response (`200`/`201`):** `{ "message": "string", "data": { "restaurant": OwnedRestaurant } }`

### `PUT /api/vendor/restaurant`
Updates restaurant details.

- **Request (`multipart/form-data`):** Same fields as `POST`; `image` is **optional**.
- **Response (`200`):** `{ "message": "string", "data": { "restaurant": OwnedRestaurant } }`

---

## 4. Menu Item Endpoints

### `GET /api/vendor/items?page=&limit=50`
Lists the vendor's menu items (`limit` clamped between `1` and `50`).

- **Response (`200`):**
  ```json
  {
    "success": true,
    "data": {
      "items": [
        {
          "_id": "string",
          "productName": "string",
          "price": 0,
          "description": "string",
          "category": "Veg | Non-Veg | Starters | Main Course | Biryani | Desserts | Beverages",
          "isAvailable": true,
          "image": "string",
          "vendorId": "string",
          "createdAt": "ISO-8601 | null",
          "updatedAt": "ISO-8601 | null"
        }
      ],
      "page": 1,
      "limit": 50,
      "total": 0,
      "totalPages": 1
    }
  }
  ```

### `POST /api/vendor/items`
Creates a menu item.

- **Request (`multipart/form-data`):** `productName`, `price` (numeric string), `description`, `category`, `isAvailable` (`'true' | 'false'`), `image` (**required**, JPG/PNG/WEBP ≤ 2 MB).
- **Response (`200`/`201`):** `{ "data": { "item": VendorItem } }`

### `PUT /api/vendor/items/:id`
Partially updates a menu item.

- **Request (`multipart/form-data`):** Same fields (partial updates allowed); `image` is **optional**.
- **Response (`200`):** `{ "data": { "item": VendorItem } }`

### `DELETE /api/vendor/items/:id`
Deletes a menu item.

- **Conflict (`409`):** Returned if the item belongs to an active order.

---

## 5. Vendor Order Endpoints (Privacy-Hardened)

### `GET /api/vendor/orders?page=&limit=20`
Lists paginated orders for the vendor's restaurant (`limit` clamped `1`–`50`).

- **Response (`200`):** `{ "data": { "items": [VendorOrder], "page": 1, "limit": 20, "total": 0, "totalPages": 1 } }`
- **Normalized `VendorOrder` Shape:**
  ```json
  {
    "_id": "string",
    "user": { "id": "string", "username": "string" },
    "restaurant": { "_id": "string", "firmName": "string" },
    "items": [{ "productId": "string", "productName": "string", "price": 0, "quantity": 1 }],
    "address": { "name": "string", "phone": "string", "line1": "string", "city": "string", "pincode": "string" },
    "subtotal": 0,
    "deliveryFee": 0,
    "gst": 0,
    "totalAmount": 0,
    "status": "Processing | Preparing | Ready | Out for Delivery | Delivered | Cancelled",
    "paymentMethod": "COD | RAZORPAY",
    "paymentStatus": "Pending | Paid | Failed | Refunded | Refund Initiated | Refund Pending | Cancelled",
    "paidAt": "ISO-8601 | null",
    "createdAt": "ISO-8601 | null",
    "updatedAt": "ISO-8601 | null"
  }
  ```
- **Privacy Guarantee:** `normalizeVendorOrder` explicitly omits `user.email`, `razorpayOrderId`, `razorpayPaymentId`, and `refundReason`.

### `GET /api/vendor/orders/:id`
Returns a single privacy-hardened `VendorOrder`.

- **Response (`200`):** `{ "data": { "order": VendorOrder } }`

### `PATCH /api/vendor/orders/:id/status`
Advances an order through allowed vendor kitchen states.

- **Allowed Request Body:** `{ "status": "Preparing" }` or `{ "status": "Ready" }` (any other value is rejected client-side and server-side).
- **Allowed Transitions (`getAllowedVendorTransitions`):**
  - `'Processing'` → `['Preparing', 'Ready']`
  - `'Preparing'` → `['Ready']`
  - All other statuses → `[]` (no vendor transition allowed)
- **Feature Gate:** Blocked in UI unless `VITE_ENABLE_VENDOR_ORDER_STATUS_UPDATES=true`. On HTTP `403`, UI switches to read-only mode.
- **Response (`200`):** `{ "data": { "order": VendorOrder } }`

---

## 6. Vendor Payments (Read-Only)

### `GET /api/vendor/payments?method=&status=&from=&to=&page=&limit=20`
Returns read-only payment summaries and filterable rows (`limit` clamped `1`–`50`). Empty filters are omitted from query params.

- **Response (`200`):**
  ```json
  {
    "success": true,
    "data": {
      "items": [
        {
          "orderId": "string",
          "customerName": "string",
          "method": "COD | RAZORPAY",
          "status": "Pending | Paid | Failed | Refunded",
          "amount": 0,
          "paidAt": "ISO-8601 | null"
        }
      ],
      "totals": {
        "collected": 0,
        "pendingCod": 0,
        "refunded": 0
      },
      "page": 1,
      "limit": 20,
      "total": 0,
      "totalPages": 1
    }
  }
  ```
- **Exception Masking:** Internal codes `CAPTURED_ON_CANCELLED` and `CAPTURED_AFTER_COD_SWITCH` are masked as `"Payment under review"` in `VendorStatusBadge`.

---

## 7. Vendor Dashboard Statistics

### `GET /api/vendor/dashboard/stats?days=7|30`
Returns aggregated restaurant performance metrics (`days` coerced to `30` when `=== 30`, otherwise `7`).

- **Response (`200`):**
  ```json
  {
    "success": true,
    "data": {
      "totalOrders": 0,
      "activeOrders": 0,
      "totalRevenue": 0,
      "pendingCodAmount": 0,
      "refundedAmount": 0,
      "paymentMethodSplit": { "COD": 0, "RAZORPAY": 0 },
      "ordersByDay": [{ "date": "YYYY-MM-DD", "orders": 0, "revenue": 0 }],
      "topItems": [{ "productId": "string", "productName": "string", "quantitySold": 0 }],
      "recentOrders": []
    }
  }
  ```
  *(`recentOrders` entries are normalized via `normalizeVendorOrder`.)*

---

## 8. Vendor Realtime Events & Shared Fallback Poller

- **Socket.IO Events (in addition to v1.1 `catalog:changed` and `order:updated`):**
  - `order:new` — notifies vendor views of a newly placed order
  - `stats:changed` — triggers dashboard stats refresh
  - `reconnected` (internal client event) — emitted when Socket.IO reconnects after drop or hidden-tab disconnect
- **Vendor Items Live Refresh:** `VendorItems` debounces `catalog:changed` refreshes by `250ms` and registers a fallback poller task (`vendor-items:<restaurant._id>`).
- **Shared Fallback Poller (`src/realtime/poller.js`):**
  - Guarantees at most **one** active timer across the entire application.
  - Runs **only** when Socket.IO is disconnected and `document.visibilityState !== 'hidden'`.
  - Base interval: `60000ms` (`60 s`), exponential backoff (`delay * 2`) up to `300000ms` (`5 min`).
  - Pauses and resets backoff to `60 s` when Socket.IO connects; stops all timers immediately on logout (`poller.stopAll()`).
