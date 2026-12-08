import crypto from 'node:crypto';
import { Router, type Request } from 'express';
import { z } from 'zod';
import type { AiProviderAdapter } from '../adapters/aiProvider.js';
import type { AiDataPolicy } from '../config/env.js';
import { AiAnalyzeRequestSchema } from '../schemas/ai.js';
import {
  AI_CACHE_TTL_BY_KIND_MS,
  AiDailyUserQuotaTracker,
  AiQuotaLimiter,
  AiRequestDeduplicator,
  AiResponseCache,
  computeAiCacheKey,
  getJakartaDateKey,
  type QuotaSubject,
  type UserDailyQuotaSnapshot,
} from '../services/aiCache.js';
import { buildRuleFallbackAnalysis } from '../services/aiFallback.js';
import { AI_PROMPT_VERSION } from '../services/aiPrompts.js';
import {
  evaluateAiDataPolicy,
  minimizeAiRequestPayload,
} from '../services/aiPrivacyFilter.js';
import {
  extractBearerToken,
  type SupabaseBackendService,
  type VerifiedAuthUser,
} from '../services/supabaseAuth.js';
import {
  DemoAiRpmLimiter,
  DemoGlobalRpdTracker,
  resolveAndBindDemoSession,
  type DemoGlobalReservation,
  type ResolvedDemoIdentity,
} from '../services/demoSession.js';

export type AuthenticatedUserIdResolver = (
  req: Request
) => string | null | undefined | Promise<string | null | undefined>;

export interface CreateAiRouterOptions {
  cache?: AiResponseCache;
  deduplicator?: AiRequestDeduplicator;
  quotaLimiter?: AiQuotaLimiter;
  userQuotaTracker?: AiDailyUserQuotaTracker;
  demoQuotaTracker?: AiDailyUserQuotaTracker;
  demoRpmLimiter?: DemoAiRpmLimiter;
  demoGlobalRpdTracker?: DemoGlobalRpdTracker;
  demoSessionSecret?: string;
  separateDemoQuota?: boolean;
  /**
   * Fail-closed AI privacy policy (Phase 3.8): demo_only | restricted | production.
   */
  aiDataPolicy?: AiDataPolicy;
  /**
   * Legacy compatibility flag (Phase 2.4). Ignored if aiDataPolicy is explicitly provided.
   */
  allowLocalLiveAi?: boolean;
  /**
   * Backend Supabase Auth & Admin service for JWT verification, ownership check, consent check,
   * and persistent atomic PostgreSQL quota RPCs.
   */
  supabaseService?: SupabaseBackendService;
  /**
   * When true, real user business requests (`mode: 'local'`) MUST present a verified user identity.
   */
  requireAuthForLocal?: boolean;
  /**
   * Optional custom authenticated user resolver (used in isolated tests or custom auth adapters).
   */
  resolveAuthenticatedUserId?: AuthenticatedUserIdResolver;
  /**
   * Optional verifier override for tests without live Supabase network calls.
   */
  verifyUserOverride?: (token: string) => Promise<VerifiedAuthUser | null>;
}

const ClearCacheBodySchema = z.object({
  businessId: z.string().trim().min(1).max(80).optional(),
});

const CLIENT_ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/;
const ACCOUNT_ID_PATTERN = /^[a-zA-Z0-9_.:-]{3,128}$/;

function getClientIp(req: Request): string {
  return (req.ip || req.socket.remoteAddress || 'unknown').trim();
}

export async function resolveVerifiedUserId(
  req: Request,
  options: Pick<
    CreateAiRouterOptions,
    'resolveAuthenticatedUserId' | 'supabaseService' | 'verifyUserOverride'
  >
): Promise<string | null> {
  if (options.resolveAuthenticatedUserId) {
    const custom = (await options.resolveAuthenticatedUserId(req))?.trim();
    if (custom && ACCOUNT_ID_PATTERN.test(custom)) {
      return custom;
    }
  }
  const token = extractBearerToken(req);
  if (!token) return null;
  if (options.verifyUserOverride) {
    const verified = await options.verifyUserOverride(token);
    if (verified?.id && ACCOUNT_ID_PATTERN.test(verified.id)) return verified.id;
    return null;
  }
  if (options.supabaseService?.configured) {
    const verified = await options.supabaseService.verifyAccessToken(token);
    if (verified?.id && ACCOUNT_ID_PATTERN.test(verified.id)) return verified.id;
  }
  return null;
}

export function resolveQuotaSubjectFromIds(
  req: Request,
  verifiedAccountId: string | null,
  options?: { forceDemoScope?: boolean }
): QuotaSubject {
  const ip = getClientIp(req);
  if (options?.forceDemoScope) {
    // Demo quota binds strictly to server-observed IP (cannot be bypassed by clearing LocalStorage)
    return {
      key: `demo-ip:${ip}`,
      scope: 'demo_session',
    };
  }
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
  const userQuotaTracker = options.userQuotaTracker ?? new AiDailyUserQuotaTracker({ dailyLimit: 20 });
  const demoQuotaTracker = options.demoQuotaTracker ?? new AiDailyUserQuotaTracker({ dailyLimit: 5 });
  const demoRpmLimiter = options.demoRpmLimiter ?? new DemoAiRpmLimiter({ maxPerSessionRpm: 2 });
  const demoGlobalRpdTracker = options.demoGlobalRpdTracker ?? new DemoGlobalRpdTracker({ dailyLimit: 50 });
  const demoSessionSecret = options.demoSessionSecret ?? 'marginguard-dev-demo-secret';
  const separateDemoQuota = options.separateDemoQuota ?? false;
  const supabaseService = options.supabaseService;
  const requireAuthForLocal = options.requireAuthForLocal ?? Boolean(supabaseService?.configured);

  const aiDataPolicy: AiDataPolicy =
    options.aiDataPolicy ?? (options.allowLocalLiveAi ? 'production' : 'demo_only');

  // Never allow public/CDN caching of user or session-scoped AI responses (Section 11)
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, private');
    next();
  });

  async function readUserQuotaSnapshot(
    verifiedUserId: string | null,
    subject: QuotaSubject,
    tracker: AiDailyUserQuotaTracker,
    demoSessionHash?: string | null
  ): Promise<UserDailyQuotaSnapshot> {
    if (
      subject.scope === 'demo_session' &&
      demoSessionHash &&
      supabaseService?.adminConfigured &&
      supabaseService.getDemoDailyUsage
    ) {
      const dayKey = getJakartaDateKey(Date.now());
      const memSnap = tracker.getSnapshot(subject.key, 'demo_session');
      const dbDemoUsage = await supabaseService.getDemoDailyUsage(
        demoSessionHash,
        dayKey,
        memSnap.limit
      );
      if (dbDemoUsage) {
        return {
          used: dbDemoUsage.used,
          limit: dbDemoUsage.limit,
          remaining: dbDemoUsage.remaining,
          resetAtLabel: '00.00 WIB',
          timezone: 'Asia/Jakarta',
          dayKey,
          scope: 'demo_session',
          scopeNote: 'Kuota harian khusus Mode Demo (terpisah dari kuota akun Usaha Saya).',
        };
      }
    }
    if (
      verifiedUserId &&
      subject.scope === 'authenticated_account' &&
      supabaseService?.adminConfigured
    ) {
      const dayKey = getJakartaDateKey(Date.now());
      const memSnap = tracker.getSnapshot(subject.key, 'authenticated_account');
      const dbUsage = await supabaseService.getUserDailyUsage(
        verifiedUserId,
        dayKey,
        memSnap.limit
      );
      if (dbUsage) {
        return {
          used: dbUsage.used,
          limit: dbUsage.limit,
          remaining: dbUsage.remaining,
          resetAtLabel: '00.00 WIB',
          timezone: 'Asia/Jakarta',
          dayKey,
          scope: 'authenticated_account',
          scopeNote: 'Kuota harian berlaku untuk akun terverifikasi Anda.',
        };
      }
    }
    return tracker.getSnapshot(subject.key, subject.scope);
  }

  // Reports local/cached health & real daily quota without wasting external AI quota
  router.get('/health', async (req, res, next) => {
    try {
      const base = aiAdapter.getHealthStatus();
      const verifiedUserId = await resolveVerifiedUserId(req, options);
      const isDemoQuery = req.query.mode === 'demo' && separateDemoQuota;
      let demoSessionHash: string | null = null;
      let subject: QuotaSubject;
      if (isDemoQuery) {
        const demoIdentity = resolveAndBindDemoSession(req, res, demoSessionSecret);
        demoSessionHash = demoIdentity.sessionHash;
        subject = { key: demoIdentity.quotaKey, scope: 'demo_session' };
      } else {
        subject = resolveQuotaSubjectFromIds(req, verifiedUserId, { forceDemoScope: false });
      }
      const tracker = subject.scope === 'demo_session' ? demoQuotaTracker : userQuotaTracker;
      const userQuota = await readUserQuotaSnapshot(
        verifiedUserId,
        subject,
        tracker,
        demoSessionHash
      );

      res.json({
        ...base,
        dataPolicy: aiDataPolicy,
        quota: quotaLimiter ? quotaLimiter.getSnapshot() : undefined,
        demoGlobalQuota: isDemoQuery ? demoGlobalRpdTracker.getSnapshot() : undefined,
        userQuota,
        cacheEntries: cache.size(),
      });
    } catch (err) {
      next(err);
    }
  });

  // Scoped cache clearing on chat deletion, logout, or consent revocation.
  // Intentionally NEVER resets daily user quota!
  router.post('/cache/clear', async (req, res, next) => {
    try {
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

      const verifiedUserId = await resolveVerifiedUserId(req, options);
      const subject = resolveQuotaSubjectFromIds(req, verifiedUserId);

      // Authenticated users only ever clear their own account cache (never another user's cache!)
      const removed = verifiedUserId
        ? parsed.data.businessId
          ? cache.clearForBusiness(parsed.data.businessId, subject.key)
          : cache.clearForSubject(subject.key)
        : parsed.data.businessId
          ? cache.clearForBusiness(parsed.data.businessId)
          : (() => {
              const prev = cache.size();
              cache.clear();
              return prev;
            })();

      res.status(200).json({ ok: true, removed });
    } catch (err) {
      next(err);
    }
  });

  router.post('/analyze', async (req, res, next) => {
    const startMs = Date.now();
    const requestId = crypto.randomUUID().slice(0, 12);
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

      const rawPayload = parsed.data;
      const verifiedUserId = await resolveVerifiedUserId(req, options);
      const isLocalMode = rawPayload.context.mode === 'local';
      const health = aiAdapter.getHealthStatus();

      // 1. Enforce authentication & business ownership on real MSME (`mode: 'local'`) requests
      if (isLocalMode && requireAuthForLocal && !verifiedUserId) {
        res.status(401).json({
          error: {
            code: 'UNAUTHORIZED',
            message: 'Silakan masuk ke akun Anda terlebih dahulu untuk menggunakan Asisten AI pada Mode Usaha Saya.',
            retryable: false,
          },
        });
        return;
      }

      if (
        isLocalMode &&
        verifiedUserId &&
        rawPayload.context.businessId &&
        supabaseService?.adminConfigured
      ) {
        const ownsBusiness = await supabaseService.verifyBusinessOwnership(
          verifiedUserId,
          rawPayload.context.businessId
        );
        if (!ownsBusiness) {
          res.status(403).json({
            error: {
              code: 'FORBIDDEN_BUSINESS_ACCESS',
              message: 'Akses ditolak: profil usaha yang diminta bukan milik akun Anda.',
              retryable: false,
            },
          });
          return;
        }
      }

      // Resolve separate Demo vs Account quota subject so Demo NEVER consumes account quota
      const useDemoQuota = !isLocalMode && separateDemoQuota;
      let demoIdentity: ResolvedDemoIdentity | null = null;
      let subject: QuotaSubject;
      if (useDemoQuota) {
        demoIdentity = resolveAndBindDemoSession(req, res, demoSessionSecret);
        subject = { key: demoIdentity.quotaKey, scope: 'demo_session' };
      } else {
        subject = resolveQuotaSubjectFromIds(req, verifiedUserId, { forceDemoScope: false });
      }
      const activeTracker = useDemoQuota ? demoQuotaTracker : userQuotaTracker;

      // 2. Check consent server-side (DB privacy_consents when configured; header fallback in offline/test)
      let userConsentGranted = req.header('x-mg-consent-ai') === 'true';
      if (isLocalMode && verifiedUserId && supabaseService?.adminConfigured) {
        const dbConsent = await supabaseService.getAiExternalConsent(verifiedUserId);
        if (dbConsent !== null) {
          userConsentGranted = dbConsent;
        }
      }

      // 3. Fail-closed AI Data Privacy Policy Gate (Phase 3.8)
      const policyDecision = evaluateAiDataPolicy({
        policy: aiDataPolicy,
        mode: rawPayload.context.mode,
        providerMode: health.providerMode,
        userConsentGranted,
        businessId: rawPayload.context.businessId,
        question: rawPayload.question,
      });

      if (!policyDecision.allowExternalDispatch) {
        const privacyFallback = buildRuleFallbackAnalysis(
          rawPayload,
          policyDecision.userNotice ??
            'Asisten AI sedang dibatasi oleh kebijakan privasi server. Anda masih dapat menggunakan analisis otomatis MarginGuard.'
        );
        const quotaSnap = await readUserQuotaSnapshot(
          verifiedUserId,
          subject,
          activeTracker,
          demoIdentity?.sessionHash
        );
        res.status(200).json({
          ...privacyFallback,
          localPrivacyRestricted: true,
          privacyPolicy: aiDataPolicy,
          cacheHit: false,
          upstreamAttempts: 0,
          userQuota: quotaSnap,
        });
        return;
      }

      // 4. Strict allowlist Data Minimization & Prompt-Injection sanitization before outbound AI
      const { minimized: payload, redactedFields, injectionDetected } = minimizeAiRequestPayload(
        rawPayload,
        aiDataPolicy
      );

      if (injectionDetected) {
        const safeFallback = buildRuleFallbackAnalysis(
          rawPayload,
          'Pertanyaan terdeteksi mengandung pola perintah sistem yang tidak diizinkan. MarginGuard tetap menampilkan ringkasan otomatis berbasis data usaha Anda.'
        );
        const quotaSnap = await readUserQuotaSnapshot(
          verifiedUserId,
          subject,
          activeTracker,
          demoIdentity?.sessionHash
        );
        res.status(200).json({
          ...safeFallback,
          privacyPolicy: aiDataPolicy,
          cacheHit: false,
          upstreamAttempts: 0,
          userQuota: quotaSnap,
        });
        return;
      }

      const businessKey = rawPayload.context.businessId ?? '__no_business_id__';
      const cacheKey = computeAiCacheKey(rawPayload, {
        promptVersion: AI_PROMPT_VERSION,
        providerMode: health.providerMode,
        model: health.model ?? 'none',
        subjectKey: subject.key,
        aiDataPolicy,
      });

      // 5. Check strictly partitioned TTL cache (scoped by subjectKey + policy + businessId + fingerprint)
      const cached = cache.get(cacheKey);
      if (cached) {
        const durationMs = Date.now() - startMs;
        if (process.env.NODE_ENV !== 'test') {
          console.info(
            `[ai.analyze] req=${requestId} kind=${payload.kind} mode=${payload.context.mode} policy=${aiDataPolicy} status=ai_live cacheHit=true coalesced=false upstreamAttempts=0 durationMs=${durationMs}`
          );
        }
        const quotaSnap = await readUserQuotaSnapshot(
          verifiedUserId,
          subject,
          activeTracker,
          demoIdentity?.sessionHash
        );
        res.status(200).json({
          ...cached,
          privacyPolicy: aiDataPolicy,
          userQuota: quotaSnap,
        });
        return;
      }

      // 6. Enforce Mode Demo per-minute RPM rate limit + atomic daily session & global RPD quotas
      const dayKey = getJakartaDateKey(Date.now());
      let dbReservationId: string | null = null;
      let dbDemoReserved = false;
      let demoGlobalRes: DemoGlobalReservation | null = null;
      let cookielessIpRes: ReturnType<AiDailyUserQuotaTracker['reserve']> | null = null;
      let memReservation: ReturnType<AiDailyUserQuotaTracker['reserve']> | null = null;

      if (useDemoQuota && demoIdentity) {
        // 6a. Mode Demo RPM protection (max 2 req/min per demo session + shared-network IP layer)
        // Enforces both in-memory AND persistent DB bucket (`ai_global_usage`) for serverless safety!
        const rpmCheck = demoRpmLimiter.consume(demoIdentity.quotaKey, demoIdentity.ipHash);
        if (!rpmCheck.allowed) {
          res.setHeader('Retry-After', String(rpmCheck.retryAfterSec ?? 30));
          res.status(429).json({
            error: {
              code: 'DEMO_RATE_LIMITED',
              message: `Terlalu banyak permintaan AI pada Mode Demo dalam 1 menit. Tunggu sekitar ${rpmCheck.retryAfterSec ?? 30} detik lalu coba lagi.`,
              retryable: true,
              retryAfterSec: rpmCheck.retryAfterSec ?? 30,
            },
          });
          return;
        }

        if (supabaseService?.adminConfigured) {
          const dbRpm = await supabaseService.checkGlobalBucket(
            'demo_session_rpm',
            demoIdentity.sessionHash,
            demoRpmLimiter.maxRpm,
            60
          );
          if (dbRpm && !dbRpm.allowed) {
            const retrySec = dbRpm.retryAfterSec ?? 30;
            res.setHeader('Retry-After', String(retrySec));
            res.status(429).json({
              error: {
                code: 'DEMO_RATE_LIMITED',
                message: `Terlalu banyak permintaan AI pada Mode Demo dalam 1 menit. Tunggu sekitar ${retrySec} detik lalu coba lagi.`,
                retryable: true,
                retryAfterSec: retrySec,
              },
            });
            return;
          }
        }

        // 6a-bis. Cookieless / incognito IP guard: clients that strip cookies/headers cannot bypass 5/day
        if (!demoIdentity.usedSignedToken) {
          cookielessIpRes = activeTracker.reserve(
            `demo-ip-cookieless:${demoIdentity.ipHash.slice(0, 24)}`,
            'demo_session'
          );
          if (!cookielessIpRes.allowed) {
            const exhaustedFallback = buildRuleFallbackAnalysis(
              rawPayload,
              'Kuota AI Mode Demo hari ini telah habis. Anda tetap dapat menggunakan fitur analisis dan simulasi MarginGuard.'
            );
            res.status(200).json({
              ...exhaustedFallback,
              quotaExhausted: true,
              privacyPolicy: aiDataPolicy,
              cacheHit: false,
              upstreamAttempts: 0,
              userQuota: cookielessIpRes.snapshot,
            });
            return;
          }
        }

        // 6b. Atomic Demo Global RPD protection (max 50 provider requests/day across ALL demo users, even incognito!)
        // Backed by both in-memory atomic tracker AND persistent Supabase `ai_global_usage` bucket for serverless!
        demoGlobalRes = demoGlobalRpdTracker.reserve();
        if (!demoGlobalRes.allowed) {
          cookielessIpRes?.release();
          const exhaustedFallback = buildRuleFallbackAnalysis(
            rawPayload,
            'Kuota AI Mode Demo hari ini telah habis. Anda tetap dapat menggunakan fitur analisis dan simulasi MarginGuard.'
          );
          const snap = await readUserQuotaSnapshot(
            verifiedUserId,
            subject,
            activeTracker,
            demoIdentity.sessionHash
          );
          res.status(200).json({
            ...exhaustedFallback,
            quotaExhausted: true,
            demoGlobalQuotaExhausted: true,
            privacyPolicy: aiDataPolicy,
            cacheHit: false,
            upstreamAttempts: 0,
            userQuota: { ...snap, remaining: 0 },
          });
          return;
        }

        if (supabaseService?.adminConfigured) {
          const globalLimit = demoGlobalRpdTracker.getSnapshot().limit;
          const dbGlobal = await supabaseService.checkGlobalBucket(
            'demo_global_rpd',
            `demo-global:${dayKey}`,
            globalLimit,
            86_400
          );
          if (dbGlobal && !dbGlobal.allowed) {
            demoGlobalRes.release();
            cookielessIpRes?.release();
            const exhaustedFallback = buildRuleFallbackAnalysis(
              rawPayload,
              'Kuota AI Mode Demo hari ini telah habis. Anda tetap dapat menggunakan fitur analisis dan simulasi MarginGuard.'
            );
            const snap = await readUserQuotaSnapshot(
              verifiedUserId,
              subject,
              activeTracker,
              demoIdentity.sessionHash
            );
            res.status(200).json({
              ...exhaustedFallback,
              quotaExhausted: true,
              demoGlobalQuotaExhausted: true,
              privacyPolicy: aiDataPolicy,
              cacheHit: false,
              upstreamAttempts: 0,
              userQuota: { ...snap, remaining: 0 },
            });
            return;
          }
        }

        // 6c. Optional DB-backed atomic demo session quota when Supabase admin + migration 0005 active
        if (supabaseService?.adminConfigured && supabaseService.reserveDemoQuota) {
          const memLimit = activeTracker.getSnapshot(subject.key, 'demo_session').limit;
          const dbDemo = await supabaseService.reserveDemoQuota(
            demoIdentity.sessionHash,
            dayKey,
            memLimit,
            demoIdentity.ipHash
          );
          if (dbDemo) {
            if (!dbDemo.allowed) {
              cookielessIpRes?.release();
              demoGlobalRes.release();
              const exhaustedFallback = buildRuleFallbackAnalysis(
                rawPayload,
                'Kuota AI Mode Demo hari ini telah habis. Anda tetap dapat menggunakan fitur analisis dan simulasi MarginGuard.'
              );
              res.status(200).json({
                ...exhaustedFallback,
                quotaExhausted: true,
                privacyPolicy: aiDataPolicy,
                cacheHit: false,
                upstreamAttempts: 0,
                userQuota: {
                  used: dbDemo.used,
                  limit: dbDemo.limit,
                  remaining: dbDemo.remaining,
                  resetAtLabel: '00.00 WIB',
                  timezone: 'Asia/Jakarta',
                  dayKey,
                  scope: 'demo_session',
                  scopeNote: 'Kuota harian khusus Mode Demo (terpisah dari kuota akun Usaha Saya).',
                },
              });
              return;
            }
            dbDemoReserved = true;
          }
        }
      }

      if (
        verifiedUserId &&
        subject.scope === 'authenticated_account' &&
        supabaseService?.adminConfigured
      ) {
        const memLimit = activeTracker.getSnapshot(subject.key, 'authenticated_account').limit;
        const dbRes = await supabaseService.reserveUserQuota(verifiedUserId, dayKey, memLimit);
        if (dbRes) {
          if (!dbRes.allowed) {
            const exhaustedFallback = buildRuleFallbackAnalysis(
              rawPayload,
              'Kuota AI hari ini telah habis. Anda tetap dapat menggunakan seluruh fitur utama MarginGuard.'
            );
            res.status(200).json({
              ...exhaustedFallback,
              quotaExhausted: true,
              privacyPolicy: aiDataPolicy,
              cacheHit: false,
              upstreamAttempts: 0,
              userQuota: {
                used: dbRes.used,
                limit: dbRes.limit,
                remaining: dbRes.remaining,
                resetAtLabel: '00.00 WIB',
                timezone: 'Asia/Jakarta',
                dayKey,
                scope: 'authenticated_account',
                scopeNote: 'Kuota harian berlaku untuk akun terverifikasi Anda.',
              },
            });
            return;
          }
          dbReservationId = dbRes.reservationId;
        }
      }

      if (!dbReservationId && !dbDemoReserved) {
        memReservation = activeTracker.reserve(subject.key, subject.scope);
        if (!memReservation.allowed) {
          cookielessIpRes?.release();
          demoGlobalRes?.release();
          const exhaustedMsg =
            subject.scope === 'demo_session'
              ? 'Kuota AI Mode Demo hari ini telah habis. Anda tetap dapat menggunakan fitur analisis dan simulasi MarginGuard.'
              : 'Kuota AI hari ini telah habis. Anda tetap dapat menggunakan seluruh fitur utama MarginGuard.';
          const exhaustedFallback = buildRuleFallbackAnalysis(rawPayload, exhaustedMsg);
          res.status(200).json({
            ...exhaustedFallback,
            quotaExhausted: true,
            privacyPolicy: aiDataPolicy,
            cacheHit: false,
            upstreamAttempts: 0,
            userQuota: memReservation.snapshot,
          });
          return;
        }
      }

      // 7. Coalesce identical concurrent in-flight requests
      let result;
      let coalesced = false;
      try {
        const runOut = await deduplicator.run(cacheKey, async () => {
          const fresh = await aiAdapter.analyze(payload);
          if (fresh.mode === 'ai_live') {
            cache.set(
              cacheKey,
              businessKey,
              fresh,
              AI_CACHE_TTL_BY_KIND_MS[payload.kind],
              subject.key
            );
          }
          return fresh;
        });
        result = runOut.response;
        coalesced = runOut.coalesced;
      } catch (err) {
        if (dbReservationId && supabaseService) {
          await supabaseService.finalizeUserQuota(dbReservationId, false);
        }
        if (dbDemoReserved && demoIdentity && supabaseService?.finalizeDemoQuota) {
          await supabaseService.finalizeDemoQuota(demoIdentity.sessionHash, dayKey, false);
        }
        cookielessIpRes?.release();
        demoGlobalRes?.release();
        memReservation?.release();
        throw err;
      }

      // 8. Finalize atomic quota:
      // - User/session quota commits ONLY on non-coalesced successful `ai_live` response.
      // - Global Demo RPD counts EVERY non-coalesced provider attempt (including retries/failures) for safety!
      const shouldCommitUser = result.mode === 'ai_live' && !coalesced;
      const madeUpstreamAttempt = !coalesced && (result.upstreamAttempts ?? 0) > 0;
      if (cookielessIpRes) {
        if (shouldCommitUser) {
          cookielessIpRes.commit();
        } else {
          cookielessIpRes.release();
        }
      }
      if (demoGlobalRes) {
        if (shouldCommitUser || madeUpstreamAttempt) {
          demoGlobalRes.commit();
        } else {
          demoGlobalRes.release();
        }
      }

      let latestUserQuota: UserDailyQuotaSnapshot;

      if (dbReservationId && supabaseService) {
        const finalized = await supabaseService.finalizeUserQuota(dbReservationId, shouldCommitUser);
        latestUserQuota = finalized
          ? {
              used: finalized.used,
              limit: finalized.limit,
              remaining: finalized.remaining,
              resetAtLabel: '00.00 WIB',
              timezone: 'Asia/Jakarta',
              dayKey,
              scope: 'authenticated_account',
              scopeNote: 'Kuota harian berlaku untuk akun terverifikasi Anda lintas perangkat.',
            }
          : await readUserQuotaSnapshot(verifiedUserId, subject, activeTracker);
      } else if (dbDemoReserved && demoIdentity && supabaseService?.finalizeDemoQuota) {
        const finalized = await supabaseService.finalizeDemoQuota(
          demoIdentity.sessionHash,
          dayKey,
          shouldCommitUser
        );
        latestUserQuota = finalized
          ? {
              used: finalized.used,
              limit: finalized.limit,
              remaining: finalized.remaining,
              resetAtLabel: '00.00 WIB',
              timezone: 'Asia/Jakarta',
              dayKey,
              scope: 'demo_session',
              scopeNote: 'Kuota harian khusus Mode Demo (terpisah dari kuota akun Usaha Saya).',
            }
          : activeTracker.getSnapshot(subject.key, 'demo_session');
      } else {
        latestUserQuota = shouldCommitUser ? memReservation!.commit() : memReservation!.release();
      }

      const durationMs = Date.now() - startMs;
      const fallbackType =
        result.mode === 'rule_fallback'
          ? (aiAdapter.getHealthStatus().lastErrorCode ?? 'RULE_FALLBACK')
          : 'none';
      const upstreamAttempts = coalesced ? 0 : (result.upstreamAttempts ?? 0);

      // Safe non-sensitive observability log (NEVER keys, headers, raw user questions, financial amounts, or PII!)
      if (process.env.NODE_ENV !== 'test') {
        const tok = result.usage
          ? ` promptTokens=${result.usage.promptTokens ?? 0} completionTokens=${result.usage.completionTokens ?? 0} totalTokens=${result.usage.totalTokens ?? 0}`
          : '';
        console.info(
          `[ai.analyze] req=${requestId} kind=${payload.kind} mode=${payload.context.mode} policy=${aiDataPolicy} status=${result.mode} cacheHit=false coalesced=${coalesced} redacted=${redactedFields.length} fallbackType=${fallbackType} upstreamAttempts=${upstreamAttempts} durationMs=${durationMs}${tok}`
        );
      }

      res.status(200).json({
        ...result,
        privacyPolicy: aiDataPolicy,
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
