import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { errorHandler } from '../../src/middleware/errorHandler';
import { createAuthRateLimiter } from '../../src/middleware/rateLimit';
import { parseJwtExpiryMs, signToken, verifyToken } from '../../src/utils/jwt';

describe('JWT lifetime & expiry', () => {
  it('parses JWT_EXPIRES_IN values consistently for cookie maxAge', () => {
    expect(parseJwtExpiryMs('7d')).toBe(7 * 24 * 60 * 60 * 1000);
    expect(parseJwtExpiryMs('12h')).toBe(12 * 60 * 60 * 1000);
    expect(parseJwtExpiryMs('30m')).toBe(30 * 60 * 1000);
    expect(parseJwtExpiryMs('never')).toBeNull();
  });

  it('signs tokens with 7d exp claim by default and rejects expired tokens', async () => {
    const token7d = signToken({ userId: 'u1', email: 'a@example.com' });
    const decoded = jwt.decode(token7d) as { iat?: number; exp?: number };
    expect(decoded.exp).toBeDefined();
    expect(decoded.iat).toBeDefined();
    expect(decoded.exp! - decoded.iat!).toBe(7 * 24 * 60 * 60);

    const shortToken = signToken({ userId: 'u1', email: 'a@example.com' }, '1s');
    expect(verifyToken(shortToken).userId).toBe('u1');

    await new Promise((r) => setTimeout(r, 1150));
    expect(() => verifyToken(shortToken)).toThrow(/expired/i);
  });
});

describe('Auth rate limiting & proxy spoofing protection', () => {
  function buildRateLimitedApp(windowMs: number, max: number) {
    const app = express();
    app.set('trust proxy', 1);
    app.use(express.json());
    const limiter = createAuthRateLimiter({ windowMs, max, enforceInTest: true });
    app.post('/login', limiter, (_req, res) => {
      res.status(200).json({ success: true });
    });
    app.use(errorHandler);
    return app;
  }

  it('allows normal requests, sets RateLimit headers, blocks at threshold, and resets after window', async () => {
    const app = buildRateLimitedApp(250, 2);

    const r1 = await request(app).post('/login').send({});
    expect(r1.status).toBe(200);
    expect(r1.headers['ratelimit-limit']).toBe('2');
    expect(r1.headers['ratelimit-remaining']).toBe('1');

    const r2 = await request(app).post('/login').send({});
    expect(r2.status).toBe(200);
    expect(r2.headers['ratelimit-remaining']).toBe('0');

    const r3 = await request(app).post('/login').send({});
    expect(r3.status).toBe(429);
    expect(r3.body.success).toBe(false);
    expect(r3.body.error.code).toBe('RATE_LIMIT_EXCEEDED');

    // Wait for window reset
    await new Promise((r) => setTimeout(r, 300));
    const r4 = await request(app).post('/login').send({});
    expect(r4.status).toBe(200);
  });

  it('cannot be bypassed by prepending spoofed X-Forwarded-For values under trust proxy = 1', async () => {
    const app = buildRateLimitedApp(5000, 1);

    const first = await request(app)
      .post('/login')
      .set('X-Forwarded-For', '10.0.0.1, 203.0.113.50')
      .send({});
    expect(first.status).toBe(200);

    // Attacker spoofs a different leftmost IP while edge proxy appends the same client IP
    const spoofed = await request(app)
      .post('/login')
      .set('X-Forwarded-For', '198.51.100.99, 203.0.113.50')
      .send({});
    expect(spoofed.status).toBe(429);
    expect(spoofed.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
  });
});
