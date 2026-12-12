import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearTestDb, connectTestDb, disconnectTestDb } from '../helpers/testDb';

process.env.TEST_GEMINI_MOCK = 'true';

import app from '../../src/app';

describe('Clarification Composer API (Integration, Mock AI Mode)', () => {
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

  async function setupAnalysis(email = 'comp-owner@example.com') {
    const agent = request.agent(app);
    await agent.post('/api/auth/register').send({
      name: 'Composer Owner',
      email,
      password: 'password123',
      confirmPassword: 'password123',
    });
    const created = await agent.post('/api/analyses').send({
      originalRequest:
        'Build a modern e-commerce website for my clothing brand. It should have product pages, payment integration and an admin panel.',
    });
    return {
      agent,
      analysisId: created.body.data.analysis.id as string,
      questions: created.body.data.questions as Array<{ id: string; question: string }>,
    };
  }

  it('generates Email and Slack drafts strictly from selected unresolved questions', async () => {
    const { agent, analysisId, questions } = await setupAnalysis();
    const firstQ = questions[0];

    const emailRes = await agent
      .post(`/api/analyses/${analysisId}/clarifications/compose`)
      .send({ channel: 'EMAIL', questionIds: [firstQ.id] });

    expect(emailRes.status).toBe(200);
    expect(emailRes.body.data.channel).toBe('EMAIL');
    expect(emailRes.body.data.aiProvider).toBe('mock');
    expect(emailRes.body.data.subject).toContain('Clothing Brand E-Commerce Store');
    expect(emailRes.body.data.body).toContain(firstQ.question);
    expect(emailRes.body.data.questionCount).toBe(1);

    const slackRes = await agent
      .post(`/api/analyses/${analysisId}/clarifications/compose`)
      .send({ channel: 'SLACK', questionIds: [firstQ.id] });

    expect(slackRes.status).toBe(200);
    expect(slackRes.body.data.channel).toBe('SLACK');
    expect(slackRes.body.data.body).toContain(firstQ.question);
  });

  it('rejects invalid IDs, resolved questions, and non-owner requests', async () => {
    const { agent, analysisId, questions } = await setupAnalysis('c-owner-1@example.com');
    const { agent: otherAgent } = await setupAnalysis('c-owner-2@example.com');

    // Invalid ObjectId
    const invalidId = await agent
      .post(`/api/analyses/${analysisId}/clarifications/compose`)
      .send({ channel: 'EMAIL', questionIds: ['not-an-object-id'] });
    expect(invalidId.status).toBe(400);

    // Non-owner forbidden
    const forbidden = await otherAgent
      .post(`/api/analyses/${analysisId}/clarifications/compose`)
      .send({ channel: 'EMAIL', questionIds: [questions[0].id] });
    expect(forbidden.status).toBe(403);

    // Resolve question, then reject composing it
    await agent
      .patch(`/api/analyses/${analysisId}/questions`)
      .send({ id: questions[0].id, resolved: true });

    const resolvedRes = await agent
      .post(`/api/analyses/${analysisId}/clarifications/compose`)
      .send({ channel: 'EMAIL', questionIds: [questions[0].id] });
    expect(resolvedRes.status).toBe(400);
  });
});

vi.resetModules();
