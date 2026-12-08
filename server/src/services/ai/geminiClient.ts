import { GoogleGenAI } from '@google/genai';
import { env } from '../../config/env';
import { AppError } from '../../utils/errors';

let cachedClient: GoogleGenAI | null = null;
let cachedKey = '';

function getGeminiClient(): GoogleGenAI {
  const key = env.GEMINI_API_KEY?.trim() || '';
  if (!key) {
    throw new AppError(
      'GEMINI_API_KEY is not configured on the server.',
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
  const ai = getGeminiClient();

  try {
    const response = await ai.models.generateContent({
      model: env.GEMINI_MODEL || 'gemini-2.5-flash',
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
    console.error('[GeminiClient] Error calling Gemini:', err);
    throw new AppError(
      'Failed to generate analysis from Gemini AI. Please verify GEMINI_API_KEY and try again.',
      502,
      'AI_UPSTREAM_ERROR'
    );
  }
}
