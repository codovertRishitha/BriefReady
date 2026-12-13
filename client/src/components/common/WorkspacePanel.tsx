import {
  Check,
  CheckCircle2,
  Copy,
  FolderLock,
  MessageSquare,
  Shield,
  Trash2,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../../contexts/ToastContext';
import { api } from '../../lib/api';
import { NormalizedProjectRole, ScopeItem, WorkspaceSummaryItem } from '../../types';
import { Badge, Button, Card } from '../ui/Primitives';

interface WorkspaceUserRef {
  id?: string;
  _id?: string;
  name?: string;
  email?: string;
}

type AssignableRole = 'EDITOR' | 'CLIENT_REVIEWER' | 'VIEWER';

interface ProjectMemberRow {
  id: string;
  role: NormalizedProjectRole;
  joinedAt: string;
  user: WorkspaceUserRef;
}

interface WorkspaceInvitation {
  id: string;
  role: NormalizedProjectRole;
  expiresAt: string;
  acceptedAt?: string | null;
  revokedAt?: string | null;
}

interface WorkspaceComment {
  id: string;
  targetType: 'GENERAL' | 'REQUIREMENT' | 'QUESTION' | 'SCOPE';
  targetId: string;
  body: string;
  createdAt: string;
  author: WorkspaceUserRef;
}

interface WorkspaceDecision {
  id: string;
  scopeItemId?: string | null;
  decisionType: 'SCOPE_APPROVAL' | 'SCOPE_REJECTION' | 'DECISION_NOTE';
  summary: string;
  createdAt: string;
  decidedBy: WorkspaceUserRef;
}

interface AccessRequestRow {
  id: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  message: string;
  user: WorkspaceUserRef;
  createdAt: string;
}

interface GrantableMemberRow {
  userId: string;
  workspaceRole: string;
  user: WorkspaceUserRef;
}

interface WorkspaceSummary {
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
  owner: WorkspaceUserRef | null;
  members: ProjectMemberRow[];
  grantableWorkspaceMembers?: GrantableMemberRow[];
  accessRequests?: AccessRequestRow[];
  invitations: WorkspaceInvitation[];
  comments: WorkspaceComment[];
  decisions: WorkspaceDecision[];
}

export function WorkspacePanel({
  analysisId,
  scopeItems,
  onScopeUpdated,
}: {
  analysisId: string;
  scopeItems: ScopeItem[];
  onScopeUpdated?: () => void;
}) {
  const { toast } = useToast();
  const [data, setData] = useState<WorkspaceSummary | null>(null);
  const [userWorkspaces, setUserWorkspaces] = useState<WorkspaceSummaryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [inviteRole, setInviteRole] = useState<AssignableRole>('CLIENT_REVIEWER');
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [latestInviteUrl, setLatestInviteUrl] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const [grantUserId, setGrantUserId] = useState('');
  const [grantRole, setGrantRole] = useState<AssignableRole>('EDITOR');
  const [granting, setGranting] = useState(false);

  const [commentBody, setCommentBody] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  const [decisionType, setDecisionType] = useState<
    'SCOPE_APPROVAL' | 'SCOPE_REJECTION' | 'DECISION_NOTE'
  >('DECISION_NOTE');
  const [decisionScopeId, setDecisionScopeId] = useState('');
  const [decisionSummary, setDecisionSummary] = useState('');
  const [recordingDecision, setRecordingDecision] = useState(false);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<WorkspaceSummary>(`/analyses/${analysisId}/workspace`);
      if (
        !res ||
        !res.permissions ||
        !Array.isArray(res.members) ||
        !Array.isArray(res.comments) ||
        !Array.isArray(res.decisions)
      ) {
        setData(null);
        setError('Workspace data is unavailable.');
      } else {
        setData(res);
        if (res.permissions.canManageMembers) {
          try {
            const ws = await api.get<WorkspaceSummaryItem[]>('/workspaces');
            setUserWorkspaces(Array.isArray(ws) ? ws : []);
          } catch {
            setUserWorkspaces([]);
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load workspace');
    } finally {
      setLoading(false);
    }
  }, [analysisId]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const handleWorkspaceChange = async (newWorkspaceId: string) => {
    try {
      await api.patch(`/analyses/${analysisId}/workspace/settings`, {
        workspaceId: newWorkspaceId || null,
      });
      toast(newWorkspaceId ? 'Project shared with workspace' : 'Project set to private');
      await loadWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update sharing settings', 'error');
    }
  };

  const handleGrantMember = async () => {
    if (!grantUserId) return;
    setGranting(true);
    try {
      await api.post(`/analyses/${analysisId}/workspace/members`, {
        userId: grantUserId,
        role: grantRole,
      });
      setGrantUserId('');
      toast('Project access granted');
      await loadWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to grant access', 'error');
    } finally {
      setGranting(false);
    }
  };

  const handleChangeMemberRole = async (memberId: string, role: AssignableRole) => {
    try {
      await api.patch(`/analyses/${analysisId}/workspace/members/${memberId}`, { role });
      toast('Member role updated');
      await loadWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update role', 'error');
    }
  };

  const handleReviewAccessRequest = async (
    requestId: string,
    action: 'APPROVE' | 'REJECT',
    role: AssignableRole = 'VIEWER'
  ) => {
    try {
      await api.post(`/analyses/${analysisId}/workspace/access-requests/${requestId}/review`, {
        action,
        role,
      });
      toast(action === 'APPROVE' ? 'Access request approved' : 'Access request rejected');
      await loadWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to review request', 'error');
    }
  };

  const handleCreateInvite = async () => {
    setCreatingInvite(true);
    try {
      const res = await api.post<{ invitation: WorkspaceInvitation; invitePath: string }>(
        `/analyses/${analysisId}/workspace/invitations`,
        { role: inviteRole, expiresInHours: 72 }
      );
      const url = `${window.location.origin}${res.invitePath}`;
      setLatestInviteUrl(url);
      setCopiedInvite(false);
      toast('Invitation link created');
      await loadWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to create invitation', 'error');
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleCopyInvite = async () => {
    if (!latestInviteUrl) return;
    try {
      await navigator.clipboard.writeText(latestInviteUrl);
      setCopiedInvite(true);
      toast('Invitation link copied');
      setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      toast('Copy failed — please copy the link manually', 'error');
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    try {
      await api.delete(`/analyses/${analysisId}/workspace/invitations/${inviteId}`);
      toast('Invitation revoked');
      await loadWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to revoke invitation', 'error');
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    try {
      await api.delete(`/analyses/${analysisId}/workspace/members/${memberId}`);
      toast('Member removed');
      await loadWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to remove member', 'error');
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commentBody.trim();
    if (!trimmed) return;
    setPostingComment(true);
    try {
      await api.post(`/analyses/${analysisId}/workspace/comments`, {
        targetType: 'GENERAL',
        body: trimmed,
      });
      setCommentBody('');
      toast('Comment posted');
      await loadWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to post comment', 'error');
    } finally {
      setPostingComment(false);
    }
  };

  const handleRecordDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = decisionSummary.trim();
    if (!trimmed) return;
    setRecordingDecision(true);
    try {
      await api.post(`/analyses/${analysisId}/workspace/decisions`, {
        decisionType,
        summary: trimmed,
        scopeItemId: decisionScopeId || undefined,
      });
      setDecisionSummary('');
      setDecisionScopeId('');
      toast('Decision recorded');
      await loadWorkspace();
      if (decisionType !== 'DECISION_NOTE' && onScopeUpdated) {
        onScopeUpdated();
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to record decision', 'error');
    } finally {
      setRecordingDecision(false);
    }
  };

  if (loading && !data) {
    return (
      <section className="mt-10">
        <Card className="p-6 text-sm text-ink-secondary">Loading project access &amp; collaboration…</Card>
      </section>
    );
  }

  if (error || !data) {
    return (
      <section className="mt-10">
        <Card className="p-6">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-rose-600 dark:text-rose-400">
              {error || 'Unable to load collaboration panel.'}
            </p>
            <Button size="sm" variant="secondary" onClick={() => void loadWorkspace()}>
              Retry
            </Button>
          </div>
        </Card>
      </section>
    );
  }

  const grantable = data.grantableWorkspaceMembers ?? [];
  const accessRequests = data.accessRequests ?? [];

  return (
    <section className="mt-10" id="shared-workspace">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-ink">
              Section D — Project Access &amp; Collaboration
            </h2>
            <Badge variant="brand">Your Role: {data.role}</Badge>
            {data.workspace ? (
              <Link to={`/workspaces/${data.workspace.id}`}>
                <Badge variant="green">{data.workspace.name}</Badge>
              </Link>
            ) : (
              <Badge variant="amber">
                <FolderLock className="mr-1 inline h-3 w-3" />
                Private
              </Badge>
            )}
          </div>
          <p className="mt-0.5 text-xs text-ink-secondary">
            Manage workspace association, explicit member roles, comments, and scope approvals.{' '}
            <Link to="/workspaces" className="text-brand-600 hover:underline dark:text-brand-400">
              Open Workspaces
            </Link>
          </p>
        </div>
      </div>

      {/* Project Privacy & Workspace Association (Owner only) */}
      {data.permissions.canManageMembers && (
        <Card className="mb-4 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div>
            <p className="font-semibold text-ink">Project Visibility</p>
            <p className="text-ink-muted">
              A project can be private or associated with at most one workspace. Even when associated, members need explicit access.
            </p>
          </div>
          <select
            aria-label="Associated workspace"
            value={data.workspaceId || ''}
            onChange={(e) => void handleWorkspaceChange(e.target.value)}
            className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-ink"
          >
            <option value="">Private (no workspace)</option>
            {userWorkspaces.map((ws) => (
              <option key={ws.id} value={ws.id}>
                {ws.name}
              </option>
            ))}
          </select>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Members & Invitations */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-brand-500" />
            <h3 className="text-sm font-semibold text-ink">Members &amp; Invitations</h3>
          </div>

          <div className="space-y-2 text-xs">
            {data.owner && (
              <div className="flex items-center justify-between rounded-lg border border-line bg-surface-subtle px-3 py-2">
                <div>
                  <div className="font-medium text-ink">{data.owner.name || 'Owner'}</div>
                  <div className="text-ink-muted">{data.owner.email}</div>
                </div>
                <Badge variant="green">PROJECT_OWNER</Badge>
              </div>
            )}

            {data.members.length === 0 ? (
              <p className="text-ink-muted">No granted collaborators yet.</p>
            ) : (
              data.members.map((m) => (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line px-3 py-2"
                >
                  <div>
                    <div className="font-medium text-ink">{m.user?.name || 'Member'}</div>
                    <div className="text-ink-muted">{m.user?.email}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    {data.permissions.canManageMembers ? (
                      <select
                        aria-label={`Project role for ${m.user?.name || 'member'}`}
                        value={m.role === 'PROJECT_OWNER' ? 'EDITOR' : m.role}
                        onChange={(e) =>
                          void handleChangeMemberRole(m.id, e.target.value as AssignableRole)
                        }
                        className="rounded border border-line bg-surface px-1.5 py-0.5 text-[11px] text-ink"
                      >
                        <option value="EDITOR">EDITOR</option>
                        <option value="CLIENT_REVIEWER">CLIENT_REVIEWER</option>
                        <option value="VIEWER">VIEWER</option>
                      </select>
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
                        className="text-ink-muted hover:text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Pending Project Access Requests */}
          {data.permissions.canManageMembers && accessRequests.length > 0 && (
            <div className="space-y-2 border-t border-line pt-3 text-xs">
              <div className="font-medium text-ink-secondary">Pending Access Requests</div>
              {accessRequests.map((reqRow) => (
                <div
                  key={reqRow.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2"
                >
                  <div>
                    <div className="font-medium text-ink">{reqRow.user?.name}</div>
                    <div className="text-[11px] text-ink-muted">{reqRow.user?.email}</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      onClick={() => void handleReviewAccessRequest(reqRow.id, 'APPROVE', 'VIEWER')}
                    >
                      Approve Viewer
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void handleReviewAccessRequest(reqRow.id, 'REJECT')}
                    >
                      Reject
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Grant Workspace Member Directly */}
          {data.permissions.canManageMembers && data.workspaceId && grantable.length > 0 && (
            <div className="space-y-2 border-t border-line pt-3 text-xs">
              <div className="font-medium text-ink-secondary">Grant Workspace Member</div>
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label="Select workspace member"
                  value={grantUserId}
                  onChange={(e) => setGrantUserId(e.target.value)}
                  className="rounded-lg border border-line bg-surface px-2 py-1.5 text-xs text-ink"
                >
                  <option value="">Choose member…</option>
                  {grantable.map((gm) => (
                    <option key={gm.userId} value={gm.userId}>
                      {gm.user?.name || gm.user?.email}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Grant project role"
                  value={grantRole}
                  onChange={(e) => setGrantRole(e.target.value as AssignableRole)}
                  className="rounded-lg border border-line bg-surface px-2 py-1.5 text-xs text-ink"
                >
                  <option value="EDITOR">Editor</option>
                  <option value="CLIENT_REVIEWER">Client / Reviewer</option>
                  <option value="VIEWER">Viewer</option>
                </select>
                <Button
                  size="sm"
                  loading={granting}
                  disabled={!grantUserId}
                  onClick={() => void handleGrantMember()}
                >
                  Grant
                </Button>
              </div>
            </div>
          )}

          {data.permissions.canManageMembers && (
            <div className="space-y-3 border-t border-line pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Invitation role"
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as AssignableRole)}
                  className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
                >
                  <option value="CLIENT_REVIEWER">Client / Reviewer (answer, comment, approve)</option>
                  <option value="EDITOR">Editor (edit &amp; run AI)</option>
                  <option value="VIEWER">Viewer (read-only)</option>
                </select>
                <Button size="sm" loading={creatingInvite} onClick={() => void handleCreateInvite()}>
                  <UserPlus className="h-3.5 w-3.5" />
                  Create Invite Link
                </Button>
              </div>

              {latestInviteUrl && (
                <div className="flex items-center gap-2 rounded-lg border border-brand-500/30 bg-brand-500/5 px-3 py-2 text-xs">
                  <input
                    readOnly
                    value={latestInviteUrl}
                    className="w-full bg-transparent text-ink focus:outline-none"
                    aria-label="Generated invitation link"
                  />
                  <Button size="sm" variant="secondary" onClick={() => void handleCopyInvite()}>
                    {copiedInvite ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    Copy
                  </Button>
                </div>
              )}

              {data.invitations.length > 0 && (
                <div className="space-y-1.5 text-xs">
                  <div className="font-medium text-ink-secondary">Active Invitations</div>
                  {data.invitations.map((inv) => {
                    const expired = new Date(inv.expiresAt).getTime() < Date.now();
                    const statusLabel = inv.acceptedAt
                      ? 'Accepted'
                      : expired
                      ? 'Expired'
                      : 'Pending';
                    return (
                      <div
                        key={inv.id}
                        className="flex items-center justify-between rounded border border-line px-2.5 py-1.5"
                      >
                        <div className="flex items-center gap-2">
                          <Badge variant={inv.acceptedAt ? 'green' : expired ? 'red' : 'amber'}>
                            {statusLabel}
                          </Badge>
                          <span className="text-ink">{inv.role}</span>
                          <span className="text-ink-muted">
                            Exp: {new Date(inv.expiresAt).toLocaleDateString()}
                          </span>
                        </div>
                        {!inv.acceptedAt && (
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
                  })}
                </div>
              )}
            </div>
          )}
        </Card>

        {/* Decisions & Scope Approvals */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-emerald-500" />
            <h3 className="text-sm font-semibold text-ink">Scope Approvals &amp; Decision Log</h3>
          </div>

          {data.permissions.canComment ? (
            <form onSubmit={(e) => void handleRecordDecision(e)} className="space-y-2.5 text-xs">
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label="Decision type"
                  value={decisionType}
                  onChange={(e) =>
                    setDecisionType(
                      e.target.value as 'SCOPE_APPROVAL' | 'SCOPE_REJECTION' | 'DECISION_NOTE'
                    )
                  }
                  className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
                >
                  <option value="DECISION_NOTE">Decision Note</option>
                  {data.permissions.canApproveScope && (
                    <>
                      <option value="SCOPE_APPROVAL">Approve Scope</option>
                      <option value="SCOPE_REJECTION">Reject Scope</option>
                    </>
                  )}
                </select>

                {decisionType !== 'DECISION_NOTE' && (
                  <select
                    aria-label="Target scope item"
                    value={decisionScopeId}
                    onChange={(e) => setDecisionScopeId(e.target.value)}
                    className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
                  >
                    <option value="">General scope decision</option>
                    {scopeItems.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={decisionSummary}
                  onChange={(e) => setDecisionSummary(e.target.value)}
                  placeholder={
                    data.permissions.canApproveScope
                      ? 'Record decision or scope approval rationale…'
                      : 'Record a decision note (approvals restricted to Owner/Client Reviewer)…'
                  }
                  className="w-full rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-ink placeholder:text-ink-muted"
                />
                <Button
                  type="submit"
                  size="sm"
                  loading={recordingDecision}
                  disabled={!decisionSummary.trim()}
                >
                  Record
                </Button>
              </div>
            </form>
          ) : (
            <p className="text-xs text-ink-muted">Read-only viewer access.</p>
          )}

          <div className="max-h-56 space-y-2 overflow-y-auto text-xs">
            {data.decisions.length === 0 ? (
              <p className="text-ink-muted">No decisions recorded yet.</p>
            ) : (
              data.decisions.map((d) => (
                <div key={d.id} className="rounded-lg border border-line bg-surface-subtle p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1 font-medium text-ink">
                      {d.decisionType === 'SCOPE_APPROVAL' && (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                      )}
                      {d.decisionType === 'SCOPE_REJECTION' && (
                        <XCircle className="h-3.5 w-3.5 text-rose-500" />
                      )}
                      {d.decisionType.replace('_', ' ')}
                    </span>
                    <span className="text-[11px] text-ink-muted">
                      {d.decidedBy?.name || 'User'} · {new Date(d.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-1 text-ink-secondary">{d.summary}</p>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      {/* Comments & Discussion */}
      <Card className="mt-4 p-5 space-y-4">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-brand-500" />
          <h3 className="text-sm font-semibold text-ink">Comments &amp; Discussion</h3>
        </div>

        <div className="max-h-60 space-y-2 overflow-y-auto text-xs">
          {data.comments.length === 0 ? (
            <p className="text-ink-muted">No comments yet. Start the discussion below.</p>
          ) : (
            data.comments.map((c) => (
              <div key={c.id} className="rounded-lg border border-line px-3 py-2">
                <div className="flex items-center justify-between text-[11px] text-ink-muted">
                  <span className="font-medium text-ink">{c.author?.name || 'Participant'}</span>
                  <span>{new Date(c.createdAt).toLocaleString()}</span>
                </div>
                <p className="mt-1 whitespace-pre-wrap text-ink-secondary">{c.body}</p>
              </div>
            ))
          )}
        </div>

        {data.permissions.canComment ? (
          <form onSubmit={(e) => void handlePostComment(e)} className="flex gap-2">
            <input
              type="text"
              value={commentBody}
              onChange={(e) => setCommentBody(e.target.value)}
              placeholder="Write a comment or clarification note…"
              className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink placeholder:text-ink-muted"
            />
            <Button type="submit" size="sm" loading={postingComment} disabled={!commentBody.trim()}>
              Post Comment
            </Button>
          </form>
        ) : (
          <p className="text-xs text-ink-muted">Viewers cannot post comments.</p>
        )}
      </Card>
    </section>
  );
}
