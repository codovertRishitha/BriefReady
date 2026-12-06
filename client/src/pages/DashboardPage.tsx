import {
  ArrowRight,
  Clock,
  FileText,
  Sparkles,
  Wand2,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnalyzingExperience } from '../components/common/AnalyzingExperience';
import { AppShell } from '../components/layout/AppShell';
import { Badge, Button, Card } from '../components/ui/Primitives';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { AnalysisBundle, AnalysisSummary } from '../types';

const EXAMPLE_REQUEST =
  'Build a modern e-commerce website for my clothing brand. It should have product pages, payment integration and an admin panel. I need it ASAP. I will provide the logo.';

export function DashboardPage() {
  const navigate = useNavigate();
  const { toast } = useToast();

  const [projectTitle, setProjectTitle] = useState('');
  const [originalRequest, setOriginalRequest] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [recent, setRecent] = useState<AnalysisSummary[]>([]);
  const [allCount, setAllCount] = useState(0);
  const [readyCount, setReadyCount] = useState(0);
  const [questionCount, setQuestionCount] = useState(0);
  const [loadingRecent, setLoadingRecent] = useState(true);

  useEffect(() => {
    let active = true;
    api
      .get<AnalysisSummary[]>('/analyses?sort=updated')
      .then((items) => {
        if (active) {
          setAllCount(items.length);
          setReadyCount(items.filter((i) => i.status === 'READY').length);
          setQuestionCount(items.reduce((acc, i) => acc + (i.counts?.questions ?? 0), 0));
          setRecent(items.slice(0, 4));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingRecent(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setError(null);
    const trimmed = originalRequest.trim();
    if (trimmed.length < 10) {
      setError('Please enter at least 10 characters describing the client request.');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const result = await api.post<AnalysisBundle>('/analyses', {
        projectTitle: projectTitle.trim() || undefined,
        originalRequest: trimmed,
      });
      toast('Requirement analysis generated');
      navigate(`/analyses/${result.analysis.id}/requirements`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to analyze request';
      setError(msg);
      toast(msg, 'error');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <AppShell
      title="New Analysis"
      subtitle="Paste an informal client message to extract confirmed requirements, risks, and scope."
      actions={
        <Link to="/history">
          <Button variant="secondary" size="sm">
            <Clock className="h-3.5 w-3.5" />
            History
          </Button>
        </Link>
      }
    >
      {/* Quick Statistics */}
      <div className="mb-6 grid grid-cols-3 gap-3 sm:gap-4">
        <Card className="p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
            Saved Briefs
          </p>
          <p className="mt-1 text-2xl font-bold text-ink">{allCount}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
            Ready Briefs
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {readyCount}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
            Clarification Questions
          </p>
          <p className="mt-1 text-2xl font-bold text-brand-600 dark:text-brand-400">
            {questionCount}
          </p>
        </Card>
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Left: Input Workspace */}
        <div className="lg:col-span-8">
          {submitting ? (
            <AnalyzingExperience />
          ) : (
            <Card className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-ink">Client Project Request</h2>
                <p className="mt-0.5 text-xs text-ink-secondary">
                  Paste emails, Slack messages, or meeting notes. Gemini AI structures them
                  without fabricating commitments.
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setProjectTitle('Clothing Brand E-Commerce Store');
                  setOriginalRequest(EXAMPLE_REQUEST);
                  setError(null);
                }}
              >
                <Wand2 className="h-3.5 w-3.5 text-brand-500" />
                Load Example
              </Button>
            </div>

            <form onSubmit={handleAnalyze} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="project-title"
                  className="block text-xs font-medium text-ink-secondary mb-1.5"
                >
                  Project Title <span className="text-ink-muted">(optional — auto-detected if blank)</span>
                </label>
                <input
                  id="project-title"
                  type="text"
                  value={projectTitle}
                  onChange={(e) => setProjectTitle(e.target.value)}
                  placeholder="e.g. Aura Apparel E-Commerce Platform"
                  maxLength={200}
                  className="w-full rounded-lg border border-line bg-surface px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-brand-500 focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="client-request"
                    className="block text-xs font-medium text-ink-secondary"
                  >
                    Informal Client Request
                  </label>
                  <span
                    className={`font-mono text-[11px] ${
                      originalRequest.length > 14000 ? 'text-amber-500' : 'text-ink-muted'
                    }`}
                  >
                    {originalRequest.length.toLocaleString()} / 15,000 chars
                  </span>
                </div>
                <textarea
                  id="client-request"
                  rows={8}
                  value={originalRequest}
                  onChange={(e) => setOriginalRequest(e.target.value)}
                  placeholder={`e.g. "${EXAMPLE_REQUEST}"`}
                  maxLength={15000}
                  className="w-full rounded-xl border border-line bg-surface p-4 text-sm leading-relaxed text-ink placeholder:text-ink-muted focus:border-brand-500 focus:outline-none"
                />
              </div>

              {error && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-600 dark:text-rose-400">
                  {error}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <p className="text-xs text-ink-muted">
                  AI suggestions are clearly separated from confirmed facts.
                </p>
                <Button type="submit" size="lg" loading={submitting}>
                  <Sparkles className="h-4 w-4" />
                  {submitting ? 'Analyzing Request...' : 'Analyze Request'}
                </Button>
              </div>
            </form>
          </Card>
          )}
        </div>

        {/* Right: Recent Analyses */}
        <div className="lg:col-span-4 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-ink">Recent Briefs</h3>
            <Link
              to="/history"
              className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
            >
              View all
            </Link>
          </div>

          {loadingRecent ? (
            <Card className="p-6 text-center text-xs text-ink-muted">Loading recent briefs...</Card>
          ) : recent.length === 0 ? (
            <Card className="p-6 text-center">
              <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-surface-subtle text-ink-muted">
                <FileText className="h-5 w-5" />
              </div>
              <p className="mt-3 text-sm font-medium text-ink">No analyses yet</p>
              <p className="mt-1 text-xs text-ink-secondary">
                Paste a client request on the left or click &ldquo;Load Example&rdquo; to see
                BriefReady in action.
              </p>
            </Card>
          ) : (
            <div className="space-y-3">
              {recent.map((item) => (
                <Link
                  key={item.id}
                  to={`/analyses/${item.id}/requirements`}
                  className="block group"
                >
                  <Card className="p-4 hover:border-brand-500/40 transition-all">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-sm font-medium text-ink group-hover:text-brand-600 dark:group-hover:text-brand-400 line-clamp-1">
                        {item.projectTitle}
                      </h4>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ink-muted group-hover:translate-x-0.5 transition-transform" />
                    </div>
                    <p className="mt-1.5 text-xs text-ink-secondary line-clamp-2">
                      {item.requestPreview}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <Badge variant="green">{item.counts.confirmed} confirmed</Badge>
                      <Badge variant="amber">{item.counts.unclear} unclear</Badge>
                      <Badge variant="red">{item.counts.missing} missing</Badge>
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
