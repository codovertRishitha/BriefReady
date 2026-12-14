import { ArrowRight, Building2, FolderLock, Link2, Plus, Trash2, Users } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { Badge, Button, Card, Modal } from '../components/ui/Primitives';
import { Select } from '../components/ui/Select';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { AnalysisSummary, WorkspaceRole, WorkspaceSummaryItem } from '../types';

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

interface PendingInvite {
  email: string;
  role: 'WORKSPACE_MEMBER' | 'WORKSPACE_ADMIN';
}

export function WorkspacesPage() {
  const { toast } = useToast();
  const navigate = useNavigate();

  const [workspaces, setWorkspaces] = useState<WorkspaceSummaryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // 4-step Create Workspace Wizard state
  const [createOpen, setCreateOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3 | 4>(1);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [eligibleProjects, setEligibleProjects] = useState<AnalysisSummary[]>([]);
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([]);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'WORKSPACE_MEMBER' | 'WORKSPACE_ADMIN'>(
    'WORKSPACE_MEMBER'
  );
  const [pendingInvites, setPendingInvites] = useState<PendingInvite[]>([]);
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

  const openCreateWizard = async () => {
    setWizardStep(1);
    setName('');
    setDescription('');
    setSelectedProjectIds([]);
    setPendingInvites([]);
    setInviteEmail('');
    setCreateOpen(true);

    // Load eligible PRIVATE projects only (exclude projects already attached to a workspace)
    try {
      const list = await api.get<AnalysisSummary[]>('/analyses?sort=updated');
      setEligibleProjects(
        Array.isArray(list) ? list.filter((p) => !p.workspaceId) : []
      );
    } catch {
      setEligibleProjects([]);
    }
  };

  const toggleProject = (projectId: string) => {
    setSelectedProjectIds((prev) =>
      prev.includes(projectId) ? prev.filter((id) => id !== projectId) : [...prev, projectId]
    );
  };

  const addPendingInvite = () => {
    const clean = inviteEmail.trim().toLowerCase();
    if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      toast('Enter a valid email address', 'error');
      return;
    }
    if (pendingInvites.some((i) => i.email === clean)) {
      toast('This email is already queued for invitation', 'error');
      return;
    }
    setPendingInvites((prev) => [...prev, { email: clean, role: inviteRole }]);
    setInviteEmail('');
  };

  const handleCreate = async () => {
    if (creating) return;
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      toast('Workspace name must be at least 2 characters', 'error');
      setWizardStep(1);
      return;
    }
    setCreating(true);
    try {
      const created = await api.post<WorkspaceSummaryItem>('/workspaces', {
        name: trimmed,
        description: description.trim(),
        initialProjectIds: selectedProjectIds,
      });

      // Dispatch optional email invitations sequentially without blocking workspace creation
      for (const inv of pendingInvites) {
        try {
          await api.post(`/workspaces/${created.id}/invitations`, {
            email: inv.email,
            role: inv.role,
            expiresInHours: 72,
          });
        } catch {
          toast(`Workspace created, but failed to invite ${inv.email}`, 'error');
        }
      }

      toast('Workspace created');
      setCreateOpen(false);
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

  const stepLabels = ['1. Details', '2. Add Projects', '3. Invite Members', '4. Review'];

  return (
    <AppShell
      title="Workspaces"
      subtitle="Collaborate inside isolated workspaces with explicit project-level permissions."
      actions={
        <div className="flex items-center gap-2" data-tour="workspaces-overview">
          <Button size="sm" variant="secondary" onClick={() => setJoinOpen(true)}>
            <Link2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Join with Link</span>
          </Button>
          <Button size="sm" onClick={() => void openCreateWizard()}>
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
            <Button size="sm" onClick={() => void openCreateWizard()}>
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

      {/* 4-Step Guided Workspace Creation Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Workspace"
        subtitle="Workspace membership is separate from project access. Only explicitly selected private projects will be associated."
        maxWidth="max-w-xl"
        footer={
          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                wizardStep === 1 ? setCreateOpen(false) : setWizardStep((s) => (s - 1) as 1 | 2 | 3 | 4)
              }
            >
              {wizardStep === 1 ? 'Cancel' : 'Back'}
            </Button>
            {wizardStep < 4 ? (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  if (wizardStep === 1 && name.trim().length < 2) {
                    toast('Workspace name must be at least 2 characters', 'error');
                    return;
                  }
                  setWizardStep((s) => (s + 1) as 1 | 2 | 3 | 4);
                }}
              >
                Next
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                loading={creating}
                onClick={() => void handleCreate()}
              >
                Create Workspace
              </Button>
            )}
          </div>
        }
      >
        {/* Stepper */}
        <div className="mb-4 flex flex-wrap gap-1.5">
          {stepLabels.map((lbl, idx) => {
            const stepNum = (idx + 1) as 1 | 2 | 3 | 4;
            return (
              <span
                key={lbl}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                  wizardStep === stepNum
                    ? 'bg-brand-600 text-white'
                    : wizardStep > stepNum
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                    : 'bg-surface-subtle text-ink-muted'
                }`}
              >
                {lbl}
              </span>
            );
          })}
        </div>

        {wizardStep === 1 && (
          <div className="space-y-4">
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
          </div>
        )}

        {wizardStep === 2 && (
          <div className="space-y-3 text-xs">
            <p className="text-ink-secondary">
              Optionally associate your eligible <strong>private</strong> projects. Projects already belonging to another workspace are excluded and never transferred silently.
            </p>
            {eligibleProjects.length === 0 ? (
              <div className="rounded-lg border border-line bg-surface-subtle/50 p-4 text-center text-ink-muted">
                No eligible private projects found. You can skip this step and add projects later.
              </div>
            ) : (
              <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                {eligibleProjects.map((p) => (
                  <label
                    key={p.id}
                    className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2 hover:bg-surface-subtle"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <input
                        type="checkbox"
                        checked={selectedProjectIds.includes(p.id)}
                        onChange={() => toggleProject(p.id)}
                        className="rounded border-line text-brand-600 focus:ring-brand-500"
                      />
                      <span className="truncate font-medium text-ink">{p.projectTitle}</span>
                    </div>
                    <Badge variant="neutral">{p.status}</Badge>
                  </label>
                ))}
              </div>
            )}
          </div>
        )}

        {wizardStep === 3 && (
          <div className="space-y-3 text-xs">
            <p className="text-ink-secondary">
              Invite members by email now, or skip and invite later. Joining a workspace never grants automatic access to its projects.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="teammate@company.com"
                className="flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink"
              />
              <div className="w-full sm:w-44">
                <Select<'WORKSPACE_MEMBER' | 'WORKSPACE_ADMIN'>
                  size="sm"
                  ariaLabel="Member role"
                  value={inviteRole}
                  onChange={setInviteRole}
                  options={[
                    { value: 'WORKSPACE_MEMBER', label: 'Workspace Member' },
                    { value: 'WORKSPACE_ADMIN', label: 'Workspace Admin' },
                  ]}
                />
              </div>
              <Button type="button" size="sm" variant="secondary" onClick={addPendingInvite}>
                Add
              </Button>
            </div>
            {pendingInvites.length > 0 && (
              <div className="space-y-1.5">
                {pendingInvites.map((inv) => (
                  <div
                    key={inv.email}
                    className="flex items-center justify-between rounded-lg border border-line px-3 py-1.5"
                  >
                    <div>
                      <span className="font-medium text-ink">{inv.email}</span>{' '}
                      <span className="text-ink-muted">({inv.role.replace('WORKSPACE_', '')})</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingInvites((prev) => prev.filter((i) => i.email !== inv.email))
                      }
                      className="text-ink-muted hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {wizardStep === 4 && (
          <div className="space-y-3 text-xs">
            <div className="rounded-lg border border-line bg-surface-subtle/50 p-3 space-y-1">
              <p className="font-semibold text-ink">{name.trim()}</p>
              <p className="text-ink-secondary">{description.trim() || 'No description'}</p>
            </div>
            <div className="rounded-lg border border-line p-3">
              <p className="font-medium text-ink">
                Existing private projects to associate: {selectedProjectIds.length}
              </p>
              <p className="mt-1 font-medium text-ink">
                Invitations queued: {pendingInvites.length}
              </p>
            </div>
          </div>
        )}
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
