import { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env';
import { AppError } from '../utils/errors';

interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
  message: string;
}

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Lightweight in-memory rate limiter for expensive AI endpoints.
 */
export function createRateLimiter({ windowMs, maxRequests, message }: RateLimitOptions) {
  const buckets = new Map<string, Bucket>();

  return (req: Request, _res: Response, next: NextFunction): void => {
    if (env.NODE_ENV === 'test') {
      next();
      return;
    }

    const userId = (req as { user?: { id?: string } }).user?.id;
    const key = userId ? `user:${userId}` : `ip:${req.ip || 'unknown'}`;
    const now = Date.now();
    const existing = buckets.get(key);

    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    if (existing.count >= maxRequests) {
      next(new AppError(message, 429, 'RATE_LIMIT_EXCEEDED'));
      return;
    }

    existing.count += 1;
    next();
  };
}

export interface AuthRateLimitOptions {
  windowMs?: number;
  max?: number;
  enforceInTest?: boolean;
}

/**
 * Authentication-specific rate limiter backed by express-rate-limit.
 * Uses Express req.ip (with bounded trust proxy hops) and returns non-sensitive 429 errors.
 */
export function createAuthRateLimiter(options: AuthRateLimitOptions = {}) {
  const windowMs = options.windowMs ?? env.AUTH_RATE_LIMIT_WINDOW_MS;
  const max = options.max ?? env.AUTH_RATE_LIMIT_MAX;
  const enforceInTest = options.enforceInTest ?? false;

  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => env.NODE_ENV === 'test' && !enforceInTest,
    handler: (_req: Request, _res: Response, next: NextFunction) => {
      next(
        new AppError(
          'Too many authentication attempts. Please wait before trying again.',
          429,
          'RATE_LIMIT_EXCEEDED'
        )
      );
    },
  });
}
