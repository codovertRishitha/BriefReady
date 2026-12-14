import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { errorHandler } from './middleware/errorHandler';
import analysisRoutes from './routes/analysisRoutes';
import authRoutes from './routes/authRoutes';
import contactsRoutes from './routes/contactsRoutes';
import settingsRoutes from './routes/settingsRoutes';
import shareRoutes from './routes/shareRoutes';
import workspaceRoutes from './routes/workspaceRoutes';
import workspacesRoutes from './routes/workspacesRoutes';
import { getActiveAiProvider } from './services/ai/geminiClient';

const app = express();
// Render sits 1 reverse-proxy hop in front of the Node process.
// Bounding trust proxy to a finite hop count prevents X-Forwarded-For IP spoofing.
app.set('trust proxy', env.TRUST_PROXY_HOPS);

const allowedOrigins = Array.from(
  new Set([
    ...env.CLIENT_URL.split(',')
      .map((o) => o.trim().replace(/\/+$/, ''))
      .filter(Boolean),
    'https://briefready-client.vercel.app',
    'https://briefready-client-e7li.vercel.app',
    'http://localhost:5180',
  ])
);

const allowedOriginPattern = env.CLIENT_URL_PATTERN
  ? new RegExp(env.CLIENT_URL_PATTERN)
  : null;

app.use(helmet());
app.use(
  cors({
    origin: (origin, callback) => {
      if (
        !origin ||
        allowedOrigins.includes(origin) ||
        (allowedOriginPattern && allowedOriginPattern.test(origin))
      ) {
        callback(null, true);
        return;
      }
      callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

app.get('/api/health', (_req, res) => {
  res.json({
    success: true,
    data: {
      service: 'briefready-api',
      status: 'ok',
      aiProvider: getActiveAiProvider(),
      timestamp: new Date().toISOString(),
    },
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/analyses', analysisRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/shared', shareRoutes);
app.use('/api/workspaces', workspacesRoutes);
app.use('/api', contactsRoutes);
app.use('/api', workspaceRoutes);

app.use((_req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: 'API endpoint not found',
    },
  });
});

app.use(errorHandler);

export default app;
