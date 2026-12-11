import { describe, expect, it } from 'vitest';
import { verifyEvidenceQuote } from '../../src/services/ai/requirementAnalysisService';

describe('verifyEvidenceQuote', () => {
  const source =
    'Build a modern e-commerce website for my clothing brand. It should have product pages, payment integration and an admin panel.';

  it('returns true for exact substring matches ignoring case and quotes', () => {
    expect(verifyEvidenceQuote('“It should have product pages”', source)).toBe(true);
    expect(verifyEvidenceQuote('PAYMENT INTEGRATION', source)).toBe(true);
  });

  it('returns true when >=80% of multi-word quote words appear in source', () => {
    expect(verifyEvidenceQuote('modern e-commerce website clothing store', source)).toBe(true);
  });

  it('returns false for fabricated or too-short quotes', () => {
    expect(verifyEvidenceQuote('ok', source)).toBe(false);
    expect(verifyEvidenceQuote('blockchain NFT wallet staking', source)).toBe(false);
  });
});
