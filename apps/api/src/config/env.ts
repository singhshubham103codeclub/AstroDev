import { z } from 'zod';

export const DEV_ACCESS_SECRET = 'dev-astrodev-access-secret-key-2026';
export const DEV_REFRESH_SECRET = 'dev-astrodev-refresh-secret-key-2026';
export const DEV_OTP_SECRET = 'dev-astrodev-otp-secret-key-2026';

const INSECURE_SECRET_PATTERNS = [
  DEV_ACCESS_SECRET,
  DEV_REFRESH_SECRET,
  DEV_OTP_SECRET,
  'replace-with-at-least-32-chars-access-secret',
  'replace-with-at-least-32-chars-refresh-secret',
  'replace-with-at-least-32-chars-otp-secret',
  'replace-with-at-least-32-chars-cookie-secret',
  'astrodev-sandbox-secret',
  'changeme',
];

function isInsecureProductionSecret(value: unknown): boolean {
  if (typeof value !== 'string') return true;
  const trimmed = value.trim();
  if (trimmed.length < 32) return true;
  if (trimmed.startsWith('dev-astrodev-') || trimmed.startsWith('replace-with-')) {
    return true;
  }
  return INSECURE_SECRET_PATTERNS.includes(trimmed.toLowerCase());
}

const envSchema = z.object({
  ALLOWED_ORIGINS_CHECK: z.string().optional(),
  TRUST_PROXY: z.string().default('false'),
  COOKIE_DOMAIN: z.string().optional(),
  AUTH_REFRESH_REUSE_GRACE_MS: z.coerce.number().int().min(0).max(30000).default(5000),
  OTP_RESEND_COOLDOWN_SECONDS: z.coerce.number().int().min(0).max(600).default(30),
  RATE_LIMIT_FAIL_CLOSED: z.string().default('false'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z
    .string()
    .default('postgresql://astrodev:astrodev_secret@localhost:5432/astrodev?schema=public'),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  CORS_ORIGINS: z.string().default('http://localhost:3000,http://localhost:3001'),
  JWT_ACCESS_SECRET: z.string().min(16).default(DEV_ACCESS_SECRET),
  JWT_REFRESH_SECRET: z.string().min(16).default(DEV_REFRESH_SECRET),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL: z.string().default('30d'),
  OTP_HASH_SECRET: z.string().min(16).default(DEV_OTP_SECRET),
  PAYMENT_PROVIDER: z.string().default('razorpay'),
  PAYMENT_KEY_ID: z.string().optional(),
  PAYMENT_KEY_SECRET: z.string().optional(),
  PAYMENT_WEBHOOK_SECRET: z.string().optional(),
  ALLOW_DEV_SANDBOX_GATEWAY: z.string().default('false'),
  SMS_PROVIDER: z.string().default('console'),
  SMS_API_KEY: z.string().optional(),
  EMAIL_PROVIDER: z.string().default('console'),
  EMAIL_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  RTC_PROVIDER: z.string().default('webrtc'),
  RTC_WS_URL: z.string().optional(),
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

  if (parsed.data.NODE_ENV === 'production') {
    const errors: string[] = [];
    if (isInsecureProductionSecret(config.JWT_ACCESS_SECRET)) {
      errors.push('JWT_ACCESS_SECRET must be an explicit, non-default secret of at least 32 characters');
    }
    if (isInsecureProductionSecret(config.JWT_REFRESH_SECRET)) {
      errors.push('JWT_REFRESH_SECRET must be an explicit, non-default secret of at least 32 characters');
    }
    if (isInsecureProductionSecret(config.OTP_HASH_SECRET)) {
      errors.push('OTP_HASH_SECRET must be an explicit, non-default secret of at least 32 characters');
    }
    if (
      typeof config.JWT_ACCESS_SECRET === 'string' &&
      config.JWT_ACCESS_SECRET === config.JWT_REFRESH_SECRET
    ) {
      errors.push('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct');
    }
    if (parsed.data.ALLOW_DEV_SANDBOX_GATEWAY === 'true') {
      errors.push('ALLOW_DEV_SANDBOX_GATEWAY cannot be enabled in production');
    }
    try {
      const origins = parseAllowedCorsOrigins(parsed.data.CORS_ORIGINS);
      if (origins.length === 0) {
        errors.push('CORS_ORIGINS must configure at least one explicit production origin');
      }
    } catch (err) {
      errors.push((err as Error).message);
    }
    if (errors.length > 0) {
      throw new Error(`Production security validation failed: ${errors.join('; ')}`);
    }
  }

  return parsed.data;
}

export function getJwtAccessSecret(): string {
  const secret = process.env.JWT_ACCESS_SECRET?.trim();
  if (process.env.NODE_ENV === 'production') {
    if (!secret || isInsecureProductionSecret(secret)) {
      throw new Error('JWT_ACCESS_SECRET is missing or insecure in production');
    }
    return secret;
  }
  return secret || DEV_ACCESS_SECRET;
}

export function getOtpHashSecret(): string {
  const secret = process.env.OTP_HASH_SECRET?.trim();
  if (process.env.NODE_ENV === 'production') {
    if (!secret || isInsecureProductionSecret(secret)) {
      throw new Error('OTP_HASH_SECRET is missing or insecure in production');
    }
    return secret;
  }
  return secret || DEV_OTP_SECRET;
}

export function parseAllowedCorsOrigins(raw = process.env.CORS_ORIGINS): string[] {
  const value = (raw ?? 'http://localhost:3000,http://localhost:3001').trim();
  if (!value) return [];
  const origins = value
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  for (const origin of origins) {
    if (origin === '*' || origin.includes('*')) {
      throw new Error(`CORS_ORIGINS cannot contain wildcard origin "${origin}"`);
    }
    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error(`Invalid CORS origin URL: "${origin}"`);
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(`Unsupported CORS origin protocol for "${origin}"`);
    }
  }
  return origins;
}

export function getAllowedCorsOrigins(): string[] {
  try {
    return parseAllowedCorsOrigins(process.env.CORS_ORIGINS);
  } catch {
    return [];
  }
}

export function parseTrustProxySetting(): boolean | number | string {
  const raw = process.env.TRUST_PROXY?.trim();
  if (!raw || raw.toLowerCase() === 'false') return false;
  if (raw.toLowerCase() === 'true') return true;
  if (/^\d+$/.test(raw)) return Number.parseInt(raw, 10);
  return raw;
}

export function getCookieDomain(): string | undefined {
  const domain = process.env.COOKIE_DOMAIN?.trim();
  return domain ? domain : undefined;
}

export function getRefreshReuseGraceMs(): number {
  const parsed = Number.parseInt(process.env.AUTH_REFRESH_REUSE_GRACE_MS ?? '5000', 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 5000;
}

export function getOtpResendCooldownSeconds(): number {
  const parsed = Number.parseInt(process.env.OTP_RESEND_COOLDOWN_SECONDS ?? '30', 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 30;
}

export function isRateLimitFailClosed(): boolean {
  return process.env.RATE_LIMIT_FAIL_CLOSED === 'true';
}

export function getJwtRefreshSecret(): string {
  const secret = process.env.JWT_REFRESH_SECRET?.trim();
  if (process.env.NODE_ENV === 'production') {
    if (!secret || isInsecureProductionSecret(secret)) {
      throw new Error('JWT_REFRESH_SECRET is missing or insecure in production');
    }
    return secret;
  }
  return secret || DEV_REFRESH_SECRET;
}

export function maskSensitiveUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.password) {
      parsed.password = '***';
    }
    if (parsed.username && parsed.username !== 'astrodev') {
      parsed.username = '***';
    }
    return parsed.toString();
  } catch {
    return '[redacted-url]';
  }
}
