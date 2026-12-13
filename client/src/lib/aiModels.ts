import { AiModelId } from '../types';

export interface AiModelOption {
  id: AiModelId;
  displayName: string;
  providerLabel: string;
  description: string;
}

export const DEFAULT_AI_MODEL: AiModelId = 'asi1-mini';

export const AI_MODEL_OPTIONS: readonly AiModelOption[] = [
  {
    id: 'asi1-mini',
    displayName: 'ASI:One Mini',
    providerLabel: 'ASI:One',
    description: 'Default lightweight ASI:One model for requirement extraction and drafting.',
  },
  {
    id: 'asi1',
    displayName: 'ASI:One',
    providerLabel: 'ASI:One',
    description: 'Standard ASI:One model available via your configured ASI:One API key.',
  },
  {
    id: 'asi1-ultra',
    displayName: 'ASI:One Ultra',
    providerLabel: 'ASI:One',
    description: 'Larger ASI:One reasoning model available via your configured ASI:One API key.',
  },
  {
    id: 'gemini-3.5-flash-lite',
    displayName: 'Gemini',
    providerLabel: 'Google Gemini',
    description: 'Google Gemini Flash-Lite model (requires GEMINI_API_KEY on the server).',
  },
] as const;

export function getAiModelOption(id?: string | null): AiModelOption {
  return (
    AI_MODEL_OPTIONS.find((m) => m.id === id) ?? AI_MODEL_OPTIONS[0]
  );
}

