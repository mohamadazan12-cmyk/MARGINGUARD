import { z } from 'zod';
import type { Commodity, Observation, Region } from '../domain/types';
import type { AiBusinessContextPayload } from '../domain/aiContextBuilder';

// Runtime validation schemas for internal backend HTTP contracts (PRD 12.2 — no blind type casts!)

const MetaSchema = z.object({
  source: z.string(),
  marketType: z.string(),
  fetchedAt: z.string(),
  observedAt: z.string().nullable().optional(),
  status: z.enum(['live_fresh', 'cached_fresh', 'stale', 'unavailable']),
  reason: z.string().optional(),
  disclaimer: z.string().optional(),
  fallbackSuggestion: z
    .object({
      regionKey: z.string(),
      regionName: z.string(),
      message: z.string(),
    })
    .optional(),
});

export type ApiMarketMeta = z.infer<typeof MetaSchema>;

const CommodityDtoSchema = z.object({
  provider: z.literal('pihps_aggregator'),
  externalId: z.string(),
  label: z.string(),
  category: z.string(),
  referenceUnit: z.string(),
  marketType: z.literal('pasar_tradisional'),
  source: z.string(),
});

const RegionDtoSchema = z.object({
  key: z.string(),
  level: z.enum(['province', 'city']),
  name: z.string(),
  parentProvince: z.string().nullable(),
  provider: z.literal('pihps_aggregator'),
});

const ObservationDtoSchema = z.object({
  provider: z.literal('pihps_aggregator'),
  commodityId: z.string(),
  commodityLabel: z.string(),
  regionKey: z.string(),
  regionName: z.string(),
  regionLevel: z.enum(['province', 'city']),
  marketType: z.literal('pasar_tradisional'),
  unit: z.string(),
  priceRp: z.number().finite().positive(),
  observedDate: z.string(),
  fetchedAt: z.string(),
  provenance: z.enum(['live', 'cached', 'stale']),
  valid: z.literal(true),
});

const CatalogEnvelopeSchema = z.object({
  data: z.array(CommodityDtoSchema),
  meta: MetaSchema,
});

const RegionsEnvelopeSchema = z.object({
  data: z.array(RegionDtoSchema),
  meta: MetaSchema,
});

const LatestEnvelopeSchema = z.object({
  data: ObservationDtoSchema.nullable(),
  meta: MetaSchema,
});

const HistoryEnvelopeSchema = z.object({
  data: z.array(ObservationDtoSchema),
  meta: MetaSchema,
});

const HealthResponseSchema = z.object({
  status: z.string(),
  ready: z.boolean(),
  appVersion: z.string(),
  timestamp: z.string(),
  market: z.object({
    provider: z.string(),
    configured: z.boolean(),
    endpoints: z.object({
      catalog: z.string(),
      latest: z.string(),
      history: z.string(),
    }),
  }),
  ai: z.object({
    enabled: z.boolean(),
    configured: z.boolean(),
    providerMode: z.string().optional(),
    status: z.string(),
    model: z.string().nullable(),
    lastVerifiedAt: z.string().nullable(),
    lastLatencyMs: z.number().nullable().optional(),
  }),
});

export type BackendHealthStatus = z.infer<typeof HealthResponseSchema>;

const AI_CLIENT_ID_STORAGE_KEY = 'marginguard:v2:ai_client_id';
let fallbackSessionClientId: string | null = null;

/**
 * Stable per-device client identifier stored separately from chat history and business profiles.
 * Refreshing the page or deleting chat history NEVER resets this ID or the backend daily quota.
 */
export function getAiClientId(): string {
  try {
    const existing = window.localStorage.getItem(AI_CLIENT_ID_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const fresh =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `mg_${crypto.randomUUID().replace(/-/g, '')}`
        : `mg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    window.localStorage.setItem(AI_CLIENT_ID_STORAGE_KEY, fresh);
    return fresh;
  } catch {
    if (!fallbackSessionClientId) {
      fallbackSessionClientId = `mg_sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    }
    return fallbackSessionClientId;
  }
}

export const UserDailyQuotaDtoSchema = z.object({
  used: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  remaining: z.number().int().nonnegative(),
  resetAtLabel: z.string(),
  timezone: z.literal('Asia/Jakarta'),
  dayKey: z.string(),
  scope: z.enum(['per_device', 'authenticated_account']),
  scopeNote: z.string(),
});

export type UserDailyQuotaDto = z.infer<typeof UserDailyQuotaDtoSchema>;

const AiHealthResponseSchema = z.object({
  enabled: z.boolean(),
  configured: z.boolean(),
  providerMode: z.enum(['placeholder', 'openai-compatible', 'gemini']).optional(),
  providerLabel: z.string().optional(),
  model: z.string().nullable(),
  status: z.enum([
    'disabled',
    'missing_config',
    'deferred_placeholder',
    'configured_unverified',
    'available',
    'provider_unavailable',
    'fallback_active',
  ]),
  providerReachable: z.boolean().nullable().optional(),
  lastVerifiedAt: z.string().nullable(),
  lastLatencyMs: z.number().nullable().optional(),
  lastErrorCode: z.string().nullable(),
  message: z.string().optional(),
  quota: z
    .object({
      rpmUsed: z.number(),
      rpmLimit: z.number(),
      rpdUsed: z.number(),
      rpdLimit: z.number(),
      dayKey: z.string(),
      deploymentNote: z.string().optional(),
    })
    .optional(),
  userQuota: UserDailyQuotaDtoSchema.optional(),
  cacheEntries: z.number().optional(),
});

export type AiHealthStatus = z.infer<typeof AiHealthResponseSchema>;

export const AiAnalyzeResponseDtoSchema = z.object({
  mode: z.enum(['ai_live', 'rule_fallback']),
  provider: z.string().optional(),
  model: z.string().optional(),
  fallbackReason: z.string().optional(),
  quotaExhausted: z.boolean().optional(),
  localPrivacyRestricted: z.boolean().optional(),
  retryAfterSec: z.number().int().positive().optional(),
  latencyMs: z.number().int().nonnegative().optional(),
  cacheHit: z.boolean().optional(),
  upstreamAttempts: z.number().int().nonnegative().optional(),
  userQuota: UserDailyQuotaDtoSchema.optional(),
  priority: z.enum(['high', 'medium', 'low']).optional(),
  summary: z.string(),
  findings: z.array(
    z.object({
      title: z.string().optional(),
      severity: z.enum(['critical', 'warning', 'info', 'positive']).optional(),
      metricIds: z.array(z.string()),
      reason: z.string(),
    })
  ),
  actions: z.array(
    z.object({
      type: z.enum(['open_risk', 'open_ingredients', 'open_finances', 'open_scenario', 'ask_for_data']),
      label: z.string(),
      reason: z.string(),
      priority: z.enum(['high', 'medium', 'low']).optional(),
    })
  ),
  assumptions: z.array(z.string()),
  limitations: z.array(z.string()),
  suggestedQuestions: z.array(z.string()).optional().default([]),
  generatedAt: z.string(),
});

export type AiAnalyzeResponseDto = z.infer<typeof AiAnalyzeResponseDtoSchema>;

export interface AiAnalyzeRequestPayload {
  kind: 'risk_explanation' | 'health_analysis' | 'scenario_comparison' | 'general_qa';
  question?: string;
  conversationHistory?: Array<{ role: 'user' | 'assistant'; content: string }>;
  context: Partial<AiBusinessContextPayload> & {
    period: { label: string; startDate?: string; endDate?: string };
    mode: 'demo' | 'local';
    metrics: Array<{
      id: string;
      label: string;
      value: number | string | null;
      unit: string;
      basis?: 'actual' | 'projected' | 'reference' | 'simulation';
    }>;
    assumptions: string[];
    dataWarnings: string[];
  };
}

export class ApiClientError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string,
    public readonly retryable: boolean
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

async function parseJsonSafe(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

function toObservation(dto: z.infer<typeof ObservationDtoSchema>): Observation {
  return {
    id: `obs-${dto.provider}-${dto.commodityId}-${dto.regionKey}-${dto.observedDate}`,
    ...dto,
  };
}

// Short-TTL in-flight + response cache to prevent duplicate GETs across rapid route switches / StrictMode
interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}
const getCache = new Map<string, CacheEntry<unknown>>();
const inflightGets = new Map<string, Promise<unknown>>();

function clearCachedPrefix(prefix: string) {
  for (const key of getCache.keys()) {
    if (key.startsWith(prefix)) getCache.delete(key);
  }
}

async function cachedDeduplicatedGet<T>(
  cacheKey: string,
  ttlMs: number,
  bypassCache: boolean,
  fetcher: () => Promise<T>
): Promise<T> {
  if (!bypassCache) {
    const hit = getCache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) {
      return hit.value as T;
    }
    const existing = inflightGets.get(cacheKey);
    if (existing) {
      return existing as Promise<T>;
    }
  }
  const promise = fetcher()
    .then((val) => {
      getCache.set(cacheKey, { value: val, expiresAt: Date.now() + ttlMs });
      return val;
    })
    .finally(() => {
      inflightGets.delete(cacheKey);
    });
  if (!bypassCache) {
    inflightGets.set(cacheKey, promise);
  }
  return promise;
}

// All requests use relative /api paths (same-origin in prod, Vite proxy in dev — PRD 12.1)

export async function fetchBackendHealth(signal?: AbortSignal): Promise<BackendHealthStatus> {
  const res = await fetch('/api/health', { signal });
  const body = await parseJsonSafe(res);
  if (!res.ok) {
    throw new ApiClientError('Gagal mengecek status server.', res.status, 'HEALTH_ERROR', true);
  }
  const parsed = HealthResponseSchema.safeParse(body);
  if (!parsed.success) {
    throw new ApiClientError('Format respons health tidak valid.', 502, 'INVALID_SCHEMA', false);
  }
  return parsed.data;
}

export async function fetchAiHealth(
  signal?: AbortSignal,
  options?: { bypassCache?: boolean }
): Promise<AiHealthStatus> {
  return cachedDeduplicatedGet('ai:health', 10_000, Boolean(options?.bypassCache), async () => {
    const res = await fetch('/api/ai/health', {
      headers: { 'X-MG-Client-Id': getAiClientId() },
      signal,
    });
    const body = await parseJsonSafe(res);
    if (!res.ok) {
      throw new ApiClientError('Gagal mengecek status AI.', res.status, 'AI_HEALTH_ERROR', true);
    }
    const parsed = AiHealthResponseSchema.safeParse(body);
    if (!parsed.success) {
      throw new ApiClientError('Format respons AI health tidak valid.', 502, 'INVALID_SCHEMA', false);
    }
    return parsed.data;
  });
}

export async function fetchMarketCatalog(
  options?: { refresh?: boolean; signal?: AbortSignal }
): Promise<{ data: Commodity[]; meta: ApiMarketMeta }> {
  return cachedDeduplicatedGet(
    'market:catalog',
    60_000,
    Boolean(options?.refresh),
    async () => {
      const url = options?.refresh ? '/api/market/catalog?refresh=true' : '/api/market/catalog';
      const res = await fetch(url, { signal: options?.signal });
      const body = await parseJsonSafe(res);
      const parsed = CatalogEnvelopeSchema.safeParse(body);
      if (parsed.success) {
        return parsed.data;
      }
      throw new ApiClientError(
        'Katalog komoditas dari server tidak valid atau sedang tidak tersedia.',
        res.status,
        'CATALOG_UNAVAILABLE',
        true
      );
    }
  );
}

export async function fetchMarketRegions(options?: {
  level?: 'province' | 'city';
  province?: string;
  refresh?: boolean;
  signal?: AbortSignal;
}): Promise<{ data: Region[]; meta: ApiMarketMeta }> {
  const params = new URLSearchParams();
  if (options?.level) params.set('level', options.level);
  if (options?.province) params.set('province', options.province);
  if (options?.refresh) params.set('refresh', 'true');
  const qs = params.toString();
  const cacheKey = `market:regions:${options?.level ?? 'all'}:${options?.province ?? ''}`;
  return cachedDeduplicatedGet(cacheKey, 60_000, Boolean(options?.refresh), async () => {
    const res = await fetch(qs ? `/api/market/regions?${qs}` : '/api/market/regions', {
      signal: options?.signal,
    });
    const body = await parseJsonSafe(res);
    const parsed = RegionsEnvelopeSchema.safeParse(body);
    if (parsed.success) {
      return parsed.data;
    }
    throw new ApiClientError(
      'Daftar wilayah referensi tidak tersedia saat ini.',
      res.status,
      'REGIONS_UNAVAILABLE',
      true
    );
  });
}

export async function fetchMarketLatest(params: {
  commodityId: string;
  regionKey: string;
  refresh?: boolean;
  signal?: AbortSignal;
}): Promise<{ data: Observation | null; meta: ApiMarketMeta }> {
  const qs = new URLSearchParams({
    commodityId: params.commodityId,
    regionKey: params.regionKey,
  });
  if (params.refresh) qs.set('refresh', 'true');
  const res = await fetch(`/api/market/latest?${qs.toString()}`, { signal: params.signal });
  const body = await parseJsonSafe(res);
  const parsed = LatestEnvelopeSchema.safeParse(body);
  if (parsed.success) {
    return {
      data: parsed.data.data ? toObservation(parsed.data.data) : null,
      meta: parsed.data.meta,
    };
  }
  throw new ApiClientError(
    'Data harga terbaru tidak dapat divalidasi.',
    res.status,
    'LATEST_UNAVAILABLE',
    true
  );
}

export async function fetchMarketHistory(params: {
  commodityId: string;
  regionKey: string;
  days: 7 | 30 | 90;
  refresh?: boolean;
  signal?: AbortSignal;
}): Promise<{ data: Observation[]; meta: ApiMarketMeta }> {
  const qs = new URLSearchParams({
    commodityId: params.commodityId,
    regionKey: params.regionKey,
    days: String(params.days),
  });
  if (params.refresh) qs.set('refresh', 'true');
  const res = await fetch(`/api/market/history?${qs.toString()}`, { signal: params.signal });
  const body = await parseJsonSafe(res);
  const parsed = HistoryEnvelopeSchema.safeParse(body);
  if (parsed.success) {
    return {
      data: parsed.data.data.map(toObservation),
      meta: parsed.data.meta,
    };
  }
  throw new ApiClientError(
    'Riwayat harga tidak dapat divalidasi.',
    res.status,
    'HISTORY_UNAVAILABLE',
    true
  );
}

function redactAccidentalSecrets(text: string): string {
  return text
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, '[kunci-disembunyikan]')
    .replace(/\bsk-[0-9A-Za-z_-]{16,}\b/g, '[kunci-disembunyikan]')
    .replace(/\bBearer\s+[0-9A-Za-z._-]{16,}\b/gi, '[token-disembunyikan]');
}

export async function requestAiAnalysis(
  payload: AiAnalyzeRequestPayload,
  signal?: AbortSignal
): Promise<AiAnalyzeResponseDto> {
  const sanitizedPayload: AiAnalyzeRequestPayload = {
    ...payload,
    question: payload.question ? redactAccidentalSecrets(payload.question) : payload.question,
    conversationHistory: payload.conversationHistory?.map((turn) => ({
      ...turn,
      content: redactAccidentalSecrets(turn.content),
    })),
  };

  const res = await fetch('/api/ai/analyze', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-MG-Client-Id': getAiClientId(),
    },
    body: JSON.stringify(sanitizedPayload),
    signal,
  });
  const body = await parseJsonSafe(res);

  if (!res.ok) {
    const errObj = body as { error?: { code?: string; message?: string; retryable?: boolean } } | null;
    throw new ApiClientError(
      errObj?.error?.message ??
        'Asisten AI sedang tidak tersedia. Anda masih dapat menggunakan analisis otomatis MarginGuard.',
      res.status,
      errObj?.error?.code ?? 'AI_REQUEST_ERROR',
      errObj?.error?.retryable ?? res.status >= 500
    );
  }

  const parsed = AiAnalyzeResponseDtoSchema.safeParse(body);
  if (!parsed.success) {
    throw new ApiClientError(
      'Respons analisis AI tidak sesuai kontrak skema.',
      502,
      'INVALID_AI_SCHEMA',
      false
    );
  }
  // Invalidate cached /api/ai/health so UI immediately reflects newly verified latency & status
  clearCachedPrefix('ai:health');
  return parsed.data;
}

export async function clearAiBackendCache(businessId?: string): Promise<void> {
  try {
    await fetch('/api/ai/cache/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(businessId ? { businessId } : {}),
    });
  } catch {
    // Clearing backend cache is best-effort so local privacy deletion always succeeds offline
  }
}
