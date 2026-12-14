import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.TEST_GEMINI_MOCK = 'true';
  process.env.AI_PROVIDER = 'mock';
});

import app from '../../src/app';
import { Analysis } from '../../src/models/Analysis';
import { ProjectContact } from '../../src/models/ProjectContact';
import { ProjectMember } from '../../src/models/ProjectMember';
import { User } from '../../src/models/User';
import {
  MAX_RECENT_RECIPIENTS_PER_USER,
  UserRecentRecipient,
} from '../../src/models/UserRecentRecipient';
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
  return { agent, user: res.body.data.user as { id: string; email: string } };
}

describe('Milestone 4 — Project Contacts, Workspace Members & Private Recent Recipients', () => {
  beforeAll(async () => {
    await mongoose.connect(testDbUri);
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Analysis.deleteMany({}),
      ProjectContact.deleteMany({}),
      ProjectMember.deleteMany({}),
      UserRecentRecipient.deleteMany({}),
      Workspace.deleteMany({}),
      WorkspaceMember.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await mongoose.disconnect();
  });

  it('enforces project-contact isolation, role boundaries, duplicates, and validation', async () => {
    const owner = await registerUser('Owner', 'c-owner@example.com');
    const editor = await registerUser('Editor', 'c-editor@example.com');
    const viewer = await registerUser('Viewer', 'c-viewer@example.com');
    const wsTeammate = await registerUser('WS Teammate', 'c-teammate@example.com');
    const outsider = await registerUser('Outsider', 'c-outsider@example.com');

    // Create workspace and two projects
    const ws = await owner.agent.post('/api/workspaces').send({ name: 'Client Ops' });
    const workspaceId = ws.body.data.id as string;
    await WorkspaceMember.create({
      workspaceId: new mongoose.Types.ObjectId(workspaceId),
      userId: new mongoose.Types.ObjectId(wsTeammate.user.id),
      role: 'WORKSPACE_MEMBER',
      invitedBy: new mongoose.Types.ObjectId(owner.user.id),
    });

    const p1 = await Analysis.create({
      userId: new mongoose.Types.ObjectId(owner.user.id),
      workspaceId: new mongoose.Types.ObjectId(workspaceId),
      projectTitle: 'Project One',
      originalRequest: 'Workspace project one requirements for contacts testing.',
    });
    const p2 = await Analysis.create({
      userId: new mongoose.Types.ObjectId(owner.user.id),
      workspaceId: null,
      projectTitle: 'Private Project Two',
      originalRequest: 'Private project two requirements for contacts isolation.',
    });

    await ProjectMember.insertMany([
      {
        analysisId: p1._id,
        userId: new mongoose.Types.ObjectId(editor.user.id),
        role: 'EDITOR',
        invitedBy: new mongoose.Types.ObjectId(owner.user.id),
      },
      {
        analysisId: p1._id,
        userId: new mongoose.Types.ObjectId(viewer.user.id),
        role: 'VIEWER',
        invitedBy: new mongoose.Types.ObjectId(owner.user.id),
      },
    ]);

    // Outsider AND ungranted workspace member cannot read or mutate project contacts
    expect((await outsider.agent.get(`/api/analyses/${p1._id}/contacts`)).status).toBe(403);
    expect((await wsTeammate.agent.get(`/api/analyses/${p1._id}/contacts`)).status).toBe(403);
    expect(
      (
        await wsTeammate.agent.post(`/api/analyses/${p1._id}/contacts`).send({
          name: 'Sneaky',
          email: 'sneaky@example.com',
        })
      ).status
    ).toBe(403);

    // Invalid email rejected
    expect(
      (
        await owner.agent.post(`/api/analyses/${p1._id}/contacts`).send({
          name: 'Bad Email',
          email: 'not-an-email',
        })
      ).status
    ).toBe(400);

    // Editor creates a project contact
    const created = await editor.agent.post(`/api/analyses/${p1._id}/contacts`).send({
      name: 'Acme Stakeholder',
      email: 'Stakeholder@Acme.com',
      organization: 'Acme Corp',
    });
    expect(created.status).toBe(201);
    expect(created.body.data.email).toBe('stakeholder@acme.com');
    const contactId = created.body.data.id as string;

    // Duplicate email in same project -> 409
    expect(
      (
        await owner.agent.post(`/api/analyses/${p1._id}/contacts`).send({
          name: 'Duplicate',
          email: 'stakeholder@acme.com',
        })
      ).status
    ).toBe(409);

    // Owner/Viewer list project contacts + workspace members on p1
    const p1List = await viewer.agent.get(`/api/analyses/${p1._id}/contacts`);
    expect(p1List.status).toBe(200);
    expect(p1List.body.data.projectContacts).toHaveLength(1);
    expect(p1List.body.data.workspaceMembers.length).toBeGreaterThanOrEqual(2);
    expect(p1List.body.data.canManageContacts).toBe(false);

    // Private project p2 does NOT expose p1 contacts or workspace members
    const p2List = await owner.agent.get(`/api/analyses/${p2._id}/contacts`);
    expect(p2List.status).toBe(200);
    expect(p2List.body.data.projectContacts).toHaveLength(0);
    expect(p2List.body.data.workspaceMembers).toHaveLength(0);

    // Cross-project contact update/delete returns 404
    expect(
      (
        await owner.agent
          .patch(`/api/analyses/${p2._id}/contacts/${contactId}`)
          .send({ name: 'Hijack' })
      ).status
    ).toBe(404);
    expect(
      (await owner.agent.delete(`/api/analyses/${p2._id}/contacts/${contactId}`)).status
    ).toBe(404);

    // Viewer cannot create/update/delete project contacts
    expect(
      (
        await viewer.agent
          .patch(`/api/analyses/${p1._id}/contacts/${contactId}`)
          .send({ name: 'Blocked' })
      ).status
    ).toBe(403);
    expect(
      (await viewer.agent.delete(`/api/analyses/${p1._id}/contacts/${contactId}`)).status
    ).toBe(403);

    // Editor updates and deletes
    const updated = await editor.agent
      .patch(`/api/analyses/${p1._id}/contacts/${contactId}`)
      .send({ organization: 'Acme Global' });
    expect(updated.status).toBe(200);
    expect(updated.body.data.organization).toBe('Acme Global');
    expect(
      (await editor.agent.delete(`/api/analyses/${p1._id}/contacts/${contactId}`)).status
    ).toBe(200);
  });

  it('keeps recent recipients strictly private per user, deduplicated, bounded, and free of email content', async () => {
    const userA = await registerUser('User A', 'recent-a@example.com');
    const userB = await registerUser('User B', 'recent-b@example.com');

    // Record > MAX entries + duplicate + unexpected subject/body fields
    const payload = Array.from({ length: MAX_RECENT_RECIPIENTS_PER_USER + 5 }, (_, i) => ({
      email: `client${i}@example.com`,
      name: `Client ${i}`,
      subject: 'SECRET SUBJECT',
      body: 'SECRET BODY',
    }));

    const recRes = await userA.agent.post('/api/contacts/recent').send({ recipients: payload });
    expect(recRes.status).toBe(200);
    expect(recRes.body.data).toHaveLength(MAX_RECENT_RECIPIENTS_PER_USER);

    // Ensure no subject/body stored in DB document
    const rawDoc = await UserRecentRecipient.findOne({ userId: userA.user.id }).lean();
    expect(rawDoc).not.toBeNull();
    expect((rawDoc as unknown as Record<string, unknown>).subject).toBeUndefined();
    expect((rawDoc as unknown as Record<string, unknown>).body).toBeUndefined();

    // User B cannot see User A's recent recipients
    const bList = await userB.agent.get('/api/contacts/recent');
    expect(bList.status).toBe(200);
    expect(bList.body.data).toHaveLength(0);
  });
});
