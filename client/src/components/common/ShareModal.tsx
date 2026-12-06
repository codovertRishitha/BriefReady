import { Check, Copy, Link2, ShieldCheck, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useToast } from '../../contexts/ToastContext';
import { api } from '../../lib/api';
import { ShareLink, ShareScope } from '../../types';
import { Badge, Button, Modal } from '../ui/Primitives';

interface ShareModalProps {
  open: boolean;
  onClose: () => void;
  analysisId: string;
  defaultScope?: ShareScope;
  existingLinks?: ShareLink[];
  onLinksChange?: (links: ShareLink[]) => void;
}

export function ShareModal({
  open,
  onClose,
  analysisId,
  defaultScope = 'FULL',
  existingLinks = [],
  onLinksChange,
}: ShareModalProps) {
  const [scope, setScope] = useState<ShareScope>(defaultScope);
  const [loading, setLoading] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const { toast } = useToast();

  const handleGenerate = async () => {
    setLoading(true);
    try {
      const link = await api.post<ShareLink>(`/analyses/${analysisId}/share`, {
        scope,
        expiresInDays: 14,
      });
      const url = `${window.location.origin}/shared/${link.token}`;
      setShareUrl(url);
      if (onLinksChange) {
        onLinksChange([link, ...existingLinks]);
      }
      toast('Read-only share link created');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to create share link', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleRevoke = async (shareId: string) => {
    setRevokingId(shareId);
    try {
      await api.delete(`/analyses/${analysisId}/share/${shareId}`);
      if (onLinksChange) {
        onLinksChange(existingLinks.filter((l) => l.id !== shareId));
      }
      toast('Share link revoked');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to revoke share link', 'error');
    } finally {
      setRevokingId(null);
    }
  };

  const handleCopy = async (urlToCopy?: string) => {
    const target = urlToCopy || shareUrl;
    if (!target) return;
    await navigator.clipboard.writeText(target);
    setCopied(true);
    toast('Share link copied to clipboard');
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Share Read-Only Brief"
      subtitle="Generate a secure, read-only link for clients or teammates."
    >
      <div className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-ink-secondary mb-1.5">
            What should this link include?
          </label>
          <select
            value={scope}
            onChange={(e) => {
              setScope(e.target.value as ShareScope);
              setShareUrl(null);
            }}
            className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand-500 focus:outline-none"
          >
            <option value="FULL">Full Brief (Analysis + Questions + Scope)</option>
            <option value="ANALYSIS">Requirement Analysis Only</option>
            <option value="QUESTIONS">Clarification Questions Only</option>
            <option value="SCOPE">Scope Checklist Only</option>
          </select>
        </div>

        <div className="flex items-start gap-2.5 rounded-lg border border-line bg-surface-subtle/60 p-3 text-xs text-ink-secondary">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
          <p>
            Public share links are strictly read-only and never expose your account email, user ID,
            or other private analyses. Links expire automatically after 14 days.
          </p>
        </div>

        {shareUrl ? (
          <div className="flex items-center gap-2 rounded-lg border border-line bg-surface p-2">
            <Link2 className="h-4 w-4 shrink-0 text-brand-500 ml-1" />
            <input
              type="text"
              readOnly
              value={shareUrl}
              className="flex-1 bg-transparent text-xs font-mono text-ink focus:outline-none"
            />
            <Button size="sm" onClick={() => void handleCopy()}>
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
        ) : (
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={() => void handleGenerate()} loading={loading}>
              Generate Share Link
            </Button>
          </div>
        )}

        {existingLinks.length > 0 && (
          <div className="border-t border-line pt-3">
            <p className="text-xs font-semibold text-ink mb-2">
              Active Share Links ({existingLinks.length})
            </p>
            <div className="space-y-2 max-h-40 overflow-y-auto">
              {existingLinks.map((link) => {
                const url = `${window.location.origin}/shared/${link.token}`;
                return (
                  <div
                    key={link.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface px-2.5 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <Badge variant="neutral">{link.scope}</Badge>
                        {link.expiresAt && (
                          <span className="text-[11px] text-ink-muted">
                            Expires {new Date(link.expiresAt).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 truncate font-mono text-[11px] text-ink-muted">{url}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleCopy(url)}
                        className="rounded-md p-1.5 text-ink-muted hover:bg-surface-subtle hover:text-ink"
                        title="Copy link"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={revokingId === link.id}
                        onClick={() => void handleRevoke(link.id)}
                        className="rounded-md p-1.5 text-ink-muted hover:bg-rose-500/10 hover:text-rose-600 disabled:opacity-50"
                        title="Revoke link"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
