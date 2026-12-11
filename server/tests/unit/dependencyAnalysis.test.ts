import { describe, expect, it } from 'vitest';
import { analyzeDependencies } from '../../src/services/ai/dependencyAnalysisService';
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

describe('analyzeDependencies', () => {
  it('detects payment, auth, roles, device, catalog, and timeline signals', async () => {
    const request =
      'Build a modern responsive e-commerce clothing website with user login, payment checkout, admin dashboard, hosted on AWS, launching ASAP with analytics export.';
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

  it('returns empty array when no dependency signals match', async () => {
    const result = await analyzeDependencies('Simple static brochure copy.', makeEmptyAnalysis());
    expect(result).toEqual([]);
  });
});
