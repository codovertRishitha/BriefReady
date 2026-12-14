import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.TEST_GEMINI_MOCK = 'true';
  process.env.AI_PROVIDER = 'mock';
});

import app from '../../src/app';
import { Analysis } from '../../src/models/Analysis';
import { ClarificationQuestion } from '../../src/models/ClarificationQuestion';
import { ProjectInvitation } from '../../src/models/ProjectInvitation';
import { ProjectMember } from '../../src/models/ProjectMember';
import { User } from '../../src/models/User';
import { Workspace } from '../../src/models/Workspace';
import { WorkspaceInvitation } from '../../src/models/WorkspaceInvitation';
import { WorkspaceJoinRequest } from '../../src/models/WorkspaceJoinRequest';
import { WorkspaceMember } from '../../src/models/WorkspaceMember';
import { ProjectAccessRequest } from '../../src/models/ProjectAccessRequest';
import { migrateLegacyProjectRoles } from '../../src/scripts/migrateProjectRoles';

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
  return { agent, user: res.body.data.user as { id: string; email: string; name: string } };
}

describe('Milestone 2 — Two-Tier Workspace Architecture & Security (Integration)', () => {
  beforeAll(async () => {
    process.env.AI_PROVIDER = 'mock';
    await mongoose.connect(testDbUri);
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Analysis.deleteMany({}),
      ClarificationQuestion.deleteMany({}),
      ProjectMember.deleteMany({}),
      ProjectInvitation.deleteMany({}),
      ProjectAccessRequest.deleteMany({}),
      Workspace.deleteMany({}),
      WorkspaceMember.deleteMany({}),
      WorkspaceInvitation.deleteMany({}),
      WorkspaceJoinRequest.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await mongoose.disconnect();
  });

  it('enforces strict two-tier isolation: Workspace Owner/Admin CANNOT access ungranted projects', async () => {
    const owner = await registerUser('WS Owner', 'wsowner@example.com');
    const admin = await registerUser('WS Admin', 'wsadmin@example.com');
    const member = await registerUser('WS Member', 'wsmember@example.com');
    const outsider = await registerUser('Outsider', 'outsider@example.com');

    // Owner creates workspace
    const wsRes = await owner.agent.post('/api/workspaces').send({
      name: 'Alpha Studio',
      description: 'Client delivery workspace',
    });
    expect(wsRes.status).toBe(201);
    const workspaceId = wsRes.body.data.id as string;
    expect(wsRes.body.data.role).toBe('WORKSPACE_OWNER');

    // Invite Admin & Member by email
    const adminInv = await owner.agent.post(`/api/workspaces/${workspaceId}/invitations`).send({
      email: 'wsadmin@example.com',
      role: 'WORKSPACE_ADMIN',
    });
    expect(adminInv.status).toBe(201);

    // Duplicate active invite for same email is blocked
    const dupInv = await owner.agent.post(`/api/workspaces/${workspaceId}/invitations`).send({
      email: 'wsadmin@example.com',
      role: 'WORKSPACE_MEMBER',
    });
    expect(dupInv.status).toBe(409);

    // Outsider cannot accept Admin's email invitation
    const wrongUserAccept = await outsider.agent
      .post('/api/workspaces/invitations/accept')
      .send({ token: adminInv.body.data.inviteToken });
    expect(wrongUserAccept.status).toBe(403);

    // Admin accepts their invitation
    const adminAccept = await admin.agent
      .post('/api/workspaces/invitations/accept')
      .send({ token: adminInv.body.data.inviteToken });
    expect(adminAccept.status).toBe(200);
    expect(adminAccept.body.data.role).toBe('WORKSPACE_ADMIN');

    // Admin generates shareable join link; Member requests to join
    const joinLink = await admin.agent
      .post(`/api/workspaces/${workspaceId}/invite-link`)
      .send({ expiresInHours: 48 });
    expect(joinLink.status).toBe(201);
    const joinToken = joinLink.body.data.joinToken as string;

    const preview = await member.agent.get(`/api/workspaces/join/${joinToken}`);
    expect(preview.status).toBe(200);
    expect(preview.body.data.workspace.name).toBe('Alpha Studio');

    const reqJoin = await member.agent
      .post(`/api/workspaces/join/${joinToken}`)
      .send({ message: 'Joining for Q1 project' });
    expect(reqJoin.status).toBe(201);
    const joinReqId = reqJoin.body.data.joinRequest.id as string;

    // Admin approves join request as WORKSPACE_MEMBER
    const approve = await admin.agent
      .post(`/api/workspaces/${workspaceId}/join-requests/${joinReqId}/review`)
      .send({ action: 'APPROVE', role: 'WORKSPACE_MEMBER' });
    expect(approve.status).toBe(200);

    // Admin CANNOT delete workspace, transfer ownership, or promote to owner
    expect((await admin.agent.delete(`/api/workspaces/${workspaceId}`)).status).toBe(403);
    expect(
      (
        await admin.agent.post(`/api/workspaces/${workspaceId}/transfer-ownership`).send({
          targetUserId: admin.user.id,
        })
      ).status
    ).toBe(403);

    // Member creates a project and attaches it to Alpha Studio
    const projRes = await member.agent.post('/api/analyses').send({
      originalRequest:
        'Confidential member project with Stripe payments and admin dashboard requirements.',
    });
    expect(projRes.status).toBe(201);
    const analysisId = projRes.body.data.analysis.id as string;

    const attach = await member.agent
      .patch(`/api/analyses/${analysisId}/workspace/settings`)
      .send({ workspaceId });
    expect(attach.status).toBe(200);

    // CRITICAL: Neither WS Owner nor WS Admin can read Member's project without explicit grant!
    expect((await owner.agent.get(`/api/analyses/${analysisId}`)).status).toBe(403);
    expect((await admin.agent.get(`/api/analyses/${analysisId}`)).status).toBe(403);
    expect((await outsider.agent.get(`/api/workspaces/${workspaceId}`)).status).toBe(403);

    // WS Owner sees metadata in discoverableProjects, NOT accessibleProjects
    const wsDetailOwner = await owner.agent.get(`/api/workspaces/${workspaceId}`);
    expect(wsDetailOwner.status).toBe(200);
    expect(wsDetailOwner.body.data.accessibleProjects).toHaveLength(0);
    expect(wsDetailOwner.body.data.discoverableProjects).toHaveLength(1);
    expect(wsDetailOwner.body.data.discoverableProjects[0].originalRequest).toBeUndefined();

    // WS Owner requests access; Member approves as CLIENT_REVIEWER
    const accessReq = await owner.agent
      .post(`/api/workspaces/${workspaceId}/projects/${analysisId}/request-access`)
      .send({ message: 'Need to review scope' });
    expect(accessReq.status).toBe(201);
    const accessReqId = accessReq.body.data.accessRequest.id as string;

    const approveAccess = await member.agent
      .post(`/api/analyses/${analysisId}/workspace/access-requests/${accessReqId}/review`)
      .send({ action: 'APPROVE', role: 'CLIENT_REVIEWER' });
    expect(approveAccess.status).toBe(200);

    // CLIENT_REVIEWER can read, answer unresolved question, comment, approve scope
    const detail = await owner.agent.get(`/api/analyses/${analysisId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.access.role).toBe('CLIENT_REVIEWER');
    const qId = detail.body.data.questions[0].id as string;

    const answer = await owner.agent
      .post(`/api/analyses/${analysisId}/questions/${qId}/answer`)
      .send({ response: 'We will use Stripe Checkout.' });
    expect(answer.status).toBe(200);
    expect(answer.body.data.clientResponse).toBe('We will use Stripe Checkout.');
    expect(answer.body.data.clientRespondedBy?.email).toBe('wsowner@example.com');
    expect(answer.body.data.clientRespondedAt).toBeTruthy();

    // CLIENT_REVIEWER can edit their own answer while unresolved
    const editAnswer = await owner.agent
      .post(`/api/analyses/${analysisId}/questions/${qId}/answer`)
      .send({ response: 'Updated: Stripe Checkout + Apple Pay.' });
    expect(editAnswer.status).toBe(200);
    expect(editAnswer.body.data.clientResponse).toBe('Updated: Stripe Checkout + Apple Pay.');

    // Owner resolves the question -> CLIENT_REVIEWER can no longer edit the answer
    const resolveRes = await member.agent
      .patch(`/api/analyses/${analysisId}/questions`)
      .send({ id: qId, resolved: true });
    expect(resolveRes.status).toBe(200);
    const editResolved = await owner.agent
      .post(`/api/analyses/${analysisId}/questions/${qId}/answer`)
      .send({ response: 'Should be blocked after resolution.' });
    expect(editResolved.status).toBe(403);

    // CLIENT_REVIEWER CANNOT modify requirements or trigger AI composer
    expect(
      (
        await owner.agent
          .patch(`/api/analyses/${analysisId}`)
          .send({ projectTitle: 'Unauthorized Rename' })
      ).status
    ).toBe(403);
    expect(
      (
        await owner.agent.post(`/api/analyses/${analysisId}/clarifications/compose`).send({
          channel: 'EMAIL',
          questionIds: [qId],
        })
      ).status
    ).toBe(403);

    // Grant Admin as VIEWER: read-only, cannot comment or answer or record decisions
    const grantViewer = await member.agent
      .post(`/api/analyses/${analysisId}/workspace/members`)
      .send({ userId: admin.user.id, role: 'VIEWER' });
    expect(grantViewer.status).toBe(201);

    expect((await admin.agent.get(`/api/analyses/${analysisId}`)).status).toBe(200);
    expect(
      (
        await admin.agent.post(`/api/analyses/${analysisId}/workspace/comments`).send({
          body: 'Should be blocked for viewer',
        })
      ).status
    ).toBe(403);
    expect(
      (
        await admin.agent
          .post(`/api/analyses/${analysisId}/questions/${qId}/answer`)
          .send({ response: 'Blocked' })
      ).status
    ).toBe(403);

    // Deleting the workspace preserves Member's project as private (workspaceId: null)
    const delWs = await owner.agent.delete(`/api/workspaces/${workspaceId}`);
    expect(delWs.status).toBe(200);
    const preserved = await Analysis.findById(analysisId);
    expect(preserved).not.toBeNull();
    expect(preserved!.workspaceId).toBeNull();
  });

  it('migrates legacy ProjectMember and ProjectInvitation roles idempotently', async () => {
    const u1 = await registerUser('Legacy Owner', 'legacy1@example.com');
    const u2 = await registerUser('Legacy Team', 'legacy2@example.com');
    const u3 = await registerUser('Legacy Client', 'legacy3@example.com');

    const analysis = await Analysis.create({
      userId: new mongoose.Types.ObjectId(u1.user.id),
      projectTitle: 'Legacy Project',
      originalRequest: 'Legacy project request text for role migration verification.',
    });

    await ProjectMember.collection.insertMany([
      {
        analysisId: analysis._id,
        userId: new mongoose.Types.ObjectId(u2.user.id),
        role: 'TEAM_MEMBER',
        invitedBy: new mongoose.Types.ObjectId(u1.user.id),
        joinedAt: new Date(),
      },
      {
        analysisId: analysis._id,
        userId: new mongoose.Types.ObjectId(u3.user.id),
        role: 'CLIENT',
        invitedBy: new mongoose.Types.ObjectId(u1.user.id),
        joinedAt: new Date(),
      },
    ]);

    await ProjectInvitation.collection.insertOne({
      analysisId: analysis._id,
      tokenHash: 'legacy-token-hash-1234567890',
      role: 'TEAM_MEMBER',
      createdBy: new mongoose.Types.ObjectId(u1.user.id),
      expiresAt: new Date(Date.now() + 86400000),
    });

    // Dry-run does not mutate
    const dryRun = await migrateLegacyProjectRoles(true);
    expect(dryRun.membersMatched).toBe(2);
    expect(dryRun.membersUpdated).toBe(0);
    expect(dryRun.invitationsMatched).toBe(1);
    expect(dryRun.invitationsUpdated).toBe(0);

    // Apply converts all legacy values
    const applied = await migrateLegacyProjectRoles(false);
    expect(applied.membersUpdated).toBe(2);
    expect(applied.invitationsUpdated).toBe(1);

    const m2 = await ProjectMember.findOne({ analysisId: analysis._id, userId: u2.user.id });
    const m3 = await ProjectMember.findOne({ analysisId: analysis._id, userId: u3.user.id });
    expect(m2?.role).toBe('EDITOR');
    expect(m3?.role).toBe('CLIENT_REVIEWER');

    // Second apply is a no-op (idempotent)
    const rerun = await migrateLegacyProjectRoles(false);
    expect(rerun.membersMatched).toBe(0);
    expect(rerun.membersUpdated).toBe(0);
    expect(rerun.invitationsMatched).toBe(0);
    expect(rerun.invitationsUpdated).toBe(0);
  });
});
