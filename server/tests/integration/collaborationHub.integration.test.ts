import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.TEST_GEMINI_MOCK = 'true';
  process.env.AI_PROVIDER = 'mock';
});

import app from '../../src/app';
import { Analysis } from '../../src/models/Analysis';
import { ProjectAccessRequest } from '../../src/models/ProjectAccessRequest';
import { ProjectMember } from '../../src/models/ProjectMember';
import { User } from '../../src/models/User';
import { Workspace } from '../../src/models/Workspace';
import { WorkspaceMember } from '../../src/models/WorkspaceMember';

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

describe('Milestone B — Global Collaboration Hub (Integration)', () => {
  beforeAll(async () => {
    process.env.AI_PROVIDER = 'mock';
    await mongoose.connect(testDbUri);
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Analysis.deleteMany({}),
      ProjectMember.deleteMany({}),
      ProjectAccessRequest.deleteMany({}),
      Workspace.deleteMany({}),
      WorkspaceMember.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await mongoose.disconnect();
  });

  it('requires authentication', async () => {
    const res = await request(app).get('/api/collaboration/hub');
    expect(res.status).toBe(401);
  });

  it('returns owned, shared, and workspace projects while enforcing project-level permissions and request visibility', async () => {
    const owner = await registerUser('Owner', 'owner@hub.test');
    const editor = await registerUser('Editor', 'editor@hub.test');
    const requester = await registerUser('Requester', 'requester@hub.test');
    const outsiderWsOwner = await registerUser('WsOwner', 'wsowner@hub.test');

    // Empty state for a fresh user
    const emptyRes = await outsiderWsOwner.agent.get('/api/collaboration/hub');
    expect(emptyRes.status).toBe(200);
    expect(emptyRes.body.data.projects).toEqual([]);
    expect(emptyRes.body.data.pendingAccessRequests).toEqual([]);

    // Workspace owned by outsiderWsOwner, with owner + requester as members
    const ws = await Workspace.create({
      name: 'Design Studio',
      ownerId: outsiderWsOwner.user.id,
    });
    await WorkspaceMember.insertMany([
      {
        workspaceId: ws._id,
        userId: outsiderWsOwner.user.id,
        role: 'WORKSPACE_OWNER',
        invitedBy: outsiderWsOwner.user.id,
      },
      {
        workspaceId: ws._id,
        userId: owner.user.id,
        role: 'WORKSPACE_MEMBER',
        invitedBy: outsiderWsOwner.user.id,
      },
      {
        workspaceId: ws._id,
        userId: requester.user.id,
        role: 'WORKSPACE_MEMBER',
        invitedBy: outsiderWsOwner.user.id,
      },
    ]);

    // Project 1: Private project owned by owner
    const p1 = await Analysis.create({
      userId: owner.user.id,
      projectTitle: 'Private Alpha',
      originalRequest: 'Build a private portal for client alpha.',
      status: 'DRAFT',
    });

    // Project 2: Workspace project owned by owner, shared with editor as EDITOR
    const p2 = await Analysis.create({
      userId: owner.user.id,
      workspaceId: ws._id,
      projectTitle: 'Workspace Beta',
      originalRequest: 'Build a shared workspace project beta.',
      status: 'IN_REVIEW',
    });
    await ProjectMember.create({
      analysisId: p2._id,
      userId: editor.user.id,
      role: 'EDITOR',
      invitedBy: owner.user.id,
    });

    // Pending access request on p2 from requester
    await ProjectAccessRequest.create({
      analysisId: p2._id,
      workspaceId: ws._id,
      userId: requester.user.id,
      status: 'PENDING',
      message: 'Please grant me reviewer access',
    });

    // 1. Owner sees both p1 and p2 + the pending access request on p2
    const ownerHub = await owner.agent.get('/api/collaboration/hub');
    expect(ownerHub.status).toBe(200);
    expect(ownerHub.body.data.projects).toHaveLength(2);
    const p2ForOwner = ownerHub.body.data.projects.find(
      (p: { id: string }) => p.id === String(p2._id)
    );
    expect(p2ForOwner.memberRole).toBe('PROJECT_OWNER');
    expect(p2ForOwner.isOwner).toBe(true);
    expect(p2ForOwner.workspaceName).toBe('Design Studio');
    expect(p2ForOwner.pendingRequestCount).toBe(1);
    expect(ownerHub.body.data.pendingAccessRequests).toHaveLength(1);
    expect(ownerHub.body.data.pendingAccessRequests[0].projectTitle).toBe('Workspace Beta');
    expect(ownerHub.body.data.pendingAccessRequests[0].user.email).toBe('requester@hub.test');

    // 2. Editor sees ONLY p2 (shared with them), NOT p1, and does NOT see pendingAccessRequests (not owner)
    const editorHub = await editor.agent.get('/api/collaboration/hub');
    expect(editorHub.status).toBe(200);
    expect(editorHub.body.data.projects).toHaveLength(1);
    expect(editorHub.body.data.projects[0].id).toBe(String(p2._id));
    expect(editorHub.body.data.projects[0].memberRole).toBe('EDITOR');
    expect(editorHub.body.data.projects[0].isOwner).toBe(false);
    expect(editorHub.body.data.pendingAccessRequests).toEqual([]);

    // 3. Workspace Owner who is NOT a ProjectMember on p2 does NOT see p2 or its access request
    const wsOwnerHub = await outsiderWsOwner.agent.get('/api/collaboration/hub');
    expect(wsOwnerHub.status).toBe(200);
    expect(wsOwnerHub.body.data.projects).toEqual([]);
    expect(wsOwnerHub.body.data.pendingAccessRequests).toEqual([]);

    // 4. Unauthorized direct access to p2 collaboration endpoint remains blocked
    const forbiddenCollab = await outsiderWsOwner.agent.get(
      `/api/analyses/${String(p2._id)}/workspace`
    );
    expect(forbiddenCollab.status).toBe(403);
  });
});
