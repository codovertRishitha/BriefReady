import { describe, expect, it } from 'vitest';
import { analyzeDependencies } from '../../src/services/ai/dependencyAnalysisService';
import { DEPENDENCY_RULES } from '../../src/services/ai/dependencyRules';
import { RequirementAnalysisResult } from '../../src/services/ai/types';

function makeEmptyAnalysis(): RequirementAnalysisResult {
  return {
    projectTitle: 'Test Project',
    confirmedRequirements: [],
    unclearRequirements: [],
    missingInformation: [],
    ambiguityAnalysis: [],
    assumptionAnalysis: [],
  };
}

describe('analyzeDependencies (extensible rule engine)', () => {
  it('continues detecting all 8 original dependency categories', async () => {
    const request =
      'Build a responsive e-commerce clothing website with user login, payment checkout, admin dashboard, hosted on AWS, launching ASAP with privacy and data retention rules.';
    const result = await analyzeDependencies(request, makeEmptyAnalysis());
    const ids = result.map((d) => d.id);

    expect(ids).toContain('dep-payment-provider');
    expect(ids).toContain('dep-auth-method');
    expect(ids).toContain('dep-user-roles');
    expect(ids).toContain('dep-supported-devices');
    expect(ids).toContain('dep-deployment-platform');
    expect(ids).toContain('dep-data-retention');
    expect(ids).toContain('dep-catalog-variants');
    expect(ids).toContain('dep-timeline-mvp');
  });

  it('detects newly introduced Round 3 categories and synonyms', async () => {
    const request =
      'Platform needs PDF document uploads, push notifications, real-time collaborative editing, CRM webhook integration, WCAG accessibility, HIPAA compliance, CDN caching for high traffic, KPI CSV exports, and CI/CD staging monitoring.';
    const result = await analyzeDependencies(request, makeEmptyAnalysis());
    const ids = result.map((d) => d.id);

    expect(ids).toContain('dep-file-media-storage');
    expect(ids).toContain('dep-notifications-comms');
    expect(ids).toContain('dep-realtime-sync');
    expect(ids).toContain('dep-third-party-integrations');
    expect(ids).toContain('dep-accessibility-i18n');
    expect(ids).toContain('dep-security-compliance');
    expect(ids).toContain('dep-performance-scale');
    expect(ids).toContain('dep-reporting-analytics');
    expect(ids).toContain('dep-testing-operations');
  });

  it('suppresses false positives for negated requirements', async () => {
    const request =
      'Simple static brochure site. No payment integration needed. Without authentication or login. Skip file uploads.';
    const result = await analyzeDependencies(request, makeEmptyAnalysis());
    const ids = result.map((d) => d.id);

    expect(ids).not.toContain('dep-payment-provider');
    expect(ids).not.toContain('dep-auth-method');
    expect(ids).not.toContain('dep-file-media-storage');
  });

  it('distinguishes EXPLICIT, INFERRED, and CONDITIONAL certainty and links source requirements', async () => {
    const analysis: RequirementAnalysisResult = {
      ...makeEmptyAnalysis(),
      confirmedRequirements: [
        {
          id: 'r1',
          title: 'Stripe Checkout',
          description: 'Process online subscription billing.',
          evidence: 'subscription billing',
          evidenceVerified: true,
          category: 'Payments',
          status: 'CONFIRMED',
        },
        {
          id: 'r2',
          title: 'User Accounts',
          description: 'Manually reclassified user login note.',
          evidence: 'Reclassified by user',
          evidenceVerified: false,
          category: 'Auth',
          status: 'CONFIRMED',
        },
      ],
    };
    const request = 'Maybe add push notifications later in phase 2.';
    const result = await analyzeDependencies(request, analysis);

    const payment = result.find((d) => d.id === 'dep-payment-provider');
    expect(payment?.certainty).toBe('EXPLICIT');
    expect(payment?.sourceRequirements).toContain('Stripe Checkout');

    // User-reclassified unverified item must NOT be marked EXPLICIT
    const auth = result.find((d) => d.id === 'dep-auth-method');
    expect(auth?.certainty).toBe('INFERRED');

    const notif = result.find((d) => d.id === 'dep-notifications-comms');
    expect(notif?.certainty).toBe('CONDITIONAL');
  });

  it('links cross-category dependencies only when both rules match and deduplicates rules', async () => {
    const duplicatedRules = [DEPENDENCY_RULES[0], DEPENDENCY_RULES[0], DEPENDENCY_RULES[1], DEPENDENCY_RULES[2]];
    const request = 'App with subscription billing, user login, and admin roles.';
    const result = await analyzeDependencies(request, makeEmptyAnalysis(), duplicatedRules);

    const ids = result.map((d) => d.id);
    expect(ids).toEqual(['dep-payment-provider', 'dep-auth-method', 'dep-user-roles']);

    const auth = result.find((d) => d.id === 'dep-auth-method');
    expect(auth?.relatedDependencies).toContain('dep-user-roles');
  });

  it('returns empty array for unrelated or empty inputs safely', async () => {
    expect(await analyzeDependencies('', makeEmptyAnalysis())).toEqual([]);
    expect(await analyzeDependencies('Simple static brochure copy.', makeEmptyAnalysis())).toEqual([]);
  });
});
