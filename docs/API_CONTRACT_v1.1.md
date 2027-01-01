# CraveLocal API Contract — v1.1 (Base Contract)

> **Status & Provenance:** Canonical base contract consolidated strictly from the verified implementation in this repository (`src/api/endpoints.js`, `src/api/client.js`, `src/api/adapters.js`, `src/api/dataCache.js`, `src/context/AuthContext.jsx`, and `src/realtime/socketClient.js`). Earlier uploaded draft files (`public/assets/aistudio/*.md`) were already removed prior to this consolidation, and this workspace has no `.git` history; no undocumented backend internals have been fabricated here.
>
> **See also:**
> - [`API_CONTRACT_v1.2.md`](./API_CONTRACT_v1.2.md) — Additive password-security, pagination, idempotency, payment recovery, and HTTP `202` semantics.
> - [`API_CONTRACT_v1.3.md`](./API_CONTRACT_v1.3.md) — Vendor Portal (`/api/vendor/*`) endpoints, media uploads, privacy hardening, read-only payments, stats, and realtime events.

---

## 1. Base Configuration & Transport

- **Base URL:** Configured via `VITE_API_URL` (trailing slashes stripped; defaults to `http://localhost:5000` for local development).
- **Content-Type:** `application/json` (automatically removed for `FormData` multipart uploads so the browser sets the boundary).
- **Request Timeout:** `15000` ms (`15 s`).
- **CORS Requirements:** Backend must allow the deployed SPA origin for REST and WebSocket traffic and expose response headers `ETag` and `Retry-After`.
- **Standard Response Envelope:**

```json
{
  "success": true,
  "message": "Optional human-readable message",
  "data": {}
}
```

> The frontend (`unwrapApiResponse` in `src/api/adapters.js`) unwraps `response.data.data` when present and falls back to flat payloads if `data` is omitted.

---

## 2. Authentication Header, Storage & Error Handling

- **Header:** `Authorization: Bearer <token>`
- **Storage Key:** `localStorage` key `'token'` (one-time automatic migration from legacy key `'auth_token'` is performed on read).
- **User Cache Key:** `localStorage` key `'auth_user'` (cleared on logout or `401` expiry).
- **Cold-Start Retries:** Only idempotent `GET` requests are automatically retried (max `2` retries with `1500ms * attempt` backoff) on network errors, timeouts (`ECONNABORTED`, `ERR_NETWORK`, missing response), or gateway wakeup codes (`502`, `503`, `504`). Requests emit window event `api:cold-start` after `3500ms`. Write methods (`POST`, `PUT`, `PATCH`, `DELETE`) are **never** auto-retried.
- **Caching & ETag Revalidation:** `GET` requests via `src/api/dataCache.js` support in-flight deduplication, `If-None-Match` (`ETag`) conditional requests returning `304 Not Modified`, and stale-while-revalidate updates.
- **Global `401` Handling:** Non-auth endpoints returning `401` clear stored token/user and emit `auth:expired`. Auth endpoints (`/api/auth/login`, `/api/auth/register`, `/api/auth/forgot-password`, `/api/auth/reset-password`, `/api/auth/change-password`) surface their own errors without triggering session wipe.
- **Error Extraction Order:** `response.data.message`, `response.data.error`, plain-text `response.data`, timeout/network friendly fallback, then `error.message`.

---

## 3. Core Enums & Roles

- **User Roles:** `'user' | 'vendor' | 'admin'`
- **Order Statuses:** `'Processing' | 'Preparing' | 'Ready' | 'Out for Delivery' | 'Delivered' | 'Cancelled'`
- **Active Order Statuses:** `'Processing' | 'Preparing' | 'Ready' | 'Out for Delivery'`
- **Payment Methods:** `'COD' | 'RAZORPAY'`
- **Core Payment Statuses:** `'Pending' | 'Paid' | 'Failed' | 'Refunded' | 'Cancelled'` *(extended in v1.2 with refund-pending and internal exception handling)*
- **Product Categories:** `'Veg' | 'Non-Veg' | 'Starters' | 'Main Course' | 'Biryani' | 'Desserts' | 'Beverages'`

---

## 4. Core Authentication Endpoints

### `POST /api/auth/register`
Creates a customer account or (when `role: 'vendor'` is passed) a restaurant owner account.

- **Request Body:**
  ```json
  {
    "username": "string",
    "email": "string",
    "password": "string",
    "role": "vendor"
  }
  ```
  *(Note: `role` is optional and omitted for standard customer signup; anti-abuse fields `hp`, `formTs`, and optional `turnstileToken` are documented in v1.2.)*
- **Response (`200`/`201`):**
  ```json
  {
    "success": true,
    "message": "string",
    "data": {
      "token": "jwt-string (optional)",
      "user": { "_id": "string", "username": "string", "email": "string", "role": "user | vendor | admin" }
    }
  }
  ```

### `POST /api/auth/login`
Authenticates an existing user.

- **Request Body:** `{ "email": "string", "password": "string" }`
- **Response (`200`):** `{ "data": { "token": "jwt-string", "user": { "_id": "string", "username": "string", "email": "string", "role": "user | vendor | admin" } } }`
- If `user.role` is omitted from the login response, the frontend calls `GET /api/auth/me` immediately to resolve the authoritative role.

### `GET /api/auth/me`
Hydrates the currently authenticated user.

- **Auth:** Required (`Bearer <token>`)
- **Response (`200`):** `{ "data": { "user": { "_id": "string", "username": "string", "email": "string", "role": "user | vendor | admin" } } }`

---

## 5. Public Catalog Endpoints

### `GET /api/vendors`
Lists restaurants for browsing. Frontend requests `?order=desc`.

- **Response (`200`):**
  - Unified shape: `{ "data": { "vendors": [{ "_id": "string", "firmName": "string", "image": "string", "offer": "string", "region": ["string"], "area": "string", "category": ["string"], "rating": null, "deliveryTime": "string" }] } }`
  - Legacy fallback handled by `normalizeVendors`: `{ "vendors": [{ "_id": "string", "firm": [{ "_id": "string", "firmName": "string", ... }] }] }` or `firms` / flat array.

### `GET /api/vendors/:id`
Fetches a single restaurant record by ID. URL parameter is URI-encoded (`encodeURIComponent`).

### `GET /api/products/:firmId`
Fetches the menu products for a given restaurant.

- **Response (`200`):**
  ```json
  {
    "success": true,
    "data": {
      "products": [
        {
          "_id": "string",
          "productName": "string",
          "price": 0,
          "description": "string",
          "image": "string",
          "category": ["string"],
          "bestSeller": false,
          "isAvailable": true
        }
      ]
    }
  }
  ```

### Image URL Resolution
`resolveImageUrl` accepts full `http(s)://` URLs (e.g., Cloudinary), `data:` URLs, `/assets/...` static paths, or relative backend filenames resolved to `${VITE_API_URL}/uploads/<filename>`.

---

## 6. Core Customer Order & Payment Endpoints

> See [`API_CONTRACT_v1.2.md`](./API_CONTRACT_v1.2.md) for `Idempotency-Key`, paginated order history, `POST /api/payment/retry`, `PATCH /api/orders/:id/payment-method`, HTTP `202` pending verification, and `409` conflict semantics.

### `POST /api/orders`
Creates a new order for the authenticated customer.

- **Auth:** Required (`Bearer <token>`)
- **Request Body:**
  ```json
  {
    "restaurantId": "string",
    "items": [{ "productId": "string", "quantity": 1 }],
    "address": {
      "name": "string",
      "phone": "string",
      "line1": "string",
      "city": "string",
      "pincode": "string"
    },
    "paymentMethod": "COD | RAZORPAY"
  }
  ```
- **Response (`200`/`201`):**
  ```json
  {
    "success": true,
    "data": {
      "order": {
        "_id": "string",
        "restaurantId": "string",
        "restaurantName": "string",
        "items": [],
        "address": {},
        "paymentMethod": "COD | RAZORPAY",
        "paymentStatus": "Pending | Paid | Failed | Refunded | Cancelled",
        "status": "Processing",
        "subtotal": 0,
        "deliveryFee": 0,
        "gst": 0,
        "totalAmount": 0,
        "estimatedDelivery": "30–40 mins",
        "createdAt": "ISO-8601",
        "updatedAt": "ISO-8601"
      },
      "razorpayOrder": { "id": "string", "amount": 0, "currency": "INR" }
    }
  }
  ```

### `GET /api/orders/my`
Lists orders belonging to the authenticated customer. *(See v1.2 for `{ items, page, limit, total, totalPages }` pagination shape; legacy `{ orders, pagination }` or flat array responses remain tolerated.)*

- **Auth:** Required (`Bearer <token>`)

### `GET /api/orders/:id`
Returns authoritative single-order details for the authenticated customer.

- **Auth:** Required (`Bearer <token>`)
- **Response (`200`):** `{ "data": { "order": { ... } } }`

### `PATCH /api/orders/:id/cancel`
Cancels an order while eligible (`Processing`).

- **Auth:** Required (`Bearer <token>`)
- **Response (`200`):** `{ "data": { "order": { ... } } }`

### `POST /api/payment/verify`
Submits Razorpay checkout confirmation fields to the backend for signature and payment verification.

- **Auth:** Required (`Bearer <token>`)
- **Request Body:**
  ```json
  {
    "orderId": "string",
    "razorpay_order_id": "string",
    "razorpay_payment_id": "string",
    "razorpay_signature": "string"
  }
  ```
- **Response (`200`):** Confirmed when `paymentStatus === 'Paid'`. *(See v1.2 for non-`Paid` `200` and HTTP `202` pending-verification handling.)*

---

## 7. Realtime Transport Baseline (Socket.IO)

- **Endpoint:** Same origin as `VITE_API_URL`
- **Path:** `/socket.io`
- **Transport:** `['websocket']` (`upgrade: false`)
- **Handshake Auth:** `{ token }` when authenticated; `{}` when unauthenticated
- **Base Events Consumed by Customer Frontend:**
  - `catalog:changed` — triggers restaurant/menu cache invalidation and refresh
  - `order:updated` — triggers order status/payment refresh
- **Reconnection:** Enabled (`reconnectionDelay: 1000`, `reconnectionDelayMax: 30000`, `randomizationFactor: 0.5`). Disconnected after `60000ms` while tab is hidden and on logout.
- **Eligible Routes:** `/`, `/products/*`, `/checkout`, `/orders`, `/orders/*`, `/order-success/*`, `/vendor`, `/vendor/*`.

*(Vendor portal events `order:new`, `stats:changed`, and shared fallback polling behavior are documented in [`API_CONTRACT_v1.3.md`](./API_CONTRACT_v1.3.md).)*
