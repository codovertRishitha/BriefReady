import { AlertTriangle, Check, Copy, ExternalLink, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useToast } from '../../contexts/ToastContext';
import { api } from '../../lib/api';
import {
  buildGmailComposeUrl,
  formatFullEmailForClipboard,
  openGmailComposeWindow,
  stripMarkdownForEmail,
} from '../../lib/gmail';
import { ClarificationQuestion } from '../../types';
import { Badge, Button, Modal } from '../ui/Primitives';
import {
  ProjectContactItem,
  RecentRecipientItem,
  RecipientPicker,
  SelectedRecipient,
  WorkspaceMemberContact,
} from './RecipientPicker';

export type ComposerChannel = 'EMAIL';

interface ComposedDraftResponse {
  channel: ComposerChannel;
  subject?: string;
  body: string;
  aiProvider: 'asi1' | 'gemini' | 'mock';
  questionCount: number;
}

interface ContactsResponse {
  projectContacts: ProjectContactItem[];
  workspaceMembers: WorkspaceMemberContact[];
  canManageContacts: boolean;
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

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [recipients, setRecipients] = useState<SelectedRecipient[]>([]);

  const [projectContacts, setProjectContacts] = useState<ProjectContactItem[]>([]);
  const [workspaceMembers, setWorkspaceMembers] = useState<WorkspaceMemberContact[]>([]);
  const [recentRecipients, setRecentRecipients] = useState<RecentRecipientItem[]>([]);
  const [canManageContacts, setCanManageContacts] = useState(false);

  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [emailDirty, setEmailDirty] = useState(false);

  const [usedProvider, setUsedProvider] = useState<'asi1' | 'gemini' | 'mock' | null>(null);
  const [generating, setGenerating] = useState(false);
  const generatingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [gmailNotice, setGmailNotice] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);

  const loadContactSources = useCallback(async () => {
    try {
      const [contactsRes, recentRes] = await Promise.all([
        api.get<ContactsResponse>(`/analyses/${analysisId}/contacts`),
        api.get<RecentRecipientItem[]>('/contacts/recent'),
      ]);
      setProjectContacts(contactsRes?.projectContacts ?? []);
      setWorkspaceMembers(contactsRes?.workspaceMembers ?? []);
      setCanManageContacts(Boolean(contactsRes?.canManageContacts));
      setRecentRecipients(Array.isArray(recentRes) ? recentRes : []);
    } catch {
      // Keep composer usable with manual entry even if contact lookup fails
    }
  }, [analysisId]);

  useEffect(() => {
    if (open) {
      setSelectedIds(unresolvedQuestions.map((q) => q.id));
      setError(null);
      setGmailNotice(null);
      setConfirmOverwrite(false);
      void loadContactSources();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, loadContactSources]);

  const toggleQuestion = (qId: string) => {
    setSelectedIds((prev) =>
      prev.includes(qId) ? prev.filter((id) => id !== qId) : [...prev, qId]
    );
  };

  const hasCurrentDraft = Boolean(emailSubject || emailBody);

  const executeGenerate = async () => {
    if (generatingRef.current) return;
    if (selectedIds.length === 0) {
      setError('Select at least one unresolved question.');
      return;
    }

    generatingRef.current = true;
    setGenerating(true);
    setError(null);
    setGmailNotice(null);
    setConfirmOverwrite(false);

    try {
      const draft = await api.post<ComposedDraftResponse>(
        `/analyses/${analysisId}/clarifications/compose`,
        {
          channel: 'EMAIL',
          questionIds: selectedIds,
        }
      );

      setUsedProvider(draft.aiProvider);
      setEmailSubject(draft.subject || '');
      setEmailBody(draft.body);
      setEmailDirty(false);
      toast('Email draft generated');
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
    if (emailDirty && hasCurrentDraft) {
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

  const handleSaveProjectContact = async (contact: {
    name: string;
    email: string;
    organization?: string;
  }) => {
    const created = await api.post<ProjectContactItem>(
      `/analyses/${analysisId}/contacts`,
      contact
    );
    setProjectContacts((prev) => [...prev, created]);
    toast('Saved to project contacts');
  };

  const handleDeleteProjectContact = async (contactId: string) => {
    try {
      await api.delete(`/analyses/${analysisId}/contacts/${contactId}`);
      setProjectContacts((prev) => prev.filter((c) => c.id !== contactId));
      toast('Project contact removed');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to remove contact', 'error');
    }
  };

  const recordRecent = async (items: Array<{ email: string; name: string }>) => {
    if (items.length === 0) return;
    try {
      const updated = await api.post<RecentRecipientItem[]>('/contacts/recent', {
        recipients: items,
      });
      if (Array.isArray(updated)) {
        setRecentRecipients(updated);
      }
    } catch {
      // Non-blocking
    }
  };

  const plainBody = stripMarkdownForEmail(emailBody);

  const gmailResult = buildGmailComposeUrl({
    to: recipients.filter((r) => r.category === 'TO').map((r) => r.email),
    cc: recipients.filter((r) => r.category === 'CC').map((r) => r.email),
    bcc: recipients.filter((r) => r.category === 'BCC').map((r) => r.email),
    subject: stripMarkdownForEmail(emailSubject),
    body: plainBody,
  });

  const handleOpenInGmail = () => {
    setError(null);
    setGmailNotice('Opening Gmail compose...');

    const opened = openGmailComposeWindow(gmailResult.url);
    if (!opened) {
      const msg =
        'Your browser blocked opening Gmail in a new tab. Please allow popups for BriefReady and try again.';
      setError(msg);
      toast(msg, 'error');
      return;
    }

    if (recipients.length > 0) {
      void recordRecent(recipients.map((r) => ({ email: r.email, name: r.name })));
    }

    const notice = gmailResult.bodyTooLong
      ? 'Gmail opened with recipients and subject. Click "Copy Full Email" and paste the body into Gmail.'
      : 'Your email is ready in Gmail. Review it and send it from Gmail.';
    setGmailNotice(notice);
    toast(notice, 'info');
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Client-Ready Clarification Composer"
      subtitle="Prepare an editable email draft, pick recipients, and open it in Gmail. BriefReady never sends emails."
      maxWidth="max-w-2xl"
      footer={
        unresolvedQuestions.length > 0 ? (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={!hasCurrentDraft}
              onClick={() =>
                void handleCopy(
                  formatFullEmailForClipboard(stripMarkdownForEmail(emailSubject), plainBody),
                  'email',
                  'Full email copied to clipboard'
                )
              }
            >
              {copiedKey === 'email' ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              Copy Full Email
            </Button>
            <Button size="sm" disabled={!hasCurrentDraft} onClick={handleOpenInGmail}>
              <ExternalLink className="h-3.5 w-3.5" />
              Open in Gmail
            </Button>
          </div>
        ) : undefined
      }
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
          {usedProvider === 'mock' && (
            <div className="flex justify-end">
              <Badge variant="amber">Mock AI</Badge>
            </div>
          )}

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
            <div className="max-h-32 space-y-1.5 overflow-y-auto rounded-lg border border-line bg-surface p-2">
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
              <span>Replace your edited email draft?</span>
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
                {hasCurrentDraft ? 'Regenerate Email Draft' : 'Generate Email Draft'}
              </Button>
            </div>
          )}

          {error && (
            <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
              {error}
            </p>
          )}

          {gmailNotice && (
            <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
              {gmailNotice}
            </p>
          )}

          {/* Recipient Picker (To / CC / BCC) */}
          <div className="border-t border-line pt-3">
            <RecipientPicker
              selected={recipients}
              onChange={setRecipients}
              workspaceMembers={workspaceMembers}
              projectContacts={projectContacts}
              recentRecipients={recentRecipients}
              canManageContacts={canManageContacts}
              onSaveProjectContact={handleSaveProjectContact}
              onDeleteProjectContact={handleDeleteProjectContact}
              onRecipientPicked={(r) => void recordRecent([r])}
            />
          </div>

          {/* Email Draft Editor */}
          <div className="space-y-3 border-t border-line pt-3">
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
                rows={7}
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

            {hasCurrentDraft && gmailResult.bodyTooLong && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  This email body is too long to pass safely through the Gmail URL without truncation. Your complete draft is preserved here — click <strong>Copy Full Email</strong>, then paste the body into the Gmail window.
                </span>
              </div>
            )}

            <div className="rounded-lg border border-line bg-surface-subtle/60 px-3 py-2 text-[11px] leading-relaxed text-ink-secondary">
              Gmail opens in a new tab using the Google account currently signed into your browser. Review and edit the prepared message, then send it from Gmail — BriefReady never sends emails automatically. For judging, sign into the supplied Google account in this browser before opening Gmail.
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
