import {
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  GitBranch,
  HelpCircle,
  Moon,
  Sparkles,
  Square,
  Sun,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Badge, Card, Spinner } from '../components/ui/Primitives';
import { useTheme } from '../contexts/ThemeContext';
import { api } from '../lib/api';
import { Analysis, ClarificationQuestion, ScopeItem, ShareScope } from '../types';

interface SharedPayload {
  scope: ShareScope;
  createdAt: string;
  expiresAt?: string | null;
  analysis: Omit<Analysis, 'userId' | 'createdAt'>;
  questions: ClarificationQuestion[];
  scopeItems: ScopeItem[];
}

export function SharedBriefPage() {
  const { token } = useParams<{ token: string }>();
  const { resolvedTheme, toggleTheme } = useTheme();
  const [data, setData] = useState<SharedPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    api
      .get<SharedPayload>(`/shared/${token}`)
      .then((res) => setData(res))
      .catch((err) => setError(err instanceof Error ? err.message : 'Shared brief unavailable'))
      .finally(() => setLoading(false));
  }, [token]);

  if (loading) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center">
        <Spinner label="Loading shared project brief..." />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center px-4">
        <Card className="max-w-md w-full p-8 text-center">
          <h1 className="text-lg font-semibold text-ink">Link Unavailable</h1>
          <p className="mt-2 text-xs text-ink-secondary">
            {error || 'This shared brief link may have expired or been removed.'}
          </p>
          <Link
            to="/"
            className="mt-5 inline-block text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
          >
            Return to BriefReady
          </Link>
        </Card>
      </div>
    );
  }

  const { analysis, questions, scopeItems, scope } = data;
  const coreScope = scopeItems.filter((s) => !s.isOptionalRecommendation);
  const optionalScope = scopeItems.filter((s) => s.isOptionalRecommendation);

  return (
    <div className="min-h-screen bg-surface text-ink">
      <header className="border-b border-line bg-surface-elevated">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-600 text-white">
              <Sparkles className="h-3.5 w-3.5" />
            </div>
            <span className="text-sm font-semibold">BriefReady</span>
            <Badge variant="neutral">Read-Only Brief</Badge>
          </Link>
          <button
            type="button"
            onClick={() => void toggleTheme()}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary hover:bg-surface-subtle"
            aria-label="Toggle theme"
          >
            {resolvedTheme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 space-y-8">
        <div>
          <h1 className="text-2xl font-bold text-ink">{analysis.projectTitle}</h1>
          <p className="mt-1 text-xs text-ink-muted">
            Shared scope: {scope} · Updated {new Date(analysis.updatedAt).toLocaleDateString()}
          </p>
          <Card className="mt-4 p-4 bg-surface-subtle/40">
            <p className="font-mono text-[11px] uppercase text-ink-muted">Original Request</p>
            <p className="mt-1 text-sm text-ink-secondary">&ldquo;{analysis.originalRequest}&rdquo;</p>
          </Card>
        </div>

        {(scope === 'FULL' || scope === 'ANALYSIS') && (
          <section className="space-y-4">
            <h2 className="text-base font-semibold text-ink">Requirement Analysis</h2>
            <div className="grid gap-3 sm:grid-cols-3">
              <Card className="p-4">
                <span className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Confirmed
                </span>
                <p className="mt-1 text-2xl font-bold">{analysis.confirmedRequirements.length}</p>
              </Card>
              <Card className="p-4">
                <span className="flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="h-3.5 w-3.5" /> Unclear
                </span>
                <p className="mt-1 text-2xl font-bold">{analysis.unclearRequirements.length}</p>
              </Card>
              <Card className="p-4">
                <span className="flex items-center gap-1.5 text-xs text-rose-600 dark:text-rose-400">
                  <HelpCircle className="h-3.5 w-3.5" /> Missing
                </span>
                <p className="mt-1 text-2xl font-bold">{analysis.missingInformation.length}</p>
              </Card>
            </div>

            {analysis.dependencyAnalysis.length > 0 && (
              <Card className="p-4 space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <GitBranch className="h-4 w-4 text-brand-500" />
                  Dependency Impact Analysis
                </div>
                {analysis.dependencyAnalysis.map((d) => (
                  <div key={d.id} className="text-xs text-ink-secondary border-t border-line pt-2">
                    <span className="font-medium text-ink">{d.unresolvedDecision}</span> →{' '}
                    {d.affectedRequirements.join(', ')}
                  </div>
                ))}
              </Card>
            )}
          </section>
        )}

        {questions.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-base font-semibold text-ink">Clarification Questions</h2>
            {questions.map((q, i) => (
              <Card key={q.id} className="p-4">
                <div className="flex items-center gap-2 mb-1">
                  <span className="font-mono text-xs text-ink-muted">Q{i + 1}</span>
                  <Badge variant="neutral">{q.category}</Badge>
                </div>
                <p className="text-sm font-medium text-ink">{q.question}</p>
              </Card>
            ))}
          </section>
        )}

        {scopeItems.length > 0 && (
          <section className="grid gap-6 md:grid-cols-2">
            <Card className="p-4 space-y-2.5">
              <h2 className="text-sm font-semibold text-ink">Suggested Scope Checklist</h2>
              {coreScope.map((s) => (
                <div key={s.id} className="flex items-start gap-2 text-xs">
                  {s.selected ? (
                    <CheckSquare className="h-4 w-4 shrink-0 text-brand-500 mt-0.5" />
                  ) : (
                    <Square className="h-4 w-4 shrink-0 text-ink-muted mt-0.5" />
                  )}
                  <div>
                    <p className="font-medium text-ink">{s.title}</p>
                    <p className="text-ink-secondary">{s.description}</p>
                  </div>
                </div>
              ))}
            </Card>

            <Card className="p-4 space-y-2.5">
              <h2 className="text-sm font-semibold text-ink">
                Optional AI Recommendations — Not Included in Confirmed Scope
              </h2>
              {optionalScope.map((s) => (
                <div key={s.id} className="text-xs border-b border-line/60 pb-2 last:border-0">
                  <p className="font-medium text-ink">{s.title}</p>
                  <p className="text-ink-secondary">{s.description}</p>
                </div>
              ))}
            </Card>
          </section>
        )}

        {scope === 'FULL' && analysis.finalBrief && (
          <section className="space-y-3">
            <h2 className="text-base font-semibold text-ink">Final Project Brief</h2>
            <Card className="p-5">
              <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-ink-secondary">
                {analysis.finalBrief}
              </pre>
            </Card>
          </section>
        )}
      </main>
    </div>
  );
}
