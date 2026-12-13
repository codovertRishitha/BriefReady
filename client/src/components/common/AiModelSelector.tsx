import { Cpu } from 'lucide-react';
import { AI_MODEL_OPTIONS, getAiModelOption } from '../../lib/aiModels';
import { AiModelId } from '../../types';
import { cn } from '../ui/Primitives';

interface AiModelSelectorProps {
  value: AiModelId;
  onChange: (next: AiModelId) => void;
  disabled?: boolean;
  label?: string;
  id?: string;
  variant?: 'cards' | 'compact';
}

export function AiModelSelector({
  value,
  onChange,
  disabled = false,
  label = 'AI Model',
  id = 'ai-model-select',
  variant = 'compact',
}: AiModelSelectorProps) {
  const selected = getAiModelOption(value);

  if (variant === 'cards') {
    return (
      <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label={label}>
        {AI_MODEL_OPTIONS.map((opt) => {
          const active = opt.id === value;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled}
              onClick={() => onChange(opt.id)}
              className={cn(
                'flex flex-col items-start rounded-xl border p-4 text-left transition-all disabled:cursor-not-allowed disabled:opacity-60',
                active
                  ? 'border-brand-500 bg-brand-500/10'
                  : 'border-line bg-surface hover:border-line-strong'
              )}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="text-sm font-medium text-ink">{opt.displayName}</span>
                <span className="text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                  {opt.providerLabel}
                </span>
              </div>
              <span className="mt-1 font-mono text-[11px] text-ink-muted">{opt.id}</span>
              <span className="mt-1.5 text-[11px] leading-relaxed text-ink-secondary">
                {opt.description}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div>
      <label
        htmlFor={id}
        className="mb-1 flex items-center gap-1.5 text-xs font-medium text-ink-secondary"
      >
        <Cpu className="h-3.5 w-3.5 text-brand-500" />
        {label}
      </label>
      <select
        id={id}
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as AiModelId)}
        className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink focus:border-brand-500 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
      >
        {AI_MODEL_OPTIONS.map((opt) => (
          <option key={opt.id} value={opt.id}>
            {opt.displayName} ({opt.id}) — {opt.providerLabel}
          </option>
        ))}
      </select>
      <p className="mt-1 text-[11px] text-ink-muted">{selected.description}</p>
    </div>
  );
}

