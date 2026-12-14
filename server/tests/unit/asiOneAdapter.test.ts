import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  ASI_ONE_CHAT_COMPLETIONS_URL,
  ASI_ONE_MODELS,
  calculateAsiOneCostUsd,
  callAsiOneStructured,
} from '../../src/evaluation/asiOneAdapter';
import { zodToAsiStrictJsonSchema } from '../../src/evaluation/asiOneSchemaConverter';
import {
  emailDraftSchema,
  slackDraftSchema,
} from '../../src/services/ai/composerService';
import { aiQuestionsAndScopeSchema } from '../../src/services/ai/questionsAndScopeService';
import { aiRequirementResponseSchema } from '../../src/services/ai/requirementAnalysisService';

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

describe('ASI:One Schema Converter', () => {
  it('converts actual BriefReady AI schemas into strict JSON Schema with additionalProperties: false', () => {
    for (const schema of [
      aiRequirementResponseSchema,
      aiQuestionsAndScopeSchema,
      emailDraftSchema,
      slackDraftSchema,
    ]) {
      const converted = zodToAsiStrictJsonSchema(schema);
      expect(converted.type).toBe('object');
      expect(converted.additionalProperties).toBe(false);
      expect(Array.isArray(converted.required)).toBe(true);
      expect(converted.required!.length).toBe(Object.keys(converted.properties!).length);
    }
  });

  it('handles optional, nullable, nested objects, arrays, and transformed pipe schemas', () => {
    const sample = z.object({
      reqTitle: z.string().min(1),
      optionalNote: z.string().nullish(),
      priority: z
        .string()
        .transform((v) => v.toUpperCase())
        .pipe(z.enum(['HIGH', 'LOW']))
        .catch('LOW'),
      nested: z.object({
        items: z.array(z.string()),
      }),
    });

    const converted = zodToAsiStrictJsonSchema(sample);
    expect(converted.required).toEqual(['reqTitle', 'optionalNote', 'priority', 'nested']);
    expect(converted.properties?.optionalNote.type).toEqual(['string', 'null']);
    expect(converted.properties?.priority.anyOf).toBeDefined();
    expect(converted.properties?.nested.additionalProperties).toBe(false);
  });

  it('throws clearly on unsupported Zod constructs', () => {
    const unsupported = z.object({ dict: z.record(z.string()) });
    expect(() => zodToAsiStrictJsonSchema(unsupported)).toThrow(/Unsupported Zod schema type/);
  });
});

describe('ASI:One Evaluation Adapter (Mocked HTTP)', () => {
  const testSchema = z.object({
    subject: z.string().min(1),
    body: z.string().min(1),
  });

  it('fails safely with MISSING_API_KEY when ASI_ONE_API_KEY is absent', async () => {
    const prev = process.env.ASI_ONE_API_KEY;
    delete process.env.ASI_ONE_API_KEY;

    const res = await callAsiOneStructured({
      model: 'asi1',
      systemInstruction: 'sys',
      userPrompt: 'usr',
      schema: testSchema,
      schemaName: 'test_draft',
      apiKey: '',
    });

    process.env.ASI_ONE_API_KEY = prev;
    expect(res.ok).toBe(false);
    expect(res.errorCategory).toBe('MISSING_API_KEY');
    expect(res.httpStatus).toBe(503);
  });

  it.each(ASI_ONE_MODELS)(
    'sends strict request, auth header without leaking key, and parses usage for %s',
    async (model) => {
      const secret = 'sk-test-secret-key-do-not-leak';
      const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
        expect(String(url)).toBe(ASI_ONE_CHAT_COMPLETIONS_URL);
        const headers = init?.headers as Record<string, string>;
        expect(headers.Authorization).toBe(`Bearer ${secret}`);
        const parsedBody = JSON.parse(String(init?.body));
        expect(parsedBody.model).toBe(model);
        expect(parsedBody.response_format.type).toBe('json_schema');
        expect(parsedBody.response_format.json_schema.strict).toBe(true);

        return jsonResponse({
          choices: [{ message: { content: JSON.stringify({ subject: 'Hello', body: 'World' }) } }],
          usage: {
            prompt_tokens: 1000,
            completion_tokens: 500,
            total_tokens: 1500,
            prompt_tokens_details: { cached_tokens: 200 },
            completion_tokens_details: { reasoning_tokens: 150 },
          },
        });
      });

      const res = await callAsiOneStructured({
        model,
        systemInstruction: 'sys',
        userPrompt: 'usr',
        schema: testSchema,
        schemaName: 'test_draft',
        apiKey: secret,
        fetchFn: fetchMock as unknown as typeof fetch,
      });

      expect(res.ok).toBe(true);
      expect(res.data).toEqual({ subject: 'Hello', body: 'World' });
      expect(res.usage).toEqual({
        promptTokens: 1000,
        completionTokens: 500,
        totalTokens: 1500,
        cachedPromptTokens: 200,
        reasoningTokens: 150,
      });
      expect(res.costStatus).toBe('MEASURED_USAGE');
      expect(res.estimatedCostUsd).toBe(calculateAsiOneCostUsd(model, res.usage));
      expect(JSON.stringify(res)).not.toContain(secret);
    }
  );

  it('handles missing usage metadata gracefully without inventing token counts', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        choices: [{ message: { content: JSON.stringify({ subject: 'Hi', body: 'There' }) } }],
      })
    );

    const res = await callAsiOneStructured({
      model: 'asi1-mini',
      systemInstruction: 'sys',
      userPrompt: 'usr',
      schema: testSchema,
      schemaName: 'test_draft',
      apiKey: 'sk-mock-123456',
      fetchFn: fetchMock as unknown as typeof fetch,
    });

    expect(res.ok).toBe(true);
    expect(res.usage).toBeNull();
    expect(res.estimatedCostUsd).toBeNull();
    expect(res.costStatus).toBe('UNAVAILABLE');
  });

  it('does not retry 401 auth or 402 billing failures and sanitizes echoed secrets', async () => {
    const secret = 'sk-super-secret-999999';
    for (const [status, expectedCategory] of [
      [401, 'AUTH_ERROR'],
      [402, 'BILLING_ERROR'],
    ] as const) {
      const fetchMock = vi.fn(async () =>
        jsonResponse({ error: `Rejected token Bearer ${secret} (${secret})` }, status)
      );
      const res = await callAsiOneStructured({
        model: 'asi1',
        systemInstruction: 'sys',
        userPrompt: 'usr',
        schema: testSchema,
        schemaName: 'test_draft',
        apiKey: secret,
        maxRetries: 2,
        fetchFn: fetchMock as unknown as typeof fetch,
        sleepFn: async () => {},
      });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(res.ok).toBe(false);
      expect(res.retryCount).toBe(0);
      expect(res.errorCategory).toBe(expectedCategory);
      expect(res.errorMessage).not.toContain(secret);
    }
  });

  it('retries 429 with Retry-After and 502 transient errors up to maxRetries', async () => {
    const sleepCalls: number[] = [];
    let attempt = 0;
    const fetchMock = vi.fn(async () => {
      attempt += 1;
      if (attempt === 1) {
        return jsonResponse({ error: 'rate limited' }, 429, { 'retry-after': '1' });
      }
      if (attempt === 2) {
        return jsonResponse({ error: 'bad gateway' }, 502);
      }
      return jsonResponse({
        choices: [{ message: { content: JSON.stringify({ subject: 'OK', body: 'Done' }) } }],
      });
    });

    const res = await callAsiOneStructured({
      model: 'asi1',
      systemInstruction: 'sys',
      userPrompt: 'usr',
      schema: testSchema,
      schemaName: 'test_draft',
      apiKey: 'sk-mock-123456',
      maxRetries: 2,
      fetchFn: fetchMock as unknown as typeof fetch,
      sleepFn: async (ms) => {
        sleepCalls.push(ms);
      },
    });

    expect(res.ok).toBe(true);
    expect(res.retryCount).toBe(2);
    expect(sleepCalls[0]).toBe(1000);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('handles timeout via AbortError and stops after bounded retries', async () => {
    const fetchMock = vi.fn(async () => {
      const err = new Error('The operation was aborted');
      err.name = 'AbortError';
      throw err;
    });

    const res = await callAsiOneStructured({
      model: 'asi1-ultra',
      systemInstruction: 'sys',
      userPrompt: 'usr',
      schema: testSchema,
      schemaName: 'test_draft',
      apiKey: 'sk-mock-123456',
      maxRetries: 1,
      timeoutMs: 10,
      fetchFn: fetchMock as unknown as typeof fetch,
      sleepFn: async () => {},
    });

    expect(res.ok).toBe(false);
    expect(res.errorCategory).toBe('TIMEOUT');
    expect(res.retryCount).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('flags malformed JSON and Zod validation failures without retrying', async () => {
    const malformedFetch = vi.fn(async () =>
      jsonResponse({ choices: [{ message: { content: '{not-json' } }] })
    );
    const malformedRes = await callAsiOneStructured({
      model: 'asi1-mini',
      systemInstruction: 'sys',
      userPrompt: 'usr',
      schema: testSchema,
      schemaName: 'test_draft',
      apiKey: 'sk-mock-123456',
      maxRetries: 2,
      fetchFn: malformedFetch as unknown as typeof fetch,
      sleepFn: async () => {},
    });
    expect(malformedFetch).toHaveBeenCalledTimes(1);
    expect(malformedRes.jsonParsed).toBe(false);
    expect(malformedRes.errorCategory).toBe('MALFORMED_JSON');

    const invalidSchemaFetch = vi.fn(async () =>
      jsonResponse({ choices: [{ message: { content: JSON.stringify({ subject: '' }) } }] })
    );
    const invalidRes = await callAsiOneStructured({
      model: 'asi1-mini',
      systemInstruction: 'sys',
      userPrompt: 'usr',
      schema: testSchema,
      schemaName: 'test_draft',
      apiKey: 'sk-mock-123456',
      maxRetries: 2,
      fetchFn: invalidSchemaFetch as unknown as typeof fetch,
      sleepFn: async () => {},
    });
    expect(invalidSchemaFetch).toHaveBeenCalledTimes(1);
    expect(invalidRes.jsonParsed).toBe(true);
    expect(invalidRes.schemaValid).toBe(false);
    expect(invalidRes.errorCategory).toBe('SCHEMA_VALIDATION');
  });

  it('blocks retries when httpAttemptGuard is exhausted and does not count blocked retries as HTTP attempts', async () => {
    let attemptsMade = 0;
    const maxAttempts = 1;
    const fetchMock = vi.fn(async () => jsonResponse({ error: 'rate limited' }, 429));

    const res = await callAsiOneStructured({
      model: 'asi1',
      systemInstruction: 'sys',
      userPrompt: 'usr',
      schema: testSchema,
      schemaName: 'test_draft',
      apiKey: 'sk-mock-123456',
      maxRetries: 2,
      httpAttemptGuard: {
        canAttempt: () => attemptsMade < maxAttempts,
        recordAttempt: () => {
          attemptsMade += 1;
        },
      },
      fetchFn: fetchMock as unknown as typeof fetch,
      sleepFn: async () => {},
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(attemptsMade).toBe(1);
    expect(res.ok).toBe(false);
    expect(res.httpAttempts).toBe(1);
    expect(res.errorCategory).toBe('HTTP_ATTEMPT_LIMIT_REACHED');
  });
});
