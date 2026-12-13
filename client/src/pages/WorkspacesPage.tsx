import { ArrowRight, Building2, Link2, Plus, Users, FolderLock } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { Badge, Button, Card, Modal } from '../components/ui/Primitives';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { WorkspaceRole, WorkspaceSummaryItem } from '../types';

function roleBadgeVariant(role: WorkspaceRole): 'green' | 'brand' | 'amber' {
  if (role === 'WORKSPACE_OWNER') return 'green';
  if (role === 'WORKSPACE_ADMIN') return 'brand';
  return 'amber';
}

function roleLabel(role: WorkspaceRole): string {
  if (role === 'WORKSPACE_OWNER') return 'Owner';
  if (role === 'WORKSPACE_ADMIN') return 'Admin';
  return 'Member';
}

export function WorkspacesPage() {
  const { toast } = useToast();
  const navigate = useNavigate();

  const [workspaces, setWorkspaces] = useState<WorkspaceSummaryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);

  const [joinOpen, setJoinOpen] = useState(false);
  const [joinInput, setJoinInput] = useState('');

  const loadWorkspaces = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await api.get<WorkspaceSummaryItem[]>('/workspaces');
      setWorkspaces(Array.isArray(items) ? items : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load workspaces');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspaces();
  }, [loadWorkspaces]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      toast('Workspace name must be at least 2 characters', 'error');
      return;
    }
    setCreating(true);
    try {
      const created = await api.post<WorkspaceSummaryItem>('/workspaces', {
        name: trimmed,
        description: description.trim(),
      });
      toast('Workspace created');
      setCreateOpen(false);
      setName('');
      setDescription('');
      navigate(`/workspaces/${created.id}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to create workspace', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = joinInput.trim();
    if (!raw) return;

    // Accept full URL or raw token
    const inviteMatch = raw.match(/\/workspaces\/invite\/([^/?#]+)/);
    if (inviteMatch) {
      navigate(`/workspaces/invite/${inviteMatch[1]}`);
      return;
    }
    const joinMatch = raw.match(/\/workspaces\/join\/([^/?#]+)/);
    if (joinMatch) {
      navigate(`/workspaces/join/${joinMatch[1]}`);
      return;
    }
    navigate(`/workspaces/join/${raw}`);
  };

  return (
    <AppShell
      title="Workspaces"
      subtitle="Collaborate inside isolated workspaces with explicit project-level permissions."
      actions={
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => setJoinOpen(true)}>
            <Link2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Join with Link</span>
          </Button>
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            <span>New Workspace</span>
          </Button>
        </div>
      }
    >
      {loading ? (
        <Card className="p-8 text-center text-sm text-ink-secondary">Loading workspaces…</Card>
      ) : error ? (
        <Card className="p-6 flex items-center justify-between gap-4">
          <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>
          <Button size="sm" variant="secondary" onClick={() => void loadWorkspaces()}>
            Retry
          </Button>
        </Card>
      ) : workspaces.length === 0 ? (
        <Card className="mx-auto max-w-lg p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-500/10 text-brand-600 dark:text-brand-400">
            <Building2 className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-ink">No workspaces yet</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
            Create a workspace to organize team members and selectively share projects — workspace membership never automatically exposes private projects.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              Create Workspace
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setJoinOpen(true)}>
              <Link2 className="h-3.5 w-3.5" />
              Join via Link
            </Button>
          </div>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {workspaces.map((ws) => (
            <Link key={ws.id} to={`/workspaces/${ws.id}`} className="group block">
              <Card className="flex h-full flex-col justify-between p-5 transition-all hover:border-brand-500/50 hover:shadow-card">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-500/10 text-brand-600 dark:text-brand-400">
                      <Building2 className="h-4.5 w-4.5" />
                    </div>
                    <Badge variant={roleBadgeVariant(ws.role)}>{roleLabel(ws.role)}</Badge>
                  </div>
                  <h2 className="mt-3 text-base font-semibold text-ink group-hover:text-brand-600 dark:group-hover:text-brand-400">
                    {ws.name}
                  </h2>
                  <p className="mt-1 line-clamp-2 text-xs text-ink-secondary">
                    {ws.description || 'No description provided.'}
                  </p>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-line pt-3 text-xs text-ink-muted">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" />
                      {ws.memberCount} {ws.memberCount === 1 ? 'member' : 'members'}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <FolderLock className="h-3.5 w-3.5" />
                      {ws.accessibleProjectCount} accessible
                    </span>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:text-brand-500" />
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Workspace"
        subtitle="Workspace membership is separate from project access. You stay in control of who can see each project."
      >
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-ink-secondary">
              Workspace Name
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Acme Product Studio"
              className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-ink-secondary">
              Description <span className="text-ink-muted">(optional)</span>
            </label>
            <textarea
              rows={3}
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What projects or teams collaborate here?"
              className="w-full rounded-lg border border-line bg-surface p-3 text-sm text-ink focus:border-brand-500 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={creating}>
              Create Workspace
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={joinOpen}
        onClose={() => setJoinOpen(false)}
        title="Join a Workspace"
        subtitle="Paste a workspace invitation link or shareable join link received from an owner or admin."
      >
        <form onSubmit={handleJoinSubmit} className="space-y-4">
          <input
            type="text"
            required
            value={joinInput}
            onChange={(e) => setJoinInput(e.target.value)}
            placeholder="https://.../workspaces/join/... or invite token"
            className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand-500 focus:outline-none"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setJoinOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Continue</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
