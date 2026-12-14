import { ArrowLeft, Check, Copy, Download, Eye, Pencil, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { MarkdownPreview } from '../components/common/MarkdownPreview';
import { ProjectWorkflowNav } from '../components/common/ProjectWorkflowNav';
import { AppShell } from '../components/layout/AppShell';
import { Badge, Button, Card, Spinner } from '../components/ui/Primitives';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { AnalysisBundle, BriefSyncResult } from '../types';

export function FinalBriefPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [bundle, setBundle] = useState<AnalysisBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<'preview' | 'edit'>('preview');

  const [briefDraft, setBriefDraft] = useState('');
  const [briefDirty, setBriefDirty] = useState(false);
  const [savingBrief, setSavingBrief] = useState(false);
  const [copied, setCopied] = useState(false);
  const [syncState, setSyncState] = useState<
    'idle' | 'syncing' | 'synced' | 'manual_override' | 'failed'
  >('idle');
  const [syncError, setSyncError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    api
      .get<AnalysisBundle>(`/analyses/${id}`)
      .then((data) => {
        setBundle(data);
        setBriefDraft(data.analysis.finalBrief || '');
        setBriefDirty(false);
        if (data.analysis.briefSyncStatus === 'FAILED') {
          setSyncState('failed');
          setSyncError(data.analysis.briefLastError || 'Brief synchronization failed.');
        } else if (data.analysis.briefManualOverride) {
          setSyncState('manual_override');
        } else {
          setSyncState('synced');
        }
      })
      .catch((err) => {
        toast(err instanceof Error ? err.message : 'Failed to load final brief', 'error');
        navigate('/history');
      })
      .finally(() => setLoading(false));
  }, [id, navigate, toast]);

  if (loading || !bundle) {
    return (
      <AppShell title="Final Project Brief">
        <Spinner label="Loading final project brief…" />
      </AppShell>
    );
  }

  const { analysis } = bundle;
  const canEdit = bundle.access ? bundle.access.permissions.canEditRequirements : true;
  const canTriggerAi = bundle.access ? bundle.access.permissions.canTriggerAi : true;

  const handleSaveBrief = async () => {
    setSavingBrief(true);
    try {
      const updated = await api.patch<AnalysisBundle['analysis']>(`/analyses/${analysis.id}`, {
        finalBrief: briefDraft,
        briefManualOverride: true,
      });
      setBundle((prev) => (prev ? { ...prev, analysis: updated } : prev));
      setBriefDirty(false);
      setSyncState('manual_override');
      setSyncError(null);
      toast('Final project brief saved');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save brief', 'error');
    } finally {
      setSavingBrief(false);
    }
  };

  const handleSyncBrief = async (force: boolean) => {
    setSyncState('syncing');
    setSyncError(null);
    try {
      const res = await api.post<BriefSyncResult>(`/analyses/${analysis.id}/brief/sync`, {
        force,
      });
      if (res.analysis) {
        setBundle((prev) => (prev ? { ...prev, analysis: res.analysis! } : prev));
        setBriefDraft(res.analysis.finalBrief || '');
        setBriefDirty(false);
      }
      setSyncState('synced');
      toast(force ? 'Final project brief regenerated' : 'Brief synchronized');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to synchronize brief';
      setSyncState('failed');
      setSyncError(msg);
      toast(msg, 'error');
    }
  };

  const handleCopyBrief = async () => {
    try {
      await navigator.clipboard.writeText(briefDraft);
      setCopied(true);
      toast('Final brief copied to clipboard');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast('Copy failed — please copy manually', 'error');
    }
  };

  const handleExportMarkdown = () => {
    const blob = new Blob([briefDraft], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${analysis.projectTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-brief.md`;
    a.click();
    URL.revokeObjectURL(url);
    toast('Project brief exported as Markdown');
  };

  return (
    <AppShell
      title={analysis.projectTitle}
      subtitle="Step 3 of 3 — Final Project Brief"
      actions={
        <Link to={`/analyses/${analysis.id}/clarification`}>
          <Button variant="secondary" size="sm">
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Back to Step 2</span>
          </Button>
        </Link>
      }
    >
      <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <ProjectWorkflowNav analysisId={analysis.id} active="brief" />

        <div className="flex flex-wrap items-center gap-2">
          {syncState === 'syncing' && <Badge variant="brand">Synchronizing brief…</Badge>}
          {syncState === 'synced' && <Badge variant="green">Brief up to date</Badge>}
          {syncState === 'manual_override' && <Badge variant="amber">Manual edits preserved</Badge>}
          {syncState === 'failed' && <Badge variant="red">Sync failed</Badge>}
          {briefDirty && <Badge variant="amber">Unsaved changes</Badge>}
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        {/* Preview / Edit Toggle */}
        <div
          className="inline-flex rounded-xl border border-line bg-surface-elevated p-1"
          role="tablist"
          aria-label="Brief display mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'preview'}
            onClick={() => setMode('preview')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'preview'
                ? 'bg-brand-600 text-white shadow-sm'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            Preview
          </button>
          {canEdit && (
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'edit'}
              onClick={() => setMode('edit')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                mode === 'edit'
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit Markdown
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {syncState === 'failed' && canTriggerAi && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void handleSyncBrief(false)}
            >
              Retry Sync
            </Button>
          )}
          {canTriggerAi && (
            <Button
              variant="secondary"
              size="sm"
              loading={syncState === 'syncing'}
              onClick={() => void handleSyncBrief(true)}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {syncState === 'manual_override' ? 'Replace with Latest' : 'Regenerate Brief'}
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={() => void handleCopyBrief()}>
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
            Copy Brief
          </Button>
          <Button variant="secondary" size="sm" onClick={handleExportMarkdown}>
            <Download className="h-3.5 w-3.5" />
            Export .md
          </Button>
          {canEdit && mode === 'edit' && (
            <Button size="sm" onClick={() => void handleSaveBrief()} loading={savingBrief}>
              Save Brief
            </Button>
          )}
        </div>
      </div>

      {syncState === 'failed' && syncError && (
        <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-600 dark:text-rose-400">
          {syncError}
        </div>
      )}

      <Card className="p-6 sm:p-8" data-tour="final-brief-card">
        {mode === 'preview' ? (
          <MarkdownPreview content={briefDraft} />
        ) : (
          <div className="space-y-2">
            <label htmlFor="final-brief-editor" className="block text-xs font-medium text-ink-secondary">
              Markdown Source
            </label>
            <textarea
              id="final-brief-editor"
              rows={20}
              value={briefDraft}
              onChange={(e) => {
                setBriefDraft(e.target.value);
                setBriefDirty(true);
                setSyncState('manual_override');
              }}
              aria-label="Editable final project brief"
              className="w-full rounded-lg border border-line bg-surface p-4 font-mono text-xs leading-relaxed text-ink focus:border-brand-500 focus:outline-none"
            />
          </div>
        )}
      </Card>
    </AppShell>
  );
}
