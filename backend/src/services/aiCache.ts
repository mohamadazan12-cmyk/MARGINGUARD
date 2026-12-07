import crypto from 'node:crypto';
import type { AiAnalysisKind, AiAnalyzeRequest, AiAnalyzeResponse } from '../schemas/ai.js';

export const AI_CACHE_TTL_BY_KIND_MS: Record<AiAnalysisKind, number> = {
  risk_explanation: 5 * 60_000,
  health_analysis: 5 * 60_000,
  scenario_comparison: 10 * 60_000,
  general_qa: 3 * 60_000,
};

export interface AiCacheKeyMetadata {
  promptVersion: string;
  providerMode: string;
  model: string;
  subjectKey?: string;
  aiDataPolicy?: string;
}

/**
 * Deterministic SHA-256 cache key scoped strictly per authenticated subject (or demo session),
 * privacy policy, business profile, mode, analysis kind, normalized question, period, entity,
 * data fingerprint, engine metrics/risks/scenarios, bounded history, prompt version, and active model.
 * Never allows cross-account, cross-profile, or cross-policy cache hits.
 */
export function computeAiCacheKey(req: AiAnalyzeRequest, meta: AiCacheKeyMetadata): string {
  const normalizedQuestion = (req.question ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  const keyObj = {
    subjectKey: meta.subjectKey ?? '__anonymous__',
    aiDataPolicy: meta.aiDataPolicy ?? 'demo_only',
    businessId: req.context.businessId ?? '__no_business_id__',
    mode: req.context.mode,
    kind: req.kind,
    question: normalizedQuestion,
    period: req.context.period,
    entityId: req.context.entityId ?? '',
    dataFingerprint: req.context.dataFingerprint ?? '',
    // Include calculated context slices so any data mutation invalidates cache even if fingerprint is omitted
    metrics: req.context.metrics,
    risks: req.context.risks ?? [],
    scenarios: req.context.scenarios ?? [],
    ingredients: req.context.ingredients ?? [],
    products: req.context.products ?? [],
    history: req.conversationHistory.slice(-4),
    promptVersion: meta.promptVersion,
    providerMode: meta.providerMode,
    model: meta.model,
  };

  return crypto.createHash('sha256').update(JSON.stringify(keyObj)).digest('hex');
}

interface CacheEntry {
  businessId: string;
  subjectKey: string;
  response: AiAnalyzeResponse;
  expiresAt: number;
}

/**
 * Bounded in-memory TTL cache for validated live AI responses.
 * - NEVER stores `rule_fallback` or error responses.
 * - Scoped by businessId so profile deletion/privacy clearing can purge entries cleanly.
 * - Single-instance in-memory cache (does not synchronize across horizontal replicas).
 */
export class AiResponseCache {
  private readonly store = new Map<string, CacheEntry>();
  private readonly maxEntries: number;
  private readonly nowFn: () => number;

  constructor(options?: { maxEntries?: number; nowFn?: () => number }) {
    this.maxEntries = options?.maxEntries ?? 200;
    this.nowFn = options?.nowFn ?? (() => Date.now());
  }

  get(key: string): AiAnalyzeResponse | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= this.nowFn()) {
      this.store.delete(key);
      return null;
    }
    return {
      ...entry.response,
      cacheHit: true,
      upstreamAttempts: 0,
    };
  }

  set(
    key: string,
    businessId: string,
    response: AiAnalyzeResponse,
    ttlMs: number,
    subjectKey = '__anonymous__'
  ): void {
    // Strictly never cache fallback or non-live responses (Section 23B)
    if (response.mode !== 'ai_live') return;
    if (ttlMs <= 0) return;

    if (this.store.size >= this.maxEntries && !this.store.has(key)) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }

    this.store.set(key, {
      businessId,
      subjectKey,
      response: {
        ...response,
        cacheHit: false,
      },
      expiresAt: this.nowFn() + ttlMs,
    });
  }

  clearForBusiness(businessId: string, subjectKey?: string): number {
    let removed = 0;
    for (const [k, v] of this.store.entries()) {
      if (v.businessId === businessId && (!subjectKey || v.subjectKey === subjectKey)) {
        this.store.delete(k);
        removed++;
      }
    }
    return removed;
  }

  clearForSubject(subjectKey: string): number {
    let removed = 0;
    for (const [k, v] of this.store.entries()) {
      if (v.subjectKey === subjectKey) {
        this.store.delete(k);
        removed++;
      }
    }
    return removed;
  }

  clear(): void {
    this.store.clear();
  }

  size(): number {
    return this.store.size;
  }
}

/**
 * Coalesces identical concurrent in-flight AI requests so double-clicks or rapid duplicate
 * calls only trigger a single upstream provider request (Section 23C).
 */
export class AiRequestDeduplicator {
  private readonly inFlight = new Map<string, Promise<AiAnalyzeResponse>>();

  async run(
    key: string,
    executor: () => Promise<AiAnalyzeResponse>
  ): Promise<{ response: AiAnalyzeResponse; coalesced: boolean }> {
    const existing = this.inFlight.get(key);
    if (existing) {
      const response = await existing;
      return { response, coalesced: true };
    }

    const promise = executor().finally(() => {
      this.inFlight.delete(key);
    });
    this.inFlight.set(key, promise);

    const response = await promise;
    return { response, coalesced: false };
  }

  activeCount(): number {
    return this.inFlight.size;
  }
}

export interface QuotaCheckResult {
  allowed: boolean;
  scope?: 'rpm' | 'rpd';
  retryAfterSec?: number;
  reason?: string;
}

export interface QuotaSnapshot {
  rpmUsed: number;
  rpmLimit: number;
  rpdUsed: number;
  rpdLimit: number;
  dayKey: string;
  deploymentNote: string;
}

function getPacificDateKey(nowMs: number): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(nowMs));
  } catch {
    return new Date(nowMs).toISOString().slice(0, 10);
  }
}

/**
 * Configurable single-instance backend quota limiter for upstream AI provider calls (Section 23D).
 * - Counts actual upstream HTTP attempts (including bounded repair retries).
 * - Uses Pacific Time calendar day key aligned with Google AI Studio RPD reset schedule.
 * - LIMITATION: In-memory only — enforces limits per single Node.js backend process,
 *   not globally across multi-instance / clustered deployments.
 */
export class AiQuotaLimiter {
  private readonly maxRpm: number;
  private readonly maxRpd: number;
  private readonly nowFn: () => number;
  private minuteTimestamps: number[] = [];
  private currentDayKey: string;
  private dayCount = 0;

  constructor(options?: { maxRpm?: number; maxRpd?: number; nowFn?: () => number }) {
    this.maxRpm = Math.max(1, options?.maxRpm ?? 10);
    this.maxRpd = Math.max(1, options?.maxRpd ?? 400);
    this.nowFn = options?.nowFn ?? (() => Date.now());
    this.currentDayKey = getPacificDateKey(this.nowFn());
  }

  private rollWindows(nowMs: number): void {
    const cutoff = nowMs - 60_000;
    if (this.minuteTimestamps.length > 0) {
      this.minuteTimestamps = this.minuteTimestamps.filter((ts) => ts > cutoff);
    }
    const todayKey = getPacificDateKey(nowMs);
    if (todayKey !== this.currentDayKey) {
      this.currentDayKey = todayKey;
      this.dayCount = 0;
    }
  }

  check(): QuotaCheckResult {
    const nowMs = this.nowFn();
    this.rollWindows(nowMs);

    if (this.dayCount >= this.maxRpd) {
      return {
        allowed: false,
        scope: 'rpd',
        retryAfterSec: 3600,
        reason:
          'Asisten AI telah mencapai batas penggunaan harian layanan. Anda masih dapat menggunakan analisis otomatis MarginGuard.',
      };
    }

    if (this.minuteTimestamps.length >= this.maxRpm) {
      const oldest = this.minuteTimestamps[0] ?? nowMs;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + 60_000 - nowMs) / 1000));
      return {
        allowed: false,
        scope: 'rpm',
        retryAfterSec,
        reason:
          'Asisten AI sedang sibuk karena batas penggunaan sementara tercapai. Anda masih dapat menggunakan analisis otomatis MarginGuard.',
      };
    }

    return { allowed: true };
  }

  recordUpstreamAttempt(): void {
    const nowMs = this.nowFn();
    this.rollWindows(nowMs);
    this.minuteTimestamps.push(nowMs);
    this.dayCount += 1;
  }

  getSnapshot(): QuotaSnapshot {
    const nowMs = this.nowFn();
    this.rollWindows(nowMs);
    return {
      rpmUsed: this.minuteTimestamps.length,
      rpmLimit: this.maxRpm,
      rpdUsed: this.dayCount,
      rpdLimit: this.maxRpd,
      dayKey: this.currentDayKey,
      deploymentNote:
        'Single-instance in-memory limiter (tidak menyinkronkan batas global lintas beberapa server).',
    };
  }

  reset(): void {
    this.minuteTimestamps = [];
    this.currentDayKey = getPacificDateKey(this.nowFn());
    this.dayCount = 0;
  }
}

export type UserQuotaScope = 'per_device' | 'authenticated_account' | 'demo_session';

export interface QuotaSubject {
  key: string;
  scope: UserQuotaScope;
}

export interface UserDailyQuotaSnapshot {
  used: number;
  limit: number;
  remaining: number;
  resetAtLabel: string;
  timezone: 'Asia/Jakarta';
  dayKey: string;
  scope: UserQuotaScope;
  scopeNote: string;
}

export interface UserQuotaReservation {
  allowed: boolean;
  snapshot: UserDailyQuotaSnapshot;
  commit: () => UserDailyQuotaSnapshot;
  release: () => UserDailyQuotaSnapshot;
}

export function getJakartaDateKey(nowMs: number): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(nowMs));
  } catch {
    // UTC+7 fallback
    return new Date(nowMs + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  }
}

interface ClientDailyBucket {
  dayKey: string;
  used: number;
  pending: number;
}

/**
 * Real application-level Daily AI Quota tracker (default 20 messages/day, resets 00:00 WIB / Asia/Jakarta).
 * - Distinct from upstream Gemini provider RPM/RPD quota.
 * - Uses atomic reservation (`used + pending < limit`) so concurrent requests cannot exceed dailyLimit.
 * - Commits usage ONLY when an AI response succeeds with `mode === 'ai_live'`; failed, rejected, or rule_fallback
 *   responses release the reservation without decrementing the user's quota.
 * - Independent from chat history and response cache: deleting chat history or clearing cache NEVER resets quota.
 * - LIMITATION: Scoped per device/client ID (or IP fallback) in single-instance server memory without server-side
 *   user accounts or external database; restarts of the backend process reset the in-memory counter.
 */
export class AiDailyUserQuotaTracker {
  private readonly dailyLimit: number;
  private readonly maxClients: number;
  private readonly nowFn: () => number;
  private readonly buckets = new Map<string, ClientDailyBucket>();

  constructor(options?: { dailyLimit?: number; maxClients?: number; nowFn?: () => number }) {
    this.dailyLimit = Math.max(1, options?.dailyLimit ?? 20);
    this.maxClients = Math.max(50, options?.maxClients ?? 2000);
    this.nowFn = options?.nowFn ?? (() => Date.now());
  }

  private getOrCreateBucket(clientKey: string): ClientDailyBucket {
    const todayKey = getJakartaDateKey(this.nowFn());
    const existing = this.buckets.get(clientKey);
    if (existing && existing.dayKey === todayKey) {
      return existing;
    }

    if (this.buckets.size >= this.maxClients && !this.buckets.has(clientKey)) {
      const oldest = this.buckets.keys().next().value;
      if (oldest !== undefined) {
        this.buckets.delete(oldest);
      }
    }

    const fresh: ClientDailyBucket = {
      dayKey: todayKey,
      used: 0,
      pending: 0,
    };
    this.buckets.set(clientKey, fresh);
    return fresh;
  }

  getSnapshot(clientKey: string, scope: UserQuotaScope = 'per_device'): UserDailyQuotaSnapshot {
    const bucket = this.getOrCreateBucket(clientKey);
    const remaining = Math.max(0, this.dailyLimit - bucket.used);
    return {
      used: bucket.used,
      limit: this.dailyLimit,
      remaining,
      resetAtLabel: '00.00 WIB',
      timezone: 'Asia/Jakarta',
      dayKey: bucket.dayKey,
      scope,
      scopeNote:
        scope === 'authenticated_account'
          ? 'Kuota harian berlaku untuk akun terverifikasi Anda lintas perangkat.'
          : scope === 'demo_session'
            ? 'Kuota harian khusus Mode Demo (terpisah dari kuota akun Usaha Saya).'
            : 'Kuota aktif pada sesi lokal saat ini (tanpa login). Masuk akun untuk kuota lintas perangkat.',
    };
  }

  reserve(clientKey: string, scope: UserQuotaScope = 'per_device'): UserQuotaReservation {
    const bucket = this.getOrCreateBucket(clientKey);
    const reservedDayKey = bucket.dayKey;

    if (bucket.used + bucket.pending >= this.dailyLimit) {
      const snap = this.getSnapshot(clientKey, scope);
      return {
        allowed: false,
        snapshot: snap,
        commit: () => this.getSnapshot(clientKey, scope),
        release: () => this.getSnapshot(clientKey, scope),
      };
    }

    bucket.pending += 1;
    let settled = false;

    return {
      allowed: true,
      snapshot: this.getSnapshot(clientKey, scope),
      commit: () => {
        if (!settled) {
          settled = true;
          const current = this.getOrCreateBucket(clientKey);
          if (current.dayKey === reservedDayKey) {
            current.pending = Math.max(0, current.pending - 1);
            current.used = Math.min(this.dailyLimit, current.used + 1);
          }
        }
        return this.getSnapshot(clientKey, scope);
      },
      release: () => {
        if (!settled) {
          settled = true;
          const current = this.getOrCreateBucket(clientKey);
          if (current.dayKey === reservedDayKey) {
            current.pending = Math.max(0, current.pending - 1);
          }
        }
        return this.getSnapshot(clientKey, scope);
      },
    };
  }

  reset(): void {
    this.buckets.clear();
  }
}
