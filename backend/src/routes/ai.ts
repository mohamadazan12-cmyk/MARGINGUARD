import { Router, type Request } from 'express';
import { z } from 'zod';
import type { AiProviderAdapter } from '../adapters/aiProvider.js';
import { AiAnalyzeRequestSchema } from '../schemas/ai.js';
import {
  AI_CACHE_TTL_BY_KIND_MS,
  AiDailyUserQuotaTracker,
  AiQuotaLimiter,
  AiRequestDeduplicator,
  AiResponseCache,
  computeAiCacheKey,
  type QuotaSubject,
} from '../services/aiCache.js';
import { buildRuleFallbackAnalysis } from '../services/aiFallback.js';
import { AI_PROMPT_VERSION } from '../services/aiPrompts.js';

export type AuthenticatedUserIdResolver = (req: Request) => string | null | undefined;

export interface CreateAiRouterOptions {
  cache?: AiResponseCache;
  deduplicator?: AiRequestDeduplicator;
  quotaLimiter?: AiQuotaLimiter;
  userQuotaTracker?: AiDailyUserQuotaTracker;
  /**
   * Privacy guard (REV-17): While using Gemini Free Tier, live AI calls are restricted to
   * synthetic demo profiles unless explicitly allowed via AI_ALLOW_LOCAL_LIVE=true (Phase 3 paid tier).
   */
  allowLocalLiveAi?: boolean;
  /**
   * Phase 3 Authentication plug-in point (REV-18):
   * Return a backend-verified authenticated user ID when auth middleware is enabled so daily quota
   * switches automatically from local session (`per_device`) to `authenticated_account`.
   */
  resolveAuthenticatedUserId?: AuthenticatedUserIdResolver;
}

const ClearCacheBodySchema = z.object({
  businessId: z.string().trim().min(1).max(80).optional(),
});

const CLIENT_ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/;
const ACCOUNT_ID_PATTERN = /^[a-zA-Z0-9_.:-]{3,128}$/;

export function resolveQuotaSubject(
  req: Request,
  resolveAuthenticatedUserId?: AuthenticatedUserIdResolver
): QuotaSubject {
  const verifiedAccountId = resolveAuthenticatedUserId?.(req)?.trim();
  if (verifiedAccountId && ACCOUNT_ID_PATTERN.test(verifiedAccountId)) {
    return {
      key: `account:${verifiedAccountId}`,
      scope: 'authenticated_account',
    };
  }
  const headerVal = req.header('x-mg-client-id')?.trim();
  if (headerVal && CLIENT_ID_PATTERN.test(headerVal)) {
    return {
      key: `client:${headerVal}`,
      scope: 'per_device',
    };
  }
  const ip = (req.ip || req.socket.remoteAddress || 'unknown').trim();
  return {
    key: `ip:${ip}`,
    scope: 'per_device',
  };
}

export function createAiRouter(
  aiAdapter: AiProviderAdapter,
  options: CreateAiRouterOptions = {}
): Router {
  const router = Router();
  const cache = options.cache ?? new AiResponseCache();
  const deduplicator = options.deduplicator ?? new AiRequestDeduplicator();
  const quotaLimiter = options.quotaLimiter;
  const userQuotaTracker = options.userQuotaTracker ?? new AiDailyUserQuotaTracker();
  const allowLocalLiveAi = options.allowLocalLiveAi ?? false;
  const resolveAuthenticatedUserId = options.resolveAuthenticatedUserId;

  // Reports local/cached health & real daily quota without wasting external AI quota
  router.get('/health', (req, res) => {
    const base = aiAdapter.getHealthStatus();
    const subject = resolveQuotaSubject(req, resolveAuthenticatedUserId);
    res.json({
      ...base,
      quota: quotaLimiter ? quotaLimiter.getSnapshot() : undefined,
      userQuota: userQuotaTracker.getSnapshot(subject.key, subject.scope),
      cacheEntries: cache.size(),
    });
  });

  // Allows privacy-aligned cache clearing when user deletes chat history for a profile.
  // Intentionally NEVER resets userQuotaTracker!
  router.post('/cache/clear', (req, res) => {
    const parsed = ClearCacheBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'INVALID_CACHE_CLEAR_REQUEST',
          message: 'Parameter pembersihan cache tidak valid.',
          retryable: false,
        },
      });
      return;
    }

    const removed = parsed.data.businessId
      ? cache.clearForBusiness(parsed.data.businessId)
      : (() => {
          const prev = cache.size();
          cache.clear();
          return prev;
        })();

    res.status(200).json({ ok: true, removed });
  });

  router.post('/analyze', async (req, res, next) => {
    const startMs = Date.now();
    try {
      const parsed = AiAnalyzeRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: {
            code: 'INVALID_AI_REQUEST',
            message:
              parsed.error.issues[0]?.message ??
              'Konteks analisis tidak valid atau melebihi batas field yang diizinkan.',
            retryable: false,
          },
        });
        return;
      }

      const payload = parsed.data;
      const subject = resolveQuotaSubject(req, resolveAuthenticatedUserId);
      const health = aiAdapter.getHealthStatus();

      // 0. Privacy protection (REV-17): NEVER dispatch real local business data to Gemini Free Tier
      if (
        payload.context.mode === 'local' &&
        health.providerMode === 'gemini' &&
        !allowLocalLiveAi
      ) {
        const privacyFallback = buildRuleFallbackAnalysis(
          payload,
          'Untuk menjaga privasi data usaha nyata, pengiriman konteks profil lokal ke layanan AI eksternal dibatasi selama tahap uji coba ini. Anda masih dapat menggunakan analisis otomatis MarginGuard atau mencoba Asisten AI pada profil demo.'
        );
        res.status(200).json({
          ...privacyFallback,
          localPrivacyRestricted: true,
          cacheHit: false,
          upstreamAttempts: 0,
          userQuota: userQuotaTracker.getSnapshot(subject.key, subject.scope),
        });
        return;
      }

      const cacheKey = computeAiCacheKey(payload, {
        promptVersion: AI_PROMPT_VERSION,
        providerMode: health.providerMode,
        model: health.model ?? 'none',
      });
      const businessKey = payload.context.businessId ?? '__no_business_id__';

      // 1. Check profile-scoped TTL cache (does NOT spend additional daily user quota)
      const cached = cache.get(cacheKey);
      if (cached) {
        const durationMs = Date.now() - startMs;
        if (process.env.NODE_ENV !== 'test') {
          console.info(
            `[ai.analyze] kind=${payload.kind} status=ai_live cacheHit=true coalesced=false fallbackType=none upstreamAttempts=0 durationMs=${durationMs}`
          );
        }
        res.status(200).json({
          ...cached,
          userQuota: userQuotaTracker.getSnapshot(subject.key, subject.scope),
        });
        return;
      }

      // 2. Enforce real daily user quota BEFORE dispatching external AI request (concurrency-safe reservation)
      const reservation = userQuotaTracker.reserve(subject.key, subject.scope);
      if (!reservation.allowed) {
        const exhaustedFallback = buildRuleFallbackAnalysis(
          payload,
          'Kuota AI hari ini telah habis. Anda tetap dapat menggunakan seluruh fitur utama MarginGuard.'
        );
        res.status(200).json({
          ...exhaustedFallback,
          quotaExhausted: true,
          cacheHit: false,
          upstreamAttempts: 0,
          userQuota: reservation.snapshot,
        });
        return;
      }

      // 3. Coalesce identical concurrent in-flight requests
      let result;
      let coalesced = false;
      try {
        const runOut = await deduplicator.run(cacheKey, async () => {
          const fresh = await aiAdapter.analyze(payload);
          if (fresh.mode === 'ai_live') {
            cache.set(cacheKey, businessKey, fresh, AI_CACHE_TTL_BY_KIND_MS[payload.kind]);
          }
          return fresh;
        });
        result = runOut.response;
        coalesced = runOut.coalesced;
      } catch (err) {
        reservation.release();
        throw err;
      }

      // Only deduct daily user quota on non-coalesced successful live AI responses (never on fallback/error)
      const latestUserQuota =
        result.mode === 'ai_live' && !coalesced ? reservation.commit() : reservation.release();

      const durationMs = Date.now() - startMs;
      const fallbackType =
        result.mode === 'rule_fallback'
          ? (aiAdapter.getHealthStatus().lastErrorCode ?? 'RULE_FALLBACK')
          : 'none';
      const upstreamAttempts = coalesced ? 0 : (result.upstreamAttempts ?? 0);

      // Safe non-sensitive observability log (NEVER keys, headers, user question, or PII!)
      if (process.env.NODE_ENV !== 'test') {
        const tok = result.usage
          ? ` promptTokens=${result.usage.promptTokens ?? 0} completionTokens=${result.usage.completionTokens ?? 0} totalTokens=${result.usage.totalTokens ?? 0}`
          : '';
        console.info(
          `[ai.analyze] kind=${payload.kind} status=${result.mode} cacheHit=false coalesced=${coalesced} fallbackType=${fallbackType} upstreamAttempts=${upstreamAttempts} durationMs=${durationMs}${tok}`
        );
      }

      res.status(200).json({
        ...result,
        cacheHit: false,
        upstreamAttempts,
        userQuota: latestUserQuota,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
