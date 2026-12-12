import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Analysis } from '../../src/models/Analysis';
import { synchronizeBriefForAnalysis } from '../../src/services/briefSyncService';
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

describe('Automatic Final Brief Synchronization (Integration)', () => {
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

  async function createAuthenticatedOwner(email = 'sync-owner@example.com') {
    const agent = request.agent(app);
    await agent.post('/api/auth/register').send({
      name: 'Sync Owner',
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
      questionId: created.body.data.questions[0].id as string,
      scopeId: created.body.data.scopeItems[0].id as string,
    };
  }

  it('auto-synchronizes finalBrief on question and scope edits and skips unchanged syncs', async () => {
    const { agent, analysisId, questionId, scopeId } = await createAuthenticatedOwner();

    // Edit question
    await agent
      .patch(`/api/analyses/${analysisId}/questions`)
      .send({ id: questionId, resolved: true, question: 'Confirm Stripe vs Razorpay?' });

    let getRes = await agent.get(`/api/analyses/${analysisId}`);
    expect(getRes.body.data.analysis.finalBrief).toContain('Confirm Stripe vs Razorpay? *(Resolved)*');
    expect(getRes.body.data.analysis.briefSyncStatus).toBe('SYNCED');

    // Add scope item & toggle existing scope item off
    await agent.post(`/api/analyses/${analysisId}/scope`).send({
      title: 'Order Tracking Portal',
      description: 'Allow buyers to track deliveries',
      selected: true,
      isOptionalRecommendation: false,
      priority: 'MEDIUM',
    });
    await agent
      .patch(`/api/analyses/${analysisId}/scope`)
      .send({ id: scopeId, selected: false });

    getRes = await agent.get(`/api/analyses/${analysisId}`);
    expect(getRes.body.data.analysis.finalBrief).toContain('**Order Tracking Portal**');
    expect(getRes.body.data.analysis.finalBrief).not.toContain('**Product Catalog & Detail Pages**');

    // Repeated unchanged sync skips regeneration
    const unchanged = await agent.post(`/api/analyses/${analysisId}/brief/sync`).send({ force: false });
    expect(unchanged.status).toBe(200);
    expect(unchanged.body.data.reason).toBe('UNCHANGED');
    expect(unchanged.body.data.updated).toBe(false);
  });

  it('protects manually edited briefs and allows explicit force replacement', async () => {
    const { agent, analysisId, questionId } = await createAuthenticatedOwner();

    // User manually edits and saves brief
    const customBrief = '# Custom Client Brief\n\nAuthored manually by PM.';
    const manualSave = await agent.patch(`/api/analyses/${analysisId}`).send({
      finalBrief: customBrief,
    });
    expect(manualSave.status).toBe(200);
    expect(manualSave.body.data.briefManualOverride).toBe(true);

    // Subsequent question edit must NOT overwrite the manual brief
    await agent
      .patch(`/api/analyses/${analysisId}/questions`)
      .send({ id: questionId, question: 'Updated question while manual override is active' });

    const afterEdit = await agent.get(`/api/analyses/${analysisId}`);
    expect(afterEdit.body.data.analysis.finalBrief).toBe(customBrief);
    expect(afterEdit.body.data.analysis.briefSyncStatus).toBe('MANUAL_OVERRIDE');

    // Explicit force sync replaces manual brief with latest persisted data
    const forced = await agent.post(`/api/analyses/${analysisId}/brief/sync`).send({ force: true });
    expect(forced.status).toBe(200);
    expect(forced.body.data.updated).toBe(true);
    expect(forced.body.data.analysis.briefManualOverride).toBe(false);
    expect(forced.body.data.analysis.finalBrief).toContain(
      'Updated question while manual override is active'
    );
  });

  it('preserves persisted edits on sync failure and ignores stale concurrent writes', async () => {
    const { agent, analysisId, questionId } = await createAuthenticatedOwner();
    const initial = await agent.get(`/api/analyses/${analysisId}`);
    const previousBrief = initial.body.data.analysis.finalBrief;

    // Simulate failed sync generator
    const failed = await synchronizeBriefForAnalysis(analysisId, {
      force: true,
      generator: async () => {
        throw new Error('Upstream generator unavailable');
      },
    });
    expect(failed.reason).toBe('FAILED');
    expect(failed.status).toBe('FAILED');

    const afterFail = await agent.get(`/api/analyses/${analysisId}`);
    expect(afterFail.body.data.analysis.finalBrief).toBe(previousBrief);
    expect(afterFail.body.data.analysis.briefSyncStatus).toBe('FAILED');
    expect(afterFail.body.data.questions[0].id).toBe(questionId);

    // Simulate stale slower generation finishing after a newer synced version
    let resolveSlow!: (v: string) => void;
    const slowPromise = synchronizeBriefForAnalysis(analysisId, {
      force: true,
      generator: () =>
        new Promise<string>((res) => {
          resolveSlow = res;
        }),
    });

    // Wait briefly for slow sync to bump briefSourceVersion
    await new Promise((r) => setTimeout(r, 50));

    // Newer fast sync finishes first
    const fast = await synchronizeBriefForAnalysis(analysisId, {
      force: true,
      generator: async () => '# Newer Brief',
    });
    expect(fast.reason).toBe('SYNCED');

    // Now resolve the slow older sync
    resolveSlow('# Stale Older Brief');
    const slow = await slowPromise;
    expect(slow.reason).toBe('STALE_WRITE_IGNORED');

    const finalDoc = await Analysis.findById(analysisId);
    expect(finalDoc?.finalBrief).toBe('# Newer Brief');
  });

  it('enforces ownership on sync endpoint and syncs on requirement updates & legacy docs', async () => {
    const { agent, analysisId } = await createAuthenticatedOwner('owner1@example.com');
    const { agent: otherAgent } = await createAuthenticatedOwner('owner2@example.com');

    const forbidden = await otherAgent
      .post(`/api/analyses/${analysisId}/brief/sync`)
      .send({ force: true });
    expect(forbidden.status).toBe(403);

    // Simulate legacy analysis without sync metadata fields
    await Analysis.collection.updateOne(
      { _id: (await Analysis.findById(analysisId))!._id },
      {
        $unset: {
          briefSourceVersion: '',
          briefSyncedVersion: '',
          briefSourceHash: '',
          briefManualOverride: '',
          briefSyncStatus: '',
        },
      }
    );

    // Update confirmedRequirements via PATCH /api/analyses/:id (reusable path for Phase 2.2)
    const updated = await agent.patch(`/api/analyses/${analysisId}`).send({
      confirmedRequirements: [
        {
          id: 'req-99',
          title: 'Multi-Language Invoices',
          description: 'Generate PDF invoices automatically.',
          evidence: 'invoices',
          category: 'Billing',
          status: 'CONFIRMED',
        },
      ],
    });
    expect(updated.status).toBe(200);
    expect(updated.body.data.finalBrief).toContain('**Multi-Language Invoices**');
    expect(updated.body.data.briefSyncStatus).toBe('SYNCED');
  });
});
