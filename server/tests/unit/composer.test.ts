import { describe, expect, it } from 'vitest';
import { buildDeterministicComposerDraft } from '../../src/services/ai/mockProvider';

describe('Clarification Composer mock generation', () => {
  const prompt = `<CLARIFICATION_COMPOSER>
CHANNEL: EMAIL
PROJECT_TITLE: Clinic Booking Portal
QUESTIONS:
1. [HIGH] (Payments) Which payment gateway should we integrate? — Why it matters: Needed for SDK
2. [MEDIUM] (Auth) Should patients sign in with email or OAuth?
</CLARIFICATION_COMPOSER>`;

  it('generates structured email draft with actual project title and questions', () => {
    const draft = buildDeterministicComposerDraft(prompt) as { subject: string; body: string };
    expect(draft.subject).toContain('Clinic Booking Portal');
    expect(draft.body).toContain('Which payment gateway should we integrate?');
    expect(draft.body).toContain('Should patients sign in with email or OAuth?');
    expect(draft.body).toContain('Hi,');
    expect(draft.body).toContain('Best regards,');
  });

  it('generates concise conversational Slack draft without email headers', () => {
    const slackPrompt = prompt.replace('CHANNEL: EMAIL', 'CHANNEL: SLACK');
    const draft = buildDeterministicComposerDraft(slackPrompt) as {
      subject?: string;
      body: string;
    };
    expect(draft.subject).toBeUndefined();
    expect(draft.body).toContain('*Clinic Booking Portal*');
    expect(draft.body).toContain('• Which payment gateway should we integrate?');
    expect(draft.body).not.toContain('Best regards,');
  });
});
