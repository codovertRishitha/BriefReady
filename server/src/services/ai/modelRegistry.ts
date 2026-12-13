import { z } from 'zod';
import { UserSettings } from '../../models/UserSettings';
import { BadRequestError } from '../../utils/errors';

export const AI_MODEL_IDS = [
  'asi1-mini',
  'asi1',
  'asi1-ultra',
  'gemini-3.5-flash-lite',
] as const;

export type AiModelId = (typeof AI_MODEL_IDS)[number];
export type AiModelProvider = 'asi1' | 'gemini';

export const DEFAULT_AI_MODEL: AiModelId = 'asi1-mini';

export const aiModelSchema = z.enum(AI_MODEL_IDS, {
  errorMap: () => ({
    message: `Unsupported AI model. Choose one of: ${AI_MODEL_IDS.join(', ')}.`,
  }),
});

export interface AiModelSpec {
  id: AiModelId;
  displayName: string;
  provider: AiModelProvider;
  description: string;
}

export const AI_MODEL_CATALOG: readonly AiModelSpec[] = [
  {
    id: 'asi1-mini',
    displayName: 'ASI:One Mini',
    provider: 'asi1',
    description: 'Default lightweight ASI:One model for requirement extraction and drafting.',
  },
  {
    id: 'asi1',
    displayName: 'ASI:One',
    provider: 'asi1',
    description: 'Standard ASI:One model available via your configured ASI:One API key.',
  },
  {
    id: 'asi1-ultra',
    displayName: 'ASI:One Ultra',
    provider: 'asi1',
    description: 'Larger ASI:One reasoning model available via your configured ASI:One API key.',
  },
  {
    id: 'gemini-3.5-flash-lite',
    displayName: 'Gemini',
    provider: 'gemini',
    description: 'Google Gemini Flash-Lite model (requires GEMINI_API_KEY on the server).',
  },
] as const;

const MODEL_MAP = new Map<AiModelId, AiModelSpec>(
  AI_MODEL_CATALOG.map((spec) => [spec.id, spec])
);

export function isValidAiModel(value: unknown): value is AiModelId {
  return typeof value === 'string' && MODEL_MAP.has(value as AiModelId);
}

export function resolveModelSpec(modelId: unknown): AiModelSpec {
  if (!isValidAiModel(modelId)) {
    throw new BadRequestError(
      `Unsupported AI model "${String(modelId ?? '')}". Supported models: ${AI_MODEL_IDS.join(', ')}.`
    );
  }
  return MODEL_MAP.get(modelId)!;
}

/**
 * Deterministic backward-compatible model resolution for analyses.
 * - Analyses with an explicit valid `aiModel` always use it.
 * - Legacy analyses without `aiModel` preserve their recorded `aiProvider`
 *   ('gemini' -> 'gemini-3.5-flash-lite', otherwise -> 'asi1-mini').
 */
export function resolveAnalysisEffectiveModel(analysis: {
  aiModel?: string | null;
  aiProvider?: string | null;
}): AiModelId {
  if (isValidAiModel(analysis.aiModel)) {
    return analysis.aiModel;
  }
  if (analysis.aiProvider === 'gemini') {
    return 'gemini-3.5-flash-lite';
  }
  return DEFAULT_AI_MODEL;
}

export async function getUserDefaultAiModel(userId: string): Promise<AiModelId> {
  const settings = await UserSettings.findOne({ userId }).select('defaultAiModel').lean();
  if (settings && isValidAiModel(settings.defaultAiModel)) {
    return settings.defaultAiModel;
  }
  return DEFAULT_AI_MODEL;
}

