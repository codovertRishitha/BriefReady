# Developer Setup Guide

## 1. Prerequisites

- **Node.js:** v22+ (tested on Node v22.23.1 and v24.x in CI/Render)
- **npm:** v10+
- **MongoDB:** Docker Desktop (using `mongo:8.0` via `docker-compose.yml`) or a local MongoDB instance on `127.0.0.1:27017`
- **AI API Key:** An `ASI_ONE_API_KEY` (default provider `asi1`) and/or `GEMINI_API_KEY` (for `gemini-3.5-flash-lite`)

---

## 2. Start Local MongoDB

From the repository root (`BriefReady/`):

```bash
docker compose up -d
```

[docker-compose.yml](../docker-compose.yml) starts `briefready-mongodb` (`mongo:8.0`) on `127.0.0.1:27017` with persistent volume `briefready_mongo_data`.

---

## 3. Install Dependencies

Install backend and frontend dependencies in their respective directories:

```bash
# Backend
cd server
npm install

# Frontend
cd ../client
npm install
```

---

## 4. Configure Environment Variables

Copy the example files and fill in your local values:

```bash
# Backend
cd server
cp .env.example .env

# Frontend (optional locally — Vite proxies /api to http://localhost:5500)
cd ../client
cp .env.example .env
```

### Backend (`server/.env`)

| Variable | Required | Default / Purpose |
| :--- | :--- | :--- |
| `PORT` | No | `5500` |
| `MONGODB_URI` | Yes | Local MongoDB URI, e.g. `mongodb://127.0.0.1:27017/briefready` |
| `TEST_MONGODB_URI` | Integration tests | Separate test DB URI containing `"test"`, e.g. `mongodb://127.0.0.1:27017/briefready_test` |
| `JWT_SECRET` | Yes | Signing secret (minimum 8 characters) |
| `JWT_EXPIRES_IN` | No | `7d` (or `never` for non-expiring tokens) |
| `CLIENT_URL` | No | `http://localhost:5180` |
| `CLIENT_URL_PATTERN` | No | Optional regex for preview origins |
| `NODE_ENV` | No | `development`, `production`, or `test` |
| `TRUST_PROXY_HOPS` | No | `1` |
| `AUTH_RATE_LIMIT_WINDOW_MS` | No | `900000` (15 minutes) |
| `AUTH_RATE_LIMIT_MAX` | No | `10` |
| `AI_PROVIDER` | No | `asi1` (default), `gemini`, or `mock` (`mock` is blocked in `production`) |
| `ASI_ONE_API_KEY` | Conditional | Required for `asi1-mini`, `asi1`, `asi1-ultra` |
| `ASI_ONE_MODEL` | No | `asi1-mini` (default) |
| `GEMINI_API_KEY` | Conditional | Required for `gemini-3.5-flash-lite` |
| `GEMINI_MODEL` | No | `gemini-3.5-flash-lite` |

### Frontend (`client/.env`)

- `VITE_API_URL`: Leave unset locally so [client/vite.config.ts](../client/vite.config.ts) proxies `/api` to `http://localhost:5500`.
- `VITE_JUDGE_ACCESS_EMAIL` / `VITE_JUDGE_ACCESS_PASSWORD`: Optional public display values shown on `/login` for a low-privilege judge account.

---

## 5. Run Locally

Run backend and frontend in separate terminals:

```bash
# Terminal 1 — Backend (http://localhost:5500)
cd server
npm run dev

# Terminal 2 — Frontend (http://localhost:5180)
cd client
npm run dev
```

Verify the backend is healthy at `http://localhost:5500/api/health`.

---

## 6. Testing, Typechecking, Linting & Builds

### Backend (`server/`)

| Script | Command | Notes |
| :--- | :--- | :--- |
| Dev server | `npm run dev` | `tsx watch src/server.ts` |
| Typecheck | `npm run typecheck` | `tsc --noEmit` |
| Lint | `npm run lint` | `eslint .` |
| Unit tests | `npm test` | `vitest run tests/unit` |
| Integration tests | `npm run test:integration` | `vitest run tests/integration` (requires MongoDB on `TEST_MONGODB_URI`) |
| All tests | `npm run test:all` | `vitest run` |
| Production build | `npm run build` | `tsc` -> `dist/` |
| Index creation | `npm run db:indexes` | `Model.createIndexes()` across all 17 models |
| Role migration | `npm run db:migrate-roles` | Dry-run by default; pass `-- --apply` to update |

### Frontend (`client/`)

| Script | Command | Notes |
| :--- | :--- | :--- |
| Dev server | `npm run dev` | Vite on port `5180` |
| Typecheck | `npm run typecheck` | `tsc -b` |
| Lint | `npm run lint` | `eslint .` |
| Unit tests | `npm test` | `vitest run` (Vitest + React Testing Library) |
| E2E smoke | `npm run test:e2e:smoke` | `playwright test e2e/smoke.spec.ts` |
| Full E2E | `npm run test:e2e` | `playwright test` |
| Production build | `npm run build` | `tsc -b && vite build` -> `dist/` |

---

## 7. Common Setup Issues & Solutions

- **`.env` edits not reflected in running backend:** `tsx watch` only watches `.ts` files. Restart `npm run dev` in `server/` after editing `server/.env`.
- **Windows Rollup `ERR_DLOPEN_FAILED` / Application Control block:** `client/package.json` includes `"overrides": { "rollup": "npm:@rollup/wasm-node@^4.70.0" }`. If you hit a native addon error, run `npm install` inside `client/`.
- **`AI_PROVIDER=mock` rejected:** `env.ts` blocks `AI_PROVIDER=mock` when `NODE_ENV=production`. Set `NODE_ENV=development` for local mock testing or configure a live `ASI_ONE_API_KEY` / `GEMINI_API_KEY`.
- **Integration tests fail to connect to MongoDB:** Ensure Docker MongoDB (`docker compose up -d`) or local `mongod` is running on `127.0.0.1:27017` and `TEST_MONGODB_URI` points to a `*test*` database.
