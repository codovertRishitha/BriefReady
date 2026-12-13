import { ArrowRight, Sparkles, UserCheck } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button, Card } from '../components/ui/Primitives';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';

export function AcceptInvitePage() {
  const { token } = useParams<{ token: string }>();
  const { user, loading: authLoading } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [accepting, setAccepting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAccept = async () => {
    if (!token) {
      setError('Invitation token is missing.');
      return;
    }
    setAccepting(true);
    setError(null);
    try {
      const res = await api.post<{ analysisId: string; role: string }>('/invitations/accept', {
        token,
      });
      toast(`Joined project workspace as ${res.role}`);
      navigate(`/analyses/${res.analysisId}/clarification`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to accept invitation.');
    } finally {
      setAccepting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-surface bg-grid-pattern px-4 py-12">
      <div className="relative z-10 w-full max-w-md">
        <Link to="/" className="mb-6 flex items-center justify-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm">
            <Sparkles className="h-4 w-4" />
          </div>
          <span className="text-lg font-semibold tracking-tight text-ink">BriefReady</span>
        </Link>

        <Card className="p-6 sm:p-8 shadow-card space-y-4">
          <div className="flex items-center gap-2">
            <UserCheck className="h-5 w-5 text-brand-500" />
            <h1 className="text-lg font-semibold text-ink">Project Workspace Invitation</h1>
          </div>

          {!token || token.trim().length < 16 ? (
            <p className="text-sm text-rose-600 dark:text-rose-400">
              This invitation link appears invalid or incomplete.
            </p>
          ) : authLoading ? (
            <p className="text-sm text-ink-secondary">Checking session…</p>
          ) : !user ? (
            <div className="space-y-3">
              <p className="text-sm text-ink-secondary">
                Sign in or create a BriefReady account to accept this workspace invitation.
              </p>
              <div className="flex gap-2">
                <Link to="/login" className="flex-1">
                  <Button className="w-full">Sign in</Button>
                </Link>
                <Link to="/register" className="flex-1">
                  <Button variant="secondary" className="w-full">
                    Create account
                  </Button>
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-ink-secondary">
                Accept this invitation to join the project workspace as{' '}
                <strong className="text-ink">{user.email}</strong>.
              </p>
              {error && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
                  {error}
                </div>
              )}
              <Button className="w-full" loading={accepting} onClick={() => void handleAccept()}>
                Accept Invitation <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
