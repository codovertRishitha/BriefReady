# Deploying BriefReady

## 1. Database (MongoDB Atlas)
1. Create a free M0 cluster on [MongoDB Atlas](https://www.mongodb.com/atlas).
2. Create a database user and allow network access (`0.0.0.0/0` for Render/cloud hosts).
3. Copy your connection string (e.g. `mongodb+srv://user:pass@cluster.mongodb.net/briefready?retryWrites=true&w=majority`).

## 2. Backend (Render)
1. Create a new **Web Service** on [Render](https://render.com) pointing to this repository (or use `render.yaml` Blueprint).
2. Set **Root Directory** to `server`.
3. **Build Command**: `npm install && npm run build`
4. **Start Command**: `npm start`
5. **Health Check Path**: `/api/health`
6. Add Environment Variables:
   - `NODE_ENV` = `production`
   - `MONGODB_URI` = your MongoDB Atlas URI
   - `JWT_SECRET` = a long random string
   - `CLIENT_URL` = your Vercel frontend URL (e.g. `https://briefready.vercel.app`) — supports comma-separated origins
   - `GEMINI_API_KEY` = your Gemini API key
   - `GEMINI_MODEL` = `gemini-2.5-flash`

## 3. Frontend (Vercel)
1. Import the repository into [Vercel](https://vercel.com) with **Root Directory** set to `client`.
2. **Framework Preset**: Vite (`npm run build`, output `dist`). (`client/vercel.json` is already configured for React Router SPA rewrites.)
3. Add Environment Variable:
   - `VITE_API_URL` = your Render backend URL (e.g. `https://briefready-api.onrender.com`) — no trailing `/api`.
4. Deploy!

## 4. Rotating `GEMINI_API_KEY` Later
Tomorrow morning, you only need to:
1. Open your **Render Dashboard → briefready-api → Environment**.
2. Update `GEMINI_API_KEY` and click **Save Changes**.
3. Render automatically restarts the service with the new key—no code changes or frontend redeploy needed.
