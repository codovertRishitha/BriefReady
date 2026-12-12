import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ClarificationComposerModal } from '../components/common/ClarificationComposerModal';
import { ToastProvider } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { buildMailtoUri, MAX_MAILTO_URI_LENGTH } from '../lib/mailto';

const sampleQuestions = [
  {
    id: 'q1',
    analysisId: 'a1',
    question: 'Which payment gateway should we integrate?',
    category: 'Payments',
    relatedRequirement: 'Payment Integration',
    whyItMatters: 'SDK & fees',
    priority: 'HIGH' as const,
    resolved: false,
    order: 1,
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'q2',
    analysisId: 'a1',
    question: 'Resolved question ignored?',
    category: 'General',
    relatedRequirement: '',
    whyItMatters: '',
    priority: 'LOW' as const,
    resolved: true,
    order: 2,
    createdAt: '',
    updatedAt: '',
  },
];

describe('mailto helper & ClarificationComposerModal', () => {
  it('encodes special characters, newlines, and detects excessive length', () => {
    const res = buildMailtoUri({
      subject: 'Clarifications: A & B?',
      body: 'Line 1\nLine 2 — café',
    });
    expect(res.uri).toContain('mailto:?subject=Clarifications%3A%20A%20%26%20B%3F');
    expect(res.uri).toContain('body=Line%201%0ALine%202%20%E2%80%94%20caf%C3%A9');
    expect(res.tooLong).toBe(false);

    const longRes = buildMailtoUri({
      subject: 'Long',
      body: 'x'.repeat(MAX_MAILTO_URI_LENGTH + 50),
    });
    expect(longRes.tooLong).toBe(true);
  });

  it('shows empty state when no unresolved questions exist', () => {
    render(
      <ToastProvider>
        <ClarificationComposerModal
          open={true}
          onClose={vi.fn()}
          analysisId="a1"
          questions={[sampleQuestions[1]]}
        />
      </ToastProvider>
    );
    expect(screen.getByText(/no unresolved questions/i)).toBeInTheDocument();
  });

  it('generates Email and Slack drafts independently and protects edited drafts on regenerate', async () => {
    const postSpy = vi.spyOn(api, 'post').mockImplementation(async (_path, body) => {
      const payload = body as { channel: 'EMAIL' | 'SLACK' };
      if (payload.channel === 'EMAIL') {
        return {
          channel: 'EMAIL',
          subject: 'Quick clarifications',
          body: 'Hi,\n1. Payment gateway?',
          aiProvider: 'mock',
          questionCount: 1,
        };
      }
      return {
        channel: 'SLACK',
        body: 'Hey — quick check-in!',
        aiProvider: 'mock',
        questionCount: 1,
      };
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

    // Only unresolved question is listed
    expect(screen.getByText('Which payment gateway should we integrate?')).toBeInTheDocument();
    expect(screen.queryByText('Resolved question ignored?')).not.toBeInTheDocument();

    // Generate email draft
    await user.click(screen.getByRole('button', { name: /generate email draft/i }));
    await waitFor(() =>
      expect(screen.getByLabelText(/email subject/i)).toHaveValue('Quick clarifications')
    );

    // Edit subject and trigger regenerate -> asks overwrite confirmation
    await user.type(screen.getByLabelText(/email subject/i), ' (Edited)');
    await user.click(screen.getByRole('button', { name: /regenerate email draft/i }));
    expect(screen.getByText(/replace your edited email draft/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /keep edits/i }));
    expect(screen.getByLabelText(/email subject/i)).toHaveValue('Quick clarifications (Edited)');

    // Switch to Slack and generate independently
    await user.click(screen.getByRole('button', { name: /^slack$/i }));
    await user.click(screen.getByRole('button', { name: /generate slack draft/i }));
    await waitFor(() =>
      expect(screen.getByLabelText(/slack message/i)).toHaveValue('Hey — quick check-in!')
    );

    // Switch back to Email -> edited draft is intact
    await user.click(screen.getByRole('button', { name: /^email$/i }));
    expect(screen.getByLabelText(/email subject/i)).toHaveValue('Quick clarifications (Edited)');
    expect(postSpy).toHaveBeenCalledTimes(2);
  });
});
