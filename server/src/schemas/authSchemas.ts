import { z } from 'zod';
import { aiModelSchema } from '../services/ai/modelRegistry';

export const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
    email: z.string().trim().email('Please provide a valid email address').toLowerCase(),
    password: z.string().min(6, 'Password must be at least 6 characters').max(128),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const loginSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

export const productTourSchema = z.object({
  hasSeen: z.boolean(),
  status: z.enum(['not_started', 'in_progress', 'paused', 'completed', 'skipped', 'exited']),
  currentChapter: z.number().int().min(1).max(4),
  currentStep: z.number().int().min(1).max(12),
  completedChapters: z.array(z.number().int().min(1).max(4)).max(4),
});

export const updateSettingsSchema = z.object({
  theme: z.enum(['light', 'dark', 'system']).optional(),
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100).optional(),
  defaultAiModel: aiModelSchema.optional(),
  productTour: productTourSchema.optional(),
});
