import {
  buildRegionKey,
  parseRegionKey,
  UpstreamCatalogResponseSchema,
  UpstreamHistoryResponseSchema,
  UpstreamLatestResponseSchema,
  UpstreamRegionsResponseSchema,
  type MarketDataStatus,
  type NormalizedCommodity,
  type NormalizedMeta,
  type NormalizedObservation,
  type NormalizedRegion,
} from '../schemas/market.js';
import { BoundedCoalescingCache } from '../services/cache.js';

export interface MarketEnvelope<T> {
  data: T;
  meta: NormalizedMeta;
}

export interface MarketAdapterOptions {
  baseUrl: string;
  timeoutMs: number;
  fetchFn?: typeof fetch;
  nowFn?: () => Date;
}

const CATALOG_TTL_MS = 24 * 60 * 60 * 1000; // 24h
const REGIONS_TTL_MS = 24 * 60 * 60 * 1000; // 24h
const LATEST_TTL_MS = 45 * 60 * 1000; // 45m
const HISTORY_TTL_MS = 2 * 60 * 60 * 1000; // 2h
const FRESHNESS_MAX_CALENDAR_DAYS = 3; // Weekend/holiday tolerance heuristic (PRD F04.5)

const SOURCE_LABEL = 'PIHPS Bank Indonesia (via agregator harga-pangan.fly.dev)';
const MARKET_TYPE_LABEL = 'pasar_tradisional';

export class UpstreamFetchError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number | null,
    public readonly retryable: boolean,
    public readonly retryAfterMs?: number
  ) {
    super(message);
    this.name = 'UpstreamFetchError';
  }
}

export function getJakartaDateString(date: Date): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date);
}

export function calendarDaysBetween(olderDateStr: string, newerDateStr: string): number {
  const older = Date.parse(`${olderDateStr}T00:00:00Z`);
  const newer = Date.parse(`${newerDateStr}T00:00:00Z`);
  if (!Number.isFinite(older) || !Number.isFinite(newer)) {
    return Number.NaN;
  }
  return Math.floor((newer - older) / (24 * 60 * 60 * 1000));
}

export function isObservationFresh(observedDate: string, todayJakarta: string): {
  validDate: boolean;
  fresh: boolean;
  reason?: string;
} {
  const diff = calendarDaysBetween(observedDate, todayJakarta);
  if (!Number.isFinite(diff)) {
    return { validDate: false, fresh: false, reason: 'Tanggal observasi tidak valid.' };
  }
  if (diff < 0) {
    return {
      validDate: false,
      fresh: false,
      reason: 'Tanggal observasi berada di masa depan dan ditolak.',
    };
  }
  if (diff > FRESHNESS_MAX_CALENDAR_DAYS) {
    return {
      validDate: true,
      fresh: false,
      reason: `Observasi terakhir (${observedDate}) lebih dari ${FRESHNESS_MAX_CALENDAR_DAYS} hari kalender (heuristik toleransi hari nonkerja).`,
    };
  }
  return { validDate: true, fresh: true };
}

function normalizeName(input: string): string {
  return input.trim().toLowerCase().replace(/\s+/g, ' ');
}

export class FoodPriceAdapter {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;
  private readonly nowFn: () => Date;

  private readonly catalogCache = new BoundedCoalescingCache<MarketEnvelope<NormalizedCommodity[]>>(8);
  private readonly regionsCache = new BoundedCoalescingCache<MarketEnvelope<NormalizedRegion[]>>(32);
  private readonly latestCache = new BoundedCoalescingCache<MarketEnvelope<NormalizedObservation | null>>(200);
  private readonly historyCache = new BoundedCoalescingCache<MarketEnvelope<NormalizedObservation[]>>(200);

  private lastCatalogStatus: MarketDataStatus | 'unchecked' = 'unchecked';
  private lastLatestStatus: MarketDataStatus | 'unchecked' = 'unchecked';
  private lastHistoryStatus: MarketDataStatus | 'unchecked' = 'unchecked';

  constructor(options: MarketAdapterOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.timeoutMs = options.timeoutMs;
    this.fetchFn = options.fetchFn ?? fetch;
    this.nowFn = options.nowFn ?? (() => new Date());
  }

  getEndpointStatuses() {
    return {
      baseUrl: this.baseUrl,
      catalog: this.lastCatalogStatus,
      latest: this.lastLatestStatus,
      history: this.lastHistoryStatus,
    };
  }

  private async fetchJsonWithBoundedRetry(pathAndQuery: string): Promise<unknown> {
    // Fixed upstream host only — prevents SSRF / arbitrary URL proxy
    const url = new URL(pathAndQuery, `${this.baseUrl}/`).toString();
    if (!url.startsWith(`${this.baseUrl}/`)) {
      throw new UpstreamFetchError('URL upstream tidak diizinkan.', 400, false);
    }

    const attemptFetch = async (): Promise<unknown> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        const response = await this.fetchFn(url, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });

        if (response.status === 429) {
          const retryAfterHeader = response.headers.get('retry-after');
          const parsedSec = retryAfterHeader ? Number(retryAfterHeader) : NaN;
          const retryAfterMs =
            Number.isFinite(parsedSec) && parsedSec > 0
              ? Math.min(parsedSec * 1000, 3000)
              : undefined;
          throw new UpstreamFetchError(
            'Batas permintaan API harga pangan tercapai (HTTP 429).',
            429,
            true,
            retryAfterMs
          );
        }

        if (response.status >= 400 && response.status < 500) {
          throw new UpstreamFetchError(
            `Permintaan ke sumber harga ditolak (HTTP ${response.status}).`,
            response.status,
            false
          );
        }

        if (!response.ok) {
          throw new UpstreamFetchError(
            `Sumber harga pangan mengalami gangguan (HTTP ${response.status}).`,
            response.status,
            true
          );
        }

        const text = await response.text();
        try {
          return JSON.parse(text) as unknown;
        } catch {
          throw new UpstreamFetchError('Respons sumber harga bukan JSON yang valid.', 502, false);
        }
      } catch (err) {
        if (err instanceof UpstreamFetchError) {
          throw err;
        }
        if (err instanceof Error && err.name === 'AbortError') {
          throw new UpstreamFetchError('Waktu koneksi ke sumber harga pangan habis (timeout).', 504, true);
        }
        throw new UpstreamFetchError('Gagal terhubung ke sumber harga pangan.', 503, true);
      } finally {
        clearTimeout(timer);
      }
    };

    try {
      return await attemptFetch();
    } catch (firstErr) {
      // Bounded single retry with small jitter only for transient errors (never 400/schema)
      if (firstErr instanceof UpstreamFetchError && firstErr.retryable) {
        const waitMs = firstErr.retryAfterMs ?? 200 + Math.floor(Math.random() * 200);
        await new Promise((resolve) => setTimeout(resolve, waitMs));
        return attemptFetch();
      }
      throw firstErr;
    }
  }

  async getCatalog(forceRefresh = false): Promise<MarketEnvelope<NormalizedCommodity[]>> {
    const cacheKey = 'catalog:all';
    const now = this.nowFn();
    const nowMs = now.getTime();

    if (!forceRefresh) {
      const cached = this.catalogCache.getFresh(cacheKey, nowMs);
      if (cached) {
        this.lastCatalogStatus = 'cached_fresh';
        return {
          data: cached.data,
          meta: { ...cached.meta, status: 'cached_fresh' },
        };
      }
    }

    try {
      const result = await this.catalogCache.coalesce(cacheKey, async () => {
        const raw = await this.fetchJsonWithBoundedRetry('/komoditas');
        const parsed = UpstreamCatalogResponseSchema.safeParse(raw);
        if (!parsed.success || parsed.data.data.length === 0) {
          throw new UpstreamFetchError('Format katalog komoditas tidak valid atau kosong.', 502, false);
        }

        const fetchedAt = this.nowFn().toISOString();
        const commodities: NormalizedCommodity[] = parsed.data.data.map((item) => ({
          provider: 'pihps_aggregator',
          externalId: item.id,
          label: item.nama,
          category: item.kategori ?? 'Lainnya',
          referenceUnit: item.satuan,
          marketType: MARKET_TYPE_LABEL,
          source: parsed.data.sumber,
        }));

        const envelope: MarketEnvelope<NormalizedCommodity[]> = {
          data: commodities,
          meta: {
            source: parsed.data.sumber || SOURCE_LABEL,
            marketType: MARKET_TYPE_LABEL,
            fetchedAt,
            observedAt: parsed.data.tanggal_update,
            status: 'live_fresh',
            disclaimer: parsed.data.disclaimer,
          },
        };
        this.catalogCache.set(cacheKey, envelope, CATALOG_TTL_MS, this.nowFn().getTime());
        return envelope;
      });

      this.lastCatalogStatus = 'live_fresh';
      return result;
    } catch (err) {
      const stale = this.catalogCache.getLastValid(cacheKey);
      const reason = err instanceof Error ? err.message : 'Sumber katalog tidak tersedia.';
      if (stale) {
        this.lastCatalogStatus = 'stale';
        return {
          data: stale.value.data,
          meta: {
            ...stale.value.meta,
            status: 'stale',
            reason: `Menampilkan katalog terakhir yang tersimpan karena pembaruan gagal: ${reason}`,
          },
        };
      }
      this.lastCatalogStatus = 'unavailable';
      return {
        data: [],
        meta: {
          source: SOURCE_LABEL,
          marketType: MARKET_TYPE_LABEL,
          fetchedAt: now.toISOString(),
          observedAt: null,
          status: 'unavailable',
          reason,
        },
      };
    }
  }

  async getRegions(options?: {
    level?: 'province' | 'city';
    province?: string;
    forceRefresh?: boolean;
  }): Promise<MarketEnvelope<NormalizedRegion[]>> {
    const levelParam =
      options?.level === 'province'
        ? 'provinsi'
        : options?.level === 'city'
          ? 'kabupaten_kota'
          : undefined;

    const params = new URLSearchParams();
    if (levelParam) params.set('level', levelParam);
    if (options?.province) params.set('provinsi', options.province);
    const queryStr = params.toString();
    const cacheKey = `regions:${queryStr || 'all'}`;
    const now = this.nowFn();
    const nowMs = now.getTime();

    if (!options?.forceRefresh) {
      const cached = this.regionsCache.getFresh(cacheKey, nowMs);
      if (cached) {
        return {
          data: cached.data,
          meta: { ...cached.meta, status: 'cached_fresh' },
        };
      }
    }

    try {
      const result = await this.regionsCache.coalesce(cacheKey, async () => {
        const raw = await this.fetchJsonWithBoundedRetry(
          queryStr ? `/wilayah?${queryStr}` : '/wilayah'
        );
        const parsed = UpstreamRegionsResponseSchema.safeParse(raw);
        if (!parsed.success) {
          throw new UpstreamFetchError('Format daftar wilayah tidak valid.', 502, false);
        }

        const fetchedAt = this.nowFn().toISOString();
        const regions: NormalizedRegion[] = parsed.data.data
          .filter((r) => {
            if (options?.province && r.level === 'kabupaten_kota') {
              return normalizeName(r.provinsi ?? '') === normalizeName(options.province);
            }
            return true;
          })
          .map((r) => {
            const level: 'province' | 'city' = r.level === 'provinsi' ? 'province' : 'city';
            return {
              key: buildRegionKey(level, r.nama, r.provinsi),
              level,
              name: r.nama,
              parentProvince: r.provinsi,
              provider: 'pihps_aggregator',
            };
          });

        const envelope: MarketEnvelope<NormalizedRegion[]> = {
          data: regions,
          meta: {
            source: parsed.data.sumber || SOURCE_LABEL,
            marketType: MARKET_TYPE_LABEL,
            fetchedAt,
            observedAt: parsed.data.tanggal_update,
            status: 'live_fresh',
            disclaimer: parsed.data.disclaimer,
          },
        };
        this.regionsCache.set(cacheKey, envelope, REGIONS_TTL_MS, this.nowFn().getTime());
        return envelope;
      });
      return result;
    } catch (err) {
      const stale = this.regionsCache.getLastValid(cacheKey);
      const reason = err instanceof Error ? err.message : 'Daftar wilayah tidak tersedia.';
      if (stale) {
        return {
          data: stale.value.data,
          meta: {
            ...stale.value.meta,
            status: 'stale',
            reason: `Menampilkan wilayah cache karena pembaruan gagal: ${reason}`,
          },
        };
      }
      return {
        data: [],
        meta: {
          source: SOURCE_LABEL,
          marketType: MARKET_TYPE_LABEL,
          fetchedAt: now.toISOString(),
          observedAt: null,
          status: 'unavailable',
          reason,
        },
      };
    }
  }

  async getLatest(
    commodityId: string,
    regionKey: string,
    forceRefresh = false
  ): Promise<MarketEnvelope<NormalizedObservation | null>> {
    const parsedRegion = parseRegionKey(regionKey);
    const cacheKey = `latest:${commodityId}:${regionKey}`;
    const now = this.nowFn();
    const nowMs = now.getTime();
    const todayJakarta = getJakartaDateString(now);

    if (!forceRefresh) {
      const cached = this.latestCache.getFresh(cacheKey, nowMs);
      if (cached && cached.data) {
        const freshness = isObservationFresh(cached.data.observedDate, todayJakarta);
        const status: MarketDataStatus = freshness.fresh ? 'cached_fresh' : 'stale';
        this.lastLatestStatus = status;
        return {
          data: {
            ...cached.data,
            provenance: freshness.fresh ? 'cached' : 'stale',
          },
          meta: {
            ...cached.meta,
            status,
            reason: freshness.reason,
          },
        };
      }
    }

    const params = new URLSearchParams();
    params.set('komoditas', commodityId);
    if (parsedRegion.level === 'province') {
      params.set('provinsi', parsedRegion.name);
    } else {
      params.set('kota', parsedRegion.name);
      if (parsedRegion.province) {
        params.set('provinsi', parsedRegion.province);
      }
    }

    try {
      const result = await this.latestCache.coalesce(cacheKey, async () => {
        const raw = await this.fetchJsonWithBoundedRetry(`/harga/terbaru?${params.toString()}`);
        const parsed = UpstreamLatestResponseSchema.safeParse(raw);
        if (!parsed.success) {
          throw new UpstreamFetchError('Format harga terbaru dari sumber tidak valid.', 502, false);
        }

        const fetchedAt = this.nowFn().toISOString();
        const observedDate = parsed.data.tanggal;

        // Exact commodity ID match — NEVER pick array index 0 blindly (PRD F04.4)
        const matchedCommodity = parsed.data.data.find(
          (entry) => entry.komoditas.id === commodityId
        );

        const targetLevel = parsedRegion.level === 'province' ? 'provinsi' : 'kabupaten_kota';
        const matchedPrice = matchedCommodity?.harga.find((h) => {
          if (h.wilayah.level !== targetLevel) return false;
          if (normalizeName(h.wilayah.nama) !== normalizeName(parsedRegion.name)) return false;
          if (
            parsedRegion.level === 'city' &&
            parsedRegion.province &&
            normalizeName(h.wilayah.provinsi ?? '') !== normalizeName(parsedRegion.province)
          ) {
            return false;
          }
          return true;
        });

        if (!matchedCommodity || !matchedPrice || !observedDate) {
          const fallbackSuggestion =
            parsedRegion.level === 'city' && parsedRegion.province
              ? {
                  regionKey: buildRegionKey('province', parsedRegion.province, null),
                  regionName: parsedRegion.province,
                  message: `Data kota "${parsedRegion.name}" tidak tersedia pada sumber PIHPS. Anda dapat memilih referensi tingkat provinsi (${parsedRegion.province}) secara eksplisit.`,
                }
              : undefined;

          this.lastLatestStatus = 'unavailable';
          return {
            data: null,
            meta: {
              source: parsed.data.sumber || SOURCE_LABEL,
              marketType: MARKET_TYPE_LABEL,
              fetchedAt,
              observedAt: observedDate,
              status: 'unavailable' as MarketDataStatus,
              reason:
                fallbackSuggestion?.message ??
                `Observasi untuk ${commodityId} pada wilayah ${parsedRegion.name} tidak ditemukan.`,
              disclaimer: parsed.data.disclaimer,
              fallbackSuggestion,
            },
          };
        }

        const freshness = isObservationFresh(observedDate, getJakartaDateString(this.nowFn()));
        if (!freshness.validDate) {
          throw new UpstreamFetchError(
            freshness.reason ?? 'Tanggal observasi tidak valid.',
            502,
            false
          );
        }

        const status: MarketDataStatus = freshness.fresh ? 'live_fresh' : 'stale';
        const observation: NormalizedObservation = {
          provider: 'pihps_aggregator',
          commodityId: matchedCommodity.komoditas.id,
          commodityLabel: matchedCommodity.komoditas.nama,
          regionKey,
          regionName: matchedPrice.wilayah.nama,
          regionLevel: parsedRegion.level,
          marketType: MARKET_TYPE_LABEL,
          unit: matchedCommodity.komoditas.satuan,
          priceRp: matchedPrice.harga,
          observedDate,
          fetchedAt,
          provenance: freshness.fresh ? 'live' : 'stale',
          valid: true,
        };

        const envelope: MarketEnvelope<NormalizedObservation | null> = {
          data: observation,
          meta: {
            source: parsed.data.sumber || SOURCE_LABEL,
            marketType: MARKET_TYPE_LABEL,
            fetchedAt,
            observedAt: observedDate,
            status,
            reason: freshness.reason,
            disclaimer: parsed.data.disclaimer,
          },
        };
        this.latestCache.set(cacheKey, envelope, LATEST_TTL_MS, this.nowFn().getTime());
        this.lastLatestStatus = status;
        return envelope;
      });
      return result;
    } catch (err) {
      const stale = this.latestCache.getLastValid(cacheKey);
      const reason = err instanceof Error ? err.message : 'Gagal memuat harga terbaru.';
      if (stale && stale.value.data) {
        this.lastLatestStatus = 'stale';
        return {
          data: { ...stale.value.data, provenance: 'stale' },
          meta: {
            ...stale.value.meta,
            status: 'stale',
            reason: `Menampilkan observasi terakhir tersimpan (${stale.value.data.observedDate}) karena pembaruan gagal: ${reason}`,
          },
        };
      }
      this.lastLatestStatus = 'unavailable';
      return {
        data: null,
        meta: {
          source: SOURCE_LABEL,
          marketType: MARKET_TYPE_LABEL,
          fetchedAt: now.toISOString(),
          observedAt: null,
          status: 'unavailable',
          reason,
        },
      };
    }
  }

  async getHistory(
    commodityId: string,
    regionKey: string,
    days: 7 | 30 | 90,
    forceRefresh = false
  ): Promise<MarketEnvelope<NormalizedObservation[]>> {
    const parsedRegion = parseRegionKey(regionKey);
    const cacheKey = `history:${commodityId}:${regionKey}:${days}`;
    const now = this.nowFn();
    const nowMs = now.getTime();
    const todayJakarta = getJakartaDateString(now);

    if (!forceRefresh) {
      const cached = this.historyCache.getFresh(cacheKey, nowMs);
      if (cached && cached.data.length > 0) {
        const latestObs = cached.data[cached.data.length - 1];
        const freshness = latestObs
          ? isObservationFresh(latestObs.observedDate, todayJakarta)
          : { validDate: false, fresh: false, reason: 'Riwayat kosong.' };
        const status: MarketDataStatus = freshness.fresh ? 'cached_fresh' : 'stale';
        this.lastHistoryStatus = status;
        return {
          data: cached.data.map((obs) => ({
            ...obs,
            provenance: freshness.fresh ? 'cached' : 'stale',
          })),
          meta: {
            ...cached.meta,
            status,
            reason: freshness.reason,
          },
        };
      }
    }

    // PIHPS only publishes prices on working days (excluding weekends/holidays) and caps `hari` at 90 calendar days.
    // Expand the upstream lookback window for 7d/30d so we retrieve exact 7 & 30 real published observation days
    // without ever fabricating weekend prices; for 90d we fetch the full 90-calendar-day window available upstream.
    const upstreamLookbackDays = days === 7 ? 14 : days === 30 ? 50 : 90;

    const params = new URLSearchParams();
    params.set('komoditas', commodityId);
    params.set('hari', String(upstreamLookbackDays));
    if (parsedRegion.level === 'province') {
      params.set('provinsi', parsedRegion.name);
    } else {
      params.set('kota', parsedRegion.name);
      if (parsedRegion.province) {
        params.set('provinsi', parsedRegion.province);
      }
    }

    try {
      const result = await this.historyCache.coalesce(cacheKey, async () => {
        const raw = await this.fetchJsonWithBoundedRetry(`/harga/historis?${params.toString()}`);
        const parsed = UpstreamHistoryResponseSchema.safeParse(raw);
        if (!parsed.success) {
          throw new UpstreamFetchError('Format riwayat harga dari sumber tidak valid.', 502, false);
        }

        const fetchedAt = this.nowFn().toISOString();
        const targetLevel = parsedRegion.level === 'province' ? 'provinsi' : 'kabupaten_kota';

        // Exact commodity ID + exact region match (PRD F04.4 — never mix province & city!)
        const matchedSeries = parsed.data.data.find((series) => {
          if (series.komoditas.id !== commodityId) return false;
          if (series.wilayah.level !== targetLevel) return false;
          if (normalizeName(series.wilayah.nama) !== normalizeName(parsedRegion.name)) return false;
          if (
            parsedRegion.level === 'city' &&
            parsedRegion.province &&
            normalizeName(series.wilayah.provinsi ?? '') !== normalizeName(parsedRegion.province)
          ) {
            return false;
          }
          return true;
        });

        if (!matchedSeries || matchedSeries.riwayat.length === 0) {
          const fallbackSuggestion =
            parsedRegion.level === 'city' && parsedRegion.province
              ? {
                  regionKey: buildRegionKey('province', parsedRegion.province, null),
                  regionName: parsedRegion.province,
                  message: `Riwayat harga untuk kota "${parsedRegion.name}" tidak tersedia. Anda dapat memilih tingkat provinsi (${parsedRegion.province}) secara eksplisit.`,
                }
              : undefined;

          this.lastHistoryStatus = 'unavailable';
          return {
            data: [],
            meta: {
              source: parsed.data.sumber || SOURCE_LABEL,
              marketType: MARKET_TYPE_LABEL,
              fetchedAt,
              observedAt: null,
              status: 'unavailable' as MarketDataStatus,
              reason:
                fallbackSuggestion?.message ??
                `Riwayat harga untuk ${commodityId} pada ${parsedRegion.name} tidak tersedia.`,
              disclaimer: parsed.data.disclaimer,
              fallbackSuggestion,
            },
          };
        }

        // Strict duplicate date check & future date filtering (PRD 10.4)
        const currentTodayJakarta = getJakartaDateString(this.nowFn());
        const byDate = new Map<string, number[]>();
        for (const pt of matchedSeries.riwayat) {
          const check = isObservationFresh(pt.tanggal, currentTodayJakarta);
          if (!check.validDate) continue; // drop invalid/future dates
          const list = byDate.get(pt.tanggal) ?? [];
          list.push(pt.harga);
          byDate.set(pt.tanggal, list);
        }

        const quarantinedDates: string[] = [];
        const cleanPoints: Array<{ tanggal: string; harga: number }> = [];
        for (const [dateStr, prices] of byDate.entries()) {
          const uniquePrices = new Set(prices);
          if (uniquePrices.size > 1) {
            // Ambiguous conflicting duplicate dates are quarantined (PRD 10.4)
            quarantinedDates.push(dateStr);
            continue;
          }
          const validPrice = prices[0];
          if (validPrice !== undefined && Number.isFinite(validPrice) && validPrice > 0) {
            cleanPoints.push({ tanggal: dateStr, harga: validPrice });
          }
        }

        cleanPoints.sort((a, b) => a.tanggal.localeCompare(b.tanggal));

        // Trim expanded lookback to the latest `days` real published observation days (never fabricating missing days)
        const windowedPoints =
          cleanPoints.length > days ? cleanPoints.slice(-days) : cleanPoints;

        if (windowedPoints.length === 0) {
          throw new UpstreamFetchError(
            'Seluruh titik riwayat ditolak karena tanggal tidak valid atau duplikat ambigu.',
            502,
            false
          );
        }

        const latestDate = windowedPoints[windowedPoints.length - 1]!.tanggal;
        const latestFreshness = isObservationFresh(latestDate, currentTodayJakarta);
        const status: MarketDataStatus = latestFreshness.fresh ? 'live_fresh' : 'stale';

        const observations: NormalizedObservation[] = windowedPoints.map((pt) => ({
          provider: 'pihps_aggregator',
          commodityId: matchedSeries.komoditas.id,
          commodityLabel: matchedSeries.komoditas.nama,
          regionKey,
          regionName: matchedSeries.wilayah.nama,
          regionLevel: parsedRegion.level,
          marketType: MARKET_TYPE_LABEL,
          unit: matchedSeries.komoditas.satuan,
          priceRp: pt.harga,
          observedDate: pt.tanggal,
          fetchedAt,
          provenance: latestFreshness.fresh ? 'live' : 'stale',
          valid: true,
        }));

        const warningParts: string[] = [];
        if (latestFreshness.reason) warningParts.push(latestFreshness.reason);
        if (quarantinedDates.length > 0) {
          warningParts.push(
            `${quarantinedDates.length} tanggal duplikat ambigu dikarantina (${quarantinedDates.join(', ')}).`
          );
        }

        const envelope: MarketEnvelope<NormalizedObservation[]> = {
          data: observations,
          meta: {
            source: parsed.data.sumber || SOURCE_LABEL,
            marketType: MARKET_TYPE_LABEL,
            fetchedAt,
            observedAt: latestDate,
            status,
            reason: warningParts.length > 0 ? warningParts.join(' ') : undefined,
            disclaimer: parsed.data.disclaimer,
          },
        };
        this.historyCache.set(cacheKey, envelope, HISTORY_TTL_MS, this.nowFn().getTime());
        this.lastHistoryStatus = status;
        return envelope;
      });
      return result;
    } catch (err) {
      const stale = this.historyCache.getLastValid(cacheKey);
      const reason = err instanceof Error ? err.message : 'Gagal memuat riwayat harga.';
      if (stale && stale.value.data.length > 0) {
        this.lastHistoryStatus = 'stale';
        return {
          data: stale.value.data.map((obs) => ({ ...obs, provenance: 'stale' })),
          meta: {
            ...stale.value.meta,
            status: 'stale',
            reason: `Menampilkan riwayat cache terakhir karena pembaruan gagal: ${reason}`,
          },
        };
      }
      this.lastHistoryStatus = 'unavailable';
      return {
        data: [],
        meta: {
          source: SOURCE_LABEL,
          marketType: MARKET_TYPE_LABEL,
          fetchedAt: now.toISOString(),
          observedAt: null,
          status: 'unavailable',
          reason,
        },
      };
    }
  }
}
