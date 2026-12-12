import { z } from 'zod';
import { zodToAsiStrictJsonSchema, JsonSchemaNode } from './asiOneSchemaConverter';

export const ASI_ONE_BASE_URL = 'https://api.asi1.ai/v1';
export const ASI_ONE_CHAT_COMPLETIONS_URL = `${ASI_ONE_BASE_URL}/chat/completions`;

export const ASI_ONE_MODELS = ['asi1-mini', 'asi1', 'asi1-ultra'] as const;
export type AsiOneModel = (typeof ASI_ONE_MODELS)[number];

export interface ModelPricing {
  inputPer1M: number;
  cachedInputPer1M: number;
  outputPer1M: number;
}

/**
 * Audited Phase 4.2A published ASI:One pricing (USD per 1M tokens).
 * Reasoning tokens are billed at the model's output rate and included in `completion_tokens`.
 */
export const ASI_ONE_PRICING: Record<AsiOneModel, ModelPricing> = {
  'asi1-mini': {
    inputPer1M: 0.18,
    cachedInputPer1M: 0.018,
    outputPer1M: 0.45,
  },
  asi1: {
    inputPer1M: 0.5,
    cachedInputPer1M: 0.05,
    outputPer1M: 1.9,
  },
  'asi1-ultra': {
    inputPer1M: 1.26,
    cachedInputPer1M: 0.126,
    outputPer1M: 3.96,
  },
};

export interface AsiOneUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  cachedPromptTokens: number;
  reasoningTokens: number;
}

export type CostStatus = 'MEASURED_USAGE' | 'UNAVAILABLE';

export type ErrorCategory =
  | 'MISSING_API_KEY'
  | 'AUTH_ERROR'
  | 'BILLING_ERROR'
  | 'RATE_LIMIT'
  | 'UPSTREAM_TRANSIENT'
  | 'TIMEOUT'
  | 'NETWORK_ERROR'
  | 'BAD_REQUEST'
  | 'EMPTY_RESPONSE'
  | 'MALFORMED_JSON'
  | 'SCHEMA_VALIDATION'
  | 'HTTP_ATTEMPT_LIMIT_REACHED'
  | 'PREREQUISITE_FAILED'
  | 'BUDGET_EXCEEDED'
  | 'LOGICAL_LIMIT_REACHED'
  | 'UNKNOWN';

export interface HttpAttemptGuard {
  canAttempt: () => boolean;
  recordAttempt: () => void;
}

export interface AsiOneRequestOptions<T> {
  model: AsiOneModel;
  systemInstruction: string;
  userPrompt: string;
  schema: z.ZodType<T>;
  schemaName: string;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  maxRetries?: number;
  apiKey?: string;
  responseFormatMode?: 'json_schema' | 'json_object';
  httpAttemptGuard?: HttpAttemptGuard;
  fetchFn?: typeof fetch;
  sleepFn?: (ms: number) => Promise<void>;
}

export interface AsiOneExecutionResult<T> {
  ok: boolean;
  provider: 'asi1';
  model: AsiOneModel;
  data?: T;
  rawText?: string;
  latencyMs: number;
  retryCount: number;
  httpAttempts: number;
  httpStatus: number | null;
  errorCategory: ErrorCategory | null;
  errorMessage: string | null;
  jsonParsed: boolean;
  schemaValid: boolean;
  usage: AsiOneUsage | null;
  estimatedCostUsd: number | null;
  costStatus: CostStatus;
}

export function sanitizeSecretString(text: string, secret?: string): string {
  let out = text
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, '[REDACTED_KEY]');
  if (secret && secret.trim().length >= 6) {
    out = out.split(secret.trim()).join('[REDACTED_KEY]');
  }
  return out;
}

export function calculateAsiOneCostUsd(model: AsiOneModel, usage: AsiOneUsage | null): number | null {
  if (!usage) return null;
  const pricing = ASI_ONE_PRICING[model];
  const uncachedPrompt = Math.max(0, usage.promptTokens - usage.cachedPromptTokens);
  const cost =
    (uncachedPrompt * pricing.inputPer1M +
      usage.cachedPromptTokens * pricing.cachedInputPer1M +
      usage.completionTokens * pricing.outputPer1M) /
    1_000_000;
  return Number(cost.toFixed(8));
}

function parseUsage(rawUsage: unknown): AsiOneUsage | null {
  if (!rawUsage || typeof rawUsage !== 'object') return null;
  const u = rawUsage as Record<string, unknown>;
  if (typeof u.prompt_tokens !== 'number' || typeof u.completion_tokens !== 'number') {
    return null;
  }
  const promptDetails =
    u.prompt_tokens_details && typeof u.prompt_tokens_details === 'object'
      ? (u.prompt_tokens_details as Record<string, unknown>)
      : {};
  const completionDetails =
    u.completion_tokens_details && typeof u.completion_tokens_details === 'object'
      ? (u.completion_tokens_details as Record<string, unknown>)
      : {};

  return {
    promptTokens: u.prompt_tokens,
    completionTokens: u.completion_tokens,
    totalTokens:
      typeof u.total_tokens === 'number'
        ? u.total_tokens
        : u.prompt_tokens + u.completion_tokens,
    cachedPromptTokens:
      typeof promptDetails.cached_tokens === 'number' ? promptDetails.cached_tokens : 0,
    reasoningTokens:
      typeof completionDetails.reasoning_tokens === 'number'
        ? completionDetails.reasoning_tokens
        : 0,
  };
}

function parseRetryAfterMs(headerVal: string | null): number | null {
  if (!headerVal) return null;
  const seconds = Number(headerVal);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, 30_000);
  }
  const dateMs = Date.parse(headerVal);
  if (Number.isFinite(dateMs)) {
    return Math.min(Math.max(0, dateMs - Date.now()), 30_000);
  }
  return null;
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

function classifyHttpStatus(status: number): ErrorCategory {
  if (status === 401 || status === 403) return 'AUTH_ERROR';
  if (status === 402) return 'BILLING_ERROR';
  if (status === 429) return 'RATE_LIMIT';
  if (status >= 500) return 'UPSTREAM_TRANSIENT';
  return 'BAD_REQUEST';
}

function defaultTimeoutMs(model: AsiOneModel): number {
  return model === 'asi1-ultra' ? 90_000 : 45_000;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildResponseFormat(
  schema: z.ZodTypeAny,
  schemaName: string,
  mode: 'json_schema' | 'json_object'
):
  | {
      type: 'json_schema';
      json_schema: { name: string; strict: true; schema: JsonSchemaNode };
    }
  | { type: 'json_object' } {
  if (mode === 'json_object') {
    return { type: 'json_object' };
  }
  return {
    type: 'json_schema',
    json_schema: {
      name: schemaName,
      strict: true,
      schema: zodToAsiStrictJsonSchema(schema),
    },
  };
}

export async function callAsiOneStructured<T>(
  options: AsiOneRequestOptions<T>
): Promise<AsiOneExecutionResult<T>> {
  const startMs = Date.now();
  const apiKey = (options.apiKey ?? process.env.ASI_ONE_API_KEY ?? '')
    .trim()
    .replace(/^["']|["']$/g, '');

  if (!apiKey) {
    return {
      ok: false,
      provider: 'asi1',
      model: options.model,
      latencyMs: Date.now() - startMs,
      retryCount: 0,
      httpAttempts: 0,
      httpStatus: 503,
      errorCategory: 'MISSING_API_KEY',
      errorMessage:
        'ASI_ONE_API_KEY is not configured. Set ASI_ONE_API_KEY in the environment before running live ASI:One evaluations.',
      jsonParsed: false,
      schemaValid: false,
      usage: null,
      estimatedCostUsd: null,
      costStatus: 'UNAVAILABLE',
    };
  }

  const fetchImpl = options.fetchFn ?? fetch;
  const sleepImpl = options.sleepFn ?? defaultSleep;
  const maxRetries = options.maxRetries ?? 2;
  const timeoutMs = options.timeoutMs ?? defaultTimeoutMs(options.model);
  const responseFormat = buildResponseFormat(
    options.schema,
    options.schemaName,
    options.responseFormatMode ?? 'json_schema'
  );

  const requestBody: Record<string, unknown> = {
    model: options.model,
    messages: [
      { role: 'system', content: options.systemInstruction },
      { role: 'user', content: options.userPrompt },
    ],
    temperature: options.temperature ?? 0.2,
    response_format: responseFormat,
  };
  if (typeof options.maxTokens === 'number') {
    requestBody.max_tokens = options.maxTokens;
  }

  let retryCount = 0;
  let httpAttempts = 0;
  let lastHttpStatus: number | null = null;
  let lastCategory: ErrorCategory = 'UNKNOWN';
  let lastMessage = 'ASI:One request failed.';

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    if (options.httpAttemptGuard && !options.httpAttemptGuard.canAttempt()) {
      return {
        ok: false,
        provider: 'asi1',
        model: options.model,
        latencyMs: Date.now() - startMs,
        retryCount,
        httpAttempts,
        httpStatus: lastHttpStatus,
        errorCategory: 'HTTP_ATTEMPT_LIMIT_REACHED',
        errorMessage:
          attempt === 0
            ? 'Blocked before outbound request: maxHttpAttempts limit reached.'
            : `Blocked before retry ${attempt}: maxHttpAttempts limit reached (${lastMessage}).`,
        jsonParsed: false,
        schemaValid: false,
        usage: null,
        estimatedCostUsd: null,
        costStatus: 'UNAVAILABLE',
      };
    }

    options.httpAttemptGuard?.recordAttempt();
    httpAttempts += 1;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchImpl(ASI_ONE_CHAT_COMPLETIONS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });
      clearTimeout(timer);

      lastHttpStatus = response.status;

      if (!response.ok) {
        const errBodyText = await response.text().catch(() => '');
        const safeErrBody = sanitizeSecretString(errBodyText.slice(0, 400), apiKey);
        lastCategory = classifyHttpStatus(response.status);
        lastMessage = `ASI:One HTTP ${response.status} (${lastCategory})${safeErrBody ? `: ${safeErrBody}` : ''}`;

        if (isRetryableStatus(response.status) && attempt < maxRetries) {
          if (options.httpAttemptGuard && !options.httpAttemptGuard.canAttempt()) {
            return {
              ok: false,
              provider: 'asi1',
              model: options.model,
              latencyMs: Date.now() - startMs,
              retryCount,
              httpAttempts,
              httpStatus: lastHttpStatus,
              errorCategory: 'HTTP_ATTEMPT_LIMIT_REACHED',
              errorMessage: `Retry blocked by maxHttpAttempts limit after ${lastMessage}`,
              jsonParsed: false,
              schemaValid: false,
              usage: null,
              estimatedCostUsd: null,
              costStatus: 'UNAVAILABLE',
            };
          }
          retryCount += 1;
          const retryAfterMs = parseRetryAfterMs(response.headers.get('retry-after'));
          const backoffMs =
            retryAfterMs ??
            Math.min(1000 * Math.pow(2, attempt) + Math.floor(Math.random() * 250), 15_000);
          await sleepImpl(backoffMs);
          continue;
        }

        return {
          ok: false,
          provider: 'asi1',
          model: options.model,
          latencyMs: Date.now() - startMs,
          retryCount,
          httpAttempts,
          httpStatus: lastHttpStatus,
          errorCategory: lastCategory,
          errorMessage: lastMessage,
          jsonParsed: false,
          schemaValid: false,
          usage: null,
          estimatedCostUsd: null,
          costStatus: 'UNAVAILABLE',
        };
      }

      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: string | null } }>;
        usage?: unknown;
      };
      const usage = parseUsage(payload?.usage);
      const estimatedCostUsd = calculateAsiOneCostUsd(options.model, usage);
      const costStatus: CostStatus = usage ? 'MEASURED_USAGE' : 'UNAVAILABLE';

      const rawText = payload?.choices?.[0]?.message?.content?.trim();
      if (!rawText) {
        return {
          ok: false,
          provider: 'asi1',
          model: options.model,
          latencyMs: Date.now() - startMs,
          retryCount,
          httpAttempts,
          httpStatus: lastHttpStatus,
          errorCategory: 'EMPTY_RESPONSE',
          errorMessage: 'ASI:One returned an empty completion content.',
          jsonParsed: false,
          schemaValid: false,
          usage,
          estimatedCostUsd,
          costStatus,
        };
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(rawText);
      } catch {
        return {
          ok: false,
          provider: 'asi1',
          model: options.model,
          rawText,
          latencyMs: Date.now() - startMs,
          retryCount,
          httpAttempts,
          httpStatus: lastHttpStatus,
          errorCategory: 'MALFORMED_JSON',
          errorMessage: 'ASI:One returned malformed JSON.',
          jsonParsed: false,
          schemaValid: false,
          usage,
          estimatedCostUsd,
          costStatus,
        };
      }

      const validated = options.schema.safeParse(parsedJson);
      if (!validated.success) {
        return {
          ok: false,
          provider: 'asi1',
          model: options.model,
          rawText,
          latencyMs: Date.now() - startMs,
          retryCount,
          httpAttempts,
          httpStatus: lastHttpStatus,
          errorCategory: 'SCHEMA_VALIDATION',
          errorMessage: `Zod validation failed: ${JSON.stringify(validated.error.flatten().fieldErrors)}`,
          jsonParsed: true,
          schemaValid: false,
          usage,
          estimatedCostUsd,
          costStatus,
        };
      }

      return {
        ok: true,
        provider: 'asi1',
        model: options.model,
        data: validated.data,
        rawText,
        latencyMs: Date.now() - startMs,
        retryCount,
        httpAttempts,
        httpStatus: lastHttpStatus,
        errorCategory: null,
        errorMessage: null,
        jsonParsed: true,
        schemaValid: true,
        usage,
        estimatedCostUsd,
        costStatus,
      };
    } catch (err) {
      clearTimeout(timer);
      const isAbort =
        err instanceof Error && (err.name === 'AbortError' || /aborted|timeout/i.test(err.message));
      lastCategory = isAbort ? 'TIMEOUT' : 'NETWORK_ERROR';
      lastMessage = sanitizeSecretString(
        err instanceof Error ? err.message : String(err),
        apiKey
      );

      if (attempt < maxRetries) {
        if (options.httpAttemptGuard && !options.httpAttemptGuard.canAttempt()) {
          return {
            ok: false,
            provider: 'asi1',
            model: options.model,
            latencyMs: Date.now() - startMs,
            retryCount,
            httpAttempts,
            httpStatus: lastHttpStatus,
            errorCategory: 'HTTP_ATTEMPT_LIMIT_REACHED',
            errorMessage: `Retry blocked by maxHttpAttempts limit after ${lastMessage}`,
            jsonParsed: false,
            schemaValid: false,
            usage: null,
            estimatedCostUsd: null,
            costStatus: 'UNAVAILABLE',
          };
        }
        retryCount += 1;
        const backoffMs = Math.min(1000 * Math.pow(2, attempt) + Math.floor(Math.random() * 250), 15_000);
        await sleepImpl(backoffMs);
        continue;
      }

      return {
        ok: false,
        provider: 'asi1',
        model: options.model,
        latencyMs: Date.now() - startMs,
        retryCount,
        httpAttempts,
        httpStatus: lastHttpStatus,
        errorCategory: lastCategory,
        errorMessage: lastMessage,
        jsonParsed: false,
        schemaValid: false,
        usage: null,
        estimatedCostUsd: null,
        costStatus: 'UNAVAILABLE',
      };
    }
  }

  return {
    ok: false,
    provider: 'asi1',
    model: options.model,
    latencyMs: Date.now() - startMs,
    retryCount,
    httpAttempts,
    httpStatus: lastHttpStatus,
    errorCategory: lastCategory,
    errorMessage: lastMessage,
    jsonParsed: false,
    schemaValid: false,
    usage: null,
    estimatedCostUsd: null,
    costStatus: 'UNAVAILABLE',
  };
}
