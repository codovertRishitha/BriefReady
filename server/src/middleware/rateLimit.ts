import { NextFunction, Request, Response } from 'express';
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
 * Lightweight in-memory rate limiter for expensive AI and auth endpoints.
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
