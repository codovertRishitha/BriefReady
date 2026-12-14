import {
  Check,
  CheckCircle2,
  Copy,
  MessageSquare,
  Shield,
  Trash2,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useToast } from '../../contexts/ToastContext';
import { api } from '../../lib/api';
import { ScopeItem } from '../../types';
import { Badge, Button, Card } from '../ui/Primitives';

interface WorkspaceUserRef {
  id?: string;
  _id?: string;
  name?: string;
  email?: string;
}

interface WorkspaceMember {
  id: string;
  role: 'OWNER' | 'TEAM_MEMBER' | 'CLIENT';
  joinedAt: string;
  user: WorkspaceUserRef;
}

interface WorkspaceInvitation {
  id: string;
  role: 'TEAM_MEMBER' | 'CLIENT';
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

interface WorkspaceSummary {
  role: 'OWNER' | 'TEAM_MEMBER' | 'CLIENT';
  permissions: {
    canManageMembers: boolean;
    canEditRequirements: boolean;
    canApproveScope: boolean;
    canComment: boolean;
  };
  owner: WorkspaceUserRef | null;
  members: WorkspaceMember[];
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [inviteRole, setInviteRole] = useState<'CLIENT' | 'TEAM_MEMBER'>('CLIENT');
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [latestInviteUrl, setLatestInviteUrl] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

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
        <Card className="p-6 text-sm text-ink-secondary">Loading shared workspace…</Card>
      </section>
    );
  }

  if (error || !data) {
    return (
      <section className="mt-10">
        <Card className="p-6">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-rose-600 dark:text-rose-400">
              {error || 'Unable to load workspace.'}
            </p>
            <Button size="sm" variant="secondary" onClick={() => void loadWorkspace()}>
              Retry
            </Button>
          </div>
        </Card>
      </section>
    );
  }

  return (
    <section className="mt-10" id="shared-workspace">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-ink">
              Section D — Shared Project Workspace
            </h2>
            <Badge variant="brand">Your Role: {data.role}</Badge>
          </div>
          <p className="mt-0.5 text-xs text-ink-secondary">
            Invite clients or team members via secure links, discuss requirements, and record scope approvals.
          </p>
        </div>
      </div>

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
                <Badge variant="green">OWNER</Badge>
              </div>
            )}

            {data.members.length === 0 ? (
              <p className="text-ink-muted">No invited members yet.</p>
            ) : (
              data.members.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between rounded-lg border border-line px-3 py-2"
                >
                  <div>
                    <div className="font-medium text-ink">{m.user?.name || 'Member'}</div>
                    <div className="text-ink-muted">{m.user?.email}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={m.role === 'CLIENT' ? 'amber' : 'brand'}>{m.role}</Badge>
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

          {data.permissions.canManageMembers && (
            <div className="space-y-3 border-t border-line pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Invitation role"
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as 'CLIENT' | 'TEAM_MEMBER')}
                  className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
                >
                  <option value="CLIENT">Client (approve scope &amp; comment)</option>
                  <option value="TEAM_MEMBER">Team Member (comment only)</option>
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
                    : 'Record a team decision note (approvals restricted to Owner/Client)…'
                }
                className="w-full rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-ink placeholder:text-ink-muted"
              />
              <Button type="submit" size="sm" loading={recordingDecision} disabled={!decisionSummary.trim()}>
                Record
              </Button>
            </div>
          </form>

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
      </Card>
    </section>
  );
}
