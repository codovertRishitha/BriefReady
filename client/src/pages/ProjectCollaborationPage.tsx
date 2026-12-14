import {
  Check,
  CheckCircle2,
  Copy,
  FolderLock,
  MessageSquare,
  Pencil,
  Shield,
  Trash2,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ProjectWorkflowNav } from '../components/common/ProjectWorkflowNav';
import { AppShell } from '../components/layout/AppShell';
import { Badge, Button, Card, Spinner } from '../components/ui/Primitives';
import { Select } from '../components/ui/Select';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { NormalizedProjectRole, ScopeItem, WorkspaceSummaryItem } from '../types';

type TabKey = 'access' | 'discussion' | 'decisions';
type AssignableRole = 'EDITOR' | 'CLIENT_REVIEWER' | 'VIEWER';

interface UserRef {
  id?: string;
  _id?: string;
  name?: string;
  email?: string;
}

interface CollabData {
  role: NormalizedProjectRole;
  workspaceId?: string | null;
  workspace?: { id: string; name: string } | null;
  permissions: {
    canManageMembers: boolean;
    canEditRequirements: boolean;
    canTriggerAi?: boolean;
    canAnswerQuestions?: boolean;
    canApproveScope: boolean;
    canComment: boolean;
    canDeleteProject?: boolean;
  };
  owner: UserRef | null;
  members: Array<{ id: string; role: NormalizedProjectRole; joinedAt: string; user: UserRef }>;
  grantableWorkspaceMembers?: Array<{
    userId: string;
    workspaceRole: string;
    user: UserRef;
  }>;
  accessRequests?: Array<{
    id: string;
    status: 'PENDING' | 'APPROVED' | 'REJECTED';
    message: string;
    user: UserRef;
    createdAt: string;
  }>;
  invitations: Array<{
    id: string;
    role: NormalizedProjectRole;
    expiresAt: string;
    acceptedAt?: string | null;
    revokedAt?: string | null;
  }>;
  comments: Array<{
    id: string;
    targetType: string;
    targetId: string;
    body: string;
    editedAt?: string | null;
    createdAt: string;
    author: UserRef;
  }>;
  decisions: Array<{
    id: string;
    scopeItemId?: string | null;
    supersedesId?: string | null;
    decisionType: 'SCOPE_APPROVAL' | 'SCOPE_REJECTION' | 'DECISION_NOTE';
    summary: string;
    createdAt: string;
    decidedBy: UserRef;
  }>;
}

const ROLE_OPTIONS: Array<{ value: AssignableRole; label: string; description: string }> = [
  {
    value: 'EDITOR',
    label: 'Editor',
    description: 'Edit requirements, questions, scope, trigger AI, discuss, and record decisions.',
  },
  {
    value: 'CLIENT_REVIEWER',
    label: 'Client / Reviewer',
    description: 'Answer clarification questions, discuss, and approve or reject scope.',
  },
  {
    value: 'VIEWER',
    label: 'Viewer',
    description: 'Read-only access to project stages, discussion, and decision history.',
  },
];

export function ProjectCollaborationPage() {
  const { id = '' } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [tab, setTab] = useState<TabKey>('access');
  const [projectTitle, setProjectTitle] = useState('Project');
  const [scopeItems, setScopeItems] = useState<ScopeItem[]>([]);
  const [data, setData] = useState<CollabData | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummaryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Invites & Grants
  const [inviteRole, setInviteRole] = useState<AssignableRole>('CLIENT_REVIEWER');
  const [latestInviteUrl, setLatestInviteUrl] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [grantUserId, setGrantUserId] = useState('');
  const [grantRole, setGrantRole] = useState<AssignableRole>('EDITOR');
  const [approvalRoles, setApprovalRoles] = useState<Record<string, AssignableRole>>({});

  // Discussion
  const [commentBody, setCommentBody] = useState('');
  const [postingComment, setPostingComment] = useState(false);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editCommentDraft, setEditCommentDraft] = useState('');

  // Decisions
  const [decisionType, setDecisionType] = useState<
    'SCOPE_APPROVAL' | 'SCOPE_REJECTION' | 'DECISION_NOTE'
  >('SCOPE_APPROVAL');
  const [decisionScopeId, setDecisionScopeId] = useState('');
  const [supersedesId, setSupersedesId] = useState('');
  const [decisionSummary, setDecisionSummary] = useState('');
  const [recordingDecision, setRecordingDecision] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [collab, analysisRes] = await Promise.all([
        api.get<CollabData>(`/analyses/${id}/workspace`),
        api.get<{ analysis: { projectTitle: string }; scopeItems: ScopeItem[] }>(
          `/analyses/${id}`
        ),
      ]);
      setData(collab);
      setProjectTitle(analysisRes.analysis.projectTitle);
      setScopeItems(analysisRes.scopeItems || []);

      if (collab.permissions.canManageMembers) {
        try {
          const wsList = await api.get<WorkspaceSummaryItem[]>('/workspaces');
          setWorkspaces(Array.isArray(wsList) ? wsList : []);
        } catch {
          setWorkspaces([]);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load project collaboration');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleWorkspaceChange = async (workspaceId: string) => {
    try {
      await api.patch(`/analyses/${id}/workspace/settings`, {
        workspaceId: workspaceId || null,
      });
      toast(workspaceId ? 'Project shared with workspace' : 'Project set to private');
      await loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update visibility', 'error');
    }
  };

  const handleGrantMember = async () => {
    if (!grantUserId) return;
    try {
      await api.post(`/analyses/${id}/workspace/members`, {
        userId: grantUserId,
        role: grantRole,
      });
      setGrantUserId('');
      toast('Project access granted');
      await loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to grant access', 'error');
    }
  };

  const handleRoleChange = async (memberId: string, role: AssignableRole) => {
    try {
      await api.patch(`/analyses/${id}/workspace/members/${memberId}`, { role });
      toast('Member role updated');
      await loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update role', 'error');
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    try {
      await api.delete(`/analyses/${id}/workspace/members/${memberId}`);
      toast('Member removed');
      await loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to remove member', 'error');
    }
  };

  const handleCreateInvite = async () => {
    setCreatingInvite(true);
    try {
      const res = await api.post<{ invitePath: string }>(`/analyses/${id}/workspace/invitations`, {
        role: inviteRole,
        expiresInHours: 72,
      });
      setLatestInviteUrl(`${window.location.origin}${res.invitePath}`);
      setCopiedInvite(false);
      toast('Invitation link created');
      await loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to create invitation', 'error');
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    try {
      await api.delete(`/analyses/${id}/workspace/invitations/${inviteId}`);
      toast('Invitation revoked');
      await loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to revoke invitation', 'error');
    }
  };

  const handleReviewRequest = async (requestId: string, action: 'APPROVE' | 'REJECT') => {
    const role = approvalRoles[requestId] ?? 'VIEWER';
    try {
      await api.post(`/analyses/${id}/workspace/access-requests/${requestId}/review`, {
        action,
        role,
      });
      toast(action === 'APPROVE' ? 'Access request approved' : 'Access request rejected');
      await loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to review request', 'error');
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commentBody.trim();
    if (!trimmed) return;
    setPostingComment(true);
    try {
      await api.post(`/analyses/${id}/workspace/comments`, {
        targetType: 'GENERAL',
        body: trimmed,
      });
      setCommentBody('');
      toast('Comment posted');
      await loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to post comment', 'error');
    } finally {
      setPostingComment(false);
    }
  };

  const handleSaveCommentEdit = async (commentId: string) => {
    const trimmed = editCommentDraft.trim();
    if (!trimmed) return;
    try {
      await api.patch(`/analyses/${id}/workspace/comments/${commentId}`, { body: trimmed });
      setEditingCommentId(null);
      setEditCommentDraft('');
      toast('Comment updated');
      await loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update comment', 'error');
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      await api.delete(`/analyses/${id}/workspace/comments/${commentId}`);
      toast('Comment deleted');
      await loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to delete comment', 'error');
    }
  };

  const handleRecordDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = decisionSummary.trim();
    if (!trimmed) return;
    setRecordingDecision(true);
    try {
      await api.post(`/analyses/${id}/workspace/decisions`, {
        decisionType,
        summary: trimmed,
        scopeItemId: decisionScopeId || undefined,
        supersedesId: supersedesId || undefined,
      });
      setDecisionSummary('');
      setDecisionScopeId('');
      setSupersedesId('');
      toast('Decision recorded');
      await loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to record decision', 'error');
    } finally {
      setRecordingDecision(false);
    }
  };

  if (loading && !data) {
    return (
      <AppShell title="Project Collaboration">
        <Spinner label="Loading project collaboration…" />
      </AppShell>
    );
  }

  if (error || !data) {
    return (
      <AppShell title="Project Collaboration">
        <Card className="p-6 flex items-center justify-between gap-4">
          <p className="text-sm text-rose-600 dark:text-rose-400">
            {error || 'Unable to load project collaboration.'}
          </p>
          <Button variant="secondary" size="sm" onClick={() => navigate('/history')}>
            Back to History
          </Button>
        </Card>
      </AppShell>
    );
  }

  const supersededIds = new Set(
    data.decisions.map((d) => d.supersedesId).filter((sid): sid is string => Boolean(sid))
  );
  const grantable = data.grantableWorkspaceMembers ?? [];
  const accessRequests = data.accessRequests ?? [];

  return (
    <AppShell
      title={projectTitle}
      subtitle="Project Collaboration — Access, Discussion & Decisions"
      actions={<Badge variant="brand">Role: {data.role}</Badge>}
    >
      <div className="mb-6">
        <ProjectWorkflowNav analysisId={id} active="collaboration" />
      </div>

      {/* 3 Primary Tabs */}
      <div
        role="tablist"
        aria-label="Project collaboration tabs"
        data-tour="collaboration-tabs"
        className="mb-6 flex flex-wrap gap-1.5 border-b border-line pb-2"
      >
        {[
          { key: 'access' as TabKey, label: 'Access & Members' },
          { key: 'discussion' as TabKey, label: `Discussion (${data.comments.length})` },
          { key: 'decisions' as TabKey, label: `Decisions (${data.decisions.length})` },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
              tab === t.key
                ? 'bg-brand-600 text-white shadow-sm'
                : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: ACCESS & MEMBERS (4 clearly separated sections, NO subtabs) */}
      {tab === 'access' && (
        <div className="space-y-6">
          {/* A. Project Visibility & Workspace Association */}
          <Card className="p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FolderLock className="h-4 w-4 text-brand-500" />
                <h2 className="text-sm font-semibold text-ink">
                  A. Project Visibility &amp; Workspace Association
                </h2>
              </div>
              {data.workspace ? (
                <Link
                  to={`/workspaces/${data.workspace.id}`}
                  className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
                >
                  Open {data.workspace.name} →
                </Link>
              ) : (
                <Badge variant="amber">Private</Badge>
              )}
            </div>
            <p className="text-xs text-ink-secondary">
              A project can be private or associated with exactly one workspace. Workspace membership never automatically grants project access.
            </p>
            {data.permissions.canManageMembers && (
              <div className="max-w-xs">
                <Select
                  ariaLabel="Associated workspace"
                  value={data.workspaceId || ''}
                  onChange={(v) => void handleWorkspaceChange(v)}
                  options={[
                    { value: '', label: 'Private (no workspace)' },
                    ...workspaces.map((ws) => ({ value: ws.id, label: ws.name })),
                  ]}
                />
              </div>
            )}
          </Card>

          {/* B. Project Members */}
          <Card className="p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-brand-500" />
              <h2 className="text-sm font-semibold text-ink">B. Project Members</h2>
            </div>

            <div className="space-y-2 text-xs">
              {data.owner && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface-subtle px-3 py-2.5">
                  <div>
                    <div className="font-medium text-ink">{data.owner.name}</div>
                    <div className="text-ink-muted">{data.owner.email}</div>
                  </div>
                  <Badge variant="green">PROJECT_OWNER</Badge>
                </div>
              )}

              {data.members.length === 0 ? (
                <p className="text-ink-muted">No additional collaborators granted yet.</p>
              ) : (
                data.members.map((m) => (
                  <div
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line px-3 py-2.5"
                  >
                    <div>
                      <div className="font-medium text-ink">{m.user?.name || 'Member'}</div>
                      <div className="text-ink-muted">{m.user?.email}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      {data.permissions.canManageMembers ? (
                        <div className="w-44">
                          <Select<AssignableRole>
                            size="sm"
                            ariaLabel={`Role for ${m.user?.name || 'member'}`}
                            value={m.role === 'PROJECT_OWNER' ? 'EDITOR' : m.role}
                            onChange={(next) => void handleRoleChange(m.id, next)}
                            options={ROLE_OPTIONS}
                          />
                        </div>
                      ) : (
                        <Badge variant={m.role === 'CLIENT_REVIEWER' ? 'amber' : 'brand'}>
                          {m.role}
                        </Badge>
                      )}
                      {data.permissions.canManageMembers && (
                        <button
                          type="button"
                          onClick={() => void handleRemoveMember(m.id)}
                          aria-label={`Remove ${m.user?.name || 'member'}`}
                          className="rounded p-1 text-ink-muted hover:bg-rose-500/10 hover:text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>

          {/* C. Pending Invitations & Workspace Grants */}
          <Card className="p-5 space-y-4">
            <div className="flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-brand-500" />
              <h2 className="text-sm font-semibold text-ink">C. Pending Invitations</h2>
            </div>

            {data.permissions.canManageMembers ? (
              <>
                {data.workspaceId && grantable.length > 0 && (
                  <div className="space-y-2 rounded-lg border border-line bg-surface-subtle/40 p-3">
                    <p className="text-xs font-medium text-ink">Grant Workspace Member Access</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="w-56">
                        <Select
                          size="sm"
                          ariaLabel="Select workspace member"
                          value={grantUserId}
                          onChange={setGrantUserId}
                          placeholder="Choose workspace member…"
                          options={grantable.map((gm) => ({
                            value: gm.userId,
                            label: gm.user?.name || gm.user?.email || 'Member',
                            description: gm.user?.email,
                          }))}
                        />
                      </div>
                      <div className="w-48">
                        <Select<AssignableRole>
                          size="sm"
                          ariaLabel="Grant project role"
                          value={grantRole}
                          onChange={setGrantRole}
                          options={ROLE_OPTIONS}
                        />
                      </div>
                      <Button size="sm" disabled={!grantUserId} onClick={() => void handleGrantMember()}>
                        Grant Access
                      </Button>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <div className="w-56">
                    <Select<AssignableRole>
                      size="sm"
                      ariaLabel="Invitation role"
                      value={inviteRole}
                      onChange={setInviteRole}
                      options={ROLE_OPTIONS}
                    />
                  </div>
                  <Button size="sm" loading={creatingInvite} onClick={() => void handleCreateInvite()}>
                    <UserPlus className="h-3.5 w-3.5" />
                    Create Invite Link
                  </Button>
                </div>

                {latestInviteUrl && (
                  <div className="flex items-center gap-2 rounded-lg border border-brand-500/30 bg-brand-500/5 px-3 py-2 text-xs">
                    <input readOnly value={latestInviteUrl} className="w-full bg-transparent text-ink" />
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        void navigator.clipboard.writeText(latestInviteUrl);
                        setCopiedInvite(true);
                        toast('Invitation link copied');
                        setTimeout(() => setCopiedInvite(false), 1800);
                      }}
                    >
                      {copiedInvite ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                      Copy
                    </Button>
                  </div>
                )}

                <div className="space-y-1.5 text-xs">
                  {data.invitations.length === 0 ? (
                    <p className="text-ink-muted">No active invitations.</p>
                  ) : (
                    data.invitations.map((inv) => {
                      const expired = new Date(inv.expiresAt).getTime() < Date.now();
                      const status = inv.revokedAt
                        ? 'Revoked'
                        : inv.acceptedAt
                        ? 'Accepted'
                        : expired
                        ? 'Expired'
                        : 'Pending';
                      return (
                        <div
                          key={inv.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line px-3 py-2"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge
                              variant={
                                status === 'Accepted'
                                  ? 'green'
                                  : status === 'Pending'
                                  ? 'amber'
                                  : 'red'
                              }
                            >
                              {status}
                            </Badge>
                            <span className="font-medium text-ink">{inv.role}</span>
                            <span className="text-ink-muted">
                              Expires {new Date(inv.expiresAt).toLocaleDateString()}
                            </span>
                          </div>
                          {status === 'Pending' && (
                            <button
                              type="button"
                              onClick={() => void handleRevokeInvite(inv.id)}
                              className="text-rose-500 hover:underline"
                            >
                              Revoke
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            ) : (
              <p className="text-xs text-ink-muted">
                Invitation management is restricted to the project owner.
              </p>
            )}
          </Card>

          {/* D. Project Access Requests */}
          <Card className="p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-amber-500" />
              <h2 className="text-sm font-semibold text-ink">D. Project Access Requests</h2>
            </div>
            <p className="text-xs text-ink-secondary">
              Workspace members requesting access to this specific project. Approving here does not change workspace membership.
            </p>
            {data.permissions.canManageMembers ? (
              accessRequests.length === 0 ? (
                <p className="text-xs text-ink-muted">No pending project access requests.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {accessRequests.map((reqRow) => (
                    <div
                      key={reqRow.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2.5"
                    >
                      <div>
                        <div className="font-medium text-ink">{reqRow.user?.name}</div>
                        <div className="text-ink-muted">{reqRow.user?.email}</div>
                        {reqRow.message && (
                          <p className="mt-1 text-ink-secondary">{reqRow.message}</p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="w-40">
                          <Select<AssignableRole>
                            size="sm"
                            ariaLabel="Role to assign"
                            value={approvalRoles[reqRow.id] ?? 'VIEWER'}
                            onChange={(v) =>
                              setApprovalRoles((prev) => ({ ...prev, [reqRow.id]: v }))
                            }
                            options={ROLE_OPTIONS}
                          />
                        </div>
                        <Button
                          size="sm"
                          onClick={() => void handleReviewRequest(reqRow.id, 'APPROVE')}
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => void handleReviewRequest(reqRow.id, 'REJECT')}
                        >
                          Reject
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )
            ) : (
              <p className="text-xs text-ink-muted">
                Access request review is restricted to the project owner.
              </p>
            )}
          </Card>
        </div>
      )}

      {/* TAB 2: DISCUSSION (Chronological comment feed) */}
      {tab === 'discussion' && (
        <Card className="p-5 space-y-5">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-brand-500" />
            <h2 className="text-sm font-semibold text-ink">Chronological Discussion</h2>
          </div>

          <div className="space-y-3 text-xs">
            {data.comments.length === 0 ? (
              <p className="text-ink-muted py-4 text-center">
                No comments yet. Start the discussion below.
              </p>
            ) : (
              data.comments.map((c) => {
                const authorId = c.author?.id || c.author?._id || '';
                const isAuthor = authorId === user?.id;
                const canDelete = isAuthor || data.role === 'PROJECT_OWNER';
                const isEditing = editingCommentId === c.id;

                return (
                  <div key={c.id} className="rounded-xl border border-line bg-surface p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-ink">
                          {c.author?.name || 'Member'}
                        </span>
                        <span className="text-[11px] text-ink-muted">
                          {new Date(c.createdAt).toLocaleString()}
                        </span>
                        {c.editedAt && <Badge variant="neutral">Edited</Badge>}
                      </div>

                      {!isEditing && data.permissions.canComment && (isAuthor || canDelete) && (
                        <div className="flex items-center gap-1">
                          {isAuthor && (
                            <button
                              type="button"
                              aria-label="Edit comment"
                              onClick={() => {
                                setEditingCommentId(c.id);
                                setEditCommentDraft(c.body);
                              }}
                              className="rounded p-1 text-ink-muted hover:bg-surface-subtle hover:text-ink"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              aria-label="Delete comment"
                              onClick={() => void handleDeleteComment(c.id)}
                              className="rounded p-1 text-ink-muted hover:bg-rose-500/10 hover:text-rose-500"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {isEditing ? (
                      <div className="mt-2 space-y-2">
                        <textarea
                          rows={3}
                          value={editCommentDraft}
                          onChange={(e) => setEditCommentDraft(e.target.value)}
                          className="w-full rounded-lg border border-brand-500 bg-surface-elevated p-2.5 text-xs text-ink focus:outline-none"
                        />
                        <div className="flex gap-2">
                          <Button size="sm" onClick={() => void handleSaveCommentEdit(c.id)}>
                            Save
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setEditingCommentId(null);
                              setEditCommentDraft('');
                            }}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-ink-secondary">
                        {c.body}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {data.permissions.canComment ? (
            <form onSubmit={(e) => void handlePostComment(e)} className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={commentBody}
                onChange={(e) => setCommentBody(e.target.value)}
                placeholder="Write a comment or clarification note…"
                className="w-full rounded-lg border border-line bg-surface px-3.5 py-2 text-xs text-ink focus:border-brand-500 focus:outline-none"
              />
              <Button type="submit" size="sm" loading={postingComment} disabled={!commentBody.trim()}>
                Post Comment
              </Button>
            </form>
          ) : (
            <p className="text-xs text-ink-muted">Viewers have read-only access and cannot post comments.</p>
          )}
        </Card>
      )}

      {/* TAB 3: DECISIONS (Append-only timeline) */}
      {tab === 'decisions' && (
        <div className="space-y-5">
          {data.permissions.canApproveScope ? (
            <Card className="p-5">
              <h2 className="mb-3 text-sm font-semibold text-ink">Record Formal Decision</h2>
              <form onSubmit={(e) => void handleRecordDecision(e)} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <Select
                    ariaLabel="Decision type"
                    value={decisionType}
                    onChange={(v) =>
                      setDecisionType(
                        v as 'SCOPE_APPROVAL' | 'SCOPE_REJECTION' | 'DECISION_NOTE'
                      )
                    }
                    options={[
                      { value: 'SCOPE_APPROVAL', label: 'Approve Scope' },
                      { value: 'SCOPE_REJECTION', label: 'Reject Scope' },
                      { value: 'DECISION_NOTE', label: 'Decision Note' },
                    ]}
                  />
                  <Select
                    ariaLabel="Target scope item"
                    value={decisionScopeId}
                    onChange={setDecisionScopeId}
                    options={[
                      { value: '', label: 'General project decision' },
                      ...scopeItems.map((s) => ({ value: s.id, label: s.title })),
                    ]}
                  />
                  <Select
                    ariaLabel="Supersedes prior decision"
                    value={supersedesId}
                    onChange={setSupersedesId}
                    options={[
                      { value: '', label: 'New decision (not superseding)' },
                      ...data.decisions.map((d) => ({
                        value: d.id,
                        label: `Supersede: ${d.summary.slice(0, 36)}`,
                      })),
                    ]}
                  />
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={decisionSummary}
                    onChange={(e) => setDecisionSummary(e.target.value)}
                    placeholder="Decision rationale (append-only — recorded permanently in timeline)…"
                    className="w-full rounded-lg border border-line bg-surface px-3.5 py-2 text-xs text-ink focus:border-brand-500 focus:outline-none"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    loading={recordingDecision}
                    disabled={!decisionSummary.trim()}
                  >
                    Record Decision
                  </Button>
                </div>
              </form>
            </Card>
          ) : (
            <Card className="p-4 text-xs text-ink-muted">
              Viewers have read-only access to the decision history timeline.
            </Card>
          )}

          <Card className="p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-emerald-500" />
              <h2 className="text-sm font-semibold text-ink">Decision History Timeline</h2>
            </div>

            {data.decisions.length === 0 ? (
              <p className="text-xs text-ink-muted py-4 text-center">No formal decisions recorded yet.</p>
            ) : (
              <div className="relative space-y-3 border-l border-line pl-5">
                {data.decisions.map((d) => {
                  const isSuperseded = supersededIds.has(d.id);
                  return (
                    <div
                      key={d.id}
                      className={`rounded-xl border p-3.5 text-xs ${
                        isSuperseded
                          ? 'border-line bg-surface-subtle/50 opacity-75'
                          : d.decisionType === 'SCOPE_APPROVAL'
                          ? 'border-emerald-500/30 bg-emerald-500/5'
                          : d.decisionType === 'SCOPE_REJECTION'
                          ? 'border-rose-500/30 bg-rose-500/5'
                          : 'border-line bg-surface'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {d.decisionType === 'SCOPE_APPROVAL' && (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                          )}
                          {d.decisionType === 'SCOPE_REJECTION' && (
                            <XCircle className="h-3.5 w-3.5 text-rose-500" />
                          )}
                          <span className="font-semibold text-ink">
                            {d.decisionType === 'SCOPE_APPROVAL'
                              ? 'Approved'
                              : d.decisionType === 'SCOPE_REJECTION'
                              ? 'Rejected'
                              : 'Decision Note'}
                          </span>
                          {isSuperseded && <Badge variant="neutral">Superseded</Badge>}
                        </div>
                        <span className="text-[11px] text-ink-muted">
                          {d.decidedBy?.name || 'Member'} · {new Date(d.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm text-ink-secondary">{d.summary}</p>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      )}
    </AppShell>
  );
}
