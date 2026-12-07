import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { loadEnv, type AiDataPolicy, type AppEnv } from './config/env.js';
import { FoodPriceAdapter } from './adapters/foodPriceAdapter.js';
import type { AiProviderAdapter } from './adapters/aiProvider.js';
import { OpenAiCompatibleAdapter } from './adapters/openAiCompatibleAdapter.js';
import { GeminiAdapter } from './adapters/geminiAdapter.js';
import { createHealthRouter } from './routes/health.js';
import { createMarketRouter } from './routes/market.js';
import { createAiRouter, type AuthenticatedUserIdResolver } from './routes/ai.js';
import { createAccountRouter } from './routes/account.js';
import {
  createSupabaseBackendService,
  type SupabaseBackendService,
  type VerifiedAuthUser,
} from './services/supabaseAuth.js';
import {
  AiDailyUserQuotaTracker,
  AiQuotaLimiter,
  AiRequestDeduplicator,
  AiResponseCache,
} from './services/aiCache.js';
import {
  createConcurrencyLimiter,
  createRateLimiter,
  errorHandler,
} from './middlewares/security.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface CreateAppOptions {
  env?: AppEnv;
  foodPriceAdapter?: FoodPriceAdapter;
  aiAdapter?: AiProviderAdapter;
  aiCache?: AiResponseCache;
  aiDeduplicator?: AiRequestDeduplicator;
  aiQuotaLimiter?: AiQuotaLimiter;
  aiUserQuotaTracker?: AiDailyUserQuotaTracker;
  aiDemoQuotaTracker?: AiDailyUserQuotaTracker;
  separateDemoQuota?: boolean;
  aiDataPolicy?: AiDataPolicy;
  allowLocalLiveAi?: boolean;
  requireAuthForLocalAi?: boolean;
  supabaseService?: SupabaseBackendService;
  verifyUserOverride?: (token: string) => Promise<VerifiedAuthUser | null>;
  resolveAuthenticatedUserId?: AuthenticatedUserIdResolver;
  aiRateLimit?: { windowMs: number; maxPerIp: number; maxGlobal: number };
  aiMaxConcurrency?: number;
  marketRateLimit?: { windowMs: number; maxPerIp: number; maxGlobal: number };
  accountRateLimit?: { windowMs: number; maxPerIp: number; maxGlobal: number };
}

export function createAiProviderFromEnv(
  env: AppEnv,
  quotaLimiter?: AiQuotaLimiter
): AiProviderAdapter {
  if (env.AI_CONFIG_ERROR || env.AI_PROVIDER_MODE === 'openai-compatible') {
    return new OpenAiCompatibleAdapter({
      baseUrl: env.AI_BASE_URL,
      apiKey: env.AI_API_KEY,
      model: env.AI_MODEL,
      enabled: env.AI_ENABLED,
      timeoutMs: env.AI_REQUEST_TIMEOUT_MS,
      configError: env.AI_CONFIG_ERROR,
    });
  }

  if (env.AI_PROVIDER_MODE === 'gemini') {
    return new GeminiAdapter({
      // Single Gemini key from backend/.env only — no multi-key rotation
      apiKey: env.GEMINI_API_KEY || env.AI_API_KEY,
      model: env.GEMINI_MODEL || env.AI_MODEL,
      enabled: env.AI_ENABLED,
      providerMode: 'gemini',
      timeoutMs: env.AI_REQUEST_TIMEOUT_MS,
      quotaLimiter,
    });
  }

  return new GeminiAdapter({
    apiKey: '',
    model: env.GEMINI_MODEL || env.AI_MODEL,
    enabled: false,
    providerMode: 'placeholder',
    timeoutMs: env.AI_REQUEST_TIMEOUT_MS,
    quotaLimiter,
  });
}

export function createApp(options: CreateAppOptions = {}) {
  const env = options.env ?? loadEnv();
  const app = express();

  app.disable('x-powered-by');
  app.use(
    helmet({
      contentSecurityPolicy: false,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    })
  );

  // Strict CORS allowlist (never wildcard * for authenticated APIs)
  const allowedOrigins = new Set(env.CORS_ALLOWED_ORIGINS);
  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow same-origin / server-to-server / supertest requests without Origin header
        if (!origin || allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      allowedHeaders: ['Content-Type', 'Authorization', 'X-MG-Client-Id', 'X-MG-Consent-Ai'],
      methods: ['GET', 'POST', 'OPTIONS'],
      credentials: false,
    })
  );

  const supabaseService = options.supabaseService ?? createSupabaseBackendService(env);

  const foodPriceAdapter =
    options.foodPriceAdapter ??
    new FoodPriceAdapter({
      baseUrl: env.FOOD_PRICE_API_BASE_URL,
      timeoutMs: env.MARKET_REQUEST_TIMEOUT_MS,
    });

  const aiQuotaLimiter =
    options.aiQuotaLimiter ??
    new AiQuotaLimiter({
      maxRpm: env.AI_GLOBAL_RPM_LIMIT,
      maxRpd: env.AI_GLOBAL_DAILY_LIMIT,
    });

  const aiUserQuotaTracker =
    options.aiUserQuotaTracker ??
    new AiDailyUserQuotaTracker({
      dailyLimit: env.AI_DAILY_USER_LIMIT,
    });

  const aiDemoQuotaTracker =
    options.aiDemoQuotaTracker ??
    new AiDailyUserQuotaTracker({
      dailyLimit: env.AI_DEMO_DAILY_LIMIT,
    });

  const aiCache = options.aiCache ?? new AiResponseCache();
  const aiDeduplicator = options.aiDeduplicator ?? new AiRequestDeduplicator();
  const aiAdapter = options.aiAdapter ?? createAiProviderFromEnv(env, aiQuotaLimiter);

  const marketLimiter = createRateLimiter(
    options.marketRateLimit ?? {
      windowMs: 60_000,
      maxPerIp: 120,
      maxGlobal: 600,
    }
  );

  const aiLimiter = createRateLimiter(
    options.aiRateLimit ?? {
      windowMs: 60_000,
      maxPerIp: 20,
      maxGlobal: 100,
    }
  );

  const accountLimiter = createRateLimiter(
    options.accountRateLimit ?? {
      windowMs: 60_000,
      maxPerIp: 15,
      maxGlobal: 120,
    }
  );

  const aiConcurrencyLimiter = createConcurrencyLimiter(
    options.aiMaxConcurrency ?? env.AI_MAX_CONCURRENCY
  );

  const effectivePolicy: AiDataPolicy =
    options.aiDataPolicy ??
    (options.allowLocalLiveAi !== undefined
      ? options.allowLocalLiveAi
        ? 'production'
        : 'demo_only'
      : env.AI_DATA_POLICY);

  // Separate demo quota active by default in production unless a legacy unit test injects only aiUserQuotaTracker
  const separateDemoQuota = options.separateDemoQuota ?? !options.aiUserQuotaTracker;

  app.use(
    '/api/health',
    createHealthRouter(foodPriceAdapter, aiAdapter, {
      supabaseService,
      aiDataPolicy: effectivePolicy,
    })
  );
  app.use('/api/market', marketLimiter, createMarketRouter(foodPriceAdapter));

  // Authenticated account routes (strict 16 KB payload limit + rate limit)
  app.use(
    '/api/account',
    accountLimiter,
    express.json({ limit: '16kb' }),
    createAccountRouter({
      supabaseService,
      aiCache,
      verifyUserOverride: options.verifyUserOverride,
    })
  );

  // Strict 32 KB JSON payload limit + rate limit + concurrency guard for AI endpoint
  app.use(
    '/api/ai',
    aiLimiter,
    aiConcurrencyLimiter,
    express.json({ limit: '32kb' }),
    createAiRouter(aiAdapter, {
      cache: aiCache,
      deduplicator: aiDeduplicator,
      quotaLimiter: aiQuotaLimiter,
      userQuotaTracker: aiUserQuotaTracker,
      demoQuotaTracker: aiDemoQuotaTracker,
      separateDemoQuota,
      aiDataPolicy: effectivePolicy,
      allowLocalLiveAi: options.allowLocalLiveAi,
      requireAuthForLocal: options.requireAuthForLocalAi,
      supabaseService,
      verifyUserOverride: options.verifyUserOverride,
      resolveAuthenticatedUserId: options.resolveAuthenticatedUserId,
    })
  );

  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'Endpoint API tidak ditemukan.',
        retryable: false,
      },
    });
  });

  if (env.SERVE_FRONTEND) {
    // Both backend/src/app.ts and backend/dist/app.js live two directories below monorepo root
    const frontendDist = path.resolve(__dirname, '../..', 'frontend', 'dist');
    if (fs.existsSync(frontendDist)) {
      app.use(
        '/assets',
        express.static(path.join(frontendDist, 'assets'), {
          maxAge: '1y',
          immutable: true,
        })
      );
      app.use(
        express.static(frontendDist, {
          setHeaders: (res, filePath) => {
            if (filePath.endsWith('index.html')) {
              res.setHeader('Cache-Control', 'no-cache');
            }
          },
        })
      );
      app.get('*', (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(path.join(frontendDist, 'index.html'));
      });
    }
  }

  app.use(errorHandler);

  return {
    app,
    supabaseService,
    foodPriceAdapter,
    aiAdapter,
    aiCache,
    aiDeduplicator,
    aiQuotaLimiter,
    aiUserQuotaTracker,
    aiDemoQuotaTracker,
    marketLimiter,
    aiLimiter,
    accountLimiter,
    aiConcurrencyLimiter,
  };
}
