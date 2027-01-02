import { z } from 'zod';

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    CORS_ORIGINS: z.string().default(''),
    SWAGGER_ENABLED: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
    DATABASE_URL: z.string().startsWith('postgresql://'),
    REDIS_URL: z
      .string()
      .regex(/^rediss?:\/\//, 'must start with redis:// or rediss://'),
    JWT_ACCESS_SECRET: z.string().min(32),
    JWT_REFRESH_SECRET: z.string().min(32),
    JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
    JWT_REFRESH_TTL_SECONDS: z.coerce.number().int().positive().default(604800),
    CLOUDINARY_CLOUD_NAME: z.string().min(1),
    CLOUDINARY_API_KEY: z.string().min(1),
    CLOUDINARY_API_SECRET: z.string().min(1),
    HEALTH_CHECK_SECRET: z.string().min(16),
    APP_URL: z.url().default('http://localhost:5173'),
    MAIL_FROM: z
      .string()
      .min(3)
      .default('TheeInsurance <support@theeinsurance.com.ng>'),
    RESEND_API_KEY: z.string().min(1).optional(),
    BACHS_SANDBOX_API_KEY: z.string().startsWith('sk_sandbox_').optional(),
    BACHS_SANDBOX_WEBHOOK_SECRET: z.string().min(1).optional(),
    BACHS_LIVE_API_KEY: z.string().startsWith('sk_live_').optional(),
    BACHS_LIVE_WEBHOOK_SECRET: z.string().min(1).optional(),
    BACHS_FORCE_SANDBOX: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
    PLATFORM_FEE_BPS: z.coerce.number().int().min(0).max(1000).default(0),
    WEBHOOK_SIGNING_KEY: z.string().min(32),
    ANTHROPIC_API_KEY: z.string().min(1).optional(),
    CLAIMS_AI_MODEL: z.string().default('claude-haiku-5-5'),
    API_URL: z.url().default('http://localhost:3000'),
    PRIVACY_EMAIL: z.email(),
    CLAIM_PAYIN_FEE_BPS: z.coerce.number().int().min(0).max(1000).default(150),
    CLAIM_PAYIN_FEE_CAP: z
      .string()
      .regex(/^\d+(\.\d{1,2})?$/)
      .default('2000'),
    BACHS_PAYOUT_FEE: z
      .string()
      .regex(/^\d+(\.\d{1,2})?$/)
      .default('100'),
  })
  .refine((e) => e.NODE_ENV !== 'production' || !!e.RESEND_API_KEY, {
    message: 'required in production',
    path: ['RESEND_API_KEY'],
  });

export type Env = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): Env {
  const result = envSchema.safeParse(config);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment variables:\n${issues}`);
  }
  return result.data;
}
