import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  GitBranch,
  HelpCircle,
  Pencil,
  Share2,
  ShieldAlert,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AiModelSelector } from '../components/common/AiModelSelector';
import { ShareModal } from '../components/common/ShareModal';
import { AppShell } from '../components/layout/AppShell';
import { Badge, Button, Card, Modal, Spinner } from '../components/ui/Primitives';
import { useToast } from '../contexts/ToastContext';
import { DEFAULT_AI_MODEL, getAiModelOption } from '../lib/aiModels';
import { api } from '../lib/api';
import { AiModelId, AnalysisBundle, AnalysisStatus, PriorityLevel } from '../types';

type RequirementClassification = 'CONFIRMED' | 'UNCLEAR' | 'MISSING';

interface EditingRequirementState {
  id: string;
  currentClassification: RequirementClassification;
  targetClassification: RequirementClassification;
  title: string;
  description: string;
  category: string;
  priority: PriorityLevel;
}

export function RequirementAnalysisPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [bundle, setBundle] = useState<AnalysisBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [shareOpen, setShareOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [detailModal, setDetailModal] = useState<{
    title: string;
    subtitle?: string;
    rows: Array<{ label: string; value: string }>;
  } | null>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [editingReq, setEditingReq] = useState<EditingRequirementState | null>(null);
  const [savingReq, setSavingReq] = useState(false);
  const savingReqRef = useRef(false);
  const [reqError, setReqError] = useState<string | null>(null);
  const [savingModel, setSavingModel] = useState(false);
  const [modelError, setModelError] = useState<string | null>(null);

  const handleModelChange = async (nextModel: AiModelId) => {
    if (!bundle) return;
    setModelError(null);
    setSavingModel(true);
    try {
      const res = await api.patch<{
        aiModel: AiModelId;
        aiProvider: 'asi1' | 'gemini';
        canChangeModel: boolean;
      }>(`/analyses/${bundle.analysis.id}/model`, { aiModel: nextModel });
      setBundle((prev) =>
        prev
          ? {
              ...prev,
              analysis: {
                ...prev.analysis,
                aiModel: res.aiModel,
                aiProvider: res.aiProvider,
              },
            }
          : prev
      );
      toast(`AI model updated to ${getAiModelOption(res.aiModel).displayName}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update AI model';
      setModelError(msg);
      toast(msg, 'error');
    } finally {
      setSavingModel(false);
    }
  };

  const startEditRequirement = (next: EditingRequirementState) => {
    setReqError(null);
    setEditingReq(next);
  };

  const cancelEditRequirement = () => {
    setReqError(null);
    setEditingReq(null);
  };

  const handleSaveRequirement = async () => {
    if (!bundle || !editingReq || savingReqRef.current) return;
    setReqError(null);
    if (!editingReq.title.trim()) {
      setReqError('Title cannot be empty.');
      return;
    }
    if (!editingReq.description.trim()) {
      setReqError('Description cannot be empty.');
      return;
    }

    savingReqRef.current = true;
    setSavingReq(true);
    try {
      const updated = await api.patch<AnalysisBundle['analysis']>(
        `/analyses/${bundle.analysis.id}/requirements/${editingReq.id}`,
        {
          currentClassification: editingReq.currentClassification,
          targetClassification: editingReq.targetClassification,
          title: editingReq.title.trim(),
          description: editingReq.description.trim(),
          category: editingReq.category.trim() || undefined,
          priority: editingReq.targetClassification === 'MISSING' ? editingReq.priority : undefined,
        }
      );
      setBundle({ ...bundle, analysis: updated });
      setEditingReq(null);
      if (updated.briefSyncStatus === 'MANUAL_OVERRIDE') {
        toast('Requirement updated (manual brief edits preserved)');
      } else if (updated.briefSyncStatus === 'FAILED') {
        toast('Requirement saved, but brief sync failed', 'error');
      } else {
        toast('Requirement updated and brief synchronized');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update requirement';
      setReqError(msg);
      toast(msg, 'error');
    } finally {
      savingReqRef.current = false;
      setSavingReq(false);
    }
  };

  const renderRequirementEditor = () => {
    if (!editingReq) return null;
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge variant="amber">Unsaved changes</Badge>
          <select
            aria-label="Requirement classification"
            value={editingReq.targetClassification}
            onChange={(e) =>
              setEditingReq({
                ...editingReq,
                targetClassification: e.target.value as RequirementClassification,
              })
            }
            className="rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink focus:border-brand-500 focus:outline-none"
          >
            <option value="CONFIRMED">Confirmed</option>
            <option value="UNCLEAR">Unclear</option>
            <option value="MISSING">Missing</option>
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-medium text-ink-secondary mb-1">
            Title
          </label>
          <input
            type="text"
            aria-label="Requirement title"
            value={editingReq.title}
            onChange={(e) => setEditingReq({ ...editingReq, title: e.target.value })}
            className="w-full rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-ink focus:border-brand-500 focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-ink-secondary mb-1">
            {editingReq.targetClassification === 'UNCLEAR'
              ? 'Why Unclear'
              : editingReq.targetClassification === 'MISSING'
              ? 'Why It Matters'
              : 'Description'}
          </label>
          <textarea
            rows={2}
            aria-label="Requirement description"
            value={editingReq.description}
            onChange={(e) => setEditingReq({ ...editingReq, description: e.target.value })}
            className="w-full rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-ink focus:border-brand-500 focus:outline-none"
          />
        </div>
        {editingReq.targetClassification === 'MISSING' && (
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-1">
              Priority
            </label>
            <select
              aria-label="Requirement priority"
              value={editingReq.priority}
              onChange={(e) =>
                setEditingReq({ ...editingReq, priority: e.target.value as PriorityLevel })
              }
              className="rounded-lg border border-line bg-surface px-2.5 py-1 text-xs text-ink focus:border-brand-500 focus:outline-none"
            >
              <option value="HIGH">HIGH</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="LOW">LOW</option>
            </select>
          </div>
        )}
        {reqError && (
          <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-600 dark:text-rose-400">
            {reqError}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={cancelEditRequirement} disabled={savingReq}>
            Cancel
          </Button>
          <Button size="sm" onClick={() => void handleSaveRequirement()} loading={savingReq}>
            Save Requirement
          </Button>
        </div>
      </div>
    );
  };

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    api
      .get<AnalysisBundle>(`/analyses/${id}`)
      .then((data) => {
        setBundle(data);
        setTitleDraft(data.analysis.projectTitle);
      })
      .catch((err) => {
        toast(err instanceof Error ? err.message : 'Failed to load analysis', 'error');
        navigate('/history');
      })
      .finally(() => setLoading(false));
  }, [id, navigate, toast]);

  const toggleExpand = (key: string) => {
    setExpandedIds((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSaveTitle = async () => {
    if (!bundle || !titleDraft.trim()) return;
    try {
      const updated = await api.patch<AnalysisBundle['analysis']>(
        `/analyses/${bundle.analysis.id}`,
        { projectTitle: titleDraft.trim() }
      );
      setBundle({ ...bundle, analysis: updated });
      setEditingTitle(false);
      toast('Project title updated');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update title', 'error');
    }
  };

  const handleStatusChange = async (status: AnalysisStatus) => {
    if (!bundle) return;
    try {
      const updated = await api.patch<AnalysisBundle['analysis']>(
        `/analyses/${bundle.analysis.id}`,
        { status }
      );
      setBundle({ ...bundle, analysis: updated });
      toast(`Status updated to ${status.replace('_', ' ')}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update status', 'error');
    }
  };

  const handleCopyAnalysis = async () => {
    if (!bundle) return;
    const a = bundle.analysis;
    const lines = [
      `# ${a.projectTitle}`,
      '',
      `## Original Request`,
      a.originalRequest,
      '',
      `## Confirmed Requirements (${a.confirmedRequirements.length})`,
      ...a.confirmedRequirements.map((r) => `- **${r.title}**: ${r.description} (Evidence: "${r.evidence}")`),
      '',
      `## Unclear Requirements (${a.unclearRequirements.length})`,
      ...a.unclearRequirements.map((u) => `- **${u.title}**: ${u.whyUnclear}`),
      '',
      `## Missing Information (${a.missingInformation.length})`,
      ...a.missingInformation.map((m) => `- **${m.decision}**: ${m.whyItMatters}`),
      '',
      `## Dependency Impact Analysis`,
      ...a.dependencyAnalysis.map(
        (d) => `- **${d.unresolvedDecision}** -> Affects: ${d.affectedRequirements.join(', ')}`
      ),
    ];
    await navigator.clipboard.writeText(lines.join('\n'));
    setCopied(true);
    toast('Analysis copied as Markdown');
    setTimeout(() => setCopied(false), 2000);
  };

  if (loading || !bundle) {
    return (
      <AppShell title="Requirement Analysis">
        <Spinner label="Loading requirement analysis..." />
      </AppShell>
    );
  }

  const { analysis } = bundle;
  const activeModelId: AiModelId = analysis.aiModel ?? DEFAULT_AI_MODEL;
  const activeModelOption = getAiModelOption(activeModelId);
  const canChangeModel = bundle.access?.permissions?.canChangeModel ?? !analysis.workspaceId;
  const confirmedCount = analysis.confirmedRequirements.length;
  const unclearCount = analysis.unclearRequirements.length;
  const missingCount = analysis.missingInformation.length;
  const combinedAmbiguities = [...analysis.ambiguityAnalysis, ...analysis.assumptionAnalysis];

  return (
    <AppShell
      title={analysis.projectTitle}
      subtitle="Step 1 of 2 — Requirement Analysis & Risk Detection"
      actions={
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => void handleCopyAnalysis()}>
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy Analysis'}</span>
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setShareOpen(true)}>
            <Share2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Share</span>
          </Button>
          <Link to={`/analyses/${analysis.id}/clarification`}>
            <Button size="sm">
              <span className="hidden sm:inline">Clarification & Scope</span>
              <span className="sm:hidden">Next</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      }
    >
      {/* Step Navigation & Title Bar */}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex rounded-xl border border-line bg-surface-elevated p-1 self-start">
          <span className="rounded-lg bg-brand-600 px-3.5 py-1.5 text-xs font-medium text-white">
            1. Requirement Analysis
          </span>
          <Link
            to={`/analyses/${analysis.id}/clarification`}
            className="rounded-lg px-3.5 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink transition-colors"
          >
            2. Clarification & Scope
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {editingTitle ? (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                className="rounded-lg border border-line bg-surface px-2.5 py-1 text-xs text-ink focus:border-brand-500 focus:outline-none"
              />
              <Button size="sm" onClick={() => void handleSaveTitle()}>
                Save
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setEditingTitle(false)}>
                Cancel
              </Button>
            </div>
          ) : (
            <Button variant="ghost" size="sm" onClick={() => setEditingTitle(true)}>
              <Pencil className="h-3.5 w-3.5" />
              Rename
            </Button>
          )}

          <Badge variant="brand">Model: {activeModelOption.displayName}</Badge>

          <select
            value={analysis.status}
            onChange={(e) => void handleStatusChange(e.target.value as AnalysisStatus)}
            className="rounded-lg border border-line bg-surface-elevated px-2.5 py-1.5 text-xs font-medium text-ink focus:border-brand-500 focus:outline-none"
            aria-label="Project brief status"
          >
            <option value="DRAFT">Status: Draft</option>
            <option value="IN_REVIEW">Status: In Review</option>
            <option value="READY">Status: Ready</option>
          </select>
        </div>
      </div>

      {/* Original Request Context */}
      <Card className="mb-6 p-4 bg-surface-subtle/40">
        <p className="font-mono text-[11px] font-medium uppercase tracking-wider text-ink-muted">
          Original Client Request
        </p>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
          &ldquo;{analysis.originalRequest}&rdquo;
        </p>
      </Card>

      {/* AI Configuration */}
      <Card className="mb-6 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-ink">AI Configuration</h2>
            <p className="mt-0.5 text-xs text-ink-secondary">
              Current model:{' '}
              <span className="font-medium text-ink">{activeModelOption.displayName}</span>{' '}
              <span className="font-mono text-[11px] text-ink-muted">({activeModelOption.id})</span>
            </p>
            <p className="mt-1 text-[11px] text-ink-muted">{activeModelOption.description}</p>
          </div>

          <div className="w-full sm:w-72 shrink-0">
            {canChangeModel ? (
              <AiModelSelector
                id="analysis-ai-model"
                label="Selected Model"
                value={activeModelId}
                disabled={savingModel}
                onChange={(m) => void handleModelChange(m)}
              />
            ) : (
              <div className="rounded-lg border border-line bg-surface-subtle px-3 py-2 text-xs text-ink-secondary">
                <p className="font-medium text-ink">
                  {activeModelOption.displayName} ({activeModelOption.id})
                </p>
                <p className="mt-0.5 text-[11px] text-ink-muted">
                  Model selection is managed by the project owner.
                </p>
              </div>
            )}
            {modelError && (
              <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">{modelError}</p>
            )}
          </div>
        </div>
      </Card>

      {/* Top 3 Dynamic Summary Cards */}
      <div className="mb-8 grid gap-4 sm:grid-cols-3">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.04 }}>
          <Card className="p-5 border-l-4 border-l-emerald-500">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-ink-secondary">Confirmed Requirements</span>
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-3xl font-bold tracking-tight text-ink">{confirmedCount}</p>
            <p className="mt-1 text-xs text-ink-muted">Explicitly stated by client</p>
          </Card>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
          <Card className="p-5 border-l-4 border-l-amber-500">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-ink-secondary">Unclear Requirements</span>
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
                <AlertTriangle className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-3xl font-bold tracking-tight text-ink">{unclearCount}</p>
            <p className="mt-1 text-xs text-ink-muted">Needs client clarification</p>
          </Card>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.16 }}>
          <Card className="p-5 border-l-4 border-l-rose-500">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-ink-secondary">Missing Information</span>
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400">
                <HelpCircle className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-3xl font-bold tracking-tight text-ink">{missingCount}</p>
            <p className="mt-1 text-xs text-ink-muted">Relevant decisions omitted</p>
          </Card>
        </motion.div>
      </div>

      {/* Detailed Requirement Classification */}
      <div className="space-y-8">
        {/* A. Confirmed Requirements */}
        <section>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            <h2 className="text-base font-semibold text-ink">A. Confirmed Requirements</h2>
            <Badge variant="green">{confirmedCount}</Badge>
            {analysis.aiProvider === 'mock' && (
              <Badge variant="amber">Demo Mode · Mock AI</Badge>
            )}
            {analysis.inputSourceType && analysis.inputSourceType !== 'TEXT' && (
              <Badge variant="neutral">
                Source: {analysis.inputSourceType}
                {analysis.inputFileName ? ` · ${analysis.inputFileName}` : ''}
              </Badge>
            )}
            {analysis.briefSyncStatus === 'SYNCED' && (
              <Badge variant="green">Brief up to date</Badge>
            )}
            {analysis.briefSyncStatus === 'MANUAL_OVERRIDE' && (
              <Badge variant="amber">Manual brief edits preserved</Badge>
            )}
            {analysis.briefSyncStatus === 'FAILED' && (
              <Badge variant="red">Brief sync failed</Badge>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {analysis.confirmedRequirements.map((req) => (
              <Card key={req.id} className="p-4">
                {editingReq?.id === req.id && editingReq.currentClassification === 'CONFIRMED' ? (
                  renderRequirementEditor()
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold text-ink">{req.title}</h3>
                      <div className="flex items-center gap-1.5">
                        <Badge variant="green">Confirmed</Badge>
                        <button
                          type="button"
                          aria-label={`Edit ${req.title}`}
                          onClick={() =>
                            startEditRequirement({
                              id: req.id,
                              currentClassification: 'CONFIRMED',
                              targetClassification: 'CONFIRMED',
                              title: req.title,
                              description: req.description,
                              category: req.category,
                              priority: 'MEDIUM',
                            })
                          }
                          className="rounded-md p-1 text-ink-muted hover:bg-surface-subtle hover:text-ink"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                      {req.description}
                    </p>
                    <div className="mt-3 rounded-lg border border-line bg-surface-subtle/60 px-3 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                          Supporting Evidence
                        </span>
                        {req.evidenceVerified === false && (
                          <Badge variant="amber">Unverified quote</Badge>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs italic text-ink-secondary">&ldquo;{req.evidence}&rdquo;</p>
                    </div>
                  </>
                )}
              </Card>
            ))}
          </div>
        </section>

        {/* B. Unclear Requirements */}
        <section>
          <div className="mb-3 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            <h2 className="text-base font-semibold text-ink">B. Unclear Requirements</h2>
            <Badge variant="amber">{unclearCount}</Badge>
          </div>
          <div className="space-y-3">
            {analysis.unclearRequirements.map((item) => {
              const isOpen = Boolean(expandedIds[item.id]);
              return (
                <Card key={item.id} className="p-4">
                  {editingReq?.id === item.id && editingReq.currentClassification === 'UNCLEAR' ? (
                    renderRequirementEditor()
                  ) : (
                  <>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-ink">{item.title}</h3>
                        <Badge variant="amber">{item.ambiguityCategory}</Badge>
                      </div>
                      <p className="mt-1.5 text-xs text-ink-secondary">{item.whyUnclear}</p>
                      <p className="mt-1.5 font-mono text-[11px] text-ink-muted">
                        Original wording: &ldquo;{item.originalWording}&rdquo;
                        {item.evidenceVerified === false && (
                          <span className="ml-2 text-amber-600 dark:text-amber-400">
                            (unverified quote)
                          </span>
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={`Edit ${item.title}`}
                        onClick={() =>
                          startEditRequirement({
                            id: item.id,
                            currentClassification: 'UNCLEAR',
                            targetClassification: 'UNCLEAR',
                            title: item.title,
                            description: item.whyUnclear,
                            category: item.ambiguityCategory,
                            priority: 'MEDIUM',
                          })
                        }
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => toggleExpand(item.id)}
                      >
                        {isOpen ? 'Hide Details' : 'View Details'}
                        {isOpen ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </Button>
                    </div>
                  </div>

                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.18 }}
                        className="overflow-hidden"
                      >
                        <div className="mt-4 grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
                          <div>
                            <p className="text-xs font-semibold text-ink">Unresolved Details</p>
                            <ul className="mt-1.5 list-disc pl-4 space-y-1 text-xs text-ink-secondary">
                              {item.unresolvedDetails.map((d, idx) => (
                                <li key={idx}>{d}</li>
                              ))}
                            </ul>
                          </div>
                          <div>
                            <p className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                              Potential Assumptions (Not Confirmed)
                            </p>
                            <ul className="mt-1.5 list-disc pl-4 space-y-1 text-xs text-ink-secondary">
                              {item.potentialAssumptions.map((a, idx) => (
                                <li key={idx}>{a}</li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                  </>
                  )}
                </Card>
              );
            })}
          </div>
        </section>

        {/* C. Missing Information */}
        <section>
          <div className="mb-3 flex items-center gap-2">
            <HelpCircle className="h-4 w-4 text-rose-500" />
            <h2 className="text-base font-semibold text-ink">C. Missing Information</h2>
            <Badge variant="red">{missingCount}</Badge>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {analysis.missingInformation.map((item) => {
              const key = `miss-${item.id}`;
              const isOpen = Boolean(expandedIds[key]);
              return (
                <Card key={item.id} className="p-4 flex flex-col justify-between">
                  {editingReq?.id === item.id && editingReq.currentClassification === 'MISSING' ? (
                    renderRequirementEditor()
                  ) : (
                  <>
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold text-ink">{item.decision}</h3>
                      <div className="flex items-center gap-1.5">
                        <Badge variant={item.priority === 'HIGH' ? 'red' : 'amber'}>
                          {item.priority}
                        </Badge>
                        <button
                          type="button"
                          aria-label={`Edit ${item.decision}`}
                          onClick={() =>
                            startEditRequirement({
                              id: item.id,
                              currentClassification: 'MISSING',
                              targetClassification: 'MISSING',
                              title: item.decision,
                              description: item.whyItMatters,
                              category: item.relevantContext,
                              priority: item.priority,
                            })
                          }
                          className="rounded-md p-1 text-ink-muted hover:bg-surface-subtle hover:text-ink"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="mt-1.5 text-xs text-ink-secondary">{item.whyItMatters}</p>
                  </div>

                  <div className="mt-3 pt-2 border-t border-line/60">
                    <button
                      type="button"
                      onClick={() => toggleExpand(key)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
                    >
                      {isOpen ? 'Hide Details' : 'View Details'}
                      {isOpen ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                    {isOpen && (
                      <div className="mt-2 space-y-1 text-xs text-ink-secondary">
                        <p>
                          <span className="font-medium text-ink">Potential impact:</span>{' '}
                          {item.potentialImpact}
                        </p>
                        <p>
                          <span className="font-medium text-ink">Relevant context:</span>{' '}
                          {item.relevantContext}
                        </p>
                      </div>
                    )}
                  </div>
                  </>
                  )}
                </Card>
              );
            })}
          </div>
        </section>

        {/* Ambiguity and Assumption Detection */}
        {combinedAmbiguities.length > 0 && (
          <section>
            <div className="mb-3 flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-500" />
              <h2 className="text-base font-semibold text-ink">
                Ambiguity & Assumption Detection
              </h2>
              <Badge variant="neutral">{combinedAmbiguities.length}</Badge>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {combinedAmbiguities.map((item) => (
                <Card key={item.id} className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant={item.kind === 'ASSUMPTION' ? 'red' : 'amber'}>
                      {item.kind === 'ASSUMPTION' ? 'Unverified Assumption' : item.kind.replace('_', ' ')}
                    </Badge>
                    <span className="text-[11px] text-ink-muted">{item.category}</span>
                  </div>
                  <p className="mt-2 font-mono text-xs text-ink">&ldquo;{item.originalText}&rdquo;</p>
                  <p className="mt-1.5 text-xs text-ink-secondary">{item.explanation}</p>
                  <div className="mt-3 flex items-center justify-between border-t border-line/60 pt-2.5">
                    <span className="text-[11px] text-ink-muted">Not an explicit commitment</span>
                    <button
                      type="button"
                      onClick={() =>
                        setDetailModal({
                          title: `${item.category} — ${item.kind.replace('_', ' ')}`,
                          subtitle: 'Unverified interpretation flagged by BriefReady',
                          rows: [
                            { label: 'Original Text', value: item.originalText },
                            { label: 'Explanation', value: item.explanation },
                            { label: 'Potential Consequence', value: item.potentialConsequence },
                          ],
                        })
                      }
                      className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
                    >
                      View Details
                    </button>
                  </div>
                </Card>
              ))}
            </div>
          </section>
        )}

        {/* Dependency Impact Analysis */}
        {analysis.dependencyAnalysis.length > 0 && (
          <section className="rounded-2xl border border-line bg-surface-elevated p-6 shadow-soft">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <GitBranch className="h-5 w-5 text-brand-500" />
                  <h2 className="text-base font-semibold text-ink">Dependency Impact Analysis</h2>
                </div>
                <p className="mt-1 text-xs text-ink-secondary">
                  Understand how unresolved decisions may affect other project requirements.
                </p>
              </div>
              <Badge variant="brand">{analysis.dependencyAnalysis.length} Rule-Based Links</Badge>
            </div>

            <div className="mt-5 space-y-4">
              {analysis.dependencyAnalysis.map((dep) => (
                <div
                  key={dep.id}
                  className="rounded-xl border border-line bg-surface p-4 transition-colors hover:border-line-strong"
                >
                  <div className="grid gap-4 md:grid-cols-12 md:items-center">
                    {/* Source Decision Node */}
                    <div className="md:col-span-4 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                          {dep.category || 'Unresolved Decision'}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {dep.certainty && (
                            <Badge
                              variant={
                                dep.certainty === 'EXPLICIT'
                                  ? 'green'
                                  : dep.certainty === 'CONDITIONAL'
                                  ? 'neutral'
                                  : 'amber'
                              }
                            >
                              {dep.certainty === 'EXPLICIT'
                                ? 'Explicit'
                                : dep.certainty === 'CONDITIONAL'
                                ? 'Conditional'
                                : 'Inferred'}
                            </Badge>
                          )}
                          <Badge variant={dep.severity === 'HIGH' ? 'red' : 'amber'}>
                            {dep.severity} Impact
                          </Badge>
                        </div>
                      </div>
                      <p className="mt-1 text-sm font-semibold text-ink">
                        {dep.unresolvedDecision}
                      </p>
                      {dep.sourceRequirements && dep.sourceRequirements.length > 0 && (
                        <p className="mt-1 text-[11px] text-ink-muted">
                          Triggered by: {dep.sourceRequirements.join(', ')}
                        </p>
                      )}
                    </div>

                    {/* Connector Arrow */}
                    <div className="hidden md:flex md:col-span-1 items-center justify-center text-ink-muted">
                      <div className="h-px w-full bg-line-strong relative">
                        <ArrowRight className="h-4 w-4 absolute -right-1.5 -top-2 text-brand-500" />
                      </div>
                    </div>

                    {/* Affected Requirements */}
                    <div className="md:col-span-7 space-y-2">
                      <p className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                        Potentially Affected Areas
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {dep.affectedRequirements.map((area) => (
                          <span
                            key={area}
                            className="rounded-md border border-line bg-surface-subtle px-2.5 py-1 text-xs font-medium text-ink"
                          >
                            {area}
                          </span>
                        ))}
                      </div>
                      <p className="text-xs text-ink-secondary">{dep.impactExplanation}</p>
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[11px] text-ink-muted">{dep.ruleBasis}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setDetailModal({
                              title: dep.unresolvedDecision,
                              subtitle: dep.ruleBasis,
                              rows: [
                                {
                                  label: 'Affected Areas',
                                  value: dep.affectedRequirements.join(', '),
                                },
                                { label: 'Impact Explanation', value: dep.impactExplanation },
                                { label: 'Severity', value: dep.severity },
                              ],
                            })
                          }
                          className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
                        >
                          View Details
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Bottom CTA to Page 2 */}
      <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-surface-elevated p-5">
        <div>
          <p className="text-sm font-semibold text-ink">Ready to resolve these gaps?</p>
          <p className="text-xs text-ink-secondary">
            Review AI-generated clarification questions and confirm the project scope checklist.
          </p>
        </div>
        <Link to={`/analyses/${analysis.id}/clarification`}>
          <Button size="lg">
            Continue to Clarification & Scope <ArrowRight className="h-4 w-4" />
          </Button>
        </Link>
      </div>

      <ShareModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        analysisId={analysis.id}
        defaultScope="FULL"
        existingLinks={bundle.shareLinks || []}
        onLinksChange={(links) => setBundle({ ...bundle, shareLinks: links })}
      />

      <Modal
        open={Boolean(detailModal)}
        onClose={() => setDetailModal(null)}
        title={detailModal?.title || ''}
        subtitle={detailModal?.subtitle}
      >
        <div className="space-y-3">
          {detailModal?.rows.map((r) => (
            <div key={r.label} className="rounded-lg border border-line bg-surface p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                {r.label}
              </p>
              <p className="mt-1 text-sm text-ink">{r.value}</p>
            </div>
          ))}
        </div>
      </Modal>
    </AppShell>
  );
}
