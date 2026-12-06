import { GoogleGenAI } from '@google/genai';
import { env } from '../../config/env';
import { AppError } from '../../utils/errors';

let cachedClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new AppError(
      'AI analysis is not configured. Please set GEMINI_API_KEY on the server.',
      503,
      'AI_NOT_CONFIGURED'
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({ apiKey });
  }
  return cachedClient;
}

export interface GenerateJsonOptions {
  systemInstruction: string;
  userPrompt: string;
  temperature?: number;
  maxRetries?: number;
}

export interface ParsedGeminiErrorInfo {
  status?: number;
  providerStatus?: string;
  quotaId?: string;
  quotaMetric?: string;
  retryDelaySeconds?: number;
  isDailyOrBillingQuota: boolean;
  isRateLimit: boolean;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractStatusCode(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const record = err as Record<string, unknown>;
  if (typeof record.status === 'number') return record.status;
  if (typeof record.statusCode === 'number') return record.statusCode;
  if (typeof record.code === 'number') return record.code;
  return undefined;
}

/**
 * Extracts structured quota/rate-limit metadata from Gemini SDK errors
 * without exposing API keys or sensitive headers.
 */
export function parseGeminiErrorDetails(err: unknown): ParsedGeminiErrorInfo {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const lower = rawMessage.toLowerCase();
  let status = extractStatusCode(err);
  let providerStatus: string | undefined;
  let quotaId: string | undefined;
  let quotaMetric: string | undefined;
  let retryDelaySeconds: number | undefined;

  // Attempt to parse embedded JSON payload from Gemini SDK error message
  const jsonStart = rawMessage.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const parsed = JSON.parse(rawMessage.slice(jsonStart)) as {
        error?: {
          code?: number;
          status?: string;
          details?: Array<{
            violations?: Array<{ quotaId?: string; quotaMetric?: string }>;
            retryDelay?: string;
          }>;
        };
      };
      const inner = parsed?.error;
      if (inner) {
        if (typeof inner.code === 'number') status = inner.code;
        if (typeof inner.status === 'string') providerStatus = inner.status;
        if (Array.isArray(inner.details)) {
          for (const d of inner.details) {
            if (Array.isArray(d.violations) && d.violations[0]) {
              quotaId = quotaId ?? d.violations[0].quotaId;
              quotaMetric = quotaMetric ?? d.violations[0].quotaMetric;
            }
            if (typeof d.retryDelay === 'string') {
              const match = d.retryDelay.match(/^(\d+)s$/);
              if (match) retryDelaySeconds = Number(match[1]);
            }
          }
        }
      }
    } catch {
      // Ignore non-JSON error messages
    }
  }

  const isDailyOrBillingQuota =
    (quotaId ? /perday|daily/i.test(quotaId) : false) ||
    lower.includes('requests per day') ||
    lower.includes('daily limit') ||
    (lower.includes('free_tier_requests') && !lower.includes('per minute')) ||
    lower.includes('plan and billing') ||
    (retryDelaySeconds !== undefined && retryDelaySeconds > 120);

  const isRateLimit =
    status === 429 ||
    providerStatus === 'RESOURCE_EXHAUSTED' ||
    lower.includes('429') ||
    lower.includes('rate limit') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota');

  return {
    status,
    providerStatus,
    quotaId,
    quotaMetric,
    retryDelaySeconds,
    isDailyOrBillingQuota,
    isRateLimit,
  };
}

export function mapGeminiError(err: unknown): AppError {
  if (err instanceof AppError) return err;

  const message = err instanceof Error ? err.message : String(err);
  const lower = message.toLowerCase();
  const info = parseGeminiErrorDetails(err);

  if (
    info.status === 401 ||
    info.status === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthorized')
  ) {
    return new AppError(
      'AI service authentication failed. Please verify the server GEMINI_API_KEY.',
      502,
      'AI_AUTH_ERROR'
    );
  }

  if (info.isRateLimit) {
    if (info.isDailyOrBillingQuota) {
      return new AppError(
        'Gemini daily quota exhausted for this project/model. Please wait for the daily reset or upgrade your API billing plan.',
        429,
        'AI_QUOTA_EXHAUSTED',
        {
          quotaId: info.quotaId,
          retryDelaySeconds: info.retryDelaySeconds,
        }
      );
    }

    return new AppError(
      'AI service is temporarily rate-limited (requests or tokens per minute). Please wait a moment and try again.',
      429,
      'AI_RATE_LIMITED',
      {
        quotaId: info.quotaId,
        retryDelaySeconds: info.retryDelaySeconds,
      }
    );
  }

  if (
    info.status === 404 ||
    lower.includes('model not found') ||
    lower.includes('is no longer available')
  ) {
    return new AppError('Configured AI model is unavailable.', 502, 'AI_MODEL_NOT_FOUND');
  }

  if (info.status === 400 || lower.includes('invalid_argument')) {
    return new AppError(
      'AI request could not be processed with the configured model.',
      502,
      'AI_BAD_REQUEST'
    );
  }

  if (
    info.status === 500 ||
    info.status === 502 ||
    info.status === 503 ||
    info.status === 504 ||
    lower.includes('fetch failed') ||
    lower.includes('network') ||
    lower.includes('econnreset') ||
    lower.includes('etimedout') ||
    lower.includes('unavailable')
  ) {
    return new AppError(
      'AI service is temporarily unavailable. Please try again shortly.',
      503,
      'AI_UNAVAILABLE'
    );
  }

  return new AppError('Failed to generate AI analysis. Please try again.', 502, 'AI_ERROR');
}

const REQUEST_TIMEOUT_MS = 25_000;
const FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.8-flash'];

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new AppError('AI request timed out. Please try again.', 504, 'AI_TIMEOUT'));
    }, ms);

    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

function isRetryable(err: AppError): boolean {
  return (
    err.code === 'AI_RATE_LIMITED' ||
    err.code === 'AI_UNAVAILABLE' ||
    err.code === 'AI_TIMEOUT' ||
    err.code === 'AI_MALFORMED_RESPONSE'
  );
}

/**
 * Exponential backoff with jitter (capped at 15s) for temporary 429/503 errors.
 */
export function computeBackoffWithJitterMs(attempt: number, retryDelaySeconds?: number): number {
  if (retryDelaySeconds && retryDelaySeconds > 0 && retryDelaySeconds <= 15) {
    const jitter = Math.floor(Math.random() * 400);
    return retryDelaySeconds * 1000 + jitter;
  }
  const baseMs = 800 * Math.pow(2, attempt);
  const jitterMs = Math.floor(Math.random() * 500);
  return Math.min(baseMs + jitterMs, 15_000);
}

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

function tryParseJson<T>(raw: string): T | null {
  const cleaned = stripMarkdownFences(raw);
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

export async function generateStructuredJson<T = unknown>(
  options: GenerateJsonOptions,
  overrideGenerate?: (model: string) => Promise<{ text?: string }>
): Promise<T> {
  const { systemInstruction, userPrompt, temperature = 0.2, maxRetries = 3 } = options;
  const cappedRetries = Math.min(Math.max(maxRetries, 0), 3);
  const ai = overrideGenerate ? null : getGeminiClient();
  const primaryModel = env.GEMINI_MODEL || FALLBACK_MODELS[0];
  const modelsToTry = Array.from(new Set([primaryModel, ...FALLBACK_MODELS]));

  let lastError: AppError | null = null;

  for (const model of modelsToTry) {
    for (let attempt = 0; attempt <= cappedRetries; attempt++) {
      const tStart = Date.now();
      try {
        console.log(
          `[geminiClient] Calling generateContent (model=${model}, attempt=${attempt + 1}/${cappedRetries + 1})`
        );
        const response = await withTimeout(
          overrideGenerate
            ? overrideGenerate(model)
            : ai!.models.generateContent({
                model,
                contents: userPrompt,
                config: {
                  systemInstruction,
                  temperature,
                  responseMimeType: 'application/json',
                },
              }),
          REQUEST_TIMEOUT_MS
        );
        console.log(`[geminiClient] generateContent resolved in ${Date.now() - tStart}ms`);

        const rawText = response.text;
        if (!rawText || !rawText.trim()) {
          throw new AppError(
            'AI returned an empty response. Please try again.',
            502,
            'AI_MALFORMED_RESPONSE'
          );
        }

        const parsedJson = tryParseJson<T>(rawText);
        if (parsedJson === null) {
          throw new AppError(
            'AI returned malformed JSON output. Please try again.',
            502,
            'AI_MALFORMED_RESPONSE'
          );
        }
        return parsedJson;
      } catch (err) {
        const rawInfo = parseGeminiErrorDetails(err);
        const mapped = mapGeminiError(err);
        console.error('[geminiClient] Request failed', {
          model,
          attempt: attempt + 1,
          durationMs: Date.now() - tStart,
          code: mapped.code,
          providerStatus: rawInfo.providerStatus ?? rawInfo.status,
          quotaId: rawInfo.quotaId,
          retryDelaySeconds: rawInfo.retryDelaySeconds,
        });
        lastError = mapped;

        // Do NOT retry when daily/billing quota is exhausted or model is 404
        if (mapped.code === 'AI_QUOTA_EXHAUSTED' || mapped.code === 'AI_MODEL_NOT_FOUND') {
          break;
        }

        if (!isRetryable(mapped)) {
          throw mapped;
        }

        if (attempt < cappedRetries) {
          const delayMs = computeBackoffWithJitterMs(attempt, rawInfo.retryDelaySeconds);
          await sleep(delayMs);
        }
      }
    }
  }

  throw lastError ?? new AppError('AI generation failed.', 502, 'AI_ERROR');
}
