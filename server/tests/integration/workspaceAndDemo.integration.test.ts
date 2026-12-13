import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { clearTestDb, connectTestDb, disconnectTestDb } from '../helpers/testDb';

process.env.TEST_GEMINI_MOCK = 'true';

import app from '../../src/app';

async function registerUser(name: string, email: string) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/register').send({
    name,
    email,
    password: 'Password123!',
    confirmPassword: 'Password123!',
  });
  expect(res.status).toBe(201);
  return { agent, userId: res.body.data.user.id as string };
}

describe('Phase 5 Workspace Collaboration & Phase 5.1 Judge Demo (Integration)', () => {
  beforeAll(async () => {
    process.env.AI_PROVIDER = 'mock';
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it('enforces invitation, comment, decision, and role-based permissions across OWNER, CLIENT, and TEAM_MEMBER', async () => {
    const owner = await registerUser('Owner User', 'owner@example.com');
    const client = await registerUser('Client User', 'client@example.com');
    const member = await registerUser('Team Member', 'member@example.com');
    const outsider = await registerUser('Outsider', 'outsider@example.com');

    const createRes = await owner.agent.post('/api/analyses').send({
      originalRequest:
        'Build a clothing brand e-commerce store with catalog, cart, and Stripe checkout.',
    });
    expect(createRes.status).toBe(201);
    const analysisId = createRes.body.data.analysis.id as string;
    const scopeItemId = createRes.body.data.scopeItems[0].id as string;

    // Outsider denied
    const outsiderGet = await outsider.agent.get(`/api/analyses/${analysisId}/workspace`);
    expect(outsiderGet.status).toBe(403);
    expect((await outsider.agent.get(`/api/analyses/${analysisId}`)).status).toBe(403);

    // Owner invites CLIENT and TEAM_MEMBER
    const clientInviteRes = await owner.agent
      .post(`/api/analyses/${analysisId}/workspace/invitations`)
      .send({ role: 'CLIENT', expiresInHours: 24 });
    expect(clientInviteRes.status).toBe(201);
    const clientToken = clientInviteRes.body.data.inviteToken as string;

    const memberInviteRes = await owner.agent
      .post(`/api/analyses/${analysisId}/workspace/invitations`)
      .send({ role: 'TEAM_MEMBER', expiresInHours: 24 });
    expect(memberInviteRes.status).toBe(201);
    const memberToken = memberInviteRes.body.data.inviteToken as string;

    // Accept invitations
    const acceptClient = await client.agent
      .post('/api/invitations/accept')
      .send({ token: clientToken });
    expect(acceptClient.status).toBe(200);
    expect(acceptClient.body.data.role).toBe('CLIENT');

    // Reusing client token by another account is rejected
    const reuseByOutsider = await outsider.agent
      .post('/api/invitations/accept')
      .send({ token: clientToken });
    expect(reuseByOutsider.status).toBe(403);

    const acceptMember = await member.agent
      .post('/api/invitations/accept')
      .send({ token: memberToken });
    expect(acceptMember.status).toBe(200);
    expect(acceptMember.body.data.role).toBe('TEAM_MEMBER');

    // Client can read the invited project, sees it in list (no duplicates, no owner shareLinks),
    // and can comment & approve scope, but CANNOT invite members or mutate/delete analysis directly
    const clientReadAnalysis = await client.agent.get(`/api/analyses/${analysisId}`);
    expect(clientReadAnalysis.status).toBe(200);
    expect(clientReadAnalysis.body.data.shareLinks).toEqual([]);

    const clientList = await client.agent.get('/api/analyses');
    expect(clientList.status).toBe(200);
    const clientMatched = (clientList.body.data as Array<{ id: string; memberRole?: string }>).filter(
      (a) => a.id === analysisId
    );
    expect(clientMatched).toHaveLength(1);
    expect(clientMatched[0].memberRole).toBe('CLIENT');

    expect((await client.agent.delete(`/api/analyses/${analysisId}`)).status).toBe(403);
    expect(
      (await client.agent.patch(`/api/analyses/${analysisId}`).send({ projectTitle: 'Hijack' }))
        .status
    ).toBe(403);

    const memberReadAnalysis = await member.agent.get(`/api/analyses/${analysisId}`);
    expect(memberReadAnalysis.status).toBe(200);
    expect(memberReadAnalysis.body.data.shareLinks).toEqual([]);

    const outsiderList = await outsider.agent.get('/api/analyses');
    expect((outsiderList.body.data as Array<{ id: string }>).some((a) => a.id === analysisId)).toBe(
      false
    );

    // Client can comment and approve scope, but CANNOT invite members
    const clientComment = await client.agent
      .post(`/api/analyses/${analysisId}/workspace/comments`)
      .send({ targetType: 'GENERAL', body: 'Looks good from the client side.' });
    expect(clientComment.status).toBe(201);

    const clientApprove = await client.agent
      .post(`/api/analyses/${analysisId}/workspace/decisions`)
      .send({
        decisionType: 'SCOPE_APPROVAL',
        scopeItemId,
        summary: 'Approved core storefront scope.',
      });
    expect(clientApprove.status).toBe(201);

    const clientInviteAttempt = await client.agent
      .post(`/api/analyses/${analysisId}/workspace/invitations`)
      .send({ role: 'CLIENT' });
    expect(clientInviteAttempt.status).toBe(403);

    // Team member can comment, but CANNOT approve scope or invite members
    const memberApproveAttempt = await member.agent
      .post(`/api/analyses/${analysisId}/workspace/decisions`)
      .send({
        decisionType: 'SCOPE_APPROVAL',
        scopeItemId,
        summary: 'Unauthorized approval attempt.',
      });
    expect(memberApproveAttempt.status).toBe(403);

    const memberComment = await member.agent
      .post(`/api/analyses/${analysisId}/workspace/comments`)
      .send({ targetType: 'SCOPE', targetId: scopeItemId, body: 'API work estimated at 3 days.' });
    expect(memberComment.status).toBe(201);

    // Owner sees workspace summary and removes member
    const summaryRes = await owner.agent.get(`/api/analyses/${analysisId}/workspace`);
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.data.comments).toHaveLength(2);
    expect(summaryRes.body.data.decisions).toHaveLength(1);
    const memberRecord = (summaryRes.body.data.members as Array<{ id: string; role: string }>).find(
      (m) => m.role === 'TEAM_MEMBER'
    )!;

    const removeRes = await owner.agent.delete(
      `/api/analyses/${analysisId}/workspace/members/${memberRecord.id}`
    );
    expect(removeRes.status).toBe(200);

    const removedAccess = await member.agent.get(`/api/analyses/${analysisId}/workspace`);
    expect(removedAccess.status).toBe(403);
    expect((await member.agent.get(`/api/analyses/${analysisId}`)).status).toBe(403);

    // Revoke invite check
    const newInvite = await owner.agent
      .post(`/api/analyses/${analysisId}/workspace/invitations`)
      .send({ role: 'CLIENT' });
    const revokeRes = await owner.agent.delete(
      `/api/analyses/${analysisId}/workspace/invitations/${newInvite.body.data.invitation.id}`
    );
    expect(revokeRes.status).toBe(200);
    const acceptRevoked = await outsider.agent
      .post('/api/invitations/accept')
      .send({ token: newInvite.body.data.inviteToken });
    expect(acceptRevoked.status).toBe(403);
  });

  it('isolates multiple judge demo sessions from each other and from real users', async () => {
    const realUser = await registerUser('Real User', 'real@example.com');
    const realCreate = await realUser.agent.post('/api/analyses').send({
      originalRequest:
        'Private real user project with Stripe billing and confidential client requirements.',
    });
    expect(realCreate.status).toBe(201);
    const realAnalysisId = realCreate.body.data.analysis.id as string;

    const judgeA = request.agent(app);
    const sessionA = await judgeA.post('/api/demo/session');
    expect(sessionA.status).toBe(201);
    expect(sessionA.body.data.isDemo).toBe(true);
    const seededA = sessionA.body.data.seededAnalysisId as string;

    const judgeB = request.agent(app);
    const sessionB = await judgeB.post('/api/demo/session');
    expect(sessionB.status).toBe(201);
    const seededB = sessionB.body.data.seededAnalysisId as string;
    expect(seededA).not.toBe(seededB);

    // Judge A cannot access Judge B's project or real user's project
    expect((await judgeA.get(`/api/analyses/${seededB}`)).status).toBe(403);
    expect((await judgeA.get(`/api/analyses/${realAnalysisId}`)).status).toBe(403);

    // Judge A CAN access & reset their own demo session
    expect((await judgeA.get(`/api/analyses/${seededA}`)).status).toBe(200);
    const resetA = await judgeA.post('/api/demo/reset');
    expect(resetA.status).toBe(200);
    expect(resetA.body.data.seededAnalysisId).toBeDefined();

    // Real user CANNOT invoke demo reset
    expect((await realUser.agent.post('/api/demo/reset')).status).toBe(403);
  });
});
