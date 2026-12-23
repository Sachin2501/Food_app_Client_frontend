# CraveLocal

Customer web application for browsing local restaurants, ordering dishes, paying via Razorpay or Cash on Delivery, and tracking live order updates. Built with React 18, Vite, Tailwind CSS, Framer Motion, and Socket.IO client.

## Local Development

```bash
npm install
cp .env.example .env
```

Edit `.env` to set `VITE_API_URL`, then start the dev server:

```bash
npm run dev
```

The app runs at `http://localhost:3000`.

## Environment Variables

Only public `VITE_*` variables are exposed to the browser. Never store backend or payment secrets here.

| Variable | Required | Description |
| --- | --- | --- |
| `VITE_API_URL` | Yes | Backend API base URL with no trailing slash (for example `https://your-service.onrender.com`). |
| `VITE_RAZORPAY_KEY_ID` | Optional | Public Razorpay Key ID. Leave empty to hide Pay Online and offer Cash on Delivery only. |
| `VITE_TURNSTILE_SITE_KEY` | Optional | Public Cloudflare Turnstile site key. Leave empty to skip Turnstile on `/register`. |

## Scripts

```bash
npm run dev           # Start local dev server
npm run lint          # ESLint (--max-warnings 0)
npm run build         # Production build into dist/
npm run preview       # Preview production build locally
```

## Deploy to Vercel

This project is a static SPA that calls the backend directly from the browser (no serverless functions, no Vercel image optimization).

1. Import the repository in **Vercel** with:
   - **Root Directory**: `.` (repo root)
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
2. Add the environment variables above under **Project Settings → Environment Variables**.
3. Redeploy after adding or updating any `VITE_*` variable (Vite inlines them at build time).

## Before You Deploy

- **Update `vercel.json` CSP**: Replace both occurrences of `YOUR-RENDER-BACKEND` in `vercel.json` (`https://YOUR-RENDER-BACKEND.onrender.com` and `wss://YOUR-RENDER-BACKEND.onrender.com`) with your real backend hostname. `vercel.json` is static and cannot read environment variables.
- **Confirm backend CORS & headers**: Ensure the backend allows your Vercel production origin for REST and Socket.IO WebSockets, and exposes `ETag` and `Retry-After` response headers.
- **Keep Vercel Hobby transfer low**: `vercel.json` serves `/assets/*` with `Cache-Control: public, max-age=31536000, immutable` and `index.html` with `no-cache, must-revalidate`. Restaurant and dish photos use Cloudinary `f_auto,q_auto` transforms directly from the browser.
