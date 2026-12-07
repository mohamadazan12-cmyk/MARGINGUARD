import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Always load backend/.env consistently regardless of invocation working directory
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const AI_PROVIDER_MODES = ['placeholder', 'openai-compatible', 'gemini'] as const;
export type AiProviderMode = (typeof AI_PROVIDER_MODES)[number];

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
  // Privacy guard (Phase 2.4 REV-17): restrict live Gemini Free Tier calls to synthetic demo data by default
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
  FOOD_PRICE_API_BASE_URL: string;
  MARKET_REQUEST_TIMEOUT_MS: number;
  SERVE_FRONTEND: boolean;
  AI_PROVIDER_MODE: AiProviderMode;
  AI_ENABLED: boolean;
  AI_BASE_URL: string;
  AI_API_KEY: string;
  AI_MODEL: string;
  AI_REQUEST_TIMEOUT_MS: number;
  AI_RATE_LIMIT_RPM: number;
  AI_RATE_LIMIT_RPD: number;
  AI_DAILY_USER_QUOTA: number;
  AI_ALLOW_LOCAL_LIVE: boolean;
  GEMINI_API_KEY: string;
  GEMINI_MODEL: string;
  AI_CONFIG_ERROR: string | null;
}

/**
 * Loads and validates backend environment variables safely.
 * Invalid AI config NEVER crashes non-AI endpoints — records AI_CONFIG_ERROR so AI degrades cleanly to fallback.
 */
export function loadEnv(overrides?: Partial<Record<string, string>>): AppEnv {
  const get = (key: string): string | undefined =>
    overrides && Object.prototype.hasOwnProperty.call(overrides, key)
      ? overrides[key]
      : process.env[key];

  const core = NonAiEnvSchema.parse({
    PORT: get('PORT'),
    FOOD_PRICE_API_BASE_URL: get('FOOD_PRICE_API_BASE_URL'),
    MARKET_REQUEST_TIMEOUT_MS: get('MARKET_REQUEST_TIMEOUT_MS'),
    SERVE_FRONTEND: get('SERVE_FRONTEND'),
  });

  const aiParsed = AiEnvSchema.safeParse({
    AI_PROVIDER_MODE: get('AI_PROVIDER_MODE'),
    AI_ENABLED: get('AI_ENABLED'),
    AI_BASE_URL: get('AI_BASE_URL'),
    AI_API_KEY: get('AI_API_KEY'),
    AI_MODEL: get('AI_MODEL'),
    AI_REQUEST_TIMEOUT_MS: get('AI_REQUEST_TIMEOUT_MS'),
    AI_RATE_LIMIT_RPM: get('AI_RATE_LIMIT_RPM'),
    AI_RATE_LIMIT_RPD: get('AI_RATE_LIMIT_RPD'),
    AI_DAILY_USER_QUOTA: get('AI_DAILY_USER_QUOTA'),
    AI_ALLOW_LOCAL_LIVE: get('AI_ALLOW_LOCAL_LIVE'),
    GEMINI_API_KEY: get('GEMINI_API_KEY'),
    GEMINI_MODEL: get('GEMINI_MODEL'),
  });

  if (aiParsed.success) {
    return {
      ...core,
      ...aiParsed.data,
      AI_CONFIG_ERROR: null,
    };
  }

  const issueMsg = aiParsed.error.issues
    .map((i) => `${i.path.join('.') || 'AI'}: ${i.message}`)
    .join('; ');

  return {
    ...core,
    AI_PROVIDER_MODE: 'placeholder',
    AI_ENABLED: false,
    AI_BASE_URL: 'https://bansos.gratis/v1',
    AI_API_KEY: '',
    AI_MODEL: 'deepseek-v4.1-flash-1017',
    AI_REQUEST_TIMEOUT_MS: 30000,
    AI_RATE_LIMIT_RPM: 10,
    AI_RATE_LIMIT_RPD: 400,
    AI_DAILY_USER_QUOTA: 20,
    AI_ALLOW_LOCAL_LIVE: false,
    GEMINI_API_KEY: '',
    GEMINI_MODEL: 'gemini-3.5-flash-lite',
    AI_CONFIG_ERROR: `Konfigurasi AI tidak valid (${issueMsg}).`,
  };
}

export const APP_VERSION = '2.0.0';
