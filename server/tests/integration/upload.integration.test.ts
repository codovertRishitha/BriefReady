import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Analysis } from '../../src/models/Analysis';
import { clearTestDb, connectTestDb, disconnectTestDb } from '../helpers/testDb';

process.env.TEST_GEMINI_MOCK = 'true';

import app from '../../src/app';

describe('Document Upload API (Integration)', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await clearTestDb();
    await disconnectTestDb();
  });

  async function registerAgent(email = 'upload@example.com') {
    const agent = request.agent(app);
    await agent.post('/api/auth/register').send({
      name: 'Upload Tester',
      email,
      password: 'password123',
      confirmPassword: 'password123',
    });
    return agent;
  }

  it('rejects unauthenticated uploads', async () => {
    const res = await request(app)
      .post('/api/analyses/upload')
      .attach('document', Buffer.from('Build a SaaS dashboard with login.'), 'brief.txt');
    expect(res.status).toBe(401);
  });

  it('accepts valid TXT upload, creates analysis with source metadata, and syncs brief', async () => {
    const agent = await registerAgent();
    const content =
      'Build a modern clinic booking portal with appointment login and Stripe checkout.';

    const res = await agent
      .post('/api/analyses/upload')
      .field('projectTitle', 'Uploaded Clinic Portal')
      .attach('document', Buffer.from(content, 'utf8'), {
        filename: 'clinic-brief.txt',
        contentType: 'text/plain',
      });

    expect(res.status).toBe(201);
    expect(res.body.data.analysis.projectTitle).toBe('Uploaded Clinic Portal');
    expect(res.body.data.analysis.inputSourceType).toBe('TXT');
    expect(res.body.data.analysis.inputFileName).toBe('clinic-brief.txt');
    expect(res.body.data.analysis.originalRequest).toContain('clinic booking portal');
    expect(res.body.data.analysis.briefSyncStatus).toBe('SYNCED');
    expect(res.body.data.questions.length).toBeGreaterThan(0);
    expect(res.body.data.scopeItems.length).toBeGreaterThan(0);
  });

  it('rejects unsupported extensions and corrupted PDFs without creating partial analysis records', async () => {
    const agent = await registerAgent();

    const unsupported = await agent
      .post('/api/analyses/upload')
      .attach('document', Buffer.from('fake image'), {
        filename: 'screenshot.png',
        contentType: 'image/png',
      });
    expect(unsupported.status).toBe(400);

    const badPdf = await agent
      .post('/api/analyses/upload')
      .attach('document', Buffer.from('%PDF-1.7 corrupted'), {
        filename: 'corrupt.pdf',
        contentType: 'application/pdf',
      });
    expect(badPdf.status).toBe(422);

    const count = await Analysis.countDocuments();
    expect(count).toBe(0);
  });
});
