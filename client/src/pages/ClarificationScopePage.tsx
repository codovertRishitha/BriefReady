import {
  ArrowLeft,
  ArrowRightCircle,
  Check,
  CheckSquare,
  Copy,
  Download,
  HelpCircle,
  ListChecks,
  Lock,
  Mail,
  MessageSquare,
  Pencil,
  Plus,
  RotateCcw,
  Share2,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ClarificationComposerModal } from '../components/common/ClarificationComposerModal';
import { ShareModal } from '../components/common/ShareModal';
import { WorkspacePanel } from '../components/common/WorkspacePanel';
import { AppShell } from '../components/layout/AppShell';
import { Badge, Button, Card, Modal, Spinner } from '../components/ui/Primitives';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import {
  AnalysisBundle,
  BriefSyncResult,
  ClarificationQuestion,
  PriorityLevel,
  ScopeItem,
  ShareScope,
} from '../types';

export function ClarificationScopePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();

  const [bundle, setBundle] = useState<AnalysisBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [shareScope, setShareScope] = useState<ShareScope | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);

  // Question editing / adding
  const [editingQId, setEditingQId] = useState<string | null>(null);
  const [qDraft, setQDraft] = useState('');
  const [answeringQId, setAnsweringQId] = useState<string | null>(null);
  const [answerDraft, setAnswerDraft] = useState('');
  const [savingAnswer, setSavingAnswer] = useState(false);
  const [addQOpen, setAddQOpen] = useState(false);
  const [newQ, setNewQ] = useState({
    question: '',
    category: 'General',
    relatedRequirement: '',
    whyItMatters: '',
    priority: 'MEDIUM' as PriorityLevel,
  });

  // Scope editing / adding
  const [editingScopeId, setEditingScopeId] = useState<string | null>(null);
  const [scopeDraft, setScopeDraft] = useState({ title: '', description: '' });
  const [addScopeOpen, setAddScopeOpen] = useState(false);
  const [newScope, setNewScope] = useState({
    title: '',
    description: '',
    whySuggested: '',
    relatedRequirement: '',
    category: 'Custom',
    priority: 'MEDIUM' as PriorityLevel,
    isOptionalRecommendation: false,
  });

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [questionTab, setQuestionTab] = useState<'ACTIVE' | 'DELETED'>('ACTIVE');
  const [briefDraft, setBriefDraft] = useState('');
  const [savingBrief, setSavingBrief] = useState(false);
  const [briefDirty, setBriefDirty] = useState(false);
  const [syncState, setSyncState] = useState<
    'idle' | 'syncing' | 'synced' | 'manual_override' | 'failed'
  >('idle');
  const [syncError, setSyncError] = useState<string | null>(null);
  const syncTimerRef = useRef<number | null>(null);
  const syncSeqRef = useRef(0);
  const briefDirtyRef = useRef(false);

  useEffect(() => {
    briefDirtyRef.current = briefDirty;
  }, [briefDirty]);

  useEffect(() => {
    return () => {
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
      }
    };
  }, []);

  const buildBriefMarkdown = (b: AnalysisBundle) => {
    const a = b.analysis;
    const coreSelected = b.scopeItems.filter((s) => !s.isOptionalRecommendation && s.selected);
    const optionalAll = b.scopeItems.filter((s) => s.isOptionalRecommendation);
    return [
      `# Project Brief: ${a.projectTitle}`,
      '',
      `## Project Overview`,
      a.originalRequest,
      '',
      `## Confirmed Requirements`,
      ...(a.confirmedRequirements.length > 0
        ? a.confirmedRequirements.map((r) => `- **${r.title}**: ${r.description}`)
        : ['- None explicitly confirmed yet']),
      '',
      `## Unresolved Decisions & Missing Information`,
      ...(a.missingInformation.length > 0
        ? a.missingInformation.map((m) => `- **${m.decision}** (${m.priority}): ${m.whyItMatters}`)
        : ['- No missing decisions flagged']),
      '',
      `## Clarification Questions`,
      ...(b.questions.length > 0
        ? b.questions.map(
            (q, i) =>
              `${i + 1}. [${q.priority}] ${q.question}${q.resolved ? ' *(Resolved)*' : ''}`
          )
        : ['- None']),
      '',
      `## Selected Core Scope`,
      ...(coreSelected.length > 0
        ? coreSelected.map((s) => `- **${s.title}**: ${s.description}`)
        : ['- No core scope items selected']),
      '',
      `## Optional / Excluded Features (Not Included in Confirmed Scope)`,
      ...(optionalAll.length > 0
        ? optionalAll.map((s) => `- **${s.title}**: ${s.description}`)
        : ['- None']),
      '',
      `## Important Assumptions Requiring Approval`,
      ...(a.assumptionAnalysis.length > 0
        ? a.assumptionAnalysis.map((as) => `- ${as.explanation}`)
        : ['- None flagged']),
    ].join('\n');
  };

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    api
      .get<AnalysisBundle>(`/analyses/${id}`)
      .then((data) => {
        setBundle(data);
        setBriefDraft(data.analysis.finalBrief?.trim() || buildBriefMarkdown(data));
        setBriefDirty(false);
        if (data.analysis.briefSyncStatus === 'FAILED') {
          setSyncState('failed');
          setSyncError(data.analysis.briefLastError || 'Brief synchronization failed.');
        } else if (data.analysis.briefManualOverride) {
          setSyncState('manual_override');
          setSyncError(null);
        } else {
          setSyncState('synced');
          setSyncError(null);
        }
      })
      .catch((err) => {
        toast(err instanceof Error ? err.message : 'Failed to load brief', 'error');
        navigate('/history');
      })
      .finally(() => setLoading(false));
  }, [id, navigate, toast]);

  if (loading || !bundle) {
    return (
      <AppShell title="Clarification & Scope">
        <Spinner label="Loading clarification questions & scope..." />
      </AppShell>
    );
  }

  const { analysis, questions, deletedQuestions = [], scopeItems } = bundle;
  const accessRole = bundle.access?.role ?? 'PROJECT_OWNER';
  const canEditQuestions = bundle.access ? bundle.access.permissions.canEditRequirements : true;
  const canTriggerAi = bundle.access ? bundle.access.permissions.canTriggerAi : true;
  const canAnswerQuestions = bundle.access ? bundle.access.permissions.canAnswerQuestions : true;
  const coreScope = scopeItems.filter((s) => !s.isOptionalRecommendation);
  const optionalScope = scopeItems.filter((s) => s.isOptionalRecommendation);

  const copyText = async (text: string, key: string, message: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(key);
    toast(message);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const scheduleBriefRefresh = () => {
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
    }
    setSyncState('syncing');
    setSyncError(null);
    const seq = ++syncSeqRef.current;

    syncTimerRef.current = window.setTimeout(async () => {
      try {
        const refreshed = await api.get<AnalysisBundle>(`/analyses/${analysis.id}`);
        if (seq !== syncSeqRef.current) return;

        setBundle((prev) =>
          prev ? { ...prev, analysis: refreshed.analysis } : refreshed
        );

        if (refreshed.analysis.briefSyncStatus === 'FAILED') {
          setSyncState('failed');
          setSyncError(refreshed.analysis.briefLastError || 'Brief synchronization failed.');
          return;
        }

        if (refreshed.analysis.briefManualOverride || briefDirtyRef.current) {
          setSyncState('manual_override');
          return;
        }

        if (refreshed.analysis.finalBrief) {
          setBriefDraft(refreshed.analysis.finalBrief);
        }
        setSyncState('synced');
      } catch (err) {
        if (seq !== syncSeqRef.current) return;
        setSyncState('failed');
        setSyncError(
          err instanceof Error ? err.message : 'Failed to refresh synchronized brief'
        );
      }
    }, 150);
  };

  const syncBriefFromServer = async (force = false) => {
    setSyncState('syncing');
    setSyncError(null);
    const seq = ++syncSeqRef.current;
    try {
      const result = await api.post<BriefSyncResult>(
        `/analyses/${analysis.id}/brief/sync`,
        { force }
      );
      if (seq !== syncSeqRef.current) return;

      if (result.analysis) {
        setBundle((prev) =>
          prev ? { ...prev, analysis: result.analysis! } : prev
        );
        if (force || (!result.analysis.briefManualOverride && !briefDirtyRef.current)) {
          setBriefDraft(result.analysis.finalBrief || '');
          setBriefDirty(false);
        }
      }

      if (result.status === 'FAILED') {
        setSyncState('failed');
        setSyncError(result.error || 'Brief synchronization failed.');
        toast(result.error || 'Failed to synchronize brief', 'error');
        return;
      }

      if (result.status === 'MANUAL_OVERRIDE' && !force) {
        setSyncState('manual_override');
        toast('Manual brief edits preserved');
        return;
      }

      setSyncState('synced');
      toast(force ? 'Brief regenerated and saved' : 'Brief synchronized');
    } catch (err) {
      if (seq !== syncSeqRef.current) return;
      const msg = err instanceof Error ? err.message : 'Failed to synchronize brief';
      setSyncState('failed');
      setSyncError(msg);
      toast(msg, 'error');
    }
  };

  // --- Question Handlers ---
  const handleSaveQuestion = async (q: ClarificationQuestion) => {
    if (!qDraft.trim()) return;
    try {
      const updated = await api.patch<ClarificationQuestion>(
        `/analyses/${analysis.id}/questions`,
        { id: q.id, question: qDraft.trim() }
      );
      setBundle((prev) =>
        prev
          ? {
              ...prev,
              questions: prev.questions.map((item) => (item.id === q.id ? updated : item)),
            }
          : prev
      );
      setEditingQId(null);
      toast('Question updated');
      scheduleBriefRefresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update question', 'error');
    }
  };

  const handleToggleQuestionResolved = async (q: ClarificationQuestion) => {
    try {
      const updated = await api.patch<ClarificationQuestion>(
        `/analyses/${analysis.id}/questions`,
        { id: q.id, resolved: !q.resolved }
      );
      setBundle((prev) =>
        prev
          ? {
              ...prev,
              questions: prev.questions.map((item) => (item.id === q.id ? updated : item)),
            }
          : prev
      );
      toast(updated.resolved ? 'Question marked resolved' : 'Question reopened');
      scheduleBriefRefresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update question', 'error');
    }
  };

  const handleChangeQuestionPriority = async (
    q: ClarificationQuestion,
    priority: PriorityLevel
  ) => {
    try {
      const updated = await api.patch<ClarificationQuestion>(
        `/analyses/${analysis.id}/questions`,
        { id: q.id, priority }
      );
      setBundle((prev) =>
        prev
          ? {
              ...prev,
              questions: prev.questions.map((item) => (item.id === q.id ? updated : item)),
            }
          : prev
      );
      toast(`Priority updated to ${priority}`);
      scheduleBriefRefresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update priority', 'error');
    }
  };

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

  const handleExportBrief = () => {
    const blob = new Blob([briefDraft], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${analysis.projectTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-brief.md`;
    a.click();
    URL.revokeObjectURL(url);
    toast('Project brief exported as Markdown');
  };

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newQ.question.trim().length < 3) return;
    try {
      const created = await api.post<ClarificationQuestion>(
        `/analyses/${analysis.id}/questions`,
        newQ
      );
      setBundle({ ...bundle, questions: [...questions, created] });
      setNewQ({
        question: '',
        category: 'General',
        relatedRequirement: '',
        whyItMatters: '',
        priority: 'MEDIUM',
      });
      setAddQOpen(false);
      toast('Custom question added');
      scheduleBriefRefresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to add question', 'error');
    }
  };

  const handleSaveAnswer = async (q: ClarificationQuestion) => {
    const trimmed = answerDraft.trim();
    if (!trimmed) {
      toast('Please enter an answer before saving.', 'error');
      return;
    }
    setSavingAnswer(true);
    try {
      const updated = await api.post<ClarificationQuestion>(
        `/analyses/${analysis.id}/questions/${q.id}/answer`,
        { response: trimmed }
      );
      setBundle((prev) =>
        prev
          ? {
              ...prev,
              questions: prev.questions.map((item) => (item.id === q.id ? updated : item)),
            }
          : prev
      );
      setAnsweringQId(null);
      setAnswerDraft('');
      toast(q.clientResponse ? 'Answer updated' : 'Answer submitted');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to submit answer', 'error');
    } finally {
      setSavingAnswer(false);
    }
  };

  const getResponderMeta = (q: ClarificationQuestion) => {
    const ref = q.clientRespondedBy;
    if (ref && typeof ref === 'object') {
      return {
        id: ref.id || ref._id || '',
        label: ref.name || ref.email || 'Project Member',
      };
    }
    return {
      id: typeof ref === 'string' ? ref : '',
      label: typeof ref === 'string' && ref === user?.id ? user?.name || 'You' : 'Reviewer',
    };
  };

  const handleDeleteQuestion = async (questionId: string) => {
    try {
      const res = await api.delete<{ message: string; deletedQuestion?: ClarificationQuestion }>(
        `/analyses/${analysis.id}/questions/${questionId}`
      );
      const removed = res.deletedQuestion ?? questions.find((q) => q.id === questionId);
      setBundle({
        ...bundle,
        questions: questions.filter((q) => q.id !== questionId),
        deletedQuestions: removed ? [removed, ...deletedQuestions] : deletedQuestions,
      });
      toast('Question moved to Deleted tab');
      scheduleBriefRefresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to delete question', 'error');
    }
  };

  const handleRestoreQuestion = async (questionId: string) => {
    try {
      const restored = await api.post<ClarificationQuestion>(
        `/analyses/${analysis.id}/questions/${questionId}/restore`
      );
      setBundle({
        ...bundle,
        questions: [...questions, restored],
        deletedQuestions: deletedQuestions.filter((q) => q.id !== questionId),
      });
      toast('Question restored');
      scheduleBriefRefresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to restore question', 'error');
    }
  };

  const handlePermanentDeleteQuestion = async (questionId: string) => {
    try {
      await api.delete(`/analyses/${analysis.id}/questions/${questionId}/permanent`);
      setBundle({
        ...bundle,
        deletedQuestions: deletedQuestions.filter((q) => q.id !== questionId),
      });
      toast('Question permanently deleted');
      scheduleBriefRefresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to permanently delete question', 'error');
    }
  };

  // --- Scope Handlers ---
  const handleToggleScope = async (item: ScopeItem) => {
    try {
      const updated = await api.patch<ScopeItem>(`/analyses/${analysis.id}/scope`, {
        id: item.id,
        selected: !item.selected,
      });
      setBundle((prev) =>
        prev
          ? {
              ...prev,
              scopeItems: prev.scopeItems.map((s) => (s.id === item.id ? updated : s)),
            }
          : prev
      );
      scheduleBriefRefresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update item', 'error');
    }
  };

  const handleSaveScope = async (item: ScopeItem) => {
    if (!scopeDraft.title.trim()) return;
    try {
      const updated = await api.patch<ScopeItem>(`/analyses/${analysis.id}/scope`, {
        id: item.id,
        title: scopeDraft.title.trim(),
        description: scopeDraft.description.trim(),
      });
      setBundle((prev) =>
        prev
          ? {
              ...prev,
              scopeItems: prev.scopeItems.map((s) => (s.id === item.id ? updated : s)),
            }
          : prev
      );
      setEditingScopeId(null);
      toast('Scope item updated');
      scheduleBriefRefresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update scope item', 'error');
    }
  };

  const handlePromoteOptionalToScope = async (item: ScopeItem) => {
    try {
      const updated = await api.patch<ScopeItem>(`/analyses/${analysis.id}/scope`, {
        id: item.id,
        isOptionalRecommendation: false,
        selected: true,
      });
      setBundle((prev) =>
        prev
          ? {
              ...prev,
              scopeItems: prev.scopeItems.map((s) => (s.id === item.id ? updated : s)),
            }
          : prev
      );
      toast(`"${item.title}" added to Suggested Scope Checklist`);
      scheduleBriefRefresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to add to scope', 'error');
    }
  };

  const handleBulkScope = async (action: 'SELECT_ALL' | 'CLEAR_ALL') => {
    try {
      const updatedList = await api.patch<ScopeItem[]>(
        `/analyses/${analysis.id}/scope/bulk`,
        { action, isOptionalRecommendation: false }
      );
      setBundle((prev) => (prev ? { ...prev, scopeItems: updatedList } : prev));
      toast(action === 'SELECT_ALL' ? 'All scope items selected' : 'Scope selection cleared');
      scheduleBriefRefresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update checklist', 'error');
    }
  };

  const handleAddScope = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newScope.title.trim().length < 2) return;
    try {
      const created = await api.post<ScopeItem>(`/analyses/${analysis.id}/scope`, newScope);
      setBundle((prev) =>
        prev ? { ...prev, scopeItems: [...prev.scopeItems, created] } : prev
      );
      setNewScope({
        title: '',
        description: '',
        whySuggested: '',
        relatedRequirement: '',
        category: 'Custom',
        priority: 'MEDIUM',
        isOptionalRecommendation: false,
      });
      setAddScopeOpen(false);
      toast('Scope item added');
      scheduleBriefRefresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to add scope item', 'error');
    }
  };

  const handleDeleteScope = async (itemId: string) => {
    try {
      await api.delete(`/analyses/${analysis.id}/scope/${itemId}`);
      setBundle((prev) =>
        prev
          ? {
              ...prev,
              scopeItems: prev.scopeItems.filter((s) => s.id !== itemId),
            }
          : prev
      );
      toast('Scope item removed');
      scheduleBriefRefresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to delete scope item', 'error');
    }
  };

  const buildChecklistMarkdown = () => {
    return [
      `# ${analysis.projectTitle} — Scope Checklist`,
      '',
      '## Suggested Scope Items',
      ...coreScope.map(
        (s) => `- [${s.selected ? 'x' : ' '}] **${s.title}** (${s.priority}) — ${s.description}`
      ),
      '',
      '## Optional AI Recommendations (Not Included in Confirmed Scope)',
      ...optionalScope.map((s) => `- **${s.title}**: ${s.description}`),
    ].join('\n');
  };

  const handleExportMarkdown = () => {
    const md = buildChecklistMarkdown();
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${analysis.projectTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-scope.md`;
    a.click();
    URL.revokeObjectURL(url);
    toast('Checklist exported as Markdown');
  };

  return (
    <AppShell
      title={analysis.projectTitle}
      subtitle="Step 2 of 2 — Clarification Questions & Scope Checklist"
      actions={
        <div className="flex items-center gap-2">
          <Link to={`/analyses/${analysis.id}/requirements`}>
            <Button variant="secondary" size="sm">
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Analysis</span>
            </Button>
          </Link>
          <Button variant="secondary" size="sm" onClick={() => setShareScope('FULL')}>
            <Share2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Share Brief</span>
          </Button>
        </div>
      }
    >
      {/* Step Navigation */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex rounded-xl border border-line bg-surface-elevated p-1">
          <Link
            to={`/analyses/${analysis.id}/requirements`}
            className="rounded-lg px-3.5 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink transition-colors"
          >
            1. Requirement Analysis
          </Link>
          <span className="rounded-lg bg-brand-600 px-3.5 py-1.5 text-xs font-medium text-white">
            2. Clarification & Scope
          </span>
        </div>
      </div>

      {/* SECTION A — AI-GENERATED CLARIFICATION QUESTIONS */}
      <section className="mb-10">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <HelpCircle className="h-5 w-5 text-brand-500" />
              <h2 className="text-lg font-semibold text-ink">
                Section A — Clarification Questions
              </h2>
              <div className="inline-flex rounded-xl border border-line bg-surface-subtle p-1">
                <button
                  type="button"
                  onClick={() => setQuestionTab('ACTIVE')}
                  className={`rounded-lg px-3 py-1 text-xs font-medium transition-all ${
                    questionTab === 'ACTIVE'
                      ? 'bg-surface-elevated text-ink shadow-sm'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  Active ({questions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setQuestionTab('DELETED')}
                  className={`rounded-lg px-3 py-1 text-xs font-medium transition-all ${
                    questionTab === 'DELETED'
                      ? 'bg-surface-elevated text-ink shadow-sm'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  Deleted ({deletedQuestions.length})
                </button>
              </div>
            </div>
            <p className="mt-0.5 text-xs text-ink-secondary">
              Edit, prioritize, resolve, or restore deleted questions before sending them to the client.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canTriggerAi && (
              <Button size="sm" onClick={() => setComposerOpen(true)}>
                <Mail className="h-3.5 w-3.5" />
                Compose Message
              </Button>
            )}
            {canEditQuestions && (
              <Button variant="secondary" size="sm" onClick={() => setAddQOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                Add Question
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                void copyText(
                  questions.map((q, i) => `${i + 1}. [${q.category}] ${q.question}`).join('\n'),
                  'all-q',
                  'All clarification questions copied'
                )
              }
            >
              {copiedId === 'all-q' ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              Copy All
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setShareScope('QUESTIONS')}>
              <Share2 className="h-3.5 w-3.5" />
              Share Questions
            </Button>
          </div>
        </div>

        {questionTab === 'DELETED' ? (
          <div className="space-y-3">
            {deletedQuestions.length === 0 ? (
              <Card className="p-8 text-center">
                <p className="text-sm font-medium text-ink">No deleted questions</p>
                <p className="mt-1 text-xs text-ink-secondary">
                  Questions you remove from the Active tab will appear here so you can restore them anytime.
                </p>
              </Card>
            ) : (
              deletedQuestions.map((q) => (
                <Card key={q.id} className="p-4 border-dashed bg-surface-subtle/30">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 mb-1.5">
                        <Badge variant="neutral">{q.category}</Badge>
                        <Badge variant="neutral">{q.priority} Priority</Badge>
                        {q.deletedAt && (
                          <span className="text-[11px] text-ink-muted">
                            Deleted {new Date(q.deletedAt).toLocaleString()}
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-medium text-ink-secondary line-through decoration-ink-muted/50">
                        {q.question}
                      </p>
                      {q.whyItMatters && (
                        <p className="mt-1 text-xs text-ink-muted">{q.whyItMatters}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleRestoreQuestion(q.id)}
                      >
                        <RotateCcw className="h-3.5 w-3.5 text-brand-500" />
                        Restore
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void handlePermanentDeleteQuestion(q.id)}
                        className="text-rose-600 hover:bg-rose-500/10 hover:text-rose-600 dark:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete Forever
                      </Button>
                    </div>
                  </div>
                </Card>
              ))
            )}
          </div>
        ) : (
          <div className="space-y-3">
          {questions.map((q, idx) => {
            const isEditing = editingQId === q.id;
            const isAnswering = answeringQId === q.id;
            const responder = getResponderMeta(q);
            const canEditThisAnswer =
              canAnswerQuestions &&
              !q.resolved &&
              (accessRole !== 'CLIENT_REVIEWER' || !responder.id || responder.id === user?.id);
            return (
              <Card key={q.id} className="p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-1.5">
                      <span className="font-mono text-xs font-semibold text-ink-muted">
                        Q{idx + 1}
                      </span>
                      <Badge variant="neutral">{q.category}</Badge>
                      {canEditQuestions ? (
                        <select
                          value={q.priority}
                          onChange={(e) =>
                            void handleChangeQuestionPriority(q, e.target.value as PriorityLevel)
                          }
                          aria-label="Question priority"
                          className="rounded-md border border-line bg-surface px-2 py-0.5 text-[11px] font-medium text-ink focus:border-brand-500 focus:outline-none"
                        >
                          <option value="HIGH">HIGH Priority</option>
                          <option value="MEDIUM">MEDIUM Priority</option>
                          <option value="LOW">LOW Priority</option>
                        </select>
                      ) : (
                        <Badge variant="neutral">{q.priority} Priority</Badge>
                      )}
                      {canEditQuestions ? (
                        <button
                          type="button"
                          onClick={() => void handleToggleQuestionResolved(q)}
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                            q.resolved
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                              : 'border-line bg-surface text-ink-secondary hover:text-ink'
                          }`}
                        >
                          <Check className="h-3 w-3" />
                          {q.resolved ? 'Resolved' : 'Mark Resolved'}
                        </button>
                      ) : q.resolved ? (
                        <Badge variant="green">
                          <Lock className="mr-1 inline h-3 w-3" />
                          Resolved
                        </Badge>
                      ) : (
                        <Badge variant="amber">Open</Badge>
                      )}
                      {q.relatedRequirement && (
                        <span className="text-[11px] text-ink-muted">
                          Related: <span className="text-ink-secondary">{q.relatedRequirement}</span>
                        </span>
                      )}
                    </div>

                    {isEditing ? (
                      <div className="space-y-2 mt-2">
                        <textarea
                          rows={2}
                          value={qDraft}
                          onChange={(e) => setQDraft(e.target.value)}
                          className="w-full rounded-lg border border-brand-500 bg-surface p-2.5 text-sm text-ink focus:outline-none"
                        />
                        <div className="flex gap-2">
                          <Button size="sm" onClick={() => void handleSaveQuestion(q)}>
                            Save
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setEditingQId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <p className="text-sm font-medium text-ink">{q.question}</p>
                        {q.whyItMatters && (
                          <p className="mt-1 text-xs text-ink-secondary">
                            <span className="font-medium text-ink">Why it matters:</span>{' '}
                            {q.whyItMatters}
                          </p>
                        )}
                      </>
                    )}

                    {/* Client / Reviewer Answer Display & Editor */}
                    {(q.clientResponse || isAnswering || canEditThisAnswer || q.resolved) && (
                      <div className="mt-3 rounded-lg border border-line bg-surface-subtle/60 p-3 text-xs space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                            <MessageSquare className="h-3.5 w-3.5 text-brand-500" />
                            Client Response
                          </span>
                          {q.clientRespondedAt && q.clientResponse && (
                            <span className="text-[11px] text-ink-muted">
                              {responder.label} · {new Date(q.clientRespondedAt).toLocaleString()}
                            </span>
                          )}
                        </div>

                        {isAnswering ? (
                          <div className="space-y-2">
                            <textarea
                              rows={3}
                              maxLength={3000}
                              aria-label="Clarification answer"
                              value={answerDraft}
                              onChange={(e) => setAnswerDraft(e.target.value)}
                              placeholder="Write your clarification answer for the team…"
                              className="w-full rounded-lg border border-brand-500 bg-surface p-2.5 text-xs text-ink focus:outline-none"
                            />
                            <div className="flex items-center gap-2">
                              <Button
                                size="sm"
                                loading={savingAnswer}
                                disabled={!answerDraft.trim()}
                                onClick={() => void handleSaveAnswer(q)}
                              >
                                {q.clientResponse ? 'Update Answer' : 'Submit Answer'}
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setAnsweringQId(null);
                                  setAnswerDraft('');
                                }}
                              >
                                Cancel
                              </Button>
                            </div>
                          </div>
                        ) : q.clientResponse ? (
                          <p className="whitespace-pre-wrap text-ink-secondary">{q.clientResponse}</p>
                        ) : q.resolved ? (
                          <p className="inline-flex items-center gap-1.5 text-ink-muted">
                            <Lock className="h-3 w-3" />
                            This question has been resolved and can no longer be answered or edited.
                          </p>
                        ) : null}

                        {!isAnswering && q.resolved && q.clientResponse && (
                          <p className="inline-flex items-center gap-1.5 text-[11px] text-ink-muted">
                            <Lock className="h-3 w-3" />
                            Resolved — responses are locked and can no longer be edited.
                          </p>
                        )}

                        {!isAnswering && canEditThisAnswer && (
                          <div className="pt-0.5">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                setAnsweringQId(q.id);
                                setAnswerDraft(q.clientResponse || '');
                              }}
                            >
                              {q.clientResponse ? 'Edit Answer' : 'Submit Answer'}
                            </Button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {!isEditing && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          void copyText(q.question, q.id, 'Question copied to clipboard')
                        }
                        className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-subtle hover:text-ink"
                        title="Copy question"
                      >
                        {copiedId === q.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                      {canEditQuestions && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingQId(q.id);
                              setQDraft(q.question);
                            }}
                            className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-subtle hover:text-ink"
                            title="Edit question"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteQuestion(q.id)}
                            className="rounded-lg p-1.5 text-ink-muted hover:bg-rose-500/10 hover:text-rose-600"
                            title="Delete question"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
        )}
      </section>

      {/* SECTION B — AI-SUGGESTED SCOPE CHECKLIST (TWO SEPARATED COLUMNS) */}
      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ListChecks className="h-5 w-5 text-emerald-500" />
              <h2 className="text-lg font-semibold text-ink">
                Section B — Suggested Scope Checklist
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-ink-secondary">
              Review and confirm core scope items on the left. Optional AI recommendations on the
              right are never included automatically.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => setAddScopeOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              Add Custom Item
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                void copyText(
                  buildChecklistMarkdown(),
                  'all-scope',
                  'Scope checklist copied as Markdown'
                )
              }
            >
              {copiedId === 'all-scope' ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              Copy Checklist
            </Button>
            <Button variant="secondary" size="sm" onClick={handleExportMarkdown}>
              <Download className="h-3.5 w-3.5" />
              Export .md
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setShareScope('SCOPE')}>
              <Share2 className="h-3.5 w-3.5" />
              Share Scope
            </Button>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          {/* COLUMN 1: Suggested Scope Items */}
          <Card className="p-5 flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
              <div>
                <h3 className="text-sm font-semibold text-ink">
                  Column 1 — Suggested Scope Items
                </h3>
                <p className="text-[11px] text-ink-muted">
                  {coreScope.filter((s) => s.selected).length} of {coreScope.length} selected for
                  project brief
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void handleBulkScope('SELECT_ALL')}
                >
                  Select all
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void handleBulkScope('CLEAR_ALL')}
                >
                  Clear all
                </Button>
              </div>
            </div>

            <div className="mt-4 space-y-3 flex-1">
              {coreScope.map((item) => {
                const isEditing = editingScopeId === item.id;
                return (
                  <div
                    key={item.id}
                    className={`rounded-xl border p-3.5 transition-colors ${
                      item.selected
                        ? 'border-brand-500/35 bg-brand-500/[0.03]'
                        : 'border-line bg-surface'
                    }`}
                  >
                    {isEditing ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={scopeDraft.title}
                          onChange={(e) =>
                            setScopeDraft({ ...scopeDraft, title: e.target.value })
                          }
                          className="w-full rounded-lg border border-brand-500 bg-surface px-2.5 py-1.5 text-sm text-ink focus:outline-none"
                        />
                        <textarea
                          rows={2}
                          value={scopeDraft.description}
                          onChange={(e) =>
                            setScopeDraft({ ...scopeDraft, description: e.target.value })
                          }
                          className="w-full rounded-lg border border-line bg-surface p-2 text-xs text-ink focus:outline-none"
                        />
                        <div className="flex gap-2">
                          <Button size="sm" onClick={() => void handleSaveScope(item)}>
                            Save
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setEditingScopeId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start gap-3">
                        <button
                          type="button"
                          onClick={() => void handleToggleScope(item)}
                          className="mt-0.5 text-brand-600 dark:text-brand-400 shrink-0"
                          aria-label={item.selected ? 'Deselect scope item' : 'Select scope item'}
                        >
                          {item.selected ? (
                            <CheckSquare className="h-4 w-4" />
                          ) : (
                            <Square className="h-4 w-4 text-ink-muted" />
                          )}
                        </button>

                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-medium text-ink">{item.title}</span>
                            <Badge
                              variant={
                                item.priority === 'HIGH'
                                  ? 'red'
                                  : item.priority === 'MEDIUM'
                                  ? 'amber'
                                  : 'neutral'
                              }
                            >
                              {item.priority}
                            </Badge>
                          </div>
                          <p className="mt-1 text-xs text-ink-secondary">{item.description}</p>
                          {item.whySuggested && (
                            <p className="mt-1.5 text-[11px] text-ink-muted">
                              <span className="font-medium text-ink-secondary">Why suggested:</span>{' '}
                              {item.whySuggested}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingScopeId(item.id);
                              setScopeDraft({
                                title: item.title,
                                description: item.description,
                              });
                            }}
                            className="rounded-md p-1 text-ink-muted hover:bg-surface-subtle hover:text-ink"
                            title="Edit item"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteScope(item.id)}
                            className="rounded-md p-1 text-ink-muted hover:bg-rose-500/10 hover:text-rose-600"
                            title="Delete item"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>

          {/* COLUMN 2: Additional AI-Recommended Features */}
          <Card className="p-5 flex flex-col border-dashed border-line-strong bg-surface-subtle/30">
            <div className="border-b border-line pb-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-brand-500" />
                  <h3 className="text-sm font-semibold text-ink">
                    Column 2 — Additional AI-Recommended Features
                  </h3>
                </div>
                <Badge variant="neutral">{optionalScope.length} Optional</Badge>
              </div>
              <p className="mt-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                Optional AI Recommendations — Not Included in Confirmed Scope
              </p>
            </div>

            <div className="mt-4 space-y-3 flex-1">
              {optionalScope.length === 0 ? (
                <p className="py-8 text-center text-xs text-ink-muted">
                  All optional recommendations have been moved or removed.
                </p>
              ) : (
                optionalScope.map((item) => {
                  const isEditing = editingScopeId === item.id;
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-line bg-surface-elevated p-3.5"
                    >
                      {isEditing ? (
                        <div className="space-y-2">
                          <input
                            type="text"
                            value={scopeDraft.title}
                            onChange={(e) =>
                              setScopeDraft({ ...scopeDraft, title: e.target.value })
                            }
                            className="w-full rounded-lg border border-brand-500 bg-surface px-2.5 py-1.5 text-sm text-ink focus:outline-none"
                          />
                          <textarea
                            rows={2}
                            value={scopeDraft.description}
                            onChange={(e) =>
                              setScopeDraft({ ...scopeDraft, description: e.target.value })
                            }
                            className="w-full rounded-lg border border-line bg-surface p-2 text-xs text-ink focus:outline-none"
                          />
                          <div className="flex gap-2">
                            <Button size="sm" onClick={() => void handleSaveScope(item)}>
                              Save
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setEditingScopeId(null)}
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-sm font-medium text-ink">{item.title}</span>
                                <Badge variant="neutral">Optional · {item.priority}</Badge>
                              </div>
                              <p className="mt-1 text-xs text-ink-secondary">{item.description}</p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  void copyText(
                                    `${item.title}: ${item.description}`,
                                    item.id,
                                    'Feature copied'
                                  )
                                }
                                className="rounded-md p-1 text-ink-muted hover:bg-surface-subtle hover:text-ink"
                                title="Copy"
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingScopeId(item.id);
                                  setScopeDraft({
                                    title: item.title,
                                    description: item.description,
                                  });
                                }}
                                className="rounded-md p-1 text-ink-muted hover:bg-surface-subtle hover:text-ink"
                                title="Edit"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteScope(item.id)}
                                className="rounded-md p-1 text-ink-muted hover:bg-rose-500/10 hover:text-rose-600"
                                title="Remove"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          {(item.whySuggested || item.potentialBenefit) && (
                            <div className="mt-2 space-y-1 text-[11px] text-ink-muted">
                              {item.whySuggested && (
                                <p>
                                  <span className="font-medium text-ink-secondary">
                                    Why useful:
                                  </span>{' '}
                                  {item.whySuggested}
                                </p>
                              )}
                              {item.potentialBenefit && (
                                <p>
                                  <span className="font-medium text-ink-secondary">
                                    Potential benefit:
                                  </span>{' '}
                                  {item.potentialBenefit}
                                </p>
                              )}
                            </div>
                          )}

                          <div className="mt-3 pt-2 border-t border-line/60">
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => void handlePromoteOptionalToScope(item)}
                            >
                              <ArrowRightCircle className="h-3.5 w-3.5 text-brand-500" />
                              Add to Scope Checklist
                            </Button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </Card>
        </div>
      </section>

      {/* SECTION C — EDITABLE FINAL PROJECT BRIEF */}
      <section className="mt-10">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-ink">
                Section C — Final Project Brief
              </h2>
              {analysis.aiProvider === 'mock' && (
                <Badge variant="amber">Demo Mode · Mock AI</Badge>
              )}
              {syncState === 'syncing' && <Badge variant="brand">Synchronizing brief…</Badge>}
              {syncState === 'synced' && <Badge variant="green">Brief up to date</Badge>}
              {syncState === 'manual_override' && (
                <Badge variant="amber">Manual edits preserved</Badge>
              )}
              {syncState === 'failed' && <Badge variant="red">Sync failed</Badge>}
            </div>
            <p className="mt-0.5 text-xs text-ink-secondary">
              {syncState === 'manual_override'
                ? 'Your manual brief edits are preserved. Click Replace with Latest to sync from current questions & scope.'
                : syncState === 'failed'
                ? syncError || 'Failed to synchronize brief. Your question and scope edits remain saved.'
                : 'Automatically stays synchronized with saved requirements, questions, and scope.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {syncState === 'failed' && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void syncBriefFromServer(false)}
              >
                Retry Sync
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              loading={syncState === 'syncing'}
              onClick={() => void syncBriefFromServer(true)}
            >
              {syncState === 'manual_override' ? 'Replace with Latest' : 'Regenerate Brief'}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void copyText(briefDraft, 'final-brief', 'Final brief copied')}
            >
              {copiedId === 'final-brief' ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              Copy Brief
            </Button>
            <Button variant="secondary" size="sm" onClick={handleExportBrief}>
              <Download className="h-3.5 w-3.5" />
              Export .md
            </Button>
            <Button size="sm" onClick={() => void handleSaveBrief()} loading={savingBrief}>
              Save Brief
            </Button>
          </div>
        </div>
        <Card className="p-4">
          <textarea
            rows={14}
            value={briefDraft}
            onChange={(e) => {
              setBriefDraft(e.target.value);
              setBriefDirty(true);
              setSyncState('manual_override');
            }}
            aria-label="Editable final project brief"
            className="w-full rounded-lg border border-line bg-surface p-3.5 font-mono text-xs leading-relaxed text-ink focus:border-brand-500 focus:outline-none"
          />
        </Card>
      </section>

      {/* Add Question Modal */}
      <WorkspacePanel
        analysisId={analysis.id}
        scopeItems={scopeItems}
        onScopeUpdated={() => {
          void api.get<AnalysisBundle>(`/analyses/${analysis.id}`).then((data) => setBundle(data));
        }}
      />

      <Modal
        open={addQOpen}
        onClose={() => setAddQOpen(false)}
        title="Add Custom Clarification Question"
      >
        <form onSubmit={handleAddQuestion} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">Question</label>
            <textarea
              required
              rows={3}
              value={newQ.question}
              onChange={(e) => setNewQ({ ...newQ, question: e.target.value })}
              placeholder="What question do you need the client to answer?"
              className="w-full rounded-lg border border-line bg-surface p-2.5 text-sm text-ink focus:border-brand-500 focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Category</label>
              <input
                type="text"
                value={newQ.category}
                onChange={(e) => setNewQ({ ...newQ, category: e.target.value })}
                className="w-full rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-ink focus:border-brand-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Priority</label>
              <select
                value={newQ.priority}
                onChange={(e) => setNewQ({ ...newQ, priority: e.target.value as PriorityLevel })}
                className="w-full rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-ink focus:border-brand-500 focus:outline-none"
              >
                <option value="HIGH">HIGH</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="LOW">LOW</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">
              Why it matters (optional)
            </label>
            <input
              type="text"
              value={newQ.whyItMatters}
              onChange={(e) => setNewQ({ ...newQ, whyItMatters: e.target.value })}
              className="w-full rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-ink focus:border-brand-500 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setAddQOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Add Question</Button>
          </div>
        </form>
      </Modal>

      {/* Add Scope Item Modal */}
      <Modal
        open={addScopeOpen}
        onClose={() => setAddScopeOpen(false)}
        title="Add Custom Scope Item"
      >
        <form onSubmit={handleAddScope} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">
              Feature Name
            </label>
            <input
              required
              type="text"
              value={newScope.title}
              onChange={(e) => setNewScope({ ...newScope, title: e.target.value })}
              placeholder="e.g. Multi-currency pricing toggle"
              className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">
              Description
            </label>
            <textarea
              rows={2}
              value={newScope.description}
              onChange={(e) => setNewScope({ ...newScope, description: e.target.value })}
              className="w-full rounded-lg border border-line bg-surface p-2.5 text-sm text-ink focus:border-brand-500 focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Priority</label>
              <select
                value={newScope.priority}
                onChange={(e) =>
                  setNewScope({ ...newScope, priority: e.target.value as PriorityLevel })
                }
                className="w-full rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-ink focus:border-brand-500 focus:outline-none"
              >
                <option value="HIGH">HIGH</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="LOW">LOW</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Column</label>
              <select
                value={newScope.isOptionalRecommendation ? 'OPTIONAL' : 'CORE'}
                onChange={(e) =>
                  setNewScope({
                    ...newScope,
                    isOptionalRecommendation: e.target.value === 'OPTIONAL',
                  })
                }
                className="w-full rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-ink focus:border-brand-500 focus:outline-none"
              >
                <option value="CORE">Suggested Scope</option>
                <option value="OPTIONAL">Optional Recommendation</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setAddScopeOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Add Item</Button>
          </div>
        </form>
      </Modal>

      <ClarificationComposerModal
        open={composerOpen}
        onClose={() => setComposerOpen(false)}
        analysisId={analysis.id}
        questions={questions}
      />

      {shareScope && (
        <ShareModal
          open={Boolean(shareScope)}
          onClose={() => setShareScope(null)}
          analysisId={analysis.id}
          defaultScope={shareScope}
          existingLinks={bundle.shareLinks || []}
          onLinksChange={(links) => setBundle({ ...bundle, shareLinks: links })}
        />
      )}
    </AppShell>
  );
}
