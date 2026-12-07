import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { loadEnv, type AppEnv } from './config/env.js';
import { FoodPriceAdapter } from './adapters/foodPriceAdapter.js';
import type { AiProviderAdapter } from './adapters/aiProvider.js';
import { OpenAiCompatibleAdapter } from './adapters/openAiCompatibleAdapter.js';
import { GeminiAdapter } from './adapters/geminiAdapter.js';
import { createHealthRouter } from './routes/health.js';
import { createMarketRouter } from './routes/market.js';
import { createAiRouter, type AuthenticatedUserIdResolver } from './routes/ai.js';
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
  allowLocalLiveAi?: boolean;
  resolveAuthenticatedUserId?: AuthenticatedUserIdResolver;
  aiRateLimit?: { windowMs: number; maxPerIp: number; maxGlobal: number };
  aiMaxConcurrency?: number;
  marketRateLimit?: { windowMs: number; maxPerIp: number; maxGlobal: number };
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
    })
  );

  // Strict CORS allowlist for local development; same-origin in production
  app.use(
    cors({
      origin: ['http://localhost:5173', 'http://127.0.0.1:5173'],
      allowedHeaders: ['Content-Type', 'X-MG-Client-Id'],
      credentials: false,
    })
  );

  const foodPriceAdapter =
    options.foodPriceAdapter ??
    new FoodPriceAdapter({
      baseUrl: env.FOOD_PRICE_API_BASE_URL,
      timeoutMs: env.MARKET_REQUEST_TIMEOUT_MS,
    });

  const aiQuotaLimiter =
    options.aiQuotaLimiter ??
    new AiQuotaLimiter({
      maxRpm: env.AI_RATE_LIMIT_RPM,
      maxRpd: env.AI_RATE_LIMIT_RPD,
    });

  const aiUserQuotaTracker =
    options.aiUserQuotaTracker ??
    new AiDailyUserQuotaTracker({
      dailyLimit: env.AI_DAILY_USER_QUOTA,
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

  const aiConcurrencyLimiter = createConcurrencyLimiter(options.aiMaxConcurrency ?? 5);

  app.use('/api/health', createHealthRouter(foodPriceAdapter, aiAdapter));
  app.use('/api/market', marketLimiter, createMarketRouter(foodPriceAdapter));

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
      allowLocalLiveAi: options.allowLocalLiveAi ?? env.AI_ALLOW_LOCAL_LIVE,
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
    foodPriceAdapter,
    aiAdapter,
    aiCache,
    aiDeduplicator,
    aiQuotaLimiter,
    aiUserQuotaTracker,
    marketLimiter,
    aiLimiter,
    aiConcurrencyLimiter,
  };
}
