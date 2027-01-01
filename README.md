# CraveLocal

CraveLocal is the customer-facing web application and integrated Restaurant Owner (Vendor) Dashboard for browsing local restaurants, ordering dishes, paying via Razorpay or Cash on Delivery, and tracking live order updates. It is deployed as a static single-page application (SPA) on Vercel and communicates directly with the Render-hosted backend API.

> The Admin Dashboard is maintained in a separate repository and is intentionally excluded from this project.

## Technology Stack

- **UI & Routing:** React 18, React Router v6, Tailwind CSS v4, Framer Motion, Lucide React
- **Build & Tooling:** Vite 6, ESLint 8, Vitest 3, React Testing Library, jsdom
- **Networking & Realtime:** Axios (with cold-start GET retries and ETag caching), Socket.IO client
- **Integrations:** Razorpay Checkout SDK (lazy-loaded), Cloudflare Turnstile (optional, lazy-loaded), Cloudinary URL transforms (`f_auto,q_auto`)

## Current Folder Structure

```text
.
├── .env.example
├── .eslintrc.cjs
├── .gitignore
├── docs/
│   ├── API_CONTRACT_v1.1.md         # Base API contract (auth, catalog, orders, payments, realtime)
│   ├── API_CONTRACT_v1.2.md         # Additive update (password security, pagination, recovery, HTTP 202)
│   └── API_CONTRACT_v1.3.md         # Vendor Portal API contract (/api/vendor/*, uploads, stats, poller)
├── index.html
├── package-lock.json
├── package.json
├── public/
│   └── assets/
│       ├── hero_indian_feast.webp
│       └── item/                    # 9 category thumbnail WebP assets
├── src/
│   ├── App.jsx                      # Route table, lazy pages, Socket.IO lifecycle sync
│   ├── main.jsx                     # Root render with ErrorBoundary and context providers
│   ├── index.css                    # Tailwind CSS v4 entry and theme variables
│   ├── api/                         # Axios client, endpoints, SWR/ETag cache, adapters, vendorApi
│   ├── components/
│   │   ├── ErrorBoundary.jsx        # Root recovery UI for unexpected render failures
│   │   ├── ProtectedRoute.jsx       # Authenticated route guard (supports allowedRoles)
│   │   ├── ...                      # Shared UI components (CartDrawer, Footer, FeeBreakdown, etc.)
│   │   └── vendor/                  # Vendor layout, sidebar, navbar, owner context, forms, cards, badges
│   ├── config/fees.js               # Display fee calculation and currency formatting
│   ├── context/                     # AuthContext, CartContext, ThemeContext, ToastContext, VendorContext
│   ├── hooks/                       # useCancelOrder, useOrderPaymentActions, useRetryCountdown
│   ├── pages/vendor/                # VendorPayments, VendorProfile, VendorRestaurant
│   ├── realtime/                    # socketClient.js and shared fallback poller.js
│   ├── routes/VendorProtectedRoute.jsx
│   ├── suby/
│   │   ├── data.js                  # Browse category metadata
│   │   ├── components/              # TopBar, Chains, FirmCollections, ItemsDisplay, ProductMenu
│   │   └── pages/                   # Landing, Auth, Account, Checkout, Orders, OrderSuccess, VendorDashboard/Items/Orders, NotFound
│   └── utils/                       # paymentRecovery, security, razorpay, turnstile, cloudinary, mealSuggestions
├── vercel.json                      # SPA rewrite, asset caching, security headers & CSP
└── vite.config.js
```

## Installation

This project uses **npm** exclusively (`package-lock.json` is the single committed lockfile).

```bash
npm ci
cp .env.example .env
```

For local dependency updates when intentionally changing packages, use `npm install`.

## Local Development

Set `VITE_API_URL` in `.env` (for example `http://localhost:5000`), then run:

```bash
npm run dev
```

The development server runs at `http://localhost:3000`.

## Environment Variables

Only public `VITE_*` variables are bundled into browser code. Never place backend, database, webhook, or payment secrets in frontend environment variables.

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `VITE_API_URL` | Yes | `http://localhost:5000` | Backend REST API and Socket.IO base URL with no trailing slash. |
| `VITE_RAZORPAY_KEY_ID` | Optional | Empty | Public Razorpay Key ID. Leave empty to hide Pay Online and offer Cash on Delivery only. |
| `VITE_TURNSTILE_SITE_KEY` | Optional | Empty | Public Cloudflare Turnstile site key for `/register` and `/forgot-password`. Leave empty to skip loading the widget. |
| `VITE_ENABLE_VENDOR_ORDER_STATUS_UPDATES` | Optional | `false` | Fail-closed UI flag for vendor order status actions (`Preparing` / `Ready`). Keep `false` until backend enforcement is enabled. |

> Socket.IO connects to `VITE_API_URL` automatically; there is no separate Socket.IO environment variable. Cloudinary image URLs are returned by the backend and transformed client-side with `f_auto,q_auto,w_*`.

## Customer Application Features

- **Discovery & Menus:** Restaurant browsing with search, region, and category filters (`/`, `/products/:firmId/:firmName`), responsive WebP/Cloudinary imagery, and live catalog updates.
- **Single-Restaurant Cart:** Persistent `localStorage` cart (`food_cart_v1`) with restaurant-switch confirmation, live availability/price change alerts, and slide-in `CartDrawer`.
- **Checkout & Orders:** Delivery address form with validation, COD and optional Razorpay checkout (`/checkout`), order history with pagination and cancel/reorder (`/orders`), and live order tracking (`/orders/:orderId`, `/order-success/:orderId`).
- **Account & Security:** Registration (customer or restaurant owner via `?role=vendor`), login, forgot/reset password, and authenticated password change (`/account`).

## Vendor Dashboard Features

Accessible exclusively at `/vendor/*` to authenticated users with `role === "vendor"`:

- **Overview (`/vendor`):** Approval status banners (`pending` / `rejected`), 7-day / 30-day metrics (`VendorStats`), item counts, and recent orders.
- **Restaurant Profile (`/vendor/restaurant`):** Create/edit restaurant details and cover photo (`multipart/form-data`, JPG/PNG/WEBP, max 2 MB). Approval state is strictly admin-controlled.
- **Menu Items (`/vendor/items`):** Add, edit, delete, and toggle item availability with client-side image validation, search/category filtering (page-scoped disclosure when `totalPages > 1`), debounced socket refresh, and fallback polling.
- **Orders (`/vendor/orders`):** Privacy-safe order list and detail modal (omits customer email and payment gateway IDs). Order status buttons stay hidden/read-only while `VITE_ENABLE_VENDOR_ORDER_STATUS_UPDATES=false` and also fall back to read-only on HTTP `403`.
- **Payments (`/vendor/payments`):** Strictly read-only overview showing `collected`, `pendingCod`, and `refunded` totals plus paginated, filterable payment records. Exception codes (`CAPTURED_ON_CANCELLED`, `CAPTURED_AFTER_COD_SWITCH`) are masked as `"Payment under review"`.
- **Profile (`/vendor/profile`):** Owner account summary, restaurant approval badge, sign out, forgot-password link, and change-password form with cooldown handling.

## API Contracts

Canonical API contract documentation consolidated from the verified implementation in this repository lives under `docs/`:

- [`docs/API_CONTRACT_v1.1.md`](./docs/API_CONTRACT_v1.1.md) — Base contract (response envelope, auth, public catalog, core orders & payments, Socket.IO baseline).
- [`docs/API_CONTRACT_v1.2.md`](./docs/API_CONTRACT_v1.2.md) — Additive update (forgot/reset/change password, Turnstile/anti-abuse, paginated `/api/orders/my`, `Idempotency-Key`, payment retry, COD switch, HTTP `202` pending verification, exception masking).
- [`docs/API_CONTRACT_v1.3.md`](./docs/API_CONTRACT_v1.3.md) — Vendor Portal contract (`/api/vendor/*`, multipart image uploads, approval workflow, privacy hardening, read-only payments, dashboard stats, feature flag gate, fallback poller).

## Backend API Configuration

All API routes are centralized in `src/api/endpoints.js` and invoked through `src/api/client.js`:

- **Cold-start handling:** Automatic retries (up to 2 attempts) apply **only** to idempotent `GET` requests on network errors, timeouts, or `502`/`503`/`504`. Financial writes (`POST`/`PATCH`/`PUT`/`DELETE`) are never auto-retried.
- **Caching:** `src/api/dataCache.js` provides in-flight deduplication, `ETag` / `If-None-Match` (`304`) revalidation, and stale-while-revalidate caching.
- **CORS requirements:** The backend must allow your Vercel origin for REST and WebSocket traffic and expose `ETag` and `Retry-After` response headers.

## Authentication and Roles

- JWT token is stored under `localStorage` key `token` (with one-time migration from legacy `auth_token`) and sent via `Authorization: Bearer <token>`.
- User profile is hydrated from `GET /api/auth/me` on app load and verified on login if `user.role` is missing.
- `VendorProtectedRoute` enforces strict role separation: unauthenticated users redirect to `/login`, customers (`user`) redirect to `/dashboard`, and `admin` users redirect to `/`.
- On logout or HTTP `401` expiry, auth storage, pending payment context, API cache, active pollers, and Socket.IO connections are cleared immediately.

## Payment Flow

Customer checkout and recovery integrate with:

- `POST /api/orders` (sends deterministic fingerprint-scoped `Idempotency-Key` header)
- `GET /api/orders/:id` (authoritative order state revalidation)
- `POST /api/payment/verify`
- `POST /api/payment/retry`
- `PATCH /api/orders/:id/payment-method`

Key safety guarantees:

- **HTTP `202` is never treated as paid.** Pending verification persists `verifying_pending` without clearing the cart or showing order confirmation.
- **Pending recovery survives refresh.** Minimal non-sensitive context (`pending_payment_context_v1`, 24-hour TTL, scoped by `userId`) is always revalidated against `GET /api/orders/:id` on mount.
- **No duplicate orders.** Submitting Checkout with an active pending order routes to `PATCH /api/orders/:id/payment-method` (COD switch) or `POST /api/payment/retry`, never a second `POST /api/orders`.
- **Distinct visual states.** Pending, pending verification, failed, refunded, refund pending, and under-review payments are clearly distinguished from fulfilled/paid orders across Checkout, Orders, and OrderSuccess.

## Socket.IO Behavior

- Managed centrally by `src/realtime/socketClient.js` using `transports: ['websocket']` against `VITE_API_URL`.
- Connects only on realtime-eligible routes (`/`, `/products/*`, `/checkout`, `/orders`, `/orders/*`, `/order-success/*`, `/vendor/*`) or while `CartDrawer` is open.
- Disconnects after 60 seconds in background tabs, reconnects on foreground focus, and re-handshakes whenever the auth token changes.
- Subscribes to `catalog:changed`, `order:updated`, `order:new`, and `stats:changed`. When Socket.IO is disconnected, `src/realtime/poller.js` runs a single shared fallback timer (60 s interval with exponential backoff up to 5 min) paused while the tab is hidden.

## Vercel Deployment

The app is deployed as a static Vite SPA (no serverless functions or proxy rewrites).

- **Framework Preset:** `Vite`
- **Root Directory:** `.`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **SPA Fallback & Headers:** Defined in `vercel.json` (`/(.*) -> /index.html`, immutable cache on `/assets/*`, `no-cache, must-revalidate` on `/` and `/index.html`, `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, and `Content-Security-Policy`).

> Vite inlines `VITE_*` variables at build time. Trigger a redeploy after changing any environment variable in Vercel Project Settings.

## Verification Commands

```bash
npm run lint          # ESLint (--max-warnings 0)
npm run build         # Production Vite bundle into dist/
npm run preview       # Preview the production bundle locally on port 3000
```

> The `src/test/` directory was removed during repository cleanup. The `npm test` (`vitest run`) script and test devDependencies remain unchanged in `package.json`, so running `npm test` currently finds no test files.

## Production Configuration

1. Keep `VITE_ENABLE_VENDOR_ORDER_STATUS_UPDATES=false` in Vercel unless backend status transitions are explicitly approved and enabled.
2. Confirm `vercel.json` CSP `connect-src` matches your live Render backend hostname (`https://...` and `wss://...`).
3. Note that the inline theme script SHA-256 hash in `vercel.json` (`script-src`) must stay in sync with the inline `<script>` inside `index.html`.
4. Verify backend CORS, rate limiting, Turnstile secret verification, Razorpay webhook handling, and Cloudinary uploads against your production environment before switching live traffic.
