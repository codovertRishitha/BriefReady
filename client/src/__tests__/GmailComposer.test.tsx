import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ClarificationComposerModal } from '../components/common/ClarificationComposerModal';
import { ToastProvider } from '../contexts/ToastContext';
import { api } from '../lib/api';
import {
  buildGmailComposeUrl,
  formatFullEmailForClipboard,
  MAX_GMAIL_URL_LENGTH,
} from '../lib/gmail';

const sampleQuestions = [
  {
    id: 'q1',
    analysisId: 'a1',
    question: 'Which payment gateway should we integrate?',
    category: 'Payments',
    relatedRequirement: 'Payments',
    whyItMatters: 'SDK & fees',
    priority: 'HIGH' as const,
    resolved: false,
    order: 1,
    createdAt: '',
    updatedAt: '',
  },
];

describe('Gmail helper & ClarificationComposerModal (Milestone 4)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('builds properly encoded Gmail Compose URLs, deduplicates across To/CC/BCC, and enforces threshold without truncating', () => {
    const res = buildGmailComposeUrl({
      to: ['Alice@Example.com', 'alice@example.com'],
      cc: ['alice@example.com', 'bob@example.com'],
      bcc: ['bob@example.com', 'carol@example.com'],
      subject: 'Clarifications: A & B?',
      body: 'Line 1\nLine 2 — café',
    });

    expect(res.bodyTooLong).toBe(false);
    expect(res.url).toContain('https://mail.google.com/mail/?view=cm&fs=1');
    expect(res.url).toContain('to=alice%40example.com');
    expect(res.url).toContain('cc=bob%40example.com');
    expect(res.url).toContain('bcc=carol%40example.com');
    expect(res.url).toContain('su=Clarifications%3A%20A%20%26%20B%3F');
    expect(res.url).toContain('body=Line%201%0ALine%202%20%E2%80%94%20caf%C3%A9');

    // Over threshold: body is omitted cleanly (never silently truncated), recipients & subject kept
    const longBody = 'x'.repeat(MAX_GMAIL_URL_LENGTH + 200);
    const longRes = buildGmailComposeUrl({
      to: ['alice@example.com'],
      subject: 'Big Draft',
      body: longBody,
    });
    expect(longRes.bodyTooLong).toBe(true);
    expect(longRes.url).toContain('to=alice%40example.com');
    expect(longRes.url).toContain('su=Big%20Draft');
    expect(longRes.url).not.toContain('&body=');
    expect(formatFullEmailForClipboard('Big Draft', longBody)).toContain(longBody);
  });

  it('selects recipients, opens Gmail in a new tab, preserves draft, and handles popup blocking', async () => {
    vi.spyOn(api, 'get').mockImplementation(async (path: string) => {
      if (path.includes('/contacts/recent')) {
        return [{ email: 'recent@example.com', name: 'Recent Person', lastUsedAt: '' }];
      }
      return {
        projectContacts: [
          { id: 'c1', name: 'Client Lead', email: 'lead@client.com', organization: 'ClientCo' },
        ],
        workspaceMembers: [
          { userId: 'u2', name: 'Teammate', email: 'team@agency.com', workspaceRole: 'WORKSPACE_MEMBER' },
        ],
        canManageContacts: true,
      };
    });

    vi.spyOn(api, 'post').mockImplementation(async (path: string) => {
      if (path.includes('/clarifications/compose')) {
        return {
          channel: 'EMAIL',
          subject: 'Quick clarifications',
          body: 'Hi,\n1. Payment gateway?',
          aiProvider: 'mock',
          questionCount: 1,
        };
      }
      if (path.includes('/contacts/recent')) return [];
      return { id: 'c-new', name: 'Manual', email: 'manual@example.com', organization: '' };
    });

    const mockReplace = vi.fn();
    const fakePopup = {
      closed: false,
      opener: window as Window | null,
      location: { replace: mockReplace, href: '' },
    } as unknown as Window;
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(fakePopup);
    const user = userEvent.setup();

    render(
      <ToastProvider>
        <ClarificationComposerModal
          open={true}
          onClose={vi.fn()}
          analysisId="a1"
          questions={sampleQuestions}
        />
      </ToastProvider>
    );

    await user.click(screen.getByRole('button', { name: /generate email draft/i }));
    await waitFor(() =>
      expect(screen.getByLabelText(/email subject/i)).toHaveValue('Quick clarifications')
    );

    // Open recipient picker and add project contact to TO, then move to CC
    await user.click(screen.getByRole('button', { name: /add recipients/i }));
    await user.click(await screen.findByText('Client Lead'));
    await user.selectOptions(screen.getByLabelText('Category for lead@client.com'), 'CC');

    // Add manual email using "Use once"
    await user.type(screen.getByLabelText('Manual recipient email'), 'manual@once.com');
    await user.click(screen.getByRole('button', { name: /use once/i }));

    // Open in Gmail -> opens about:blank synchronously, severs opener, navigates to Gmail URL
    await user.click(screen.getByRole('button', { name: /open in gmail/i }));
    expect(openSpy).toHaveBeenCalledWith('about:blank', '_blank');
    expect(fakePopup.opener).toBeNull();
    expect(mockReplace).toHaveBeenCalledWith(
      expect.stringContaining('https://mail.google.com/mail/?view=cm&fs=1')
    );
    expect(screen.getAllByText(/ready in gmail/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/blocked opening gmail/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/email body/i)).toHaveValue('Hi,\n1. Payment gateway?');

    // Simulate genuine popup block
    openSpy.mockReturnValueOnce(null);
    await user.click(screen.getByRole('button', { name: /open in gmail/i }));
    expect((await screen.findAllByText(/blocked opening gmail/i)).length).toBeGreaterThanOrEqual(1);
  });

  it('shows long-draft warning and keeps Copy Full Email available when draft exceeds threshold', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      projectContacts: [],
      workspaceMembers: [],
      canManageContacts: true,
    });
    const longBody = 'Important question detail. '.repeat(120);
    vi.spyOn(api, 'post').mockResolvedValue({
      channel: 'EMAIL',
      subject: 'Long Clarifications',
      body: longBody,
      aiProvider: 'mock',
      questionCount: 1,
    });

    const user = userEvent.setup();
    render(
      <ToastProvider>
        <ClarificationComposerModal
          open={true}
          onClose={vi.fn()}
          analysisId="a1"
          questions={sampleQuestions}
        />
      </ToastProvider>
    );

    await user.click(screen.getByRole('button', { name: /generate email draft/i }));
    expect(await screen.findByText(/too long to pass safely through the gmail url/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /copy full email/i })).toBeEnabled();
    expect(screen.getByRole('button', { name: /open in gmail/i })).toBeEnabled();
  });
});
