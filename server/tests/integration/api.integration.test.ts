import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildMockQuestionsAndScope,
  buildMockRequirementAnalysis,
} from '../helpers/geminiMock';
import { clearTestDb, connectTestDb, disconnectTestDb } from '../helpers/testDb';

vi.mock('../../src/services/ai/geminiClient', () => ({
  getActiveAiProvider: vi.fn(() => 'mock'),
  generateStructuredJson: vi.fn(async ({ userPrompt }: { userPrompt: string }) => {
    if (userPrompt.includes('VALIDATED_REQUIREMENT_ANALYSIS')) {
      return buildMockQuestionsAndScope();
    }
    return buildMockRequirementAnalysis();
  }),
}));

import app from '../../src/app';

describe('BriefReady API Integration', () => {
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

  it('GET /api/health returns service ok', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
  });

  it('supports register, login, me, and logout with httpOnly cookie', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Test User',
      email: 'test@example.com',
      password: 'password123',
      confirmPassword: 'password123',
    });

    expect(reg.status).toBe(201);
    expect(reg.body.success).toBe(true);
    expect(reg.body.data.user.email).toBe('test@example.com');
    const cookies = reg.headers['set-cookie'];
    expect(cookies).toBeDefined();
    expect(cookies[0]).toContain('briefready_token=');
    expect(cookies[0]).toContain('HttpOnly');

    const me = await request(app).get('/api/auth/me').set('Cookie', cookies);
    expect(me.status).toBe(200);
    expect(me.body.data.user.email).toBe('test@example.com');

    const dup = await request(app).post('/api/auth/register').send({
      name: 'Test User 2',
      email: 'test@example.com',
      password: 'password123',
      confirmPassword: 'password123',
    });
    expect(dup.status).toBe(409);

    const logout = await request(app).post('/api/auth/logout');
    expect(logout.status).toBe(200);
  });

  it('creates analysis with mocked Gemini, edits questions/scope, and manages share links', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/register').send({
      name: 'Owner',
      email: 'owner@example.com',
      password: 'password123',
      confirmPassword: 'password123',
    });

    const invalid = await agent.post('/api/analyses').send({ originalRequest: 'too short' });
    expect(invalid.status).toBe(400);

    const created = await agent.post('/api/analyses').send({
      originalRequest:
        'Build a modern e-commerce website for my clothing brand. It should have product pages, payment integration and an admin panel.',
    });
    expect(created.status).toBe(201);
    const analysisId = created.body.data.analysis.id;
    const questionId = created.body.data.questions[0].id;
    const scopeId = created.body.data.scopeItems[0].id;

    // Edit question & soft delete / restore
    const qPatch = await agent
      .patch(`/api/analyses/${analysisId}/questions`)
      .send({ id: questionId, resolved: true });
    expect(qPatch.status).toBe(200);
    expect(qPatch.body.data.resolved).toBe(true);

    const qDel = await agent.delete(`/api/analyses/${analysisId}/questions/${questionId}`);
    expect(qDel.status).toBe(200);

    const qRestore = await agent.post(
      `/api/analyses/${analysisId}/questions/${questionId}/restore`
    );
    expect(qRestore.status).toBe(200);

    // Toggle scope item
    const sPatch = await agent
      .patch(`/api/analyses/${analysisId}/scope`)
      .send({ id: scopeId, selected: false });
    expect(sPatch.status).toBe(200);
    expect(sPatch.body.data.selected).toBe(false);

    // Create scoped share link & verify sanitized public access
    const shareRes = await agent
      .post(`/api/analyses/${analysisId}/share`)
      .send({ scope: 'QUESTIONS', expiresInDays: 7 });
    expect(shareRes.status).toBe(201);
    const { id: shareId, token } = shareRes.body.data;

    const pubRes = await request(app).get(`/api/shared/${token}`);
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.data.scope).toBe('QUESTIONS');
    expect(pubRes.body.data.analysis.userId).toBeUndefined();
    expect(pubRes.body.data.questions).toHaveLength(1);
    expect(pubRes.body.data.scopeItems).toHaveLength(0);

    // Revoke share link
    const revokeRes = await agent.delete(`/api/analyses/${analysisId}/share/${shareId}`);
    expect(revokeRes.status).toBe(200);

    const afterRevoke = await request(app).get(`/api/shared/${token}`);
    expect(afterRevoke.status).toBe(404);
  });
});
