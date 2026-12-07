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
    dataPolicy: z.enum(['demo_only', 'restricted', 'production']).optional(),
  }),
  supabase: z
    .object({
      configured: z.boolean(),
      adminConfigured: z.boolean(),
    })
    .optional(),
  notifications: z
    .object({
      pushConfigured: z.boolean(),
      cronConfigured: z.boolean(),
    })
    .optional(),
});

export type BackendHealthStatus = z.infer<typeof HealthResponseSchema>;

// Configurable API base URL for split frontend (Vercel) + backend (Express) production deployments.
// Empty by default -> same-origin relative `/api/*` (dev Vite proxy & single-origin prod).
const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');

export function apiUrl(path: string): string {
  return `${RAW_API_BASE}${path}`;
}

// Strictly in-memory session access token managed by Supabase AuthProvider (NEVER stored in custom LocalStorage keys)
let activeAccessToken: string | null = null;
let activeAiConsentFlag = false;
let activeDemoSessionToken: string | null = null;
const DEMO_SESSION_STORAGE_KEY = 'marginguard:v2:demo_session_sig';

function getStoredDemoSessionToken(): string | null {
  if (activeDemoSessionToken) return activeDemoSessionToken;
  try {
    const saved = window.sessionStorage.getItem(DEMO_SESSION_STORAGE_KEY);
    if (saved && /^[a-f0-9]{24,48}\.[a-f0-9]{32}$/.test(saved)) {
      activeDemoSessionToken = saved;
      return saved;
    }
  } catch {
    // Ignore restricted sessionStorage
  }
  return null;
}

function captureDemoSessionToken(res: Response): void {
  const token = res.headers?.get?.('x-mg-demo-session')?.trim();
  if (token && /^[a-f0-9]{24,48}\.[a-f0-9]{32}$/.test(token)) {
    activeDemoSessionToken = token;
    try {
      window.sessionStorage.setItem(DEMO_SESSION_STORAGE_KEY, token);
    } catch {
      // Ignore restricted sessionStorage
    }
  }
}

export function setApiAccessToken(token: string | null): void {
  activeAccessToken = token;
  clearCachedPrefix('ai:health');
}

export function setApiAiConsentHeader(granted: boolean): void {
  activeAiConsentFlag = granted;
}

function buildAuthHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  if (activeAccessToken) {
    headers.Authorization = `Bearer ${activeAccessToken}`;
  }
  const demoTok = getStoredDemoSessionToken();
  if (demoTok) {
    headers['X-MG-Demo-Session'] = demoTok;
  }
  return headers;
}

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
  scope: z.enum(['per_device', 'authenticated_account', 'demo_session']),
  scopeNote: z.string(),
});

export type UserDailyQuotaDto = z.infer<typeof UserDailyQuotaDtoSchema>;

const AiHealthResponseSchema = z.object({
  enabled: z.boolean(),
  configured: z.boolean(),
  providerMode: z.enum(['placeholder', 'openai-compatible', 'gemini']).optional(),
  dataPolicy: z.enum(['demo_only', 'restricted', 'production']).optional(),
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
  privacyPolicy: z.enum(['demo_only', 'restricted', 'production']).optional(),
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
    public readonly retryable: boolean,
    public readonly retryAfterSec?: number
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

export function clearApiGetCache(prefix?: string) {
  if (!prefix) {
    getCache.clear();
    inflightGets.clear();
    return;
  }
  for (const key of getCache.keys()) {
    if (key.startsWith(prefix)) getCache.delete(key);
  }
  for (const key of inflightGets.keys()) {
    if (key.startsWith(prefix)) inflightGets.delete(key);
  }
}

function clearCachedPrefix(prefix: string) {
  for (const key of getCache.keys()) {
    if (key.startsWith(prefix)) getCache.delete(key);
  }
}

function createAbortError(): Error {
  try {
    return new DOMException('The operation was aborted.', 'AbortError');
  } catch {
    const err = new Error('The operation was aborted.');
    err.name = 'AbortError';
    return err;
  }
}

function withCallerAbortSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    return Promise.reject(createAbortError());
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(createAbortError());
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (val) => {
        signal.removeEventListener('abort', onAbort);
        resolve(val);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

async function cachedDeduplicatedGet<T>(
  cacheKey: string,
  ttlMs: number,
  bypassCache: boolean,
  fetcher: () => Promise<T>,
  options?: { signal?: AbortSignal; shouldCache?: (val: T) => boolean }
): Promise<T> {
  if (!bypassCache) {
    const hit = getCache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) {
      return hit.value as T;
    }
    const existing = inflightGets.get(cacheKey);
    if (existing) {
      return withCallerAbortSignal(existing as Promise<T>, options?.signal);
    }
  }
  // Never pass a single mount's AbortSignal into the shared fetch() — under React 19 StrictMode,
  // mount #1 cleanup aborts mount #1 while mount #2 shares the same inflight promise.
  const promise = fetcher()
    .then((val) => {
      const cacheable = options?.shouldCache ? options.shouldCache(val) : true;
      if (cacheable) {
        getCache.set(cacheKey, { value: val, expiresAt: Date.now() + ttlMs });
      } else {
        getCache.delete(cacheKey);
      }
      return val;
    })
    .finally(() => {
      if (inflightGets.get(cacheKey) === promise) {
        inflightGets.delete(cacheKey);
      }
    });
  if (!bypassCache) {
    inflightGets.set(cacheKey, promise);
  }
  return withCallerAbortSignal(promise, options?.signal);
}

// All requests use apiUrl('/api/...') (same-origin by default or VITE_API_BASE_URL in split deployments)

export async function fetchBackendHealth(signal?: AbortSignal): Promise<BackendHealthStatus> {
  const res = await fetch(apiUrl('/api/health'), { signal });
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
  options?: { bypassCache?: boolean; mode?: 'demo' | 'local' }
): Promise<AiHealthStatus> {
  const modeSuffix = options?.mode ? `:${options.mode}` : '';
  const url = apiUrl(options?.mode ? `/api/ai/health?mode=${options.mode}` : '/api/ai/health');
  return cachedDeduplicatedGet(
    `ai:health${modeSuffix}`,
    10_000,
    Boolean(options?.bypassCache),
    async () => {
      const res = await fetch(url, {
        headers: buildAuthHeaders({ 'X-MG-Client-Id': getAiClientId() }),
        credentials: 'include',
      });
      captureDemoSessionToken(res);
      const body = await parseJsonSafe(res);
      if (!res.ok) {
        throw new ApiClientError('Gagal mengecek status AI.', res.status, 'AI_HEALTH_ERROR', true);
      }
      const parsed = AiHealthResponseSchema.safeParse(body);
      if (!parsed.success) {
        throw new ApiClientError('Format respons AI health tidak valid.', 502, 'INVALID_SCHEMA', false);
      }
      return parsed.data;
    },
    { signal }
  );
}

export async function fetchMarketCatalog(
  options?: { refresh?: boolean; signal?: AbortSignal }
): Promise<{ data: Commodity[]; meta: ApiMarketMeta }> {
  return cachedDeduplicatedGet(
    'market:catalog',
    60_000,
    Boolean(options?.refresh),
    async () => {
      const url = apiUrl(options?.refresh ? '/api/market/catalog?refresh=true' : '/api/market/catalog');
      const res = await fetch(url);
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
    },
    {
      signal: options?.signal,
      shouldCache: (res) => res.meta.status !== 'unavailable' && res.data.length > 0,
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
  return cachedDeduplicatedGet(
    cacheKey,
    60_000,
    Boolean(options?.refresh),
    async () => {
      const res = await fetch(apiUrl(qs ? `/api/market/regions?${qs}` : '/api/market/regions'));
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
    },
    {
      signal: options?.signal,
      shouldCache: (res) => res.meta.status !== 'unavailable' && res.data.length > 0,
    }
  );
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
  const res = await fetch(apiUrl(`/api/market/latest?${qs.toString()}`), { signal: params.signal });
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
  const res = await fetch(apiUrl(`/api/market/history?${qs.toString()}`), { signal: params.signal });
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

  const res = await fetch(apiUrl('/api/ai/analyze'), {
    method: 'POST',
    headers: buildAuthHeaders({
      'Content-Type': 'application/json',
      'X-MG-Client-Id': getAiClientId(),
      'X-MG-Consent-Ai': activeAiConsentFlag ? 'true' : 'false',
    }),
    credentials: 'include',
    body: JSON.stringify(sanitizedPayload),
    signal,
  });
  captureDemoSessionToken(res);
  const body = await parseJsonSafe(res);

  if (!res.ok) {
    const errObj = body as {
      error?: { code?: string; message?: string; retryable?: boolean; retryAfterSec?: number };
    } | null;
    const headerRetry = Number(res.headers.get('retry-after'));
    const retryAfterSec =
      typeof errObj?.error?.retryAfterSec === 'number' && errObj.error.retryAfterSec > 0
        ? Math.ceil(errObj.error.retryAfterSec)
        : Number.isFinite(headerRetry) && headerRetry > 0
          ? Math.ceil(headerRetry)
          : res.status === 503 || res.status === 429
            ? 30
            : undefined;
    throw new ApiClientError(
      errObj?.error?.message ??
        'Asisten AI sedang tidak tersedia. Anda masih dapat menggunakan analisis otomatis MarginGuard.',
      res.status,
      errObj?.error?.code ?? 'AI_REQUEST_ERROR',
      errObj?.error?.retryable ?? res.status >= 500,
      retryAfterSec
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
    await fetch(apiUrl('/api/ai/cache/clear'), {
      method: 'POST',
      headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
      credentials: 'include',
      body: JSON.stringify(businessId ? { businessId } : {}),
    });
  } catch {
    // Clearing backend cache is best-effort so local privacy deletion always succeeds offline
  }
}

// --- Phase 3.1: Smart Push Notification & Notification Center API Client ---

export interface NotificationPreferenceDto {
  userId: string;
  businessId: string;
  pushEnabled: boolean;
  priceAlertEnabled: boolean;
  hppRiskEnabled: boolean;
  marginRiskEnabled: boolean;
  cooldownHours: number;
  updatedAt: string;
}

export interface NotificationItemDto {
  id: string;
  userId: string;
  businessId: string;
  category: 'ingredient_price' | 'hpp_risk' | 'margin_risk' | 'test' | 'system';
  severity: 'critical' | 'warning' | 'info';
  title: string;
  body: string;
  targetUrl: string;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
  isSimulation?: boolean;
}

export interface NotificationsFeedDto {
  items: NotificationItemDto[];
  unreadCount: number;
  preferences: NotificationPreferenceDto;
  activeDeviceCount: number;
  pushConfigured: boolean;
}

export async function fetchNotificationConfig(): Promise<{
  pushConfigured: boolean;
  vapidPublicKey: string | null;
}> {
  const res = await fetch(apiUrl('/api/notifications/config'));
  const body = (await parseJsonSafe(res)) as {
    pushConfigured?: boolean;
    vapidPublicKey?: string | null;
  } | null;
  if (!res.ok || !body) {
    return { pushConfigured: false, vapidPublicKey: null };
  }
  return {
    pushConfigured: Boolean(body.pushConfigured),
    vapidPublicKey: typeof body.vapidPublicKey === 'string' ? body.vapidPublicKey : null,
  };
}

export async function fetchNotificationsFeed(
  businessId: string,
  signal?: AbortSignal
): Promise<NotificationsFeedDto> {
  const res = await fetch(
    apiUrl(`/api/notifications?businessId=${encodeURIComponent(businessId)}`),
    { headers: buildAuthHeaders(), signal }
  );
  const body = (await parseJsonSafe(res)) as NotificationsFeedDto | { error?: { message?: string } } | null;
  if (!res.ok || !body || !('items' in body)) {
    const msg =
      body && 'error' in body ? body.error?.message : 'Gagal memuat pusat notifikasi.';
    throw new ApiClientError(msg ?? 'Gagal memuat pusat notifikasi.', res.status, 'NOTIF_LOAD_ERROR', true);
  }
  return body;
}

export async function updateNotificationPreferencesApi(input: {
  businessId: string;
  pushEnabled?: boolean;
  priceAlertEnabled?: boolean;
  hppRiskEnabled?: boolean;
  marginRiskEnabled?: boolean;
  cooldownHours?: number;
}): Promise<NotificationPreferenceDto> {
  const res = await fetch(apiUrl('/api/notifications/preferences'), {
    method: 'PUT',
    headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(input),
  });
  const body = (await parseJsonSafe(res)) as
    | { ok?: boolean; preferences?: NotificationPreferenceDto; error?: { message?: string } }
    | null;
  if (!res.ok || !body?.preferences) {
    throw new ApiClientError(
      body?.error?.message ?? 'Gagal menyimpan pengaturan notifikasi.',
      res.status,
      'NOTIF_PREF_ERROR',
      true
    );
  }
  return body.preferences;
}

export async function registerPushSubscriptionApi(input: {
  businessId: string;
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } };
  platform: 'android' | 'ios' | 'desktop' | 'unknown';
}): Promise<void> {
  const res = await fetch(apiUrl('/api/notifications/subscriptions'), {
    method: 'POST',
    headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(input),
  });
  const body = (await parseJsonSafe(res)) as { ok?: boolean; error?: { message?: string } } | null;
  if (!res.ok || !body?.ok) {
    throw new ApiClientError(
      body?.error?.message ?? 'Gagal mendaftarkan perangkat notifikasi.',
      res.status,
      'PUSH_SUB_ERROR',
      true
    );
  }
}

export async function unregisterPushSubscriptionApi(input: {
  endpoint?: string;
  allDevices?: boolean;
}): Promise<void> {
  try {
    await fetch(apiUrl('/api/notifications/subscriptions'), {
      method: 'DELETE',
      headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(input),
    });
  } catch {
    // Best effort on disconnect/logout
  }
}

export async function markNotificationReadApi(notificationId: string): Promise<void> {
  await fetch(apiUrl('/api/notifications/read'), {
    method: 'POST',
    headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ notificationId }),
  });
}

export async function markAllNotificationsReadApi(businessId: string): Promise<void> {
  await fetch(apiUrl('/api/notifications/read-all'), {
    method: 'POST',
    headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ businessId }),
  });
}

export async function sendTestNotificationApi(businessId: string): Promise<{
  ok: boolean;
  message: string;
  notification?: NotificationItemDto;
  delivery?: { pushConfigured: boolean; activeDevices: number; sent: number; expired: number; failed: number };
}> {
  const res = await fetch(apiUrl('/api/notifications/test'), {
    method: 'POST',
    headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ businessId }),
  });
  const body = (await parseJsonSafe(res)) as {
    ok?: boolean;
    message?: string;
    notification?: NotificationItemDto;
    delivery?: { pushConfigured: boolean; activeDevices: number; sent: number; expired: number; failed: number };
    error?: { message?: string };
  } | null;
  if (!res.ok || !body?.ok) {
    throw new ApiClientError(
      body?.error?.message ?? 'Gagal mengirim notifikasi percobaan.',
      res.status,
      'PUSH_TEST_ERROR',
      true
    );
  }
  return {
    ok: true,
    message: body.message ?? 'Notifikasi percobaan diproses.',
    notification: body.notification,
    delivery: body.delivery,
  };
}

export async function unsubscribeBrowserPushOnLogout(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = await reg?.pushManager?.getSubscription();
    if (sub) {
      const endpoint = sub.endpoint;
      await unregisterPushSubscriptionApi({ endpoint });
      await sub.unsubscribe().catch(() => {});
    }
  } catch {
    // Best-effort cleanup so logout never blocks
  }
}
