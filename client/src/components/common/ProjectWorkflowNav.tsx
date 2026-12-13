import { Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { cn } from '../ui/Primitives';

export type ProjectStage = 'requirements' | 'clarification' | 'brief' | 'collaboration';

interface ProjectWorkflowNavProps {
  analysisId: string;
  active: ProjectStage;
}

/**
 * Shared project navigation with:
 * - Three numbered analysis stages (Requirement Analysis, Clarification & Scope, Final Project Brief)
 * - Separate non-numbered destination: Project Collaboration
 */
export function ProjectWorkflowNav({ analysisId, active }: ProjectWorkflowNavProps) {
  const stages: Array<{ key: ProjectStage; label: string; to: string }> = [
    {
      key: 'requirements',
      label: '1. Requirement Analysis',
      to: `/analyses/${analysisId}/requirements`,
    },
    {
      key: 'clarification',
      label: '2. Clarification & Scope',
      to: `/analyses/${analysisId}/clarification`,
    },
    {
      key: 'brief',
      label: '3. Final Project Brief',
      to: `/analyses/${analysisId}/brief`,
    },
  ];

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <nav
        aria-label="Analysis workflow stages"
        className="inline-flex flex-wrap rounded-xl border border-line bg-surface-elevated p-1"
      >
        {stages.map((stage) => {
          const isActive = active === stage.key;
          return (
            <Link
              key={stage.key}
              to={stage.to}
              aria-current={isActive ? 'step' : undefined}
              className={cn(
                'rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap',
                isActive
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
              )}
            >
              {stage.label}
            </Link>
          );
        })}
      </nav>

      <div className="hidden h-5 w-px bg-line sm:block" aria-hidden="true" />

      <Link
        to={`/analyses/${analysisId}/collaboration`}
        aria-current={active === 'collaboration' ? 'page' : undefined}
        className={cn(
          'inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap',
          active === 'collaboration'
            ? 'border-brand-500/40 bg-brand-500/10 text-brand-600 dark:text-brand-400'
            : 'border-line bg-surface-elevated text-ink-secondary hover:bg-surface-subtle hover:text-ink'
        )}
      >
        <Users className="h-3.5 w-3.5" />
        Project Collaboration
      </Link>
    </div>
  );
}
