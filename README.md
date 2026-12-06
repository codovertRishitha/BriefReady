# BriefReady

**Less Confusion, More Precision.**  
*From Vague Requests to Development-Ready Briefs.*

BriefReady helps freelancers, developers, and small teams transform informal client requests into structured, editable, and actionable project briefs using Google's official `@google/genai` SDK, deterministic dependency rules, and MongoDB persistence.

## Tech Stack

- **Backend**: Node.js 22, Express 4, TypeScript, MongoDB, Mongoose, Zod, JWT (`bcryptjs` + `cookie-parser`), `@google/genai`, Helmet, CORS
- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, Framer Motion, Lucide Icons

## Environment Variables

Copy `server/.env.example` to `server/.env` and configure:

| Variable | Required | Description |
| --- | --- | --- |
| `PORT` | No (default `5500`) | Backend HTTP port |
| `MONGODB_URI` | Yes | MongoDB connection string |
| `JWT_SECRET` | Yes | Secret for signing JWT auth cookies/tokens (min 8 chars) |
| `JWT_EXPIRES_IN` | No (default `7d`) | JWT expiration duration |
| `CLIENT_URL` / `FRONTEND_URL` | No (default `http://localhost:5180`) | Allowed CORS origin(s), comma-separated for multiple |
| `NODE_ENV` | No (`development`) | `development`, `production`, or `test` |
| `GEMINI_API_KEY` | Yes (for AI) | Google Gemini API key (backend-only, never exposed to client) |
| `GEMINI_MODEL` | No (`gemini-2.5-flash`) | Gemini model ID |

## Local Development

```bash
# 1. Install dependencies
cd server && npm install
cd ../client && npm install

# 2. Start backend (from server/)
npm run dev

# 3. Start frontend (from client/)
npm run dev
```

- Frontend runs on `http://localhost:5180` (proxying `/api` to `http://localhost:5500`).
- Backend health check: `GET http://localhost:5500/api/health`.

## Production Build

```bash
# Backend
cd server && npm run build && npm start

# Frontend
cd client && npm run build
```

## Deployment Notes

1. **Backend (Render / Railway / Fly.io / VPS)**:
   - Build command: `npm install && npm run build`
   - Start command: `npm start`
   - Set all required environment variables (`MONGODB_URI`, `JWT_SECRET`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `CLIENT_URL`, `NODE_ENV=production`).
2. **Frontend (Vercel / Netlify / Cloudflare Pages)**:
   - Build command: `npm install && npm run build`
   - Output directory: `dist`
   - Configure `/api/*` rewrite/proxy to your deployed backend URL (or set `CLIENT_URL` on the backend to your deployed frontend origin).
