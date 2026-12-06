import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z
    .string()
    .default('postgresql://astrodev:astrodev_secret@localhost:5432/astrodev?schema=public'),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  CORS_ORIGINS: z.string().default('http://localhost:3000,http://localhost:3001'),
  JWT_ACCESS_SECRET: z.string().min(16).default('dev-astrodev-access-secret-key-2026'),
  JWT_REFRESH_SECRET: z.string().min(16).default('dev-astrodev-refresh-secret-key-2026'),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL: z.string().default('30d'),
  OTP_HASH_SECRET: z.string().min(16).default('dev-astrodev-otp-secret-key-2026'),
  PAYMENT_PROVIDER: z.string().default('razorpay'),
  PAYMENT_KEY_ID: z.string().optional(),
  PAYMENT_KEY_SECRET: z.string().optional(),
  PAYMENT_WEBHOOK_SECRET: z.string().optional(),
  ALLOW_DEV_SANDBOX_GATEWAY: z.string().default('false'),
  SMS_PROVIDER: z.string().default('console'),
  EMAIL_PROVIDER: z.string().default('console'),
  RTC_PROVIDER: z.string().default('webrtc'),
  RTC_API_KEY: z.string().optional(),
  RTC_API_SECRET: z.string().optional(),
  STORAGE_PROVIDER: z.string().default('local'),
});

export type AppEnv = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): AppEnv {
  const parsed = envSchema.safeParse(config);
  if (!parsed.success) {
    throw new Error(`Invalid environment variables: ${parsed.error.message}`);
  }
  return parsed.data;
}
