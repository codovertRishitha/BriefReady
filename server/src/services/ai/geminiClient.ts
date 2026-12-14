import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { env } from '../../config/env';
import { AppError } from '../../utils/errors';
import {
  AsiOneModel,
  callAsiOneStructured,
} from '../../evaluation/asiOneAdapter';
import { getMockAiResponse } from './mockProvider';
import { AiModelId, resolveModelSpec } from './modelRegistry';

export type AiProviderName = 'asi1' | 'gemini' | 'mock';

let cachedClient: GoogleGenAI | null = null;
let cachedKey = '';

/**
 * Resolves the active AI provider explicitly.
 * - `mock`: only when AI_PROVIDER=mock (blocked in production by env.ts)
 *   or when NODE_ENV=test && TEST_GEMINI_MOCK=true.
 * - `asi1`: default primary runtime provider (initial model: `asi1-mini`).
 * - `gemini`: preserved alternative provider.
 * Never silently falls back between providers.
 */
export function getActiveAiProvider(): AiProviderName {
  if (env.AI_PROVIDER === 'mock') {
    return 'mock';
  }
  if (env.NODE_ENV === 'test' && process.env.TEST_GEMINI_MOCK === 'true') {
    return 'mock';
  }
  return env.AI_PROVIDER;
}

function getCleanApiKey(raw?: string): string {
  return (raw || '').trim().replace(/^["']|["']$/g, '');
}

function getGeminiClient(): GoogleGenAI {
  const key = getCleanApiKey(env.GEMINI_API_KEY);
  if (!key) {
    throw new AppError(
      'GEMINI_API_KEY is not configured on the server. Set GEMINI_API_KEY, switch AI_PROVIDER=asi1, or enable explicit local mock mode with AI_PROVIDER=mock.',
      503,
      'AI_NOT_CONFIGURED'
    );
  }

  if (!cachedClient || cachedKey !== key) {
    cachedClient = new GoogleGenAI({ apiKey: key });
    cachedKey = key;
  }
  return cachedClient;
}

export interface StructuredJsonOptions {
  systemInstruction: string;
  userPrompt: string;
  temperature?: number;
  schema?: z.ZodTypeAny;
  schemaName?: string;
  model?: AiModelId;
}

const permissiveObjectSchema = z.record(z.unknown());

export async function generateStructuredJson<T>(
  options: StructuredJsonOptions
): Promise<T> {
  const forceRealCheck = process.env.TEST_FORCE_REAL_KEY_CHECK === 'true';
  const activeProvider = getActiveAiProvider();

  if (activeProvider === 'mock' && !forceRealCheck) {
    return getMockAiResponse(options.userPrompt) as T;
  }

  // Resolve provider + model strictly from the requested analysis model when provided.
  const selectedSpec = options.model ? resolveModelSpec(options.model) : null;
  const provider = selectedSpec ? selectedSpec.provider : activeProvider;

  if (provider === 'asi1') {
    const apiKey = getCleanApiKey(env.ASI_ONE_API_KEY);
    if (!apiKey) {
      throw new AppError(
        'ASI_ONE_API_KEY is not configured on the server. Set ASI_ONE_API_KEY before running analyses with an ASI:One model.',
        503,
        'AI_NOT_CONFIGURED'
      );
    }

    const model: AsiOneModel =
      (selectedSpec?.id as AsiOneModel | undefined) ?? env.ASI_ONE_MODEL ?? 'asi1-mini';
    const hasStrictSchema = Boolean(options.schema);

    const res = await callAsiOneStructured<unknown>({
      model,
      systemInstruction: options.systemInstruction,
      userPrompt: options.userPrompt,
      schema: options.schema ?? permissiveObjectSchema,
      schemaName: options.schemaName ?? 'briefready_response',
      temperature: options.temperature ?? 0.2,
      responseFormatMode: hasStrictSchema ? 'json_schema' : 'json_object',
      apiKey,
    });

    if (!res.ok) {
      if (res.errorCategory === 'MISSING_API_KEY') {
        throw new AppError(res.errorMessage || 'ASI_ONE_API_KEY is not configured.', 503, 'AI_NOT_CONFIGURED');
      }
      if (res.errorCategory === 'EMPTY_RESPONSE') {
        throw new AppError('AI returned an empty response.', 502, 'AI_EMPTY_RESPONSE');
      }
      if (res.errorCategory === 'SCHEMA_VALIDATION') {
        throw new AppError(
          res.errorMessage || 'AI returned an unexpected response structure.',
          502,
          'AI_SCHEMA_VALIDATION_ERROR'
        );
      }
      throw new AppError(
        res.errorMessage || `ASI:One AI request failed (${model}).`,
        res.httpStatus && res.httpStatus >= 400 && res.httpStatus < 600 ? res.httpStatus : 502,
        'AI_UPSTREAM_ERROR'
      );
    }

    return res.data as T;
  }

  // Alternative provider: Gemini
  const ai = getGeminiClient();
  const model = selectedSpec?.id ?? (getCleanApiKey(env.GEMINI_MODEL) || 'gemini-3.5-flash-lite');

  try {
    const response = await ai.models.generateContent({
      model,
      contents: options.userPrompt,
      config: {
        systemInstruction: options.systemInstruction,
        responseMimeType: 'application/json',
        temperature: options.temperature ?? 0.2,
      },
    });

    const text = response.text?.trim();
    if (!text) {
      throw new AppError('AI returned an empty response.', 502, 'AI_EMPTY_RESPONSE');
    }

    return JSON.parse(text) as T;
  } catch (err) {
    if (err instanceof AppError) throw err;
    const rawMsg = err instanceof Error ? err.message : String(err);
    console.error('[GeminiClient] Error calling Gemini:', rawMsg);
    const safeMsg = rawMsg.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]');
    throw new AppError(
      `Gemini AI request failed (${model}): ${safeMsg}`,
      502,
      'AI_UPSTREAM_ERROR'
    );
  }
}
