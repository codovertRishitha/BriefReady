import { GoogleGenAI } from '@google/genai';
import { env } from '../../config/env';
import { AppError } from '../../utils/errors';
import { getMockAiResponse } from './mockProvider';

export type AiProviderName = 'gemini' | 'mock';

let cachedClient: GoogleGenAI | null = null;
let cachedKey = '';

/**
 * Resolves the active AI provider explicitly.
 * - `mock`: only when AI_PROVIDER=mock (blocked in production by env.ts)
 *   or when NODE_ENV=test && TEST_GEMINI_MOCK=true.
 * - `gemini`: default everywhere else; never silently falls back to mock.
 */
export function getActiveAiProvider(): AiProviderName {
  if (env.AI_PROVIDER === 'mock') {
    return 'mock';
  }
  if (env.NODE_ENV === 'test' && process.env.TEST_GEMINI_MOCK === 'true') {
    return 'mock';
  }
  return 'gemini';
}

function getCleanApiKey(): string {
  return (env.GEMINI_API_KEY || '').trim().replace(/^["']|["']$/g, '');
}

function getGeminiClient(): GoogleGenAI {
  const key = getCleanApiKey();
  if (!key) {
    throw new AppError(
      'GEMINI_API_KEY is not configured on the server. Set GEMINI_API_KEY or enable explicit local mock mode with AI_PROVIDER=mock.',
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
}

export async function generateStructuredJson<T>(
  options: StructuredJsonOptions
): Promise<T> {
  if (getActiveAiProvider() === 'mock') {
    return getMockAiResponse(options.userPrompt) as T;
  }

  const ai = getGeminiClient();
  const model = (env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim().replace(/^["']|["']$/g, '');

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
