import crypto from 'node:crypto';
import type { FoodPriceAdapter } from '../adapters/foodPriceAdapter.js';
import type { NormalizedObservation } from '../schemas/market.js';
import { getJakartaDateKey } from './aiCache.js';
import type {
  MonitoredBusinessSnapshot,
  NotificationCategory,
  NotificationStore,
} from './notificationRepository.js';
import type { PrivacySafePushPayload, WebPushDispatcher } from './pushService.js';

function convertQuantityToBase(
  quantity: number,
  unit: 'kg' | 'g' | 'l' | 'ml' | 'pcs',
  baseUnit: 'kg' | 'l' | 'pcs'
): number | null {
  if (!Number.isFinite(quantity) || quantity <= 0) return null;
  if (unit === baseUnit) return quantity;
  if (unit === 'g' && baseUnit === 'kg') return quantity / 1000;
  if (unit === 'ml' && baseUnit === 'l') return quantity / 1000;
  return null;
}

export interface MarketTrendEvaluation {
  commodityId: string;
  regionKey: string;
  latestPriceRp: number;
  previousPriceRp: number;
  latestDate: string;
  changePct: number;
}

/**
 * Validates and computes market price change from PIHPS observations.
 * Ignores stale (> 14 days old), empty, invalid, or non-positive observations (Section 7).
 */
export function evaluateMarketTrend(
  observations: NormalizedObservation[],
  nowMs: number
): MarketTrendEvaluation | null {
  const valid = observations
    .filter(
      (o) =>
        o.valid &&
        Number.isFinite(o.priceRp) &&
        o.priceRp > 0 &&
        /^\d{4}-\d{2}-\d{2}$/.test(o.observedDate)
    )
    .sort((a, b) => a.observedDate.localeCompare(b.observedDate));

  if (valid.length < 2) return null;

  const latest = valid[valid.length - 1]!;
  const prev = valid[valid.length - 2]!;
  const latestTs = Date.parse(`${latest.observedDate}T00:00:00+07:00`);
  if (!Number.isFinite(latestTs)) return null;

  // Reject stale market observations older than 14 days
  const ageDays = (nowMs - latestTs) / (24 * 60 * 60 * 1000);
  if (ageDays > 14) return null;

  const changePct = ((latest.priceRp - prev.priceRp) / prev.priceRp) * 100;
  if (!Number.isFinite(changePct)) return null;

  return {
    commodityId: latest.commodityId,
    regionKey: latest.regionKey,
    latestPriceRp: latest.priceRp,
    previousPriceRp: prev.priceRp,
    latestDate: latest.observedDate,
    changePct: Math.round(changePct * 10) / 10,
  };
}

export interface BusinessRiskEvaluation {
  spikedIngredients: Array<{
    ingredientId: string;
    ingredientName: string;
    commodityId: string;
    changePct: number;
    latestDate: string;
  }>;
  hppImpactedProducts: Array<{
    productId: string;
    productName: string;
    hppDeltaPct: number;
  }>;
  marginRiskProducts: Array<{
    productId: string;
    productName: string;
    currentMarginPct: number;
    projectedMarginPct: number;
    belowTarget: boolean;
  }>;
}

/**
 * Pure deterministic risk evaluation for a business using existing MarginGuard HPP & margin math.
 * NEVER mutates actual ingredient prices or actual product HPP.
 */
export function evaluateBusinessPriceRisks(
  biz: MonitoredBusinessSnapshot,
  trendsByPair: Map<string, MarketTrendEvaluation>
): BusinessRiskEvaluation {
  const spikedIngredients: BusinessRiskEvaluation['spikedIngredients'] = [];
  const spikedMap = new Map<string, { changePct: number; baseUnit: 'kg' | 'l' | 'pcs'; actualPrice: number }>();

  for (const ing of biz.ingredients) {
    const pairKey = `${biz.referenceRegionKey}|${ing.commodityId}`;
    const trend = trendsByPair.get(pairKey);
    if (!trend) continue;
    if (trend.changePct >= biz.priceAlertThresholdPct) {
      spikedIngredients.push({
        ingredientId: ing.id,
        ingredientName: ing.name,
        commodityId: ing.commodityId,
        changePct: trend.changePct,
        latestDate: trend.latestDate,
      });
      if (ing.latestActualUnitPriceRp && ing.latestActualUnitPriceRp > 0) {
        spikedMap.set(ing.id, {
          changePct: trend.changePct,
          baseUnit: ing.baseUnit,
          actualPrice: ing.latestActualUnitPriceRp,
        });
      }
    }
  }

  const ingById = new Map(biz.ingredients.map((i) => [i.id, i]));
  const hppImpactedProducts: BusinessRiskEvaluation['hppImpactedProducts'] = [];
  const marginRiskProducts: BusinessRiskEvaluation['marginRiskProducts'] = [];

  if (spikedMap.size > 0) {
    for (const prod of biz.products) {
      if (prod.sellingPriceRp <= 0 || prod.recipeItems.length === 0) continue;

      let currentRecipeCost = 0;
      let projectedRecipeCost = 0;
      let touchedBySpike = false;
      let validMapping = true;

      for (const item of prod.recipeItems) {
        const ing = ingById.get(item.ingredientId);
        if (!ing || !ing.latestActualUnitPriceRp || ing.latestActualUnitPriceRp <= 0) {
          continue;
        }
        const qtyInBase = convertQuantityToBase(item.quantity, item.unit, ing.baseUnit);
        if (qtyInBase === null) {
          validMapping = false;
          break;
        }
        const baseCost = qtyInBase * ing.latestActualUnitPriceRp;
        currentRecipeCost += baseCost;

        const spike = spikedMap.get(item.ingredientId);
        if (spike) {
          touchedBySpike = true;
          projectedRecipeCost += baseCost * (1 + spike.changePct / 100);
        } else {
          projectedRecipeCost += baseCost;
        }
      }

      if (!validMapping || !touchedBySpike) continue;

      const yieldDiv = prod.pricingMode === 'batch' ? Math.max(1, prod.batchYield) : 1;
      const currentHpp = currentRecipeCost / yieldDiv + prod.extraProductionCostRp;
      const projectedHpp = projectedRecipeCost / yieldDiv + prod.extraProductionCostRp;
      if (currentHpp <= 0 || projectedHpp <= currentHpp) continue;

      const hppDeltaPct = Math.round(((projectedHpp - currentHpp) / currentHpp) * 1000) / 10;
      if (hppDeltaPct >= 1) {
        hppImpactedProducts.push({
          productId: prod.id,
          productName: prod.name,
          hppDeltaPct,
        });
      }

      const currentMarginPct = ((prod.sellingPriceRp - currentHpp) / prod.sellingPriceRp) * 100;
      const projectedMarginPct = ((prod.sellingPriceRp - projectedHpp) / prod.sellingPriceRp) * 100;
      const targetMargin = prod.targetMarginPct ?? biz.targetMarginPct;
      const belowTarget = targetMargin !== null && projectedMarginPct < targetMargin;
      const significantDrop = currentMarginPct - projectedMarginPct >= 2;

      if (belowTarget || significantDrop) {
        marginRiskProducts.push({
          productId: prod.id,
          productName: prod.name,
          currentMarginPct: Math.round(currentMarginPct * 10) / 10,
          projectedMarginPct: Math.round(projectedMarginPct * 10) / 10,
          belowTarget,
        });
      }
    }
  }

  return {
    spikedIngredients,
    hppImpactedProducts,
    marginRiskProducts,
  };
}

export interface PriceAlertCronSummary {
  ranAt: string;
  businessesEvaluated: number;
  uniqueMarketPairsFetched: number;
  notificationsCreated: number;
  notificationsDeduplicated: number;
  notificationsCooldownSkipped: number;
  pushSent: number;
  pushExpiredCleaned: number;
  pushFailed: number;
  pushSkipped: number;
}

/**
 * Scheduled server-side price alert worker (Section 7).
 * - Fetches PIHPS prices ONCE per unique (regionKey, commodityId) pair (shared cache).
 * - Runs deterministic HPP & margin risk projection without AI.
 * - Consolidates related alerts, enforces dedup + cooldown, and dispatches privacy-safe Web Push.
 */
export async function runScheduledPriceAlertJob(deps: {
  store: NotificationStore;
  foodPriceAdapter: FoodPriceAdapter;
  pushDispatcher: WebPushDispatcher;
  nowFn?: () => number;
}): Promise<PriceAlertCronSummary> {
  const nowMs = (deps.nowFn ?? (() => Date.now()))();
  const nowIso = new Date(nowMs).toISOString();
  const dayKey = getJakartaDateKey(nowMs);

  const summary: PriceAlertCronSummary = {
    ranAt: nowIso,
    businessesEvaluated: 0,
    uniqueMarketPairsFetched: 0,
    notificationsCreated: 0,
    notificationsDeduplicated: 0,
    notificationsCooldownSkipped: 0,
    pushSent: 0,
    pushExpiredCleaned: 0,
    pushFailed: 0,
    pushSkipped: 0,
  };

  const businesses = await deps.store.loadMonitoredBusinesses();
  if (businesses.length === 0) return summary;

  // 1. Collect unique (regionKey, commodityId) pairs across ALL monitored businesses (shared fetch!)
  const uniquePairs = new Map<string, { regionKey: string; commodityId: string }>();
  for (const biz of businesses) {
    for (const ing of biz.ingredients) {
      const pairKey = `${biz.referenceRegionKey}|${ing.commodityId}`;
      if (!uniquePairs.has(pairKey)) {
        uniquePairs.set(pairKey, {
          regionKey: biz.referenceRegionKey,
          commodityId: ing.commodityId,
        });
      }
    }
  }

  // 2. Fetch shared market prices ONCE per pair with bounded concurrency & error isolation
  const trendsByPair = new Map<string, MarketTrendEvaluation>();
  for (const [pairKey, pair] of uniquePairs.entries()) {
    summary.uniqueMarketPairsFetched += 1;
    try {
      const envelope = await deps.foodPriceAdapter.getHistory(pair.commodityId, pair.regionKey, 30, false);
      if (envelope.meta.status === 'unavailable' || envelope.data.length < 2) continue;
      const trend = evaluateMarketTrend(envelope.data, nowMs);
      if (trend) {
        trendsByPair.set(pairKey, trend);
      }
    } catch {
      // Ignore individual commodity fetch failures without breaking remaining businesses
    }
  }

  // 3. Evaluate each business deterministically, consolidate alerts, apply dedup & cooldown, dispatch push
  for (const biz of businesses) {
    summary.businessesEvaluated += 1;
    const risk = evaluateBusinessPriceRisks(biz, trendsByPair);
    if (risk.spikedIngredients.length === 0) continue;

    const candidates: Array<{
      category: NotificationCategory;
      severity: 'critical' | 'warning' | 'info';
      title: string;
      body: string;
      targetUrl: string;
      fingerprintSeed: string;
      metadata: Record<string, unknown>;
    }> = [];

    // Consolidate related risks cleanly: prioritize margin/HPP risk notifications when enabled,
    // plus ingredient price alert if enabled (all privacy-safe — ZERO Rp figures on lock screen!)
    if (biz.preferences.priceAlertEnabled) {
      const count = risk.spikedIngredients.length;
      const maxPct = Math.max(...risk.spikedIngredients.map((s) => s.changePct));
      candidates.push({
        category: 'ingredient_price',
        severity: maxPct >= 15 ? 'critical' : 'warning',
        title: 'MarginGuard — Peringatan Harga Bahan',
        body:
          count === 1
            ? 'Harga acuan salah satu bahan usaha Anda meningkat. Periksa potensi dampaknya terhadap produk Anda.'
            : `Harga acuan ${count} bahan usaha Anda meningkat. Periksa potensi dampaknya di Radar Risiko.`,
        targetUrl: '/app/risiko',
        fingerprintSeed: risk.spikedIngredients
          .map((s) => `${s.commodityId}:${s.latestDate}`)
          .sort()
          .join(','),
        metadata: {
          spikedCount: count,
          regionName: biz.referenceRegionName,
        },
      });
    }

    if (biz.preferences.hppRiskEnabled && risk.hppImpactedProducts.length > 0) {
      const pCount = risk.hppImpactedProducts.length;
      candidates.push({
        category: 'hpp_risk',
        severity: risk.hppImpactedProducts.some((p) => p.hppDeltaPct >= 10) ? 'critical' : 'warning',
        title: 'MarginGuard — Proyeksi Risiko Kenaikan HPP',
        body:
          pCount === 1
            ? 'Perubahan harga acuan bahan berpotensi menaikkan HPP 1 produk Anda. HPP aktual belum berubah.'
            : `Perubahan harga acuan bahan berpotensi menaikkan HPP ${pCount} produk Anda. Periksa di Radar Risiko.`,
        targetUrl: '/app/risiko',
        fingerprintSeed: risk.hppImpactedProducts
          .map((p) => p.productId)
          .sort()
          .join(','),
        metadata: {
          impactedProductCount: pCount,
        },
      });
    }

    if (biz.preferences.marginRiskEnabled && risk.marginRiskProducts.length > 0) {
      const mCount = risk.marginRiskProducts.length;
      const hasBelowTarget = risk.marginRiskProducts.some((p) => p.belowTarget);
      candidates.push({
        category: 'margin_risk',
        severity: hasBelowTarget ? 'critical' : 'warning',
        title: 'MarginGuard — Proyeksi Risiko Penurunan Margin',
        body:
          mCount === 1
            ? 'Proyeksi margin 1 produk berpotensi tertekan akibat kenaikan harga acuan bahan. Uji opsi di Simulasi Bisnis.'
            : `Proyeksi margin ${mCount} produk berpotensi tertekan akibat kenaikan harga bahan. Periksa sebelum menentukan harga.`,
        targetUrl: '/app/risiko',
        fingerprintSeed: risk.marginRiskProducts
          .map((p) => p.productId)
          .sort()
          .join(','),
        metadata: {
          marginRiskProductCount: mCount,
          hasBelowTarget,
        },
      });
    }

    const activeSubs = biz.preferences.pushEnabled
      ? await deps.store.listActiveSubscriptions(biz.userId, biz.businessId)
      : [];

    for (const c of candidates) {
      // Cooldown check prevents repeating alerts every cron run
      const inCooldown = await deps.store.hasActiveCooldown(biz.businessId, c.category, nowIso);
      if (inCooldown) {
        summary.notificationsCooldownSkipped += 1;
        continue;
      }

      const seedHash = crypto.createHash('sha256').update(c.fingerprintSeed).digest('hex').slice(0, 16);
      const dedupKey = `cron:${biz.businessId}:${c.category}:${dayKey}:${seedHash}`;
      const cooldownUntil = new Date(
        nowMs + biz.preferences.cooldownHours * 60 * 60 * 1000
      ).toISOString();

      const { notification, created } = await deps.store.createNotificationIdempotent({
        userId: biz.userId,
        businessId: biz.businessId,
        category: c.category,
        severity: c.severity,
        title: c.title,
        body: c.body,
        targetUrl: c.targetUrl,
        dedupKey,
        cooldownUntil,
        metadata: c.metadata,
      });

      if (!created) {
        summary.notificationsDeduplicated += 1;
        continue;
      }
      summary.notificationsCreated += 1;

      if (!biz.preferences.pushEnabled || activeSubs.length === 0) {
        continue;
      }

      const pushPayload: PrivacySafePushPayload = {
        title: notification.title,
        body: notification.body,
        url: notification.targetUrl,
        tag: `mg-${c.category}-${dayKey}`,
        category: c.category,
      };

      for (const sub of activeSubs) {
        // One device NEVER receives duplicate push for the same notification
        const alreadySent = await deps.store.hasDeliveredToSubscription(notification.id, sub.id);
        if (alreadySent) {
          summary.pushSkipped += 1;
          continue;
        }

        const result = await deps.pushDispatcher.send(
          {
            id: sub.id,
            endpoint: sub.endpoint,
            p256dh: sub.p256dh,
            authSecret: sub.authSecret,
          },
          pushPayload
        );

        await deps.store.recordDeliveryAttempt({
          notificationId: notification.id,
          subscriptionId: sub.id,
          userId: biz.userId,
          status: result.status,
          httpStatus: result.httpStatus,
          errorCode: result.errorCode,
        });

        if (result.status === 'sent') {
          summary.pushSent += 1;
          await deps.store.recordSubscriptionSuccess(sub.id);
        } else if (result.status === 'expired') {
          summary.pushExpiredCleaned += 1;
          await deps.store.markSubscriptionExpired(sub.id, result.errorCode ?? 'EXPIRED');
        } else if (result.status === 'failed') {
          summary.pushFailed += 1;
          await deps.store.recordSubscriptionFailure(sub.id, result.errorCode ?? 'PUSH_FAILED');
        } else {
          summary.pushSkipped += 1;
        }
      }
    }
  }

  return summary;
}
