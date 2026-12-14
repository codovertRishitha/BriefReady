import { describe, expect, it } from 'vitest';
import {
  createAnalysisSchema,
  createShareSchema,
  updateQuestionSchema,
  updateScopeItemSchema,
} from '../../src/schemas/analysisSchemas';
import { loginSchema, registerSchema } from '../../src/schemas/authSchemas';

describe('Zod request schemas', () => {
  it('rejects short originalRequest in createAnalysisSchema', () => {
    const res = createAnalysisSchema.safeParse({ originalRequest: 'short' });
    expect(res.success).toBe(false);
  });

  it('accepts valid createAnalysisSchema input', () => {
    const res = createAnalysisSchema.safeParse({
      projectTitle: 'Client Portal',
      originalRequest: 'Build a client portal with login and invoice downloads.',
    });
    expect(res.success).toBe(true);
  });

  it('validates registerSchema password confirmation', () => {
    const mismatch = registerSchema.safeParse({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'password123',
      confirmPassword: 'password456',
    });
    expect(mismatch.success).toBe(false);

    const valid = registerSchema.safeParse({
      name: 'Alice',
      email: 'ALICE@EXAMPLE.COM',
      password: 'password123',
      confirmPassword: 'password123',
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.email).toBe('alice@example.com');
    }
  });

  it('validates loginSchema, question, scope, and share schemas', () => {
    expect(loginSchema.safeParse({ email: 'bad', password: '' }).success).toBe(false);
    expect(updateQuestionSchema.safeParse({ id: 'q1', resolved: true }).success).toBe(true);
    expect(updateScopeItemSchema.safeParse({ id: 's1', selected: false }).success).toBe(true);
    expect(createShareSchema.safeParse({ scope: 'QUESTIONS', expiresInDays: 14 }).success).toBe(true);
    expect(createShareSchema.safeParse({ scope: 'INVALID' }).success).toBe(false);
  });
});
