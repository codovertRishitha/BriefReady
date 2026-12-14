# BriefReady Deployment Guide

BriefReady is configured for split hosting:
- **Frontend:** Vercel (`client/`, output `dist/`, SPA rewrites in [client/vercel.json](client/vercel.json))
- **Backend:** Render Web Service (`server/`, port `5500`, health check `/api/health`, blueprint in [render.yaml](render.yaml))
- **Database:** MongoDB Atlas

> **Safety Rule:** Production database operations (index creation, migrations, cluster changes) and hosting dashboard changes are manual and approval-controlled. Never commit real `.env` files or secret values.

---

## 1. MongoDB Atlas Prerequisites

1. Create or open a MongoDB Atlas cluster.
2. Under **Network Access**, allow Render's outbound IP ranges (or `0.0.0.0/0` if using dynamic Render IPs).
3. Under **Database Access**, create a least-privilege database user with `readWrite` permissions on your target database.
4. Copy the connection string into `MONGODB_URI` in Render.

### Production Index Creation (Manual)
In production (`NODE_ENV=production`), [server/src/config/db.ts](server/src/config/db.ts) sets `autoIndex: false` so startup never blocks on runtime index builds. Before deploying schema/index changes, run the idempotent index script manually against the target database:

```bash
cd server
npm run db:indexes
```

This runs `Model.createIndexes()` across all 17 Mongoose models. **Never** run destructive `syncIndexes()` in production. See [docs/DATABASE.md](docs/DATABASE.md) for migration details.

---

## 2. Backend Deployment (Render)

[render.yaml](render.yaml) defines the `briefready-api` Web Service:
- **Root Directory:** `server`
- **Build Command:** `npm ci && npm run build`
- **Start Command:** `npm start` (`node dist/server.js`)
- **Health Check Path:** `/api/health`

### Required Backend Environment Variables (Render Dashboard)

| Variable | Required | Purpose / Example |
| :--- | :--- | :--- |
| `NODE_ENV` | Yes | `production` (disables `autoIndex` and rejects `AI_PROVIDER=mock`) |
| `PORT` | Yes | `5500` (or Render-assigned port) |
| `MONGODB_URI` | Yes | MongoDB Atlas connection string |
| `JWT_SECRET` | Yes | High-entropy random secret (at least 8+ chars; 32+ recommended) |
| `JWT_EXPIRES_IN` | No | `7d` (or `never` for non-expiring tokens) |
| `TRUST_PROXY_HOPS` | No | `1` (Render reverse proxy hop count for `express-rate-limit`) |
| `CLIENT_URL` | Yes | Comma-separated allowed Vercel origins, e.g. `https://your-app.vercel.app` (no trailing slash) |
| `CLIENT_URL_PATTERN` | No | Optional regex for Vercel preview URLs |
| `AI_PROVIDER` | Yes | `asi1` (default) or `gemini` (`mock` is blocked when `NODE_ENV=production`) |
| `ASI_ONE_API_KEY` | Conditional | Required if using `asi1-mini`, `asi1`, or `asi1-ultra` |
| `ASI_ONE_MODEL` | No | `asi1-mini` (default), `asi1`, or `asi1-ultra` |
| `GEMINI_API_KEY` | Conditional | Required if using `gemini-3.5-flash-lite` |
| `GEMINI_MODEL` | No | `gemini-3.5-flash-lite` (default) |

---

## 3. Frontend Deployment (Vercel)

1. Import the repository in Vercel with **Root Directory** set to `client`.
2. **Build Command:** `npm run build` (`tsc -b && vite build`)
3. **Output Directory:** `dist`
4. [client/vercel.json](client/vercel.json) rewrites all routes (`/(.*)`) to `/index.html` so direct URL navigation and browser refresh work for `/dashboard`, `/collaboration`, `/workspaces`, `/analyses/:id/*`, and `/shared/:token`.

### Frontend Environment Variables (Vercel Dashboard)

| Variable | Required | Purpose |
| :--- | :--- | :--- |
| `VITE_API_URL` | Yes | Backend origin without trailing `/api` (e.g. `https://your-service.onrender.com`). [client/src/lib/api.ts](client/src/lib/api.ts) upgrades non-localhost `http://` URLs to `https://`. |
| `VITE_JUDGE_ACCESS_EMAIL` | No | Optional public email displayed on `/login` for a low-privilege shared judge account. |
| `VITE_JUDGE_ACCESS_PASSWORD` | No | Optional public password displayed on `/login` for that shared judge account. |

> **Security Note on Judge Access Variables:** Any `VITE_*` variable is embedded into the public client bundle at build time and visible to all visitors. Only use `VITE_JUDGE_ACCESS_EMAIL` / `VITE_JUDGE_ACCESS_PASSWORD` for a deliberately shared, low-privilege judge account—never for admin or personal credentials.

---

## 4. Cross-Origin Auth, Cookies & CORS

- [server/src/app.ts](server/src/app.ts) enables `cors({ origin, credentials: true })` matching `CLIENT_URL` and `CLIENT_URL_PATTERN`.
- [server/src/controllers/authController.ts](server/src/controllers/authController.ts) sets the `briefready_token` `httpOnly` cookie with `sameSite: 'none'` and `secure: true` when `NODE_ENV=production`, and also returns a JWT `token` used as a `Bearer` fallback by [client/src/lib/api.ts](client/src/lib/api.ts) for browsers that block third-party cookies.

---

## 5. Safe Deployment Sequence & Validation

1. Ensure `npm run db:indexes` has been executed against Atlas if new models/indexes were added.
2. Deploy backend on Render and verify `GET https://<render-url>/api/health` returns `200` with `status: "ok"` and the expected `aiProvider`.
3. Deploy frontend on Vercel with `VITE_API_URL` pointing to the Render URL.
4. Confirm `CLIENT_URL` on Render includes the exact Vercel origin, then test registration/login, analysis creation, collaboration, and `/shared/:token` in a browser.
5. **Rollback:** In Render or Vercel, use the **Deployments** tab to promote the previous healthy deployment; because index creation is additive (`createIndexes()`), previous releases remain schema-compatible.
