import {
  Copy,
  ExternalLink,
  FolderOpen,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Spinner,
} from '../components/ui/Primitives';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { Analysis, AnalysisSummary } from '../types';

export function HistoryPage() {
  const navigate = useNavigate();
  const { toast } = useToast();

  const [items, setItems] = useState<AnalysisSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sort, setSort] = useState('updated');
  const [deleteTarget, setDeleteTarget] = useState<AnalysisSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchHistory = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter) params.set('status', statusFilter);
      params.set('sort', sort);
      const data = await api.get<AnalysisSummary[]>(`/analyses?${params.toString()}`);
      setItems(data);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load history', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, sort, toast]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchHistory();
    }, 200);
    return () => clearTimeout(timer);
  }, [fetchHistory]);

  const handleDuplicate = async (id: string) => {
    try {
      const copy = await api.post<Analysis>(`/analyses/${id}/duplicate`);
      toast('Analysis duplicated');
      navigate(`/analyses/${copy.id}/requirements`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to duplicate', 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/analyses/${deleteTarget.id}`);
      setItems((prev) => prev.filter((i) => i.id !== deleteTarget.id));
      toast('Analysis deleted');
      setDeleteTarget(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to delete', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AppShell
      title="Analysis History"
      subtitle="Search, reopen, duplicate, or manage your saved project briefs."
      actions={
        <Link to="/dashboard">
          <Button size="sm">
            <Plus className="h-3.5 w-3.5" />
            New Analysis
          </Button>
        </Link>
      }
    >
      {/* Filters Bar */}
      <Card className="p-4 mb-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by project title or request text..."
              className="w-full rounded-lg border border-line bg-surface pl-9 pr-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-brand-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2.5">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-line bg-surface px-3 py-2 text-xs font-medium text-ink focus:border-brand-500 focus:outline-none"
              aria-label="Filter by status"
            >
              <option value="">All Statuses</option>
              <option value="DRAFT">Draft</option>
              <option value="IN_REVIEW">In Review</option>
              <option value="READY">Ready</option>
            </select>

            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="rounded-lg border border-line bg-surface px-3 py-2 text-xs font-medium text-ink focus:border-brand-500 focus:outline-none"
              aria-label="Sort analyses"
            >
              <option value="updated">Last Updated</option>
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
            </select>
          </div>
        </div>
      </Card>

      {loading ? (
        <Spinner label="Loading your analysis history..." />
      ) : items.length === 0 ? (
        <Card className="p-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-surface-subtle text-ink-muted">
            <FolderOpen className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-ink">No matching analyses</h3>
          <p className="mt-1 text-xs text-ink-secondary">
            {search || statusFilter
              ? 'Try adjusting your search or filter criteria.'
              : 'Create your first requirement analysis to see it saved here.'}
          </p>
          <div className="mt-5">
            <Link to="/dashboard">
              <Button>Create New Analysis</Button>
            </Link>
          </div>
        </Card>
      ) : (
        <div className="grid gap-4">
          {items.map((item) => (
            <Card key={item.id} className="p-5 hover:border-line-strong transition-all">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Link
                      to={`/analyses/${item.id}/requirements`}
                      className="text-base font-semibold text-ink hover:text-brand-600 dark:hover:text-brand-400"
                    >
                      {item.projectTitle}
                    </Link>
                    <Badge
                      variant={
                        item.status === 'READY'
                          ? 'green'
                          : item.status === 'IN_REVIEW'
                          ? 'brand'
                          : 'neutral'
                      }
                    >
                      {item.status.replace('_', ' ')}
                    </Badge>
                  </div>

                  <p className="mt-1.5 text-xs text-ink-secondary line-clamp-2">
                    {item.requestPreview}
                  </p>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Badge variant="green">{item.counts.confirmed} Confirmed</Badge>
                    <Badge variant="amber">{item.counts.unclear} Unclear</Badge>
                    <Badge variant="red">{item.counts.missing} Missing</Badge>
                    <span className="text-[11px] text-ink-muted ml-1">
                      Created {new Date(item.createdAt).toLocaleDateString()} · Updated{' '}
                      {new Date(item.updatedAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Link to={`/analyses/${item.id}/requirements`}>
                    <Button size="sm">
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open
                    </Button>
                  </Link>
                  <Link to={`/analyses/${item.id}/clarification`}>
                    <Button variant="secondary" size="sm">
                      Questions & Scope
                    </Button>
                  </Link>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleDuplicate(item.id)}
                    title="Duplicate analysis"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Duplicate
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setDeleteTarget(item)}
                    className="text-rose-600 hover:bg-rose-500/10 hover:text-rose-600 dark:text-rose-400"
                    title="Delete analysis"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
        title="Delete Analysis?"
        description={`Are you sure you want to permanently delete "${deleteTarget?.projectTitle}" along with its clarification questions, scope checklist, and share links?`}
        loading={deleting}
      />
    </AppShell>
  );
}
