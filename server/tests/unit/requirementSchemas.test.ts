import { describe, expect, it } from 'vitest';
import {
  updateAnalysisSchema,
  updateSingleRequirementSchema,
} from '../../src/schemas/analysisSchemas';

describe('Strict Requirement Zod Schemas', () => {
  it('accepts valid individual requirement updates and reclassifications', () => {
    const res = updateSingleRequirementSchema.safeParse({
      currentClassification: 'UNCLEAR',
      targetClassification: 'CONFIRMED',
      title: 'Modern Responsive UI',
      description: 'Client confirmed mobile-first design.',
    });
    expect(res.success).toBe(true);
  });

  it('rejects invalid classifications, empty titles, and empty update payloads', () => {
    expect(
      updateSingleRequirementSchema.safeParse({
        currentClassification: 'UNKNOWN',
        title: 'Test',
      }).success
    ).toBe(false);

    expect(
      updateSingleRequirementSchema.safeParse({
        currentClassification: 'CONFIRMED',
        title: '   ',
      }).success
    ).toBe(false);

    expect(
      updateSingleRequirementSchema.safeParse({
        currentClassification: 'CONFIRMED',
      }).success
    ).toBe(false);
  });

  it('rejects malformed requirement objects inside updateAnalysisSchema', () => {
    const invalid = updateAnalysisSchema.safeParse({
      confirmedRequirements: [{ badField: 123 }],
    });
    expect(invalid.success).toBe(false);
  });
});
