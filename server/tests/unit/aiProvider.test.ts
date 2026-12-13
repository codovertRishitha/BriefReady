import { afterEach, describe, expect, it, vi } from 'vitest';
import { verifyEvidenceQuote } from '../../src/services/ai/requirementAnalysisService';
import {
  buildDeterministicQuestionsAndScope,
  buildDeterministicRequirementAnalysis,
} from '../../src/services/ai/mockProvider';

describe('AI Provider Configuration (ASI:One default, Gemini alternative, Offline mock)', () => {
  afterEach(() => {
    vi.resetModules();
    delete process.env.TEST_GEMINI_MOCK;
    delete process.env.AI_PROVIDER;
    process.env.NODE_ENV = 'test';
    process.env.GEMINI_API_KEY = '';
    process.env.ASI_ONE_API_KEY = '';
    process.env.ASI_ONE_MODEL = 'asi1-mini';
  });

  it('defaults AI_PROVIDER to asi1 / asi1-mini, rejects invalid values, and blocks production mock mode', async () => {
    const { envSchema } = await import('../../src/config/env');

    const defaults = envSchema.safeParse({
      MONGODB_URI: 'mongodb://127.0.0.1:27017/briefready_test',
      JWT_SECRET: 'super-secret-min-8',
    });
    expect(defaults.success).toBe(true);
    if (defaults.success) {
      expect(defaults.data.AI_PROVIDER).toBe('asi1');
      expect(defaults.data.ASI_ONE_MODEL).toBe('asi1-mini');
    }

    const invalidProvider = envSchema.safeParse({
      MONGODB_URI: 'mongodb://127.0.0.1:27017/briefready_test',
      JWT_SECRET: 'super-secret-min-8',
      AI_PROVIDER: 'invalid-provider',
    });
    expect(invalidProvider.success).toBe(false);

    const unsafeProdMock = envSchema.safeParse({
      MONGODB_URI: 'mongodb://127.0.0.1:27017/briefready_test',
      JWT_SECRET: 'super-secret-min-8',
      NODE_ENV: 'production',
      AI_PROVIDER: 'mock',
    });
    expect(unsafeProdMock.success).toBe(false);

    const validDevMock = envSchema.safeParse({
      MONGODB_URI: 'mongodb://127.0.0.1:27017/briefready',
      JWT_SECRET: 'super-secret-min-8',
      NODE_ENV: 'development',
      AI_PROVIDER: 'mock',
      GEMINI_API_KEY: '',
    });
    expect(validDevMock.success).toBe(true);
  });

  it('throws 503 AI_NOT_CONFIGURED when AI_PROVIDER=asi1 and ASI_ONE_API_KEY is missing (no silent fallback)', async () => {
    process.env.AI_PROVIDER = 'asi1';
    process.env.ASI_ONE_API_KEY = '';
    delete process.env.TEST_GEMINI_MOCK;
    vi.resetModules();

    const { generateStructuredJson, getActiveAiProvider } = await import(
      '../../src/services/ai/geminiClient'
    );
    expect(getActiveAiProvider()).toBe('asi1');
    await expect(
      generateStructuredJson({
        systemInstruction: 'sys',
        userPrompt: '<CLIENT_REQUEST>Build an app.</CLIENT_REQUEST>',
      })
    ).rejects.toMatchObject({
      statusCode: 503,
      code: 'AI_NOT_CONFIGURED',
    });
  });

  it('throws 503 AI_NOT_CONFIGURED when AI_PROVIDER=gemini and GEMINI_API_KEY is missing', async () => {
    process.env.AI_PROVIDER = 'gemini';
    process.env.GEMINI_API_KEY = '';
    delete process.env.TEST_GEMINI_MOCK;
    vi.resetModules();

    const { generateStructuredJson, getActiveAiProvider } = await import(
      '../../src/services/ai/geminiClient'
    );
    expect(getActiveAiProvider()).toBe('gemini');
    await expect(
      generateStructuredJson({
        systemInstruction: 'sys',
        userPrompt: '<CLIENT_REQUEST>Build an app.</CLIENT_REQUEST>',
      })
    ).rejects.toMatchObject({
      statusCode: 503,
      code: 'AI_NOT_CONFIGURED',
    });
  });

  it('selects explicit mock provider without calling external APIs', async () => {
    process.env.AI_PROVIDER = 'mock';
    process.env.GEMINI_API_KEY = '';
    process.env.ASI_ONE_API_KEY = '';
    vi.resetModules();

    const { generateStructuredJson, getActiveAiProvider } = await import(
      '../../src/services/ai/geminiClient'
    );
    expect(getActiveAiProvider()).toBe('mock');

    const res = await generateStructuredJson<{
      projectTitle: string;
      confirmedRequirements: Array<{ title: string; evidence: string }>;
    }>({
      systemInstruction: 'sys',
      userPrompt:
        '<CLIENT_REQUEST>Build a modern clinic booking portal with appointment login and email reminders.</CLIENT_REQUEST>',
    });

    expect(res.projectTitle).toContain('Clinic');
    expect(res.confirmedRequirements.length).toBeGreaterThan(0);
    for (const req of res.confirmedRequirements) {
      expect(
        verifyEvidenceQuote(
          req.evidence,
          'Build a modern clinic booking portal with appointment login and email reminders.'
        )
      ).toBe(true);
    }
  });

  it('produces input-aware questions, scope, and optional recommendations from mockProvider', () => {
    const reqText =
      'Build a SaaS dashboard with PDF document uploads and Stripe subscription billing.';
    const analysis = buildDeterministicRequirementAnalysis(
      `<CLIENT_REQUEST>${reqText}</CLIENT_REQUEST>`
    ) as {
      projectTitle: string;
      confirmedRequirements: Array<{ title: string }>;
      missingInformation: Array<{ decision: string }>;
    };
    const qs = buildDeterministicQuestionsAndScope(
      `<CLIENT_REQUEST>${reqText}</CLIENT_REQUEST>\nVALIDATED_REQUIREMENT_ANALYSIS:\n${JSON.stringify(analysis)}`
    ) as {
      questions: Array<{ question: string }>;
      coreScope: Array<{ title: string }>;
      optionalRecommendations: Array<{ title: string }>;
    };

    expect(analysis.projectTitle).toContain('SaaS');
    expect(qs.questions.length).toBeGreaterThan(0);
    expect(qs.coreScope.length).toBeGreaterThan(0);
    expect(qs.optionalRecommendations.length).toBeGreaterThan(0);
  });
});
