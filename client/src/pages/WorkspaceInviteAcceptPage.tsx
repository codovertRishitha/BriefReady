import { Building2, CheckCircle2, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button, Card } from '../components/ui/Primitives';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';

interface JoinPreview {
  workspace: { id: string; name: string; description: string };
  alreadyMember: boolean;
  pendingRequest: boolean;
}

export function WorkspaceInviteAcceptPage({ mode }: { mode: 'invite' | 'join' }) {
  const { token = '' } = useParams();
  const { user, loading: authLoading } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [preview, setPreview] = useState<JoinPreview | null>(null);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    if (mode !== 'join' || !user || !token) return;
    api
      .get<JoinPreview>(`/workspaces/join/${token}`)
      .then((res) => setPreview(res))
      .catch((err) => {
        setStatus('error');
        setErrorText(err instanceof Error ? err.message : 'Invalid or expired invite link');
      });
  }, [mode, user, token]);

  const handleAcceptInvite = async () => {
    setSubmitting(true);
    setErrorText(null);
    try {
      const res = await api.post<{ workspaceId: string }>('/workspaces/invitations/accept', {
        token,
      });
      setStatus('success');
      toast('Joined workspace!');
      navigate(`/workspaces/${res.workspaceId}`);
    } catch (err) {
      setStatus('error');
      setErrorText(err instanceof Error ? err.message : 'Failed to accept invitation');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitJoinRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorText(null);
    try {
      await api.post(`/workspaces/join/${token}`, { message: message.trim() });
      setStatus('success');
      toast('Join request submitted for review');
    } catch (err) {
      setStatus('error');
      setErrorText(err instanceof Error ? err.message : 'Failed to submit join request');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface px-4 py-12">
      <Card className="w-full max-w-md p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-white">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-ink">
              {mode === 'invite' ? 'Workspace Invitation' : 'Request to Join Workspace'}
            </h1>
            <p className="text-xs text-ink-muted">BriefReady Collaborative Workspaces</p>
          </div>
        </div>

        {authLoading ? (
          <p className="text-sm text-ink-secondary">Checking session…</p>
        ) : !user ? (
          <div className="space-y-3 text-sm">
            <p className="text-ink-secondary">
              Please sign in or create an account to continue with this workspace invitation.
            </p>
            <div className="flex gap-2">
              <Link
                to={`/login?redirect=${encodeURIComponent(window.location.pathname)}`}
                className="inline-flex h-9 items-center justify-center rounded-lg bg-brand-600 px-4 text-xs font-medium text-white hover:bg-brand-700"
              >
                Sign in
              </Link>
              <Link
                to={`/register?redirect=${encodeURIComponent(window.location.pathname)}`}
                className="inline-flex h-9 items-center justify-center rounded-lg border border-line px-4 text-xs font-medium text-ink hover:bg-surface-subtle"
              >
                Create account
              </Link>
            </div>
          </div>
        ) : status === 'error' ? (
          <div className="space-y-3">
            <div className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-400">
              <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorText}</span>
            </div>
            <Link to="/workspaces" className="inline-block text-xs font-medium text-brand-600 hover:underline">
              Go to Workspaces
            </Link>
          </div>
        ) : mode === 'invite' ? (
          <div className="space-y-4">
            <p className="text-xs text-ink-secondary">
              Signed in as <strong className="text-ink">{user.email}</strong>. Accept this invitation to join the workspace. Joining does not automatically grant access to existing projects.
            </p>
            <Button className="w-full" loading={submitting} onClick={() => void handleAcceptInvite()}>
              Accept Invitation
            </Button>
          </div>
        ) : status === 'success' || preview?.pendingRequest ? (
          <div className="space-y-3">
            <div className="flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                Your join request is pending review by a Workspace Owner or Admin.
              </span>
            </div>
            <Link to="/workspaces" className="inline-block text-xs font-medium text-brand-600 hover:underline">
              Back to Workspaces
            </Link>
          </div>
        ) : preview?.alreadyMember ? (
          <div className="space-y-3">
            <p className="text-xs text-ink-secondary">
              You are already a member of <strong className="text-ink">{preview.workspace.name}</strong>.
            </p>
            <Link
              to={`/workspaces/${preview.workspace.id}`}
              className="inline-flex h-9 items-center justify-center rounded-lg bg-brand-600 px-4 text-xs font-medium text-white"
            >
              Open Workspace
            </Link>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmitJoinRequest(e)} className="space-y-4">
            {preview && (
              <div className="rounded-lg border border-line bg-surface-subtle p-3">
                <p className="text-sm font-medium text-ink">{preview.workspace.name}</p>
                {preview.workspace.description && (
                  <p className="mt-1 text-xs text-ink-secondary">{preview.workspace.description}</p>
                )}
              </div>
            )}
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-secondary">
                Note for Owner/Admin <span className="text-ink-muted">(optional)</span>
              </label>
              <textarea
                rows={3}
                maxLength={500}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Introduce yourself or mention the project you're collaborating on..."
                className="w-full rounded-lg border border-line bg-surface p-2.5 text-xs text-ink"
              />
            </div>
            <Button type="submit" className="w-full" loading={submitting}>
              Request to Join
            </Button>
          </form>
        )}
      </Card>
    </div>
  );
}
