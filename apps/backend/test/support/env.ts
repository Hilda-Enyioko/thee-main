process.env.NODE_ENV = 'test';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://postgres:postgres@localhost:5433/thee_test';
process.env.DIRECT_URL = process.env.DATABASE_URL;
process.env.REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:6380';
Object.assign(process.env, {
  JWT_ACCESS_SECRET: 'a'.repeat(40),
  JWT_REFRESH_SECRET: 'b'.repeat(40),
  CLOUDINARY_CLOUD_NAME: 'test',
  CLOUDINARY_API_KEY: 'test',
  CLOUDINARY_API_SECRET: 'test',
  HEALTH_CHECK_SECRET: 'health-secret-for-tests',
  APP_URL: 'http://localhost:5173',
  MAIL_FROM: 'Thee <test@example.com>',
  CORS_ORIGINS: '',
  BACHS_SANDBOX_API_KEY: 'sk_sandbox_test',
  BACHS_SANDBOX_WEBHOOK_SECRET: 'whsec_test',
  BACHS_FORCE_SANDBOX: 'true',
  WEBHOOK_SIGNING_KEY: 'w'.repeat(40),
  PRIVACY_EMAIL: 'privacy@test.dev',
});
delete process.env.RESEND_API_KEY;
