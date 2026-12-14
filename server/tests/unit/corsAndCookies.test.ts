import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const PREVIEW_PATTERN = '^https://briefready-[a-z0-9-]+-kavish[a-z0-9-]*\\.vercel\\.app$';

describe('CORS & Cookie Security', () => {
  beforeAll(() => {
    vi.resetModules();
    process.env.NODE_ENV = 'test';
    process.env.CLIENT_URL = 'http://localhost:5180,https://staging.briefready.example';
    process.env.CLIENT_URL_PATTERN = PREVIEW_PATTERN;
  });

  afterAll(() => {
    process.env.CLIENT_URL_PATTERN = '';
    vi.resetModules();
  });

  it('allows exact configured origin with credentials and responds to OPTIONS preflight', async () => {
    const { default: app } = await import('../../src/app');

    const res = await request(app)
      .get('/api/health')
      .set('Origin', 'http://localhost:5180');
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5180');
    expect(res.headers['access-control-allow-credentials']).toBe('true');

    const preflight = await request(app)
      .options('/api/auth/login')
      .set('Origin', 'https://staging.briefready.example')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type,authorization');
    expect(preflight.status).toBe(204);
    expect(preflight.headers['access-control-allow-origin']).toBe(
      'https://staging.briefready.example'
    );
    expect(preflight.headers['access-control-allow-credentials']).toBe('true');
  });

  it('allows only matching BriefReady preview origins and rejects arbitrary or spoofed Vercel origins', async () => {
    const { default: app } = await import('../../src/app');

    const validPreview = 'https://briefready-git-kavish-kavishsivak.vercel.app';
    const allowed = await request(app).get('/api/health').set('Origin', validPreview);
    expect(allowed.status).toBe(200);
    expect(allowed.headers['access-control-allow-origin']).toBe(validPreview);
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');

    for (const badOrigin of [
      'https://evil.example.com',
      'https://other-app.vercel.app',
      'https://briefready-evil.vercel.app',
      'https://briefready-foo-kavish.vercel.app.evil.com',
    ]) {
      const denied = await request(app).get('/api/health').set('Origin', badOrigin);
      expect(denied.headers['access-control-allow-origin']).toBeUndefined();
      expect(denied.status).toBe(500);
    }
  });

  it('never sends wildcard Access-Control-Allow-Origin', async () => {
    const { default: app } = await import('../../src/app');
    const res = await request(app)
      .get('/api/health')
      .set('Origin', 'http://localhost:5180');
    expect(res.headers['access-control-allow-origin']).not.toBe('*');
  });

  it('clears auth cookie on logout with matching HttpOnly and Path attributes', async () => {
    const { default: app } = await import('../../src/app');
    const res = await request(app).post('/api/auth/logout');
    expect(res.status).toBe(200);
    const cookies = res.headers['set-cookie'];
    expect(cookies).toBeDefined();
    expect(cookies[0]).toContain('briefready_token=;');
    expect(cookies[0]).toContain('HttpOnly');
    expect(cookies[0]).toContain('Path=/');
    expect(cookies[0]).toMatch(/SameSite=Lax/i);
  });
});
