import { afterEach, describe, expect, it, vi } from 'vitest';
import { verifyEvidenceQuote } from '../../src/services/ai/requirementAnalysisService';
import {
  buildDeterministicQuestionsAndScope,
  buildDeterministicRequirementAnalysis,
} from '../../src/services/ai/mockProvider';

describe('AI Provider Configuration & Offline Mock Provider', () => {
  afterEach(() => {
    vi.resetModules();
    delete process.env.TEST_GEMINI_MOCK;
    process.env.AI_PROVIDER = 'gemini';
    process.env.NODE_ENV = 'test';
    process.env.GEMINI_API_KEY = '';
  });

  it('rejects invalid AI_PROVIDER values and unsafe production mock mode in envSchema', async () => {
    const { envSchema } = await import('../../src/config/env');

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

  it('selects explicit mock provider without calling Gemini SDK or external network', async () => {
    process.env.AI_PROVIDER = 'mock';
    process.env.GEMINI_API_KEY = '';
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
    );
    const qAndS = buildDeterministicQuestionsAndScope(
      `<CLIENT_REQUEST>${reqText}</CLIENT_REQUEST>\nVALIDATED_REQUIREMENT_ANALYSIS:\n${JSON.stringify(
        analysis
      )}\nDEPENDENCY_IMPACT_ANALYSIS:\n[]`
    );

    expect(qAndS.questions.length).toBeGreaterThan(0);
    expect(qAndS.coreScope.length).toBeGreaterThan(0);
    expect(qAndS.optionalRecommendations.length).toBeGreaterThan(0);
    expect(qAndS.finalBrief).toContain('# Project Brief:');
  });
});
