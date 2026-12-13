import { Check, Copy, ExternalLink, Mail, MessageSquare, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useToast } from '../../contexts/ToastContext';
import { api } from '../../lib/api';
import { buildMailtoUri, formatEmailForClipboard } from '../../lib/mailto';
import { ClarificationQuestion } from '../../types';
import { Badge, Button, Modal } from '../ui/Primitives';

export type ComposerChannel = 'EMAIL' | 'SLACK';

interface ComposedDraftResponse {
  channel: ComposerChannel;
  subject?: string;
  body: string;
  aiProvider: 'asi1' | 'gemini' | 'mock';
  questionCount: number;
}

interface ClarificationComposerModalProps {
  open: boolean;
  onClose: () => void;
  analysisId: string;
  questions: ClarificationQuestion[];
}

export function ClarificationComposerModal({
  open,
  onClose,
  analysisId,
  questions,
}: ClarificationComposerModalProps) {
  const { toast } = useToast();
  const unresolvedQuestions = questions.filter((q) => !q.resolved);

  const [channel, setChannel] = useState<ComposerChannel>('EMAIL');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [recipient, setRecipient] = useState('');

  // Independent per-channel draft state so switching tabs never corrupts the other draft
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [emailDirty, setEmailDirty] = useState(false);

  const [slackBody, setSlackBody] = useState('');
  const [slackDirty, setSlackDirty] = useState(false);

  const [usedProvider, setUsedProvider] = useState<'asi1' | 'gemini' | 'mock' | null>(null);
  const [generating, setGenerating] = useState(false);
  const generatingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);

  useEffect(() => {
    if (open) {
      setSelectedIds(unresolvedQuestions.map((q) => q.id));
      setError(null);
      setConfirmOverwrite(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const toggleQuestion = (qId: string) => {
    setSelectedIds((prev) =>
      prev.includes(qId) ? prev.filter((id) => id !== qId) : [...prev, qId]
    );
  };

  const currentDirty = channel === 'EMAIL' ? emailDirty : slackDirty;
  const hasCurrentDraft =
    channel === 'EMAIL' ? Boolean(emailSubject || emailBody) : Boolean(slackBody);

  const executeGenerate = async () => {
    if (generatingRef.current) return;
    if (selectedIds.length === 0) {
      setError('Select at least one unresolved question.');
      return;
    }

    generatingRef.current = true;
    setGenerating(true);
    setError(null);
    setConfirmOverwrite(false);

    try {
      const draft = await api.post<ComposedDraftResponse>(
        `/analyses/${analysisId}/clarifications/compose`,
        {
          channel,
          questionIds: selectedIds,
        }
      );

      setUsedProvider(draft.aiProvider);
      if (channel === 'EMAIL') {
        setEmailSubject(draft.subject || '');
        setEmailBody(draft.body);
        setEmailDirty(false);
      } else {
        setSlackBody(draft.body);
        setSlackDirty(false);
      }
      toast(`${channel === 'EMAIL' ? 'Email' : 'Slack'} draft generated`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to generate draft';
      setError(msg);
      toast(msg, 'error');
    } finally {
      generatingRef.current = false;
      setGenerating(false);
    }
  };

  const handleGenerateClick = () => {
    if (currentDirty && hasCurrentDraft) {
      setConfirmOverwrite(true);
      return;
    }
    void executeGenerate();
  };

  const handleCopy = async (text: string, key: string, successMsg: string) => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard API unavailable');
      }
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast(successMsg);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      toast('Could not copy automatically. Please select and copy the text manually.', 'error');
    }
  };

  const mailtoResult = buildMailtoUri({
    subject: emailSubject,
    body: emailBody,
    recipient,
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Client-Ready Clarification Composer"
      subtitle="Generate editable email or Slack drafts from unresolved questions. BriefReady never sends messages automatically."
      maxWidth="max-w-2xl"
    >
      {unresolvedQuestions.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface-subtle/50 p-6 text-center">
          <p className="text-sm font-medium text-ink">No unresolved questions</p>
          <p className="mt-1 text-xs text-ink-secondary">
            All clarification questions are currently resolved. Reopen or add a question to compose a client message.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Channel Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg border border-line bg-surface-subtle p-0.5">
              <button
                type="button"
                onClick={() => {
                  setChannel('EMAIL');
                  setConfirmOverwrite(false);
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  channel === 'EMAIL'
                    ? 'bg-surface-elevated text-ink shadow-sm'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                <Mail className="h-3.5 w-3.5" />
                Email
              </button>
              <button
                type="button"
                onClick={() => {
                  setChannel('SLACK');
                  setConfirmOverwrite(false);
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  channel === 'SLACK'
                    ? 'bg-surface-elevated text-ink shadow-sm'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Slack
              </button>
            </div>
            {usedProvider === 'mock' && <Badge variant="amber">Demo Mode · Mock AI</Badge>}
          </div>

          {/* Unresolved Questions Selection */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-xs font-medium text-ink-secondary">
                Select Unresolved Questions ({selectedIds.length}/{unresolvedQuestions.length})
              </span>
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  className="text-brand-600 hover:underline dark:text-brand-400"
                  onClick={() => setSelectedIds(unresolvedQuestions.map((q) => q.id))}
                >
                  Select all
                </button>
                <button
                  type="button"
                  className="text-ink-muted hover:underline"
                  onClick={() => setSelectedIds([])}
                >
                  Clear
                </button>
              </div>
            </div>
            <div className="max-h-36 space-y-1.5 overflow-y-auto rounded-lg border border-line bg-surface p-2">
              {unresolvedQuestions.map((q) => (
                <label
                  key={q.id}
                  className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-1 text-xs hover:bg-surface-subtle"
                >
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(q.id)}
                    onChange={() => toggleQuestion(q.id)}
                    className="mt-0.5 rounded border-line text-brand-600 focus:ring-brand-500"
                  />
                  <span className="text-ink">{q.question}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Generate & Overwrite Confirmation */}
          {confirmOverwrite ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
              <span>Replace your edited {channel === 'EMAIL' ? 'email' : 'Slack'} draft?</span>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => setConfirmOverwrite(false)}>
                  Keep Edits
                </Button>
                <Button size="sm" onClick={() => void executeGenerate()} loading={generating}>
                  Replace Draft
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex justify-end">
              <Button
                size="sm"
                onClick={handleGenerateClick}
                loading={generating}
                disabled={selectedIds.length === 0}
              >
                <Sparkles className="h-3.5 w-3.5" />
                {hasCurrentDraft
                  ? `Regenerate ${channel === 'EMAIL' ? 'Email' : 'Slack'} Draft`
                  : `Generate ${channel === 'EMAIL' ? 'Email' : 'Slack'} Draft`}
              </Button>
            </div>
          )}

          {error && (
            <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
              {error}
            </p>
          )}

          {/* Email Draft Editor */}
          {channel === 'EMAIL' && (
            <div className="space-y-3 border-t border-line pt-3">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-ink-secondary">
                  Recipient Email <span className="text-ink-muted">(optional — for mailto link only)</span>
                </label>
                <input
                  type="email"
                  value={recipient}
                  onChange={(e) => setRecipient(e.target.value)}
                  placeholder="client@company.com"
                  aria-label="Recipient email"
                  className="w-full rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-ink focus:border-brand-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-ink-secondary">
                  Email Subject
                </label>
                <input
                  type="text"
                  value={emailSubject}
                  onChange={(e) => {
                    setEmailSubject(e.target.value);
                    setEmailDirty(true);
                  }}
                  placeholder="Generated email subject will appear here..."
                  aria-label="Email subject"
                  className="w-full rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-ink focus:border-brand-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-ink-secondary">
                  Email Body
                </label>
                <textarea
                  rows={8}
                  value={emailBody}
                  onChange={(e) => {
                    setEmailBody(e.target.value);
                    setEmailDirty(true);
                  }}
                  placeholder="Click Generate Email Draft to create a client-ready email..."
                  aria-label="Email body"
                  className="w-full rounded-lg border border-line bg-surface p-3 text-xs leading-relaxed text-ink focus:border-brand-500 focus:outline-none"
                />
              </div>

              {hasCurrentDraft && mailtoResult.tooLong && (
                <p className="text-[11px] text-amber-700 dark:text-amber-300">
                  This draft is too long for a reliable mailto: link. Please use Copy Email instead.
                </p>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!hasCurrentDraft}
                  onClick={() =>
                    void handleCopy(
                      formatEmailForClipboard(emailSubject, emailBody),
                      'email',
                      'Email draft copied to clipboard'
                    )
                  }
                >
                  {copiedKey === 'email' ? (
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  Copy Email
                </Button>
                {hasCurrentDraft && !mailtoResult.tooLong && (
                  <a
                    href={mailtoResult.uri}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand-600 px-3 text-xs font-medium text-white hover:bg-brand-700"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open in Email App
                  </a>
                )}
              </div>
            </div>
          )}

          {/* Slack Draft Editor */}
          {channel === 'SLACK' && (
            <div className="space-y-3 border-t border-line pt-3">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-ink-secondary">
                  Slack Message
                </label>
                <textarea
                  rows={8}
                  value={slackBody}
                  onChange={(e) => {
                    setSlackBody(e.target.value);
                    setSlackDirty(true);
                  }}
                  placeholder="Click Generate Slack Draft to create a concise Slack message..."
                  aria-label="Slack message"
                  className="w-full rounded-lg border border-line bg-surface p-3 text-xs leading-relaxed text-ink focus:border-brand-500 focus:outline-none"
                />
              </div>
              <div className="flex justify-end">
                <Button
                  size="sm"
                  disabled={!slackBody}
                  onClick={() =>
                    void handleCopy(slackBody, 'slack', 'Slack message copied to clipboard')
                  }
                >
                  {copiedKey === 'slack' ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  Copy Slack Message
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
