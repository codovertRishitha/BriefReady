import { describe, expect, it } from 'vitest';
import { composeClarificationSchema } from '../../src/schemas/analysisSchemas';
import { buildDeterministicComposerDraft } from '../../src/services/ai/mockProvider';

describe('Clarification Composer email generation & schema', () => {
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

  it('accepts EMAIL channel and rejects removed SLACK channel', () => {
    expect(
      composeClarificationSchema.safeParse({ channel: 'EMAIL', questionIds: ['q1'] }).success
    ).toBe(true);
    expect(
      composeClarificationSchema.safeParse({ channel: 'SLACK', questionIds: ['q1'] }).success
    ).toBe(false);
  });
});
