import { describe, expect, it } from 'vitest';
import {
  buildCanonicalBriefMarkdown,
  computeBriefSourceHash,
  type BriefSyncSourceSnapshot,
} from '../../src/services/briefSyncService';

function makeSnapshot(overrides?: Partial<BriefSyncSourceSnapshot>): BriefSyncSourceSnapshot {
  return {
    analysis: {
      projectTitle: 'Storefront Redesign',
      originalRequest: 'Build a modern clothing store.',
      confirmedRequirements: [
        {
          id: 'r1',
          title: 'Checkout',
          description: 'Accept online payments',
          evidence: 'online payments',
          category: 'Payments',
          status: 'CONFIRMED',
        },
      ],
      unclearRequirements: [],
      missingInformation: [
        {
          id: 'm1',
          decision: 'Payment provider',
          whyItMatters: 'SDK & webhooks',
          potentialImpact: 'Checkout architecture',
          relevantContext: 'Payments',
          priority: 'HIGH',
        },
      ],
      ambiguityAnalysis: [],
      assumptionAnalysis: [
        {
          id: 'a1',
          kind: 'ASSUMPTION',
          originalText: 'Not explicitly specified',
          explanation: 'Single currency assumed.',
          category: 'Payments',
          potentialConsequence: 'Multi-currency rework',
          isExplicitlyStated: false,
        },
      ],
      dependencyAnalysis: [],
    },
    questions: [
      {
        question: 'Stripe or Razorpay?',
        priority: 'HIGH',
        resolved: false,
        category: 'Payments',
        order: 1,
      },
    ],
    scopeItems: [
      {
        title: 'Product Catalog',
        description: 'Browse catalog items',
        selected: true,
        isOptionalRecommendation: false,
        priority: 'HIGH',
        order: 1,
      },
      {
        title: 'Wishlist',
        description: 'Save items for later',
        selected: false,
        isOptionalRecommendation: true,
        priority: 'LOW',
        order: 1,
      },
    ],
    ...overrides,
  };
}

describe('briefSyncService helpers', () => {
  it('builds structured Markdown with all brief sections', () => {
    const md = buildCanonicalBriefMarkdown(makeSnapshot());
    expect(md).toContain('# Project Brief: Storefront Redesign');
    expect(md).toContain('## Confirmed Requirements');
    expect(md).toContain('**Checkout**: Accept online payments');
    expect(md).toContain('1. [HIGH] Stripe or Razorpay?');
    expect(md).toContain('## Selected Core Scope');
    expect(md).toContain('**Product Catalog**: Browse catalog items');
    expect(md).toContain('## Optional / Excluded Features');
    expect(md).toContain('**Wishlist**: Save items for later');
  });

  it('produces stable hash for identical data and changes when source edits occur', () => {
    const base = makeSnapshot();
    const h1 = computeBriefSourceHash(base);
    const h2 = computeBriefSourceHash(makeSnapshot());
    expect(h1).toBe(h2);

    const changed = makeSnapshot({
      questions: [
        {
          question: 'Stripe or Razorpay?',
          priority: 'HIGH',
          resolved: true,
          category: 'Payments',
          order: 1,
        },
      ],
    });
    expect(computeBriefSourceHash(changed)).not.toBe(h1);
  });
});
