import type {
  Alert,
  AlertSeverity,
  Business,
  Ingredient,
  IngredientPriceEntry,
  Observation,
  Product,
  ProductImpactSnapshot,
  ProfileMode,
  RecipeItem,
} from './types';
import { exactMul, roundRp, roundToDecimals } from './math';
import { areUnitsCompatible, normalizeExternalUnit } from './units';
import { calendarDaysDiff, getJakartaToday, getLatestPriceEntry } from './pricing';
import { calculateProductHpp } from './hpp';

const FRESHNESS_MAX_CALENDAR_DAYS = 3;
const DEFAULT_ASSUMED_MONTHLY_DAYS = 30;

export interface MarketInsightItem {
  commodityId: string;
  commodityLabel: string;
  regionKey: string;
  regionName: string;
  previousDate: string;
  currentDate: string;
  previousPriceRp: number;
  currentPriceRp: number;
  changePct: number;
  unit: string;
  provenance: Observation['provenance'];
}

export interface RiskEvaluationResult {
  newAlerts: Alert[];
  priceDropInsights: MarketInsightItem[];
  skippedStaleOrInvalidCount: number;
}

/**
 * BR14: Relative price change % = (current - previous) / previous * 100.
 * Both prices must be finite and > 0 across two distinct dates.
 */
export function computeRelativePriceChangePct(previousPriceRp: number, currentPriceRp: number): number | null {
  if (
    !Number.isFinite(previousPriceRp) ||
    !Number.isFinite(currentPriceRp) ||
    previousPriceRp <= 0 ||
    currentPriceRp <= 0
  ) {
    return null;
  }
  return roundToDecimals(((currentPriceRp - previousPriceRp) / previousPriceRp) * 100, 2);
}

function classifyProductSeverity(params: {
  incomplete: boolean;
  trendOnly: boolean;
  projectedMarginPct: number | null;
  projectedGrossProfitPerPortionRp: number | null;
  targetMarginPct: number | null;
}): AlertSeverity {
  if (params.incomplete || params.trendOnly) return 'info';
  if (params.projectedGrossProfitPerPortionRp !== null && params.projectedGrossProfitPerPortionRp <= 0) {
    return 'critical';
  }
  if (
    params.targetMarginPct !== null &&
    params.projectedMarginPct !== null &&
    params.projectedMarginPct < params.targetMarginPct
  ) {
    return 'critical';
  }
  return 'warning';
}

function sortProductImpacts(impacts: ProductImpactSnapshot[]): ProductImpactSnapshot[] {
  return [...impacts].sort((a, b) => {
    const impactA = a.dailyProfitDeltaRp ?? a.deltaProfitPerPortionRp ?? 0;
    const impactB = b.dailyProfitDeltaRp ?? b.deltaProfitPerPortionRp ?? 0;
    // Larger loss (more negative delta) comes first
    if (impactA !== impactB) return impactA - impactB;
    return a.productId.localeCompare(b.productId);
  });
}

function maxSeverity(impacts: ProductImpactSnapshot[]): AlertSeverity {
  if (impacts.some((i) => i.severity === 'critical')) return 'critical';
  if (impacts.some((i) => i.severity === 'warning')) return 'warning';
  return 'info';
}

/**
 * F05 & Section 8.2: Deterministic Profit Risk Radar engine.
 * - Strict mode isolation (BR22): live/local mode NEVER creates alerts from stale or demo_simulation data.
 * - Strict series grouping: (provider, marketType, commodityId, regionKey, unit).
 * - Direct match projects relative % shock onto user's ACTUAL latest unit price (BR15).
 * - Proxy or unit-dimension mismatch emits trend-only warning without fabricated price delta.
 * - Deterministic idempotent deduplication key (F05.8).
 */
export function evaluateMarketRiskAlerts(params: {
  business: Business;
  mode: ProfileMode;
  observations: Observation[];
  ingredients: Ingredient[];
  priceEntries: IngredientPriceEntry[];
  products: Product[];
  recipeItems: RecipeItem[];
  existingAlerts: Alert[];
  todayJakarta?: string;
}): RiskEvaluationResult {
  const {
    business,
    mode,
    observations,
    ingredients,
    priceEntries,
    products,
    recipeItems,
    existingAlerts,
  } = params;
  const todayJakarta = params.todayJakarta ?? getJakartaToday();

  const existingDedupKeys = new Set(
    existingAlerts.filter((a) => a.businessId === business.id).map((a) => a.dedupKey)
  );

  // Group observations strictly by identical series tuple
  const seriesMap = new Map<string, Observation[]>();
  const sevenDayHistoryMap = new Map<string, Observation[]>();
  let skippedStaleOrInvalidCount = 0;

  for (const obs of observations) {
    if (!obs.valid || !Number.isFinite(obs.priceRp) || obs.priceRp <= 0) {
      skippedStaleOrInvalidCount += 1;
      continue;
    }

    // Region alignment: only match the business's selected referenceRegion (if configured)
    if (business.referenceRegion && obs.regionKey !== business.referenceRegion.key) {
      continue;
    }

    const key = `${obs.provider}|${obs.marketType}|${obs.commodityId}|${obs.regionKey}|${obs.unit}`;

    // BR22: Never generate live/local alerts from stale or demo_simulation observations
    if (mode === 'local') {
      if (obs.provenance === 'stale' || obs.provenance === 'demo_simulation') {
        skippedStaleOrInvalidCount += 1;
        continue;
      }
      const ageDays = calendarDaysDiff(obs.observedDate, todayJakarta);
      if (!Number.isFinite(ageDays) || ageDays < 0) {
        skippedStaleOrInvalidCount += 1;
        continue;
      }
      // Valid recent 7-day history (up to 10d back) is retained purely to calculate real 7-day cumulative trend
      if (ageDays <= 10) {
        const histList = sevenDayHistoryMap.get(key) ?? [];
        histList.push(obs);
        sevenDayHistoryMap.set(key, histList);
      }
      if (ageDays > FRESHNESS_MAX_CALENDAR_DAYS) {
        skippedStaleOrInvalidCount += 1;
        continue;
      }
    } else {
      // Demo mode only uses demo_simulation observations (strict separation)
      if (obs.provenance !== 'demo_simulation') {
        continue;
      }
      const histList = sevenDayHistoryMap.get(key) ?? [];
      histList.push(obs);
      sevenDayHistoryMap.set(key, histList);
    }

    const list = seriesMap.get(key) ?? [];
    list.push(obs);
    seriesMap.set(key, list);
  }

  const activeIngredients = ingredients.filter(
    (ing) => ing.businessId === business.id && !ing.archivedAt && ing.confirmedAt && ing.commodityId
  );
  const activeProducts = products.filter(
    (prod) => prod.businessId === business.id && !prod.archivedAt
  );
  const activeProductById = new Map(activeProducts.map((p) => [p.id, p]));

  const newAlerts: Alert[] = [];
  const priceDropInsights: MarketInsightItem[] = [];
  const nowIso = new Date().toISOString();

  for (const [seriesKey, seriesObs] of seriesMap.entries()) {
    // Deduplicate by date and pick latest two distinct valid observation dates
    const byDate = new Map<string, Observation[]>();
    for (const o of seriesObs) {
      const arr = byDate.get(o.observedDate) ?? [];
      arr.push(o);
      byDate.set(o.observedDate, arr);
    }

    const unambiguousDates: Observation[] = [];
    for (const obsList of byDate.values()) {
      const uniquePrices = new Set(obsList.map((x) => x.priceRp));
      if (uniquePrices.size !== 1) continue; // reject conflicting duplicate date
      unambiguousDates.push(obsList[0]!);
    }

    unambiguousDates.sort((a, b) => a.observedDate.localeCompare(b.observedDate));
    if (unambiguousDates.length < 2) continue;

    const previous = unambiguousDates[unambiguousDates.length - 2]!;
    const current = unambiguousDates[unambiguousDates.length - 1]!;
    if (previous.observedDate === current.observedDate) continue;

    const changePct = computeRelativePriceChangePct(previous.priceRp, current.priceRp);
    if (changePct === null) continue;

    // Section 7.2: Compute 7-day cumulative price change ONLY when real valid multi-day history exists
    // in [current-7d .. current] with at least 2 calendar days span (never fabricates history).
    const histByDate = new Map<string, Observation[]>();
    for (const o of sevenDayHistoryMap.get(seriesKey) ?? seriesObs) {
      const arr = histByDate.get(o.observedDate) ?? [];
      arr.push(o);
      histByDate.set(o.observedDate, arr);
    }
    const unambiguousHistory: Observation[] = [];
    for (const obsList of histByDate.values()) {
      const uniquePrices = new Set(obsList.map((x) => x.priceRp));
      if (uniquePrices.size !== 1) continue;
      unambiguousHistory.push(obsList[0]!);
    }
    unambiguousHistory.sort((a, b) => a.observedDate.localeCompare(b.observedDate));

    const sevenDayWindow = unambiguousHistory.filter((o) => {
      const d = calendarDaysDiff(o.observedDate, current.observedDate);
      return Number.isFinite(d) && d >= 0 && d <= 7;
    });
    const sevenDayBaseline =
      sevenDayWindow.length >= 2 &&
      calendarDaysDiff(sevenDayWindow[0]!.observedDate, current.observedDate) >= 2
        ? sevenDayWindow[0]!
        : null;
    const sevenDayChangePct = sevenDayBaseline
      ? computeRelativePriceChangePct(sevenDayBaseline.priceRp, current.priceRp)
      : null;

    // F05.1: Decreases may be displayed as insight, never as risk alarm
    if (changePct <= -business.priceAlertThresholdPct) {
      priceDropInsights.push({
        commodityId: current.commodityId,
        commodityLabel: current.commodityLabel,
        regionKey: current.regionKey,
        regionName: current.regionName,
        previousDate: previous.observedDate,
        currentDate: current.observedDate,
        previousPriceRp: previous.priceRp,
        currentPriceRp: current.priceRp,
        changePct,
        unit: current.unit,
        provenance: current.provenance,
      });
      continue;
    }

    if (changePct < business.priceAlertThresholdPct) {
      continue;
    }

    // Find confirmed active ingredients mapped to this commodity
    const matchedIngredients = activeIngredients.filter(
      (ing) => ing.commodityId === current.commodityId
    );
    if (matchedIngredients.length === 0) continue;

    const normalizedObsUnit = normalizeExternalUnit(current.unit);

    for (const ing of matchedIngredients) {
      // Find active products referencing this ingredient
      const referencingItems = recipeItems.filter(
        (ri) =>
          ri.businessId === business.id &&
          ri.ingredientId === ing.id &&
          activeProductById.has(ri.productId)
      );

      // T18: If no active recipe references this ingredient, do NOT create product-impact alert
      const affectedProductIds = Array.from(new Set(referencingItems.map((ri) => ri.productId)));
      if (affectedProductIds.length === 0) continue;

      const dedupKey = `${business.id}|${mode}|market_reference|${current.provider}:${current.marketType}|${current.commodityId}|${ing.id}|${current.regionKey}|${previous.observedDate}|${current.observedDate}`;
      if (existingDedupKeys.has(dedupKey)) {
        continue;
      }

      const latestActual = getLatestPriceEntry(priceEntries, ing.id, business.id);
      const isDimensionCompatible =
        normalizedObsUnit !== null && areUnitsCompatible(ing.baseUnit, normalizedObsUnit);
      const isDirectEligible = ing.mappingType === 'direct' && isDimensionCompatible;

      const productImpacts: ProductImpactSnapshot[] = [];

      for (const productId of affectedProductIds) {
        const product = activeProductById.get(productId)!;
        const baseCalc = calculateProductHpp(product, recipeItems, ingredients, priceEntries, {
          todayJakarta,
          manualStaleDays: business.manualPriceStaleDays,
        });

        const effectiveTargetMargin =
          product.targetMarginPct ?? business.targetMarginPct ?? null;

        if (baseCalc.status === 'incomplete' || baseCalc.hppPerPortionRp === null || latestActual === null) {
          productImpacts.push({
            productId: product.id,
            productName: product.name,
            recipeVersion: product.recipeVersion,
            incomplete: true,
            incompleteReason:
              baseCalc.incompleteReasons[0] ?? 'Data resep atau harga bahan belum lengkap.',
            sellingPriceRp: product.sellingPriceRp,
            oldHppRp: null,
            projectedHppRp: null,
            deltaHppRp: null,
            oldGrossProfitPerPortionRp: null,
            projectedGrossProfitPerPortionRp: null,
            deltaProfitPerPortionRp: null,
            oldMarginPct: null,
            projectedMarginPct: null,
            deltaMarginPp: null,
            assumedDailyVolume: product.assumedDailyVolume ?? null,
            dailyProfitDeltaRp: null,
            assumedMonthlyDays: DEFAULT_ASSUMED_MONTHLY_DAYS,
            monthlyProfitDeltaRp: null,
            severity: 'info',
            assumptions: ['HPP belum lengkap sehingga dampak finansial belum dapat dihitung.'],
          });
          continue;
        }

        if (!isDirectEligible) {
          const reason =
            ing.mappingType === 'proxy'
              ? `Mapping bahan "${ing.name}" bersifat proxy ke ${current.commodityLabel}; hanya indikasi tren, bukan proyeksi harga pasti.`
              : `Satuan bahan (${ing.baseUnit}) tidak sepadan dengan satuan referensi (${current.unit}); gunakan asumsi manual.`;
          productImpacts.push({
            productId: product.id,
            productName: product.name,
            recipeVersion: product.recipeVersion,
            incomplete: false,
            trendOnly: true,
            trendOnlyReason: reason,
            sellingPriceRp: product.sellingPriceRp,
            oldHppRp: baseCalc.hppPerPortionRp,
            projectedHppRp: null,
            deltaHppRp: null,
            oldGrossProfitPerPortionRp: baseCalc.grossProfitPerPortionRp,
            projectedGrossProfitPerPortionRp: null,
            deltaProfitPerPortionRp: null,
            oldMarginPct: baseCalc.grossMarginPct,
            projectedMarginPct: null,
            deltaMarginPp: null,
            assumedDailyVolume: product.assumedDailyVolume ?? null,
            dailyProfitDeltaRp: null,
            assumedMonthlyDays: DEFAULT_ASSUMED_MONTHLY_DAYS,
            monthlyProfitDeltaRp: null,
            severity: 'info',
            assumptions: [reason],
          });
          continue;
        }

        // BR15: Project relative fraction shock onto user's ACTUAL latest price (avoids double rounding; NEVER overwrites actual price!)
        const exactChangeFraction = (current.priceRp - previous.priceRp) / previous.priceRp;
        const projectedUnitPrice = exactMul(latestActual.unitPricePerBaseRp, 1 + exactChangeFraction);
        const projectedCalc = calculateProductHpp(product, recipeItems, ingredients, priceEntries, {
          unitPriceOverrides: { [ing.id]: projectedUnitPrice },
          todayJakarta,
          manualStaleDays: business.manualPriceStaleDays,
        });

        const oldHpp = baseCalc.hppPerPortionRp;
        const projHpp = projectedCalc.hppPerPortionRp!;
        const deltaHpp = projHpp - oldHpp;

        const oldGp = baseCalc.grossProfitPerPortionRp;
        const projGp = projectedCalc.grossProfitPerPortionRp;
        const deltaGpPortion =
          oldGp !== null && projGp !== null ? projGp - oldGp : null;

        const oldMargin = baseCalc.grossMarginPct;
        const projMargin = projectedCalc.grossMarginPct;
        const deltaMarginPp =
          oldMargin !== null && projMargin !== null
            ? roundToDecimals(projMargin - oldMargin, 2)
            : null;

        const vol =
          product.assumedDailyVolume !== null &&
          product.assumedDailyVolume !== undefined &&
          product.assumedDailyVolume > 0
            ? product.assumedDailyVolume
            : null;

        const dailyProfitDeltaRp =
          vol !== null && deltaGpPortion !== null ? roundRp(deltaGpPortion * vol) : null;
        const monthlyProfitDeltaRp =
          dailyProfitDeltaRp !== null
            ? roundRp(dailyProfitDeltaRp * DEFAULT_ASSUMED_MONTHLY_DAYS)
            : null;

        const assumptions: string[] = [
          `Estimasi dampak jika harga beli "${ing.name}" mengikuti kenaikan referensi +${changePct.toFixed(2).replace('.', ',')}% (dari Rp${Math.round(latestActual.unitPricePerBaseRp).toLocaleString('id-ID')} ke Rp${Math.round(projectedUnitPrice).toLocaleString('id-ID')}/${ing.baseUnit}).`,
          'Harga jual dan biaya bahan lain diasumsikan tetap.',
        ];
        if (vol !== null) {
          assumptions.push(`Asumsi volume ${vol} porsi/hari (estimasi bulanan memakai ${DEFAULT_ASSUMED_MONTHLY_DAYS} hari jual, bukan prediksi).`);
        } else {
          assumptions.push('Volume harian belum diisi; dampak hanya ditampilkan per porsi.');
        }

        const severity = classifyProductSeverity({
          incomplete: false,
          trendOnly: false,
          projectedMarginPct: projMargin,
          projectedGrossProfitPerPortionRp: projGp,
          targetMarginPct: effectiveTargetMargin,
        });

        productImpacts.push({
          productId: product.id,
          productName: product.name,
          recipeVersion: product.recipeVersion,
          incomplete: false,
          sellingPriceRp: product.sellingPriceRp,
          oldHppRp: oldHpp,
          projectedHppRp: projHpp,
          deltaHppRp: deltaHpp,
          oldGrossProfitPerPortionRp: oldGp,
          projectedGrossProfitPerPortionRp: projGp,
          deltaProfitPerPortionRp: deltaGpPortion,
          oldMarginPct: oldMargin,
          projectedMarginPct: projMargin,
          deltaMarginPp,
          assumedDailyVolume: vol,
          dailyProfitDeltaRp,
          assumedMonthlyDays: DEFAULT_ASSUMED_MONTHLY_DAYS,
          monthlyProfitDeltaRp,
          severity,
          assumptions,
        });
      }

      const sortedImpacts = sortProductImpacts(productImpacts);
      const alert: Alert = {
        id: `alert-${business.id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        businessId: business.id,
        mode,
        dedupKey,
        type: 'market_reference',
        severity: maxSeverity(sortedImpacts),
        commodityId: current.commodityId,
        ingredientId: ing.id,
        ingredientName: ing.name,
        mappingType: ing.mappingType,
        sourceSnapshot: {
          source:
            current.provenance === 'demo_simulation'
              ? 'Simulasi Demo (Data Sintetis)'
              : 'PIHPS Bank Indonesia (via agregator)',
          marketType: current.marketType,
          regionKey: current.regionKey,
          regionLabel: current.regionName,
          previousDate: previous.observedDate,
          currentDate: current.observedDate,
          previousPriceRp: previous.priceRp,
          currentPriceRp: current.priceRp,
          changePct,
          sevenDayChangePct,
          provenance: current.provenance,
          unit: current.unit,
        },
        productImpacts: sortedImpacts,
        status: 'unread',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      existingDedupKeys.add(dedupKey);
      newAlerts.push(alert);
    }
  }

  // Section 7.2: Prioritize alerts by largest potential profit loss impact (not just % price change)
  const alertImpactScore = (alert: Alert): number => {
    let worst = 0;
    for (const imp of alert.productImpacts) {
      const candidate = imp.dailyProfitDeltaRp ?? imp.deltaProfitPerPortionRp ?? 0;
      if (candidate < worst) worst = candidate;
    }
    return worst;
  };
  newAlerts.sort((a, b) => {
    const scoreDiff = alertImpactScore(a) - alertImpactScore(b);
    if (scoreDiff !== 0) return scoreDiff;
    return b.sourceSnapshot.changePct - a.sourceSnapshot.changePct;
  });

  return {
    newAlerts,
    priceDropInsights,
    skippedStaleOrInvalidCount,
  };
}

/**
 * F05.6 & T22: Generates an actual_cost_update alert when a confirmed purchase or quote
 * changes an ingredient's latest actual unit price and shifts active product HPP.
 */
export function evaluateActualCostUpdateAlert(params: {
  business: Business;
  ingredient: Ingredient;
  previousPriceRp: number;
  newPriceRp: number;
  previousDate: string;
  currentDate: string;
  eventId: string;
  products: Product[];
  recipeItems: RecipeItem[];
  ingredients: Ingredient[];
  priceEntries: IngredientPriceEntry[];
  existingAlerts: Alert[];
}): Alert | null {
  const {
    business,
    ingredient,
    previousPriceRp,
    newPriceRp,
    previousDate,
    currentDate,
    eventId,
    products,
    recipeItems,
    ingredients,
    priceEntries,
    existingAlerts,
  } = params;

  if (previousPriceRp === newPriceRp) return null;
  const changePct = computeRelativePriceChangePct(previousPriceRp, newPriceRp);
  if (changePct === null) return null;

  const dedupKey = `${business.id}|${business.mode}|actual_cost_update|${ingredient.id}|${eventId}`;
  if (existingAlerts.some((a) => a.businessId === business.id && a.dedupKey === dedupKey)) {
    return null;
  }

  const activeProducts = products.filter(
    (p) => p.businessId === business.id && !p.archivedAt
  );
  const affectedProducts = activeProducts.filter((prod) =>
    recipeItems.some(
      (ri) =>
        ri.businessId === business.id &&
        ri.productId === prod.id &&
        ri.ingredientId === ingredient.id
    )
  );
  if (affectedProducts.length === 0) return null;

  const impacts: ProductImpactSnapshot[] = [];

  for (const product of affectedProducts) {
    const oldCalc = calculateProductHpp(product, recipeItems, ingredients, priceEntries, {
      unitPriceOverrides: { [ingredient.id]: previousPriceRp },
    });
    const newCalc = calculateProductHpp(product, recipeItems, ingredients, priceEntries, {
      unitPriceOverrides: { [ingredient.id]: newPriceRp },
    });

    if (
      oldCalc.status === 'incomplete' ||
      newCalc.status === 'incomplete' ||
      oldCalc.hppPerPortionRp === null ||
      newCalc.hppPerPortionRp === null
    ) {
      continue;
    }

    if (oldCalc.hppPerPortionRp === newCalc.hppPerPortionRp) continue;

    const deltaHpp = newCalc.hppPerPortionRp - oldCalc.hppPerPortionRp;
    const oldGp = oldCalc.grossProfitPerPortionRp;
    const newGp = newCalc.grossProfitPerPortionRp;
    const deltaGp = oldGp !== null && newGp !== null ? newGp - oldGp : null;
    const oldMargin = oldCalc.grossMarginPct;
    const newMargin = newCalc.grossMarginPct;
    const deltaMarginPp =
      oldMargin !== null && newMargin !== null
        ? roundToDecimals(newMargin - oldMargin, 2)
        : null;

    const vol =
      product.assumedDailyVolume !== null &&
      product.assumedDailyVolume !== undefined &&
      product.assumedDailyVolume > 0
        ? product.assumedDailyVolume
        : null;
    const dailyDelta = vol !== null && deltaGp !== null ? roundRp(deltaGp * vol) : null;
    const monthlyDelta =
      dailyDelta !== null ? roundRp(dailyDelta * DEFAULT_ASSUMED_MONTHLY_DAYS) : null;

    const effectiveTarget = product.targetMarginPct ?? business.targetMarginPct ?? null;
    const severity =
      deltaHpp > 0
        ? classifyProductSeverity({
            incomplete: false,
            trendOnly: false,
            projectedMarginPct: newMargin,
            projectedGrossProfitPerPortionRp: newGp,
            targetMarginPct: effectiveTarget,
          })
        : 'info';

    impacts.push({
      productId: product.id,
      productName: product.name,
      recipeVersion: product.recipeVersion,
      incomplete: false,
      sellingPriceRp: product.sellingPriceRp,
      oldHppRp: oldCalc.hppPerPortionRp,
      projectedHppRp: newCalc.hppPerPortionRp,
      deltaHppRp: deltaHpp,
      oldGrossProfitPerPortionRp: oldGp,
      projectedGrossProfitPerPortionRp: newGp,
      deltaProfitPerPortionRp: deltaGp,
      oldMarginPct: oldMargin,
      projectedMarginPct: newMargin,
      deltaMarginPp,
      assumedDailyVolume: vol,
      dailyProfitDeltaRp: dailyDelta,
      assumedMonthlyDays: DEFAULT_ASSUMED_MONTHLY_DAYS,
      monthlyProfitDeltaRp: monthlyDelta,
      severity,
      assumptions: [
        'Berdasarkan harga beli aktual terbaru yang Anda konfirmasi.',
        'Berlaku untuk estimasi produksi berikutnya; snapshot penjualan lampau tetap utuh.',
      ],
    });
  }

  if (impacts.length === 0) return null;

  const sorted = sortProductImpacts(impacts);
  const nowIso = new Date().toISOString();

  return {
    id: `alert-actual-${business.id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    businessId: business.id,
    mode: business.mode,
    dedupKey,
    type: 'actual_cost_update',
    severity: maxSeverity(sorted),
    commodityId: ingredient.commodityId ?? null,
    ingredientId: ingredient.id,
    ingredientName: ingredient.name,
    mappingType: ingredient.mappingType,
    sourceSnapshot: {
      source: 'Harga Beli Aktual Pemasok (Konfirmasi Pengguna)',
      marketType: 'pembelian_aktual',
      regionKey: business.referenceRegion?.key ?? 'local',
      regionLabel: business.locationText ?? business.referenceRegion?.name ?? 'Lokal',
      previousDate,
      currentDate,
      previousPriceRp,
      currentPriceRp: newPriceRp,
      changePct,
      provenance: 'actual_purchase',
      unit: ingredient.baseUnit,
    },
    productImpacts: sorted,
    status: 'unread',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}
