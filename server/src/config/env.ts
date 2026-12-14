import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

export const envSchema = z
  .object({
    PORT: z.coerce.number().default(5500),
    MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
    JWT_SECRET: z.string().min(8, 'JWT_SECRET must be at least 8 characters'),
    JWT_EXPIRES_IN: z.string().default('7d'),
    CLIENT_URL: z
      .string()
      .default(
        'https://briefready-client.vercel.app,https://briefready-client-e7li.vercel.app,http://localhost:5180'
      ),
    CLIENT_URL_PATTERN: z.string().optional().default(''),
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1),
    AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
    AI_PROVIDER: z.enum(['asi1', 'gemini', 'mock']).default('asi1'),
    ASI_ONE_API_KEY: z.string().optional().default(''),
    ASI_ONE_MODEL: z.enum(['asi1-mini', 'asi1', 'asi1-ultra']).default('asi1-mini'),
    GEMINI_API_KEY: z.string().optional().default(''),
    GEMINI_MODEL: z.string().optional().default('gemini-3.5-flash-lite'),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production' && data.AI_PROVIDER === 'mock') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['AI_PROVIDER'],
        message: 'AI_PROVIDER=mock is not permitted when NODE_ENV=production.',
      });
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
