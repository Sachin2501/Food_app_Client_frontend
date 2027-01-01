# CraveLocal API Contract — v1.2 (Additive Update)

> **Status & Provenance:** Additive contract update extending [`API_CONTRACT_v1.1.md`](./API_CONTRACT_v1.1.md). Consolidated strictly from the verified implementation in this repository (`src/api/endpoints.js`, `src/api/adapters.js`, `src/utils/paymentRecovery.js`, `src/components/PaymentStatusBadge.jsx`, `src/suby/pages/ForgotPasswordPage.jsx`, `src/suby/pages/ResetPasswordPage.jsx`, `src/suby/pages/AccountPage.jsx`, and `src/suby/pages/Checkout.jsx`). Earlier uploaded draft files (`public/assets/aistudio/*.md`) were already removed prior to this consolidation, and this workspace has no `.git` history; no undocumented backend internals have been fabricated here.
>
> All v1.1 endpoints, envelopes, headers, and enums remain valid unless explicitly extended below.

---

## 1. Password Security & Anti-Abuse Flows

### `POST /api/auth/register` (Extended Fields)
Adds anti-abuse fields alongside the v1.1 payload:

```json
{
  "username": "string",
  "email": "string",
  "password": "string",
  "hp": "",
  "formTs": 1735689600000,
  "role": "vendor",
  "turnstileToken": "optional-cloudflare-turnstile-token"
}
```

- `hp`: Hidden honeypot field (must remain empty for legitimate submissions).
- `formTs`: Epoch timestamp captured when the form mounted.
- `turnstileToken`: Included **only** when `VITE_TURNSTILE_SITE_KEY` is configured and verification completes.

### `POST /api/auth/forgot-password`
Initiates a password reset email without leaking whether the account exists.

- **Auth:** Public
- **Request Body:**
  ```json
  {
    "email": "string",
    "hp": "",
    "formTs": 1735689600000,
    "turnstileToken": "optional-cloudflare-turnstile-token"
  }
  ```
- **Response Semantics:**
  - `200`/`204`: Treated as neutral success (`"If an account exists for this email, a reset link has been sent."`), starts a `60s` client resend cooldown.
  - `404`: **Treated identically to success** to prevent email enumeration.
  - `429`: Reads the `Retry-After` response header (seconds) to drive a countdown timer before allowing retry.

### `POST /api/auth/reset-password`
Completes password reset using the token delivered in the reset link.

- **Auth:** Public (token-authenticated)
- **Token Handling:** Client accepts the 64-character hex token from URL query or fragment, immediately strips it from the browser address bar using `history.replaceState`, and uses `Referrer-Policy: no-referrer`.
- **Request Body:**
  ```json
  {
    "token": "64-char-hex-token",
    "newPassword": "string"
  }
  ```

### `POST /api/auth/change-password`
Changes the password of the currently signed-in customer or vendor.

- **Auth:** Required (`Bearer <token>`)
- **Request Body:**
  ```json
  {
    "currentPassword": "string",
    "newPassword": "string"
  }
  ```
- **Token Rotation:** If the backend returns a new `token`, the client updates `localStorage` key `'token'` with the rotated token.

---

## 2. Paginated Customer Order History

### `GET /api/orders/my?page=&limit=20`
Extends v1.1 with server-side pagination.

- **Preferred v1.2 Response Shape:**
  ```json
  {
    "success": true,
    "data": {
      "items": [],
      "page": 1,
      "limit": 20,
      "total": 0,
      "totalPages": 1
    }
  }
  ```
- **Legacy Tolerance:** Client remains compatible with `{ orders, pagination }` and flat array payloads.

---

## 3. Idempotent Order Creation & Payment Recovery

### `POST /api/orders` (Idempotency Extension)
- **Required Header:** `Idempotency-Key: ord-<uuid>` (generated via `crypto.randomUUID()`, with `crypto.getRandomValues` fallback).
- **Fingerprint Reuse Rule (`computeCheckoutFingerprint`):** Key is reused across identical retries for the same `{ userId, restaurantId, sorted items[{productId, quantity}], normalized address, paymentMethod }`. Any material change rotates the key.
- **`409 Conflict` Handling:** Treated as a duplicate/conflicting submission; backend may return the existing `order`. Frontend never auto-retries `POST /api/orders`.
- **Ambiguous Errors (`ECONNABORTED`, `ERR_NETWORK`, missing response, `502`/`503`/`504`):** Surface safe guidance prompting the customer to check order status before retrying.

### `POST /api/payment/verify` (HTTP `202` & Status Contract)
Extends v1.1 with strict distinction between confirmed payment, pending verification, and conflict:

- **HTTP `200` with `paymentStatus: 'Paid'`:** Authoritatively confirms payment; cart and pending context may be cleared.
- **HTTP `200` with non-`Paid` `paymentStatus`:** Treated as unresolved; do **not** mark paid or clear cart.
- **HTTP `202 Accepted`:** Payment is authorized / **pending backend verification**.
  - **MUST NOT** be treated as paid.
  - Client persists `attemptState: 'verifying_pending'`, does **not** clear cart, and does **not** show paid order confirmation.
  - Online retry and COD-switch actions are blocked while in `verifying_pending` or `ambiguous` state.
- **HTTP `409 Conflict`:** Attempt is inactive or already processed; customer is instructed to refresh order status via `GET /api/orders/:id`.

### `POST /api/payment/retry`
Restarts online Razorpay payment for an existing eligible order without creating a duplicate order.

- **Auth:** Required (`Bearer <token>`)
- **Request Body:** `{ "orderId": "string" }`
- **Client Eligibility:** `order.status === 'Processing' && order.paymentMethod === 'RAZORPAY' && (order.paymentStatus === 'Pending' || order.paymentStatus === 'Failed')` and not in `verifying_pending` / `ambiguous`.
- **Response Semantics:**
  - `200`: Returns `{ order, razorpayOrder? }` or `{ alreadyPaid: true }`.
  - `202`: Payment is pending verification (do not treat as paid).
  - `409`: Existing attempt is inactive or a payment is already in progress.

### `PATCH /api/orders/:id/payment-method`
Switches an eligible pending/failed online order to Cash on Delivery without creating a second order.

- **Auth:** Required (`Bearer <token>`)
- **Request Body:** `{ "paymentMethod": "COD" }`
- **Client Eligibility:** Same as `POST /api/payment/retry` (blocked when `verifying_pending` or `ambiguous`).
- **Response (`200`):** `{ "data": { "order": { ... } } }`
- **`400` / `409`:** Order is no longer eligible to switch to COD; frontend revalidates via `GET /api/orders/:id`.

---

## 4. Extended Payment Statuses & Exception Masking

In addition to v1.1 core statuses (`Pending`, `Paid`, `Failed`, `Refunded`, `Cancelled`), the UI supports:

- **Refund Pending States:** `'Refund Initiated'`, `'Refund Pending'` (treated as resolved for pending-checkout recovery, displayed distinctly from `Paid` and `Refunded`).
- **Internal Exception Codes (Masked in UI):**
  - `'CAPTURED_ON_CANCELLED'`
  - `'CAPTURED_AFTER_COD_SWITCH'`
  - Both codes are masked in customer (`PaymentStatusBadge`) and vendor (`VendorStatusBadge`) UIs as **`"Payment under review"`** and are treated as resolved for pending-checkout recovery (cannot retry or switch to COD).
- **COD Pending Label:** When `paymentMethod === 'COD'` and `paymentStatus === 'Pending'`, customer UI displays **`"Pay on Delivery"`**.

---

## 5. Client Pending-Payment Recovery Context

Stored under `localStorage` key `'pending_payment_context_v1'` with a **24-hour TTL**, scoped by `userId`. Stores **only** minimal non-sensitive metadata:

```json
{
  "userId": "string",
  "orderId": "string",
  "restaurantId": "string",
  "paymentMethod": "RAZORPAY",
  "attemptState": "awaiting_payment | verifying_pending | ambiguous",
  "updatedAt": 1735689600000
}
```

- Never stores secrets, signatures, or card details.
- Never treated as proof of payment — always revalidated against `GET /api/orders/:id` on mount.
- Cleared on logout, `401` expiry, user mismatch, TTL expiry, or when the backend reports a resolved state (`Delivered`, `Cancelled`, `COD`, `Paid`, `Refunded`, refund-pending, or internal exception code).
