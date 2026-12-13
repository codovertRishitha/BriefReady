import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.TEST_GEMINI_MOCK = 'true';
  process.env.AI_PROVIDER = 'mock';
});

import app from '../../src/app';
import { env } from '../../src/config/env';
import { Analysis } from '../../src/models/Analysis';
import { ClarificationQuestion } from '../../src/models/ClarificationQuestion';
import { ProjectMember } from '../../src/models/ProjectMember';
import { User } from '../../src/models/User';
import { UserSettings } from '../../src/models/UserSettings';
import { Workspace } from '../../src/models/Workspace';
import { WorkspaceMember } from '../../src/models/WorkspaceMember';
import { generateStructuredJson } from '../../src/services/ai/geminiClient';
import { resolveAnalysisEffectiveModel } from '../../src/services/ai/modelRegistry';

const testDbUri =
  process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/briefready_test';

async function registerUser(name: string, email: string) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/register').send({
    name,
    email,
    password: 'StrongPassword123!',
    confirmPassword: 'StrongPassword123!',
  });
  expect(res.status).toBe(201);
  return { agent, user: res.body.data.user as { id: string; email: string } };
}

describe('Milestone 3 — AI Model Selection & Per-Analysis Configuration', () => {
  beforeAll(async () => {
    await mongoose.connect(testDbUri);
  });

  beforeEach(async () => {
    delete process.env.TEST_FORCE_REAL_KEY_CHECK;
    await Promise.all([
      User.deleteMany({}),
      UserSettings.deleteMany({}),
      Analysis.deleteMany({}),
      ClarificationQuestion.deleteMany({}),
      ProjectMember.deleteMany({}),
      Workspace.deleteMany({}),
      WorkspaceMember.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    delete process.env.TEST_FORCE_REAL_KEY_CHECK;
    await mongoose.disconnect();
  });

  it('persists personal default model, applies to new analyses, allows override, and isolates existing analyses', async () => {
    const owner = await registerUser('Model User', 'modeluser@example.com');

    // Default for new user is asi1-mini
    const initialSettings = await owner.agent.get('/api/settings');
    expect(initialSettings.status).toBe(200);
    expect(initialSettings.body.data.settings.defaultAiModel).toBe('asi1-mini');
    expect(JSON.stringify(initialSettings.body)).not.toContain('API_KEY');

    // Reject unsupported model identifier
    const badSettings = await owner.agent
      .patch('/api/settings')
      .send({ defaultAiModel: 'gpt-99-fake' });
    expect(badSettings.status).toBe(400);

    // Update personal default to asi1-ultra
    const updatedSettings = await owner.agent
      .patch('/api/settings')
      .send({ defaultAiModel: 'asi1-ultra' });
    expect(updatedSettings.status).toBe(200);
    expect(updatedSettings.body.data.settings.defaultAiModel).toBe('asi1-ultra');

    // Create analysis without explicit model -> inherits asi1-ultra
    const a1Res = await owner.agent.post('/api/analyses').send({
      originalRequest: 'Build a SaaS analytics dashboard with billing and role permissions.',
    });
    expect(a1Res.status).toBe(201);
    const a1Id = a1Res.body.data.analysis.id as string;
    expect(a1Res.body.data.analysis.aiModel).toBe('asi1-ultra');

    // Create analysis with explicit model override -> uses gemini-3.5-flash-lite
    const a2Res = await owner.agent.post('/api/analyses').send({
      originalRequest: 'Build a mobile inventory scanner with barcode lookup and reporting.',
      aiModel: 'gemini-3.5-flash-lite',
    });
    expect(a2Res.status).toBe(201);
    expect(a2Res.body.data.analysis.aiModel).toBe('gemini-3.5-flash-lite');

    // Changing personal default back to asi1 must NOT alter existing analyses
    await owner.agent.patch('/api/settings').send({ defaultAiModel: 'asi1' });
    const a1Reload = await owner.agent.get(`/api/analyses/${a1Id}`);
    expect(a1Reload.body.data.analysis.aiModel).toBe('asi1-ultra');
    expect(a1Reload.body.data.access.permissions.canChangeModel).toBe(true);

    // Legacy analysis compatibility (no aiModel stored)
    expect(resolveAnalysisEffectiveModel({ aiProvider: 'gemini' })).toBe('gemini-3.5-flash-lite');
    expect(resolveAnalysisEffectiveModel({ aiProvider: 'asi1' })).toBe('asi1-mini');
    expect(resolveAnalysisEffectiveModel({})).toBe('asi1-mini');
  });

  it('enforces private vs workspace model-change permissions strictly', async () => {
    const owner = await registerUser('Owner', 'm-owner@example.com');
    const wsOwner = await registerUser('WS Owner', 'm-wsowner@example.com');
    const editor = await registerUser('Editor', 'm-editor@example.com');
    const client = await registerUser('Client', 'm-client@example.com');
    const viewer = await registerUser('Viewer', 'm-viewer@example.com');
    const outsider = await registerUser('Outsider', 'm-outsider@example.com');

    // Owner creates private analysis and grants all 3 collaborator roles
    const createRes = await owner.agent.post('/api/analyses').send({
      originalRequest: 'Client portal with invoices, file uploads, and approval workflows.',
    });
    expect(createRes.status).toBe(201);
    const analysisId = createRes.body.data.analysis.id as string;
    const qId = createRes.body.data.questions[0].id as string;

    await ProjectMember.insertMany([
      {
        analysisId: new mongoose.Types.ObjectId(analysisId),
        userId: new mongoose.Types.ObjectId(editor.user.id),
        role: 'EDITOR',
        invitedBy: new mongoose.Types.ObjectId(owner.user.id),
      },
      {
        analysisId: new mongoose.Types.ObjectId(analysisId),
        userId: new mongoose.Types.ObjectId(client.user.id),
        role: 'CLIENT_REVIEWER',
        invitedBy: new mongoose.Types.ObjectId(owner.user.id),
      },
      {
        analysisId: new mongoose.Types.ObjectId(analysisId),
        userId: new mongoose.Types.ObjectId(viewer.user.id),
        role: 'VIEWER',
        invitedBy: new mongoose.Types.ObjectId(owner.user.id),
      },
    ]);

    // PRIVATE analysis: ALL 4 roles with project access can change model; outsider is 403
    expect(
      (await editor.agent.patch(`/api/analyses/${analysisId}/model`).send({ aiModel: 'asi1' }))
        .status
    ).toBe(200);
    expect(
      (
        await client.agent
          .patch(`/api/analyses/${analysisId}/model`)
          .send({ aiModel: 'asi1-ultra' })
      ).status
    ).toBe(200);
    expect(
      (
        await viewer.agent
          .patch(`/api/analyses/${analysisId}/model`)
          .send({ aiModel: 'gemini-3.5-flash-lite' })
      ).status
    ).toBe(200);
    expect(
      (await outsider.agent.patch(`/api/analyses/${analysisId}/model`).send({ aiModel: 'asi1' }))
        .status
    ).toBe(403);

    // Unsupported model ID is rejected with 400
    expect(
      (await owner.agent.patch(`/api/analyses/${analysisId}/model`).send({ aiModel: 'bad-model' }))
        .status
    ).toBe(400);

    // Model change permission does NOT grant AI generation permission to CLIENT_REVIEWER or VIEWER
    expect(
      (
        await client.agent.post(`/api/analyses/${analysisId}/clarifications/compose`).send({
          channel: 'EMAIL',
          questionIds: [qId],
        })
      ).status
    ).toBe(403);
    expect(
      (
        await viewer.agent.post(`/api/analyses/${analysisId}/clarifications/compose`).send({
          channel: 'EMAIL',
          questionIds: [qId],
        })
      ).status
    ).toBe(403);

    // Now attach project to a workspace owned by wsOwner
    const wsRes = await wsOwner.agent.post('/api/workspaces').send({ name: 'Team WS' });
    const workspaceId = wsRes.body.data.id as string;
    await WorkspaceMember.create({
      workspaceId: new mongoose.Types.ObjectId(workspaceId),
      userId: new mongoose.Types.ObjectId(owner.user.id),
      role: 'WORKSPACE_MEMBER',
      invitedBy: new mongoose.Types.ObjectId(wsOwner.user.id),
    });
    expect(
      (
        await owner.agent
          .patch(`/api/analyses/${analysisId}/workspace/settings`)
          .send({ workspaceId })
      ).status
    ).toBe(200);

    // WORKSPACE analysis: ONLY PROJECT_OWNER can change model; EDITOR/CLIENT/VIEWER/WS_OWNER are 403
    expect(
      (await editor.agent.patch(`/api/analyses/${analysisId}/model`).send({ aiModel: 'asi1' }))
        .status
    ).toBe(403);
    expect(
      (await client.agent.patch(`/api/analyses/${analysisId}/model`).send({ aiModel: 'asi1' }))
        .status
    ).toBe(403);
    expect(
      (await viewer.agent.patch(`/api/analyses/${analysisId}/model`).send({ aiModel: 'asi1' }))
        .status
    ).toBe(403);
    expect(
      (await wsOwner.agent.patch(`/api/analyses/${analysisId}/model`).send({ aiModel: 'asi1' }))
        .status
    ).toBe(403);
    expect(
      (await owner.agent.patch(`/api/analyses/${analysisId}/model`).send({ aiModel: 'asi1-mini' }))
        .status
    ).toBe(200);

    // Collaborators still see the model with canChangeModel: false
    const viewerRead = await viewer.agent.get(`/api/analyses/${analysisId}`);
    expect(viewerRead.body.data.analysis.aiModel).toBe('asi1-mini');
    expect(viewerRead.body.data.access.permissions.canChangeModel).toBe(false);
  });

  it('fails explicitly with 503 AI_NOT_CONFIGURED when selected provider API key is missing', async () => {
    process.env.TEST_FORCE_REAL_KEY_CHECK = 'true';
    const origGemini = env.GEMINI_API_KEY;
    const origAsi = env.ASI_ONE_API_KEY;

    try {
      (env as { GEMINI_API_KEY: string }).GEMINI_API_KEY = '';
      await expect(
        generateStructuredJson({
          systemInstruction: 'test',
          userPrompt: 'test',
          model: 'gemini-3.5-flash-lite',
        })
      ).rejects.toMatchObject({ statusCode: 503, code: 'AI_NOT_CONFIGURED' });

      (env as { ASI_ONE_API_KEY: string }).ASI_ONE_API_KEY = '';
      await expect(
        generateStructuredJson({
          systemInstruction: 'test',
          userPrompt: 'test',
          model: 'asi1-mini',
        })
      ).rejects.toMatchObject({ statusCode: 503, code: 'AI_NOT_CONFIGURED' });
    } finally {
      (env as { GEMINI_API_KEY: string }).GEMINI_API_KEY = origGemini;
      (env as { ASI_ONE_API_KEY: string }).ASI_ONE_API_KEY = origAsi;
      delete process.env.TEST_FORCE_REAL_KEY_CHECK;
    }
  });
});

