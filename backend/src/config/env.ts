import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Always load backend/.env consistently regardless of invocation working directory.
// Skip during automated test runs so tests never read local secrets or mutate live databases.
if (process.env.VITEST !== 'true' && process.env.NODE_ENV !== 'test') {
  dotenv.config({ path: path.resolve(__dirname, '../../.env') });
}

// Ephemeral fallback secret for signed Mode Demo session cookies in local dev when DEMO_SESSION_SECRET is unset
const EPHEMERAL_DEMO_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

export const AI_PROVIDER_MODES = ['placeholder', 'openai-compatible', 'gemini'] as const;
export type AiProviderMode = (typeof AI_PROVIDER_MODES)[number];

export const AI_DATA_POLICIES = ['demo_only', 'restricted', 'production'] as const;
export type AiDataPolicy = (typeof AI_DATA_POLICIES)[number];

const DEFAULT_CORS_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];

function parseCorsOrigins(raw?: string): string[] {
  if (!raw || !raw.trim()) return DEFAULT_CORS_ORIGINS;
  const parsed = raw
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0 && item !== '*')
    .filter((item) => {
      try {
        const u = new URL(item);
        return u.protocol === 'http:' || u.protocol === 'https:';
      } catch {
        return false;
      }
    });
  return parsed.length > 0 ? parsed : DEFAULT_CORS_ORIGINS;
}

const NonAiEnvSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  FOOD_PRICE_API_BASE_URL: z
    .string()
    .trim()
    .url()
    .default('https://harga-pangan.fly.dev')
    .transform((u) => u.replace(/\/+$/, '')),
  MARKET_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(8000),
  SERVE_FRONTEND: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  CORS_ALLOWED_ORIGINS: z
    .string()
    .optional()
    .transform((v) => parseCorsOrigins(v)),
});

const SupabaseEnvSchema = z.object({
  SUPABASE_URL: z
    .string()
    .trim()
    .optional()
    .default('')
    .refine((v) => v === '' || /^https?:\/\/.+/.test(v), 'SUPABASE_URL harus berupa URL valid'),
  SUPABASE_PUBLISHABLE_KEY: z.string().trim().optional().default(''),
  SUPABASE_SECRET_KEY: z.string().trim().optional().default(''),
});

const PushAndCronEnvSchema = z.object({
  VAPID_PUBLIC_KEY: z.string().trim().optional().default(''),
  VAPID_PRIVATE_KEY: z.string().trim().optional().default(''),
  VAPID_SUBJECT: z
    .string()
    .trim()
    .optional()
    .default('mailto:admin@marginguard.local')
    .refine(
      (v) => v === '' || v.startsWith('mailto:') || v.startsWith('https://'),
      'VAPID_SUBJECT harus diawali mailto: atau https://'
    ),
  CRON_SECRET: z.string().trim().optional().default(''),
  DEMO_SESSION_SECRET: z.string().trim().optional().default(''),
});

const AiEnvSchema = z.object({
  AI_PROVIDER_MODE: z.enum(AI_PROVIDER_MODES).default('placeholder'),
  AI_ENABLED: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  AI_BASE_URL: z
    .string()
    .trim()
    .url()
    .default('https://bansos.gratis/v1')
    .transform((u) => u.replace(/\/+$/, '')),
  AI_API_KEY: z.string().trim().default(''),
  AI_MODEL: z.string().trim().min(1).default('deepseek-v4.1-flash-1017'),
  AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(2000).max(60000).default(30000),
  AI_RATE_LIMIT_RPM: z.coerce.number().int().min(1).max(1000).default(10),
  AI_RATE_LIMIT_RPD: z.coerce.number().int().min(1).max(100000).default(400),
  AI_DAILY_USER_QUOTA: z.coerce.number().int().min(1).max(1000).default(20),
  AI_DEMO_DAILY_SESSION_QUOTA: z.coerce.number().int().min(1).max(200).default(5),
  AI_DEMO_RATE_LIMIT_RPM: z.coerce.number().int().min(1).max(60).default(2),
  AI_DEMO_GLOBAL_RPD: z.coerce.number().int().min(1).max(10000).default(50),
  AI_MAX_CONCURRENCY: z.coerce.number().int().min(1).max(50).default(5),
  // Fail-closed privacy policy (Phase 3.8): demo_only | restricted | production
  AI_DATA_POLICY: z.enum(AI_DATA_POLICIES).default('demo_only'),
  // Legacy compatibility flag (kept false by default)
  AI_ALLOW_LOCAL_LIVE: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  // Gemini configuration (single key only — no multi-key rotation)
  GEMINI_API_KEY: z.string().trim().default(''),
  GEMINI_MODEL: z.string().trim().default('gemini-3.5-flash-lite'),
});

export interface AppEnv {
  PORT: number;
  CORS_ALLOWED_ORIGINS: string[];
  FOOD_PRICE_API_BASE_URL: string;
  MARKET_REQUEST_TIMEOUT_MS: number;
  SERVE_FRONTEND: boolean;
  SUPABASE_URL: string;
  SUPABASE_PUBLISHABLE_KEY: string;
  SUPABASE_SECRET_KEY: string;
  SUPABASE_CONFIGURED: boolean;
  SUPABASE_ADMIN_CONFIGURED: boolean;
  SUPABASE_CONFIG_NOTICE: string | null;
  VAPID_PUBLIC_KEY: string;
  VAPID_PRIVATE_KEY: string;
  VAPID_SUBJECT: string;
  VAPID_CONFIGURED: boolean;
  CRON_SECRET: string;
  CRON_CONFIGURED: boolean;
  DEMO_SESSION_SECRET: string;
  AI_PROVIDER_MODE: AiProviderMode;
  AI_ENABLED: boolean;
  AI_BASE_URL: string;
  AI_API_KEY: string;
  AI_MODEL: string;
  AI_REQUEST_TIMEOUT_MS: number;
  AI_RATE_LIMIT_RPM: number;
  AI_RATE_LIMIT_RPD: number;
  AI_DAILY_USER_QUOTA: number;
  AI_DAILY_USER_LIMIT: number;
  AI_DEMO_DAILY_SESSION_QUOTA: number;
  AI_DEMO_DAILY_LIMIT: number;
  AI_DEMO_RATE_LIMIT_RPM: number;
  AI_DEMO_GLOBAL_RPD: number;
  AI_GLOBAL_RPM_LIMIT: number;
  AI_GLOBAL_DAILY_LIMIT: number;
  AI_MAX_CONCURRENCY: number;
  AI_DATA_POLICY: AiDataPolicy;
  AI_ALLOW_LOCAL_LIVE: boolean;
  GEMINI_API_KEY: string;
  GEMINI_MODEL: string;
  AI_CONFIG_ERROR: string | null;
}

/**
 * Loads and validates backend environment variables safely (fail-closed on AI privacy policy).
 * Invalid AI or incomplete Supabase config NEVER crashes non-dependent endpoints — surfaces clear
 * operational diagnostics while keeping Mode Demo and PIHPS Market API functional.
 */
export function loadEnv(source?: Partial<Record<string, string>>): AppEnv {
  const envMap = source ?? process.env;
  const get = (key: string): string | undefined => envMap[key];
  const getAlias = (primary: string, legacy: string): string | undefined =>
    envMap[primary] ?? envMap[legacy];

  const core = NonAiEnvSchema.parse({
    PORT: get('PORT'),
    CORS_ALLOWED_ORIGINS: get('CORS_ALLOWED_ORIGINS'),
    FOOD_PRICE_API_BASE_URL: get('FOOD_PRICE_API_BASE_URL'),
    MARKET_REQUEST_TIMEOUT_MS: get('MARKET_REQUEST_TIMEOUT_MS'),
    SERVE_FRONTEND: get('SERVE_FRONTEND'),
  });

  const sbParsed = SupabaseEnvSchema.safeParse({
    SUPABASE_URL: get('SUPABASE_URL') ?? '',
    SUPABASE_PUBLISHABLE_KEY: getAlias('SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_ANON_KEY') ?? '',
    SUPABASE_SECRET_KEY: getAlias('SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY') ?? '',
  });

  const sbUrl = sbParsed.success ? sbParsed.data.SUPABASE_URL.replace(/\/+$/, '') : '';
  const sbPublishable = sbParsed.success ? sbParsed.data.SUPABASE_PUBLISHABLE_KEY : '';
  const sbSecret = sbParsed.success ? sbParsed.data.SUPABASE_SECRET_KEY : '';
  const supabaseConfigured = Boolean(sbUrl && sbPublishable);
  const supabaseAdminConfigured = Boolean(sbUrl && sbSecret);

  let supabaseNotice: string | null = null;
  if (!sbParsed.success) {
    supabaseNotice = `Konfigurasi Supabase tidak valid: ${sbParsed.error.issues[0]?.message ?? 'periksa SUPABASE_URL'}.`;
  } else if (!supabaseConfigured) {
    supabaseNotice =
      'SUPABASE_URL atau SUPABASE_PUBLISHABLE_KEY belum diisi. Mode Demo tetap aktif, sedangkan autentikasi & database cloud membutuhkan konfigurasi Supabase.';
  }

  const pushCronParsed = PushAndCronEnvSchema.safeParse({
    VAPID_PUBLIC_KEY: get('VAPID_PUBLIC_KEY') ?? '',
    VAPID_PRIVATE_KEY: get('VAPID_PRIVATE_KEY') ?? '',
    VAPID_SUBJECT: get('VAPID_SUBJECT') ?? 'mailto:admin@marginguard.local',
    CRON_SECRET: get('CRON_SECRET') ?? '',
    DEMO_SESSION_SECRET: get('DEMO_SESSION_SECRET') ?? '',
  });
  const vapidPublicKey = pushCronParsed.success ? pushCronParsed.data.VAPID_PUBLIC_KEY : '';
  const vapidPrivateKey = pushCronParsed.success ? pushCronParsed.data.VAPID_PRIVATE_KEY : '';
  const vapidSubject = pushCronParsed.success
    ? pushCronParsed.data.VAPID_SUBJECT || 'mailto:admin@marginguard.local'
    : 'mailto:admin@marginguard.local';
  const vapidConfigured = Boolean(vapidPublicKey && vapidPrivateKey && vapidSubject);
  const cronSecret = pushCronParsed.success ? pushCronParsed.data.CRON_SECRET : '';
  const cronConfigured = cronSecret.length >= 16;
  const demoSessionSecret =
    (pushCronParsed.success && pushCronParsed.data.DEMO_SESSION_SECRET) ||
    EPHEMERAL_DEMO_SESSION_SECRET;

  // Resolve Phase 3 & 3.1 aliases with backward compatibility (zero conflicting configs)
  const rawPolicy = get('AI_DATA_POLICY');
  const rawAllowLocal = get('AI_ALLOW_LOCAL_LIVE');
  const effectivePolicyInput =
    rawPolicy !== undefined && rawPolicy !== ''
      ? rawPolicy
      : rawAllowLocal === 'true'
        ? 'production'
        : 'demo_only';

  const aiParsed = AiEnvSchema.safeParse({
    AI_PROVIDER_MODE: get('AI_PROVIDER_MODE'),
    AI_ENABLED: get('AI_ENABLED'),
    AI_BASE_URL: get('AI_BASE_URL'),
    AI_API_KEY: get('AI_API_KEY'),
    AI_MODEL: get('AI_MODEL'),
    AI_REQUEST_TIMEOUT_MS: get('AI_REQUEST_TIMEOUT_MS'),
    AI_RATE_LIMIT_RPM: getAlias('AI_GLOBAL_RPM_LIMIT', 'AI_RATE_LIMIT_RPM'),
    AI_RATE_LIMIT_RPD: getAlias('AI_GLOBAL_DAILY_LIMIT', 'AI_RATE_LIMIT_RPD'),
    AI_DAILY_USER_QUOTA: getAlias('AI_DAILY_USER_QUOTA', 'AI_DAILY_USER_LIMIT'),
    AI_DEMO_DAILY_SESSION_QUOTA: getAlias('AI_DEMO_DAILY_SESSION_QUOTA', 'AI_DEMO_DAILY_LIMIT'),
    AI_DEMO_RATE_LIMIT_RPM: get('AI_DEMO_RATE_LIMIT_RPM'),
    AI_DEMO_GLOBAL_RPD: get('AI_DEMO_GLOBAL_RPD'),
    AI_MAX_CONCURRENCY: get('AI_MAX_CONCURRENCY'),
    AI_DATA_POLICY: effectivePolicyInput,
    AI_ALLOW_LOCAL_LIVE: rawAllowLocal,
    GEMINI_API_KEY: get('GEMINI_API_KEY'),
    GEMINI_MODEL: get('GEMINI_MODEL'),
  });

  if (aiParsed.success) {
    const d = aiParsed.data;
    return {
      ...core,
      SUPABASE_URL: sbUrl,
      SUPABASE_PUBLISHABLE_KEY: sbPublishable,
      SUPABASE_SECRET_KEY: sbSecret,
      SUPABASE_CONFIGURED: supabaseConfigured,
      SUPABASE_ADMIN_CONFIGURED: supabaseAdminConfigured,
      SUPABASE_CONFIG_NOTICE: supabaseNotice,
      VAPID_PUBLIC_KEY: vapidPublicKey,
      VAPID_PRIVATE_KEY: vapidPrivateKey,
      VAPID_SUBJECT: vapidSubject,
      VAPID_CONFIGURED: vapidConfigured,
      CRON_SECRET: cronSecret,
      CRON_CONFIGURED: cronConfigured,
      DEMO_SESSION_SECRET: demoSessionSecret,
      ...d,
      AI_DAILY_USER_LIMIT: d.AI_DAILY_USER_QUOTA,
      AI_DEMO_DAILY_LIMIT: d.AI_DEMO_DAILY_SESSION_QUOTA,
      AI_GLOBAL_RPM_LIMIT: d.AI_RATE_LIMIT_RPM,
      AI_GLOBAL_DAILY_LIMIT: d.AI_RATE_LIMIT_RPD,
      AI_ALLOW_LOCAL_LIVE: d.AI_DATA_POLICY === 'production',
      AI_CONFIG_ERROR: null,
    };
  }

  const issueMsg = aiParsed.error.issues
    .map((i) => `${i.path.join('.') || 'AI'}: ${i.message}`)
    .join('; ');

  // Fail-closed: unknown/invalid AI config forces demo_only and disables external AI calls
  return {
    ...core,
    SUPABASE_URL: sbUrl,
    SUPABASE_PUBLISHABLE_KEY: sbPublishable,
    SUPABASE_SECRET_KEY: sbSecret,
    SUPABASE_CONFIGURED: supabaseConfigured,
    SUPABASE_ADMIN_CONFIGURED: supabaseAdminConfigured,
    SUPABASE_CONFIG_NOTICE: supabaseNotice,
    VAPID_PUBLIC_KEY: vapidPublicKey,
    VAPID_PRIVATE_KEY: vapidPrivateKey,
    VAPID_SUBJECT: vapidSubject,
    VAPID_CONFIGURED: vapidConfigured,
    CRON_SECRET: cronSecret,
    CRON_CONFIGURED: cronConfigured,
    DEMO_SESSION_SECRET: demoSessionSecret,
    AI_PROVIDER_MODE: 'placeholder',
    AI_ENABLED: false,
    AI_BASE_URL: 'https://bansos.gratis/v1',
    AI_API_KEY: '',
    AI_MODEL: 'deepseek-v4.1-flash-1017',
    AI_REQUEST_TIMEOUT_MS: 30000,
    AI_RATE_LIMIT_RPM: 10,
    AI_RATE_LIMIT_RPD: 400,
    AI_DAILY_USER_QUOTA: 20,
    AI_DAILY_USER_LIMIT: 20,
    AI_DEMO_DAILY_SESSION_QUOTA: 5,
    AI_DEMO_DAILY_LIMIT: 5,
    AI_DEMO_RATE_LIMIT_RPM: 2,
    AI_DEMO_GLOBAL_RPD: 50,
    AI_GLOBAL_RPM_LIMIT: 10,
    AI_GLOBAL_DAILY_LIMIT: 400,
    AI_MAX_CONCURRENCY: 5,
    AI_DATA_POLICY: 'demo_only',
    AI_ALLOW_LOCAL_LIVE: false,
    GEMINI_API_KEY: '',
    GEMINI_MODEL: 'gemini-3.5-flash-lite',
    AI_CONFIG_ERROR: `Konfigurasi AI tidak valid (${issueMsg}).`,
  };
}

export const APP_VERSION = '2.0.0';
