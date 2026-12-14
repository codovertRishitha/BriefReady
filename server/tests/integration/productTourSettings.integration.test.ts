import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.TEST_GEMINI_MOCK = 'true';
  process.env.AI_PROVIDER = 'mock';
});

import app from '../../src/app';
import { User } from '../../src/models/User';
import { UserSettings } from '../../src/models/UserSettings';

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
  return { agent, body: res.body.data };
}

describe('Phase 6 — Product Tour User-Scoped Persistence', () => {
  beforeAll(async () => {
    await mongoose.connect(testDbUri);
  });

  beforeEach(async () => {
    await Promise.all([User.deleteMany({}), UserSettings.deleteMany({})]);
  });

  afterAll(async () => {
    await mongoose.disconnect();
  });

  it('provisions default not_started productTour state and persists updates across logout/login', async () => {
    const { agent, body } = await registerUser('Tour User A', 'toura@example.com');
    expect(body.settings.productTour).toMatchObject({
      hasSeen: false,
      status: 'not_started',
      currentChapter: 1,
      currentStep: 1,
      completedChapters: [],
    });

    const patchRes = await agent.patch('/api/settings').send({
      productTour: {
        hasSeen: true,
        status: 'paused',
        currentChapter: 2,
        currentStep: 4,
        completedChapters: [1],
      },
    });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.settings.productTour).toMatchObject({
      hasSeen: true,
      status: 'paused',
      currentChapter: 2,
      currentStep: 4,
      completedChapters: [1],
    });

    await agent.post('/api/auth/logout');

    const loginRes = await agent.post('/api/auth/login').send({
      email: 'toura@example.com',
      password: 'StrongPassword123!',
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.settings.productTour).toMatchObject({
      hasSeen: true,
      status: 'paused',
      currentChapter: 2,
      currentStep: 4,
      completedChapters: [1],
    });

    const meRes = await agent.get('/api/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.settings.productTour).toMatchObject({
      hasSeen: true,
      status: 'paused',
      currentChapter: 2,
      currentStep: 4,
      completedChapters: [1],
    });
  });

  it('isolates productTour state strictly per authenticated user', async () => {
    const { agent: agentA } = await registerUser('User A', 'usera@example.com');
    await agentA.patch('/api/settings').send({
      productTour: {
        hasSeen: true,
        status: 'completed',
        currentChapter: 4,
        currentStep: 12,
        completedChapters: [1, 2, 3, 4],
      },
    });

    const { agent: agentB, body: bodyB } = await registerUser('User B', 'userb@example.com');
    expect(bodyB.settings.productTour).toMatchObject({
      hasSeen: false,
      status: 'not_started',
      currentChapter: 1,
      currentStep: 1,
      completedChapters: [],
    });

    const meB = await agentB.get('/api/auth/me');
    expect(meB.status).toBe(200);
    expect(meB.body.data.settings.productTour.status).toBe('not_started');
    expect(meB.body.data.settings.productTour.hasSeen).toBe(false);
  });

  it('rejects invalid productTour payloads with 400 validation error', async () => {
    const { agent } = await registerUser('Invalid Payload User', 'invalid@example.com');

    const badStepRes = await agent.patch('/api/settings').send({
      productTour: {
        hasSeen: true,
        status: 'in_progress',
        currentChapter: 1,
        currentStep: 99,
        completedChapters: [],
      },
    });
    expect(badStepRes.status).toBe(400);

    const badStatusRes = await agent.patch('/api/settings').send({
      productTour: {
        hasSeen: true,
        status: 'unknown_status',
        currentChapter: 1,
        currentStep: 1,
        completedChapters: [],
      },
    });
    expect(badStatusRes.status).toBe(400);
  });
});
