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

describe('Individual Requirement Editing & Reclassification (Integration)', () => {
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

  async function setupAnalysis(email = 'req-owner@example.com') {
    const agent = request.agent(app);
    await agent.post('/api/auth/register').send({
      name: 'Req Owner',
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
      analysis: created.body.data.analysis,
    };
  }

  it('edits requirement text preserving evidence and syncs finalBrief', async () => {
    const { agent, analysisId } = await setupAnalysis();

    const res = await agent.patch(`/api/analyses/${analysisId}/requirements/req-1`).send({
      currentClassification: 'CONFIRMED',
      title: 'Product Catalog & Detail Pages',
      description: 'Display full clothing catalog with size and color filters.',
    });

    expect(res.status).toBe(200);
    const updated = res.body.data.confirmedRequirements.find(
      (r: { id: string }) => r.id === 'req-1'
    );
    expect(updated.title).toBe('Product Catalog & Detail Pages');
    expect(updated.description).toBe('Display full clothing catalog with size and color filters.');
    expect(updated.evidence).toBe('It should have product pages');
    expect(updated.evidenceVerified).toBe(true);
    expect(res.body.data.finalBrief).toContain('**Product Catalog & Detail Pages**');
    expect(res.body.data.briefSyncStatus).toBe('SYNCED');
  });

  it('reclassifies requirements across CONFIRMED, UNCLEAR, and MISSING and respects manual brief override', async () => {
    const { agent, analysisId } = await setupAnalysis();

    // UNCLEAR -> CONFIRMED
    const r1 = await agent.patch(`/api/analyses/${analysisId}/requirements/unc-1`).send({
      currentClassification: 'UNCLEAR',
      targetClassification: 'CONFIRMED',
      title: 'Modern Minimalist Storefront',
      description: 'Approved minimalist visual direction.',
    });
    expect(r1.status).toBe(200);
    expect(r1.body.data.unclearRequirements).toHaveLength(0);
    expect(
      r1.body.data.confirmedRequirements.some((r: { id: string }) => r.id === 'unc-1')
    ).toBe(true);
    expect(r1.body.data.finalBrief).toContain('**Modern Minimalist Storefront**');

    // Manual brief override must be preserved on subsequent requirement edits
    const customBrief = '# Manual PM Brief\n\nLocked by user.';
    await agent.patch(`/api/analyses/${analysisId}`).send({ finalBrief: customBrief });

    // CONFIRMED -> MISSING
    const r2 = await agent.patch(`/api/analyses/${analysisId}/requirements/req-2`).send({
      currentClassification: 'CONFIRMED',
      targetClassification: 'MISSING',
      priority: 'HIGH',
    });
    expect(r2.status).toBe(200);
    expect(
      r2.body.data.missingInformation.some((m: { id: string }) => m.id === 'req-2')
    ).toBe(true);
    expect(r2.body.data.finalBrief).toBe(customBrief);
    expect(r2.body.data.briefSyncStatus).toBe('MANUAL_OVERRIDE');
  });

  it('rejects invalid classification, unknown id, empty title, and non-owner access', async () => {
    const { agent, analysisId } = await setupAnalysis('owner-a@example.com');
    const { agent: other } = await setupAnalysis('owner-b@example.com');

    const badClass = await agent.patch(`/api/analyses/${analysisId}/requirements/req-1`).send({
      currentClassification: 'BOGUS',
      title: 'Nope',
    });
    expect(badClass.status).toBe(400);

    const notFound = await agent.patch(`/api/analyses/${analysisId}/requirements/does-not-exist`).send({
      currentClassification: 'CONFIRMED',
      title: 'Nope',
    });
    expect(notFound.status).toBe(404);

    const emptyTitle = await agent.patch(`/api/analyses/${analysisId}/requirements/req-1`).send({
      currentClassification: 'CONFIRMED',
      title: '   ',
    });
    expect(emptyTitle.status).toBe(400);

    const forbidden = await other.patch(`/api/analyses/${analysisId}/requirements/req-1`).send({
      currentClassification: 'CONFIRMED',
      title: 'Hijack',
    });
    expect(forbidden.status).toBe(403);
  });
});
