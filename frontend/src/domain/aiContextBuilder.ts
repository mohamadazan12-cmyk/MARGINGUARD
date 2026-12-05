import type {
  Alert,
  Business,
  Ingredient,
  IngredientPriceEntry,
  Observation,
  Scenario,
  ScenarioBaselineSnapshot,
  ScenarioResultSnapshot,
} from './types';
import type { FinancialSummary } from './finance';
import type { ProductHppCalculation } from './hpp';
import { getLatestPriceEntry } from './pricing';
import type { AiAnalyzeResponseDto } from '../services/apiClient';

export interface AiMetricContextItem {
  id: string;
  label: string;
  value: number | string | null;
  unit: string;
  basis?: 'actual' | 'projected' | 'reference' | 'simulation';
}

export interface AiBusinessContextPayload {
  businessId?: string;
  businessName?: string;
  dataFingerprint?: string;
  entityId?: string;
  period: {
    label: string;
    startDate?: string;
    endDate?: string;
  };
  mode: 'demo' | 'local';
  businessType?: string;
  regionLabel?: string | null;
  dataAvailability: {
    hasSales: boolean;
    hasProducts: boolean;
    hasMarketData: boolean;
    hasActiveRisks: boolean;
    hasScenarios: boolean;
  };
  metrics: AiMetricContextItem[];
  products: Array<{
    id: string;
    name: string;
    sellingPriceRp: number;
    hppRp: number | null;
    marginPct: number | null;
    assumedDailyVolume: number | null;
    coveragePct: number | null;
    status: 'complete' | 'incomplete';
  }>;
  ingredients: Array<{
    id: string;
    name: string;
    actualUnitPriceRp: number | null;
    baseUnit: string;
    mappingType: 'direct' | 'proxy' | 'manual';
    commodityLabel: string | null;
    marketReferencePriceRp: number | null;
    marketObservedDate: string | null;
    marketStatus: 'live' | 'cached' | 'stale' | 'demo_simulation' | 'unavailable';
  }>;
  risks: Array<{
    ingredientName: string;
    alertType: 'market_reference' | 'actual_cost_update';
    changePct: number;
    productName: string;
    oldHppRp: number | null;
    projectedOrNewHppRp: number | null;
    deltaMarginPp: number | null;
    dailyProfitDeltaRp: number | null;
    trendOnly?: boolean;
  }>;
  scenarios: Array<{
    label: string;
    sellingPriceRp: number;
    baselineSellingPriceRp?: number;
    sellingPriceDeltaRp?: number;
    hppRp: number;
    baselineHppRp?: number;
    hppDeltaRp?: number;
    dailyVolume: number;
    operatingProfitRp: number;
    baselineOperatingProfitRp?: number;
    deltaVsBaselineRp: number;
    dailyOperatingExpenseRp?: number;
    grossMarginPct: number | null;
    minVolumeToMatchBaseline: number | null;
    breakEvenVolume?: number | null;
  }>;
  assumptions: string[];
  dataWarnings: string[];
}

export interface BuildContextParams {
  kind: 'risk_explanation' | 'health_analysis' | 'scenario_comparison' | 'general_qa';
  question?: string;
  business: Business;
  dataFingerprint?: string;
  entityId?: string;
  period: { label: string; startDate?: string; endDate?: string };
  summary?: FinancialSummary;
  productCalcs: ProductHppCalculation[];
  ingredients: Ingredient[];
  priceEntries: IngredientPriceEntry[];
  alerts: Alert[];
  observations: Observation[];
  focusedAlert?: Alert | null;
  scenarioContext?: {
    baseline: ScenarioBaselineSnapshot;
    results: ScenarioResultSnapshot[];
  } | null;
  savedScenarios?: Scenario[];
}

/**
 * Pure deterministic Business Context Builder (Sections 17 & 19).
 * - Strictly isolates active businessId (zero cross-profile leakage).
 * - Minimizes payload (no PII, no supplier names, no raw transactions, no localStorage dump).
 * - Provides explicit structured scenario deltas (sellingPriceDeltaRp, hppDeltaRp, deltaVsBaselineRp)
 *   so backend factual validation accurately verifies Rp1.000 / Rp27.500 claims.
 */
export function buildBusinessAiContext(params: BuildContextParams): AiBusinessContextPayload {
  const {
    kind,
    question,
    business,
    dataFingerprint,
    entityId,
    period,
    summary,
    productCalcs,
    ingredients,
    priceEntries,
    alerts,
    observations,
    focusedAlert,
    scenarioContext,
    savedScenarios = [],
  } = params;
  const qLower = (question ?? '').toLowerCase();

  const activeIngredients = ingredients
    .filter((i) => i.businessId === business.id && !i.archivedAt)
    .slice(0, 15);
  const activeAlerts = alerts.filter(
    (a) => a.businessId === business.id && a.status !== 'resolved'
  );
  const scopedSavedScenarios = savedScenarios.filter((s) => s.businessId === business.id);

  // Map latest valid observation per commodityId for active business region
  const latestObsByCommodity = new Map<string, Observation>();
  const sortedObs = [...observations]
    .filter(
      (o) =>
        o.valid &&
        (!business.referenceRegion || o.regionKey === business.referenceRegion.key)
    )
    .sort((a, b) => a.observedDate.localeCompare(b.observedDate));
  for (const obs of sortedObs) {
    latestObsByCommodity.set(obs.commodityId, obs);
  }

  const allIngredientSummaries = activeIngredients.map((ing) => {
    const latestPrice = getLatestPriceEntry(priceEntries, ing.id, business.id);
    const marketObs = ing.commodityId ? latestObsByCommodity.get(ing.commodityId) : undefined;
    return {
      id: ing.id,
      name: ing.name,
      actualUnitPriceRp: latestPrice ? Math.round(latestPrice.unitPricePerBaseRp) : null,
      baseUnit: ing.baseUnit,
      mappingType: ing.mappingType,
      commodityLabel: ing.commodityLabel ?? null,
      marketReferencePriceRp: marketObs ? marketObs.priceRp : null,
      marketObservedDate: marketObs ? marketObs.observedDate : null,
      marketStatus: (marketObs ? marketObs.provenance : 'unavailable') as
        | 'live'
        | 'cached'
        | 'stale'
        | 'demo_simulation'
        | 'unavailable',
    };
  });

  const targetAlerts = focusedAlert ? [focusedAlert] : activeAlerts.slice(0, 5);
  const alertedIngredientIds = new Set(targetAlerts.map((a) => a.ingredientId));
  const alertedProductIds = new Set(
    targetAlerts.flatMap((a) => a.productImpacts.map((imp) => imp.productId))
  );

  // Prune irrelevant arrays by analysis kind & question to trim AI prompt tokens without losing grounding
  const mentionsIngredient =
    /bahan|harga|ayam|minyak|cabai|telur|gula|teh|sawi|bawang|beras|kopi|susu|stok|pemasok|pasar|komoditas|hpp/.test(
      qLower
    );
  const mentionsScenario = /skenario|simulasi|naikkan harga|turunkan harga|strategi/.test(qLower);

  // Check if user asks specifically about named ingredient(s) in general_qa
  const directlyAskedIngredients =
    kind === 'general_qa' && qLower
      ? allIngredientSummaries.filter((i) =>
          qLower.includes(i.name.toLowerCase()) ||
          i.name
            .toLowerCase()
            .split(/\s+/)
            .some((w) => w.length >= 4 && qLower.includes(w))
        )
      : [];

  const ingredientSummaries = (() => {
    if (kind === 'scenario_comparison' && !mentionsIngredient) return [];
    if (kind === 'risk_explanation' && alertedIngredientIds.size > 0) {
      return allIngredientSummaries.filter((i) => alertedIngredientIds.has(i.id));
    }
    if (kind === 'health_analysis' && targetAlerts.length === 0 && !mentionsIngredient) {
      return [];
    }
    if (kind === 'general_qa' && directlyAskedIngredients.length > 0 && !/semua|daftar/.test(qLower)) {
      return directlyAskedIngredients;
    }
    return allIngredientSummaries;
  })();

  const allProductSummaries = productCalcs.slice(0, 10).map((c) => ({
    id: c.productId,
    name: c.productName,
    sellingPriceRp: c.sellingPriceRp,
    hppRp: c.hppPerPortionRp,
    marginPct: c.grossMarginPct,
    assumedDailyVolume: null as number | null,
    coveragePct: c.coverage.coveragePct,
    status: c.status,
  }));

  const productSummaries = (() => {
    if (kind === 'risk_explanation' && alertedProductIds.size > 0) {
      const matched = allProductSummaries.filter((p) => alertedProductIds.has(p.id));
      return matched.length > 0 ? matched : allProductSummaries.slice(0, 3);
    }
    if (kind === 'scenario_comparison' && scenarioContext) {
      const matched = allProductSummaries.filter((p) => p.id === scenarioContext.baseline.productId);
      return matched.length > 0 ? matched : allProductSummaries.slice(0, 3);
    }
    return allProductSummaries;
  })();

  const riskSummaries =
    kind === 'scenario_comparison' && !focusedAlert
      ? []
      : targetAlerts
          .slice(0, 5)
          .flatMap((alert) =>
            alert.productImpacts.slice(0, 2).map((imp) => ({
              ingredientName: alert.ingredientName,
              alertType: alert.type,
              changePct: alert.sourceSnapshot.changePct,
              productName: imp.productName,
              oldHppRp: imp.oldHppRp,
              projectedOrNewHppRp: imp.projectedHppRp,
              deltaMarginPp: imp.deltaMarginPp,
              dailyProfitDeltaRp: imp.dailyProfitDeltaRp,
              trendOnly: imp.trendOnly,
            }))
          )
          .slice(0, 5);

  const includeSavedScenarios =
    kind === 'scenario_comparison' || kind === 'general_qa' || mentionsScenario;

  const mapScenarioWithBaseline = (
    baseline: ScenarioBaselineSnapshot,
    results: ScenarioResultSnapshot[]
  ) =>
    results.slice(0, 4).map((r) => ({
      label: r.label,
      sellingPriceRp: r.sellingPriceRp,
      baselineSellingPriceRp: baseline.sellingPriceRp,
      sellingPriceDeltaRp: Math.round(r.sellingPriceRp - baseline.sellingPriceRp),
      hppRp: r.hppPerPortionRp,
      baselineHppRp: baseline.hppPerPortionRp,
      hppDeltaRp: Math.round(r.hppPerPortionRp - baseline.hppPerPortionRp),
      dailyVolume: r.dailyVolume,
      operatingProfitRp: r.operatingProfitRp,
      baselineOperatingProfitRp: baseline.operatingProfitRp,
      deltaVsBaselineRp: r.operatingProfitDeltaRp,
      dailyOperatingExpenseRp: baseline.dailyOperatingExpenseRp,
      grossMarginPct: r.grossMarginPct,
      minVolumeToMatchBaseline: r.minVolumeToMatchBaseline,
      breakEvenVolume: r.breakEvenVolume,
    }));

  const scenarioSummaries = scenarioContext
    ? mapScenarioWithBaseline(scenarioContext.baseline, scenarioContext.results)
    : includeSavedScenarios && scopedSavedScenarios[0]
      ? mapScenarioWithBaseline(
          scopedSavedScenarios[0].baselineSnapshot,
          scopedSavedScenarios[0].results
        )
      : [];

  const metrics: AiMetricContextItem[] = [];
  const pushMetric = (item: AiMetricContextItem) => {
    if (metrics.length < 25 && !metrics.some((m) => m.id === item.id)) {
      metrics.push(item);
    }
  };

  // Prioritize metrics by analysis kind while preserving grounding completeness
  if (kind === 'risk_explanation' || targetAlerts.length > 0) {
    const primaryAlert = targetAlerts[0];
    if (primaryAlert) {
      const topImp = primaryAlert.productImpacts[0];
      const isMarket = primaryAlert.type === 'market_reference';
      pushMetric({
        id: 'price_change_pct',
        label: `Perubahan harga ${primaryAlert.ingredientName}`,
        value: primaryAlert.sourceSnapshot.changePct,
        unit: '%',
        basis: isMarket ? 'reference' : 'actual',
      });
      pushMetric({
        id: 'source_price_old',
        label: `Harga ${isMarket ? 'referensi' : 'beli'} lama (${primaryAlert.ingredientName})`,
        value: primaryAlert.sourceSnapshot.previousPriceRp,
        unit: `IDR/${primaryAlert.sourceSnapshot.unit}`,
        basis: isMarket ? 'reference' : 'actual',
      });
      pushMetric({
        id: 'source_price_new',
        label: `Harga ${isMarket ? 'referensi' : 'beli'} terbaru (${primaryAlert.ingredientName})`,
        value: primaryAlert.sourceSnapshot.currentPriceRp,
        unit: `IDR/${primaryAlert.sourceSnapshot.unit}`,
        basis: isMarket ? 'reference' : 'actual',
      });
      if (topImp && !topImp.incomplete && !topImp.trendOnly) {
        pushMetric({
          id: 'hpp_old',
          label: `HPP lama (${topImp.productName})`,
          value: topImp.oldHppRp,
          unit: 'IDR/portion',
          basis: 'actual',
        });
        pushMetric({
          id: isMarket ? 'hpp_projected' : 'hpp_actual',
          label: isMarket
            ? `Proyeksi HPP (${topImp.productName})`
            : `HPP aktual baru (${topImp.productName})`,
          value: topImp.projectedHppRp,
          unit: 'IDR/portion',
          basis: isMarket ? 'projected' : 'actual',
        });
        pushMetric({
          id: 'delta_profit_portion',
          label: 'Dampak laba kotor per porsi',
          value: topImp.deltaProfitPerPortionRp,
          unit: 'IDR/portion',
          basis: isMarket ? 'projected' : 'actual',
        });
        pushMetric({
          id: 'margin_old_pct',
          label: `Margin kotor lama (${topImp.productName})`,
          value: topImp.oldMarginPct,
          unit: '%',
          basis: 'actual',
        });
        pushMetric({
          id: 'margin_new_pct',
          label: isMarket
            ? `Proyeksi margin (${topImp.productName})`
            : `Margin aktual baru (${topImp.productName})`,
          value: topImp.projectedMarginPct,
          unit: '%',
          basis: isMarket ? 'projected' : 'actual',
        });
        pushMetric({
          id: 'delta_margin_pp',
          label: 'Perubahan margin kotor',
          value: topImp.deltaMarginPp,
          unit: 'pp',
          basis: isMarket ? 'projected' : 'actual',
        });
        if (topImp.dailyProfitDeltaRp !== null) {
          pushMetric({
            id: 'delta_profit_day',
            label: 'Estimasi dampak laba harian',
            value: topImp.dailyProfitDeltaRp,
            unit: 'IDR/day',
            basis: isMarket ? 'projected' : 'actual',
          });
        }
      }
    }
  }

  if (scenarioContext && scenarioContext.results.length > 0) {
    const base = scenarioContext.baseline;
    const best = [...scenarioContext.results].sort((a, b) => a.rank - b.rank)[0]!;
    pushMetric({
      id: 'baseline_selling_price',
      label: 'Harga jual kondisi awal',
      value: base.sellingPriceRp,
      unit: 'IDR/portion',
      basis: 'simulation',
    });
    pushMetric({
      id: 'baseline_hpp',
      label: 'HPP kondisi awal',
      value: base.hppPerPortionRp,
      unit: 'IDR/portion',
      basis: 'actual',
    });
    pushMetric({
      id: 'baseline_operating_expense',
      label: 'Biaya operasional harian kondisi awal',
      value: base.dailyOperatingExpenseRp,
      unit: 'IDR/day',
      basis: 'simulation',
    });
    pushMetric({
      id: 'baseline_operating_profit',
      label: 'Laba operasional kondisi awal',
      value: base.operatingProfitRp,
      unit: 'IDR/day',
      basis: 'simulation',
    });
    pushMetric({
      id: 'best_scenario_selling_price_delta',
      label: `Selisih harga jual (${best.label})`,
      value: Math.round(best.sellingPriceRp - base.sellingPriceRp),
      unit: 'IDR/portion',
      basis: 'simulation',
    });
    pushMetric({
      id: 'best_scenario_operating_profit',
      label: `Laba operasional (${best.label})`,
      value: best.operatingProfitRp,
      unit: 'IDR/day',
      basis: 'simulation',
    });
    pushMetric({
      id: 'best_scenario_delta_profit',
      label: `Selisih laba vs kondisi awal (${best.label})`,
      value: best.operatingProfitDeltaRp,
      unit: 'IDR/day',
      basis: 'simulation',
    });
    pushMetric({
      id: 'best_scenario_margin_pct',
      label: `Perkiraan margin (${best.label})`,
      value: best.grossMarginPct,
      unit: '%',
      basis: 'simulation',
    });
    pushMetric({
      id: 'min_volume_match_baseline',
      label: `Minimal penjualan agar laba tetap sama (${best.label})`,
      value: best.minVolumeToMatchBaseline,
      unit: 'porsi',
      basis: 'simulation',
    });
  }

  if (summary && (summary.hasData || kind === 'health_analysis' || kind === 'general_qa')) {
    pushMetric({
      id: 'revenue',
      label: 'Omzet periode',
      value: summary.hasData ? summary.revenueRp : null,
      unit: 'IDR',
      basis: 'actual',
    });
    pushMetric({
      id: 'estimated_cogs',
      label: 'Estimasi HPP penjualan',
      value: summary.hasData ? summary.estimatedCogsRp : null,
      unit: 'IDR',
      basis: 'actual',
    });
    pushMetric({
      id: 'gross_profit',
      label: 'Laba kotor',
      value: summary.hasData ? summary.grossProfitRp : null,
      unit: 'IDR',
      basis: 'actual',
    });
    pushMetric({
      id: 'weighted_gross_margin_pct',
      label: 'Margin kotor tertimbang',
      value: summary.weightedGrossMarginPct,
      unit: '%',
      basis: 'actual',
    });
    pushMetric({
      id: 'operating_expenses',
      label: 'Biaya operasional tambahan',
      value: summary.hasData ? summary.operatingExpensesRp : null,
      unit: 'IDR',
      basis: 'actual',
    });
    pushMetric({
      id: 'operating_profit',
      label: 'Estimasi laba operasional',
      value: summary.hasData ? summary.estimatedOperatingProfitRp : null,
      unit: 'IDR',
      basis: 'actual',
    });
    pushMetric({
      id: 'purchases_cash_out',
      label: 'Pembelian persediaan dibayar tunai',
      value: summary.hasData ? summary.purchasesCashOutRp : null,
      unit: 'IDR',
      basis: 'actual',
    });
    pushMetric({
      id: 'net_cashflow',
      label: 'Arus kas bersih periode',
      value: summary.hasData ? summary.netCashflowRp : null,
      unit: 'IDR',
      basis: 'actual',
    });
  }

  if (business.targetMarginPct != null) {
    pushMetric({
      id: 'target_margin_pct',
      label: 'Target margin profil',
      value: business.targetMarginPct,
      unit: '%',
      basis: 'actual',
    });
  }

  const primaryProd = productCalcs.find((c) => c.status === 'complete');
  if (primaryProd) {
    pushMetric({
      id: 'primary_product_hpp',
      label: `HPP aktual (${primaryProd.productName})`,
      value: primaryProd.hppPerPortionRp,
      unit: 'IDR/portion',
      basis: 'actual',
    });
    pushMetric({
      id: 'primary_product_margin',
      label: `Margin kotor (${primaryProd.productName})`,
      value: primaryProd.grossMarginPct,
      unit: '%',
      basis: 'actual',
    });
  }

  const assumptions: string[] = [
    'Perhitungan HPP memakai harga beli terakhir (estimasi biaya produksi, bukan FIFO).',
    'Arus kas bersih periode dihitung dari transaksi tunai periode tersebut, bukan saldo rekening.',
  ];
  if (scenarioContext) {
    assumptions.push(
      `Simulasi memakai kondisi awal terkunci: harga Rp${scenarioContext.baseline.sellingPriceRp.toLocaleString('id-ID')}, HPP Rp${scenarioContext.baseline.hppPerPortionRp.toLocaleString('id-ID')}, volume ${scenarioContext.baseline.dailyVolume} porsi/hari, biaya ops Rp${scenarioContext.baseline.dailyOperatingExpenseRp.toLocaleString('id-ID')}/hari.`,
      'Angka volume skenario adalah asumsi pengguna, bukan prediksi permintaan pasar.'
    );
  }
  if (focusedAlert?.productImpacts[0]?.assumptions) {
    assumptions.push(...focusedAlert.productImpacts[0].assumptions.slice(0, 2));
  }

  const dataWarnings: string[] = [];
  if (business.mode === 'demo') {
    dataWarnings.push('Mode Demo — data simulasi sintetis, bukan catatan pedagang nyata.');
  }
  if (summary && !summary.hasData) {
    dataWarnings.push('Belum ada transaksi penjualan tercatat pada periode yang dipilih.');
  }
  if (productCalcs.some((c) => c.status === 'incomplete')) {
    dataWarnings.push('Sebagian produk berstatus HPP belum lengkap.');
  }
  if (targetAlerts.some((a) => a.type === 'market_reference')) {
    dataWarnings.push(
      'Sinyal pasar adalah referensi eceran pasar tradisional, bukan harga beli pemasok aktual.'
    );
  }
  if (allIngredientSummaries.some((i) => i.marketStatus === 'stale')) {
    dataWarnings.push('Sebagian data referensi pasar berstatus belum terbaru.');
  }

  return {
    businessId: business.id,
    businessName: business.name,
    dataFingerprint,
    entityId: entityId ?? focusedAlert?.id ?? scenarioContext?.baseline.productId,
    period,
    mode: business.mode,
    businessType: business.type,
    regionLabel: business.referenceRegion
      ? `${business.referenceRegion.name} (${business.referenceRegion.level === 'province' ? 'Provinsi' : 'Kota/Kabupaten'})`
      : null,
    dataAvailability: {
      hasSales: Boolean(summary && summary.salesCount > 0),
      hasProducts: productCalcs.length > 0,
      hasMarketData: sortedObs.length > 0,
      hasActiveRisks: activeAlerts.length > 0,
      hasScenarios: Boolean(scenarioContext) || scopedSavedScenarios.length > 0,
    },
    metrics: metrics.slice(0, 25),
    products: productSummaries,
    ingredients: ingredientSummaries,
    risks: riskSummaries,
    scenarios: scenarioSummaries,
    assumptions: Array.from(new Set(assumptions))
      .map((s) => (s.length > 195 ? `${s.slice(0, 192)}...` : s))
      .slice(0, 10),
    dataWarnings: Array.from(new Set(dataWarnings))
      .map((s) => (s.length > 195 ? `${s.slice(0, 192)}...` : s))
      .slice(0, 10),
  };
}

export interface SuggestedQuestionItem {
  label: string;
  kind: 'risk_explanation' | 'health_analysis' | 'scenario_comparison' | 'general_qa';
  category: 'kesehatan' | 'harga_bahan' | 'hpp_produk' | 'strategi';
}

export interface SuggestedQuestionCategory {
  id: 'kesehatan' | 'harga_bahan' | 'hpp_produk' | 'strategi';
  title: string;
  questions: SuggestedQuestionItem[];
}

/**
 * Deterministic 4-category suggested questions tailored strictly to active profile data (Section 21).
 * Never recommends chicken risk questions if the active profile has no chicken ingredient or risk!
 * Uses ZERO external AI requests.
 */
export function buildCategorizedSuggestedQuestions(params: {
  business: Business;
  summary: FinancialSummary;
  productCalcs: ProductHppCalculation[];
  ingredients?: Ingredient[];
  alerts: Alert[];
  scenarios: Scenario[];
}): {
  featured: SuggestedQuestionItem[];
  categories: SuggestedQuestionCategory[];
} {
  const { business, summary, productCalcs, ingredients = [], alerts, scenarios } = params;
  const activeAlerts = alerts.filter(
    (a) => a.businessId === business.id && a.status !== 'resolved'
  );
  const activeIngredients = ingredients.filter((i) => i.businessId === business.id && !i.archivedAt);
  const firstAlert = activeAlerts[0];
  const hasAyam =
    activeAlerts.some((a) => /ayam/i.test(a.ingredientName)) ||
    activeIngredients.some((i) => /ayam/i.test(i.name));
  const hasScenarios = scenarios.some((s) => s.businessId === business.id);

  // Category A: Kesehatan Usaha
  const kesehatan: SuggestedQuestionItem[] = [
    {
      label: 'Bagaimana kondisi usaha saya saat ini?',
      kind: 'health_analysis',
      category: 'kesehatan',
    },
    ...(summary.estimatedOperatingProfitRp > 0 && summary.netCashflowRp < 0
      ? [
          {
            label: 'Mengapa uang kas berkurang meskipun usaha untung?',
            kind: 'health_analysis' as const,
            category: 'kesehatan' as const,
          },
        ]
      : [
          {
            label: 'Mengapa omzet naik tetapi keuntungan turun?',
            kind: 'health_analysis' as const,
            category: 'kesehatan' as const,
          },
        ]),
    {
      label: 'Pengeluaran apa yang perlu saya perhatikan?',
      kind: 'health_analysis',
      category: 'kesehatan',
    },
    {
      label: 'Mengapa uang kas berkurang meskipun usaha untung?',
      kind: 'health_analysis',
      category: 'kesehatan',
    },
  ];

  // Category B: Harga Bahan Baku (strictly adapted to active profile ingredients/alerts)
  const bahanAlertQuestion = firstAlert
    ? `Bagaimana perubahan harga ${firstAlert.ingredientName} memengaruhi usaha?`
    : hasAyam
      ? 'Bagaimana perubahan harga ayam memengaruhi usaha?'
      : activeIngredients[0]
        ? `Bagaimana perubahan harga ${activeIngredients[0].name} memengaruhi usaha?`
        : 'Bahan baku apa yang perlu saya pantau harganya?';

  const hargaBahan: SuggestedQuestionItem[] = [
    {
      label: 'Bahan apa yang mengalami kenaikan harga?',
      kind: activeAlerts.length > 0 ? 'risk_explanation' : 'general_qa',
      category: 'harga_bahan',
    },
    {
      label: bahanAlertQuestion,
      kind: firstAlert ? 'risk_explanation' : 'general_qa',
      category: 'harga_bahan',
    },
    {
      label: 'Apa risiko harga bahan minggu ini?',
      kind: activeAlerts.length > 0 ? 'risk_explanation' : 'general_qa',
      category: 'harga_bahan',
    },
    {
      label: 'Apakah harga beli saya berbeda dari harga pasar?',
      kind: 'general_qa',
      category: 'harga_bahan',
    },
  ];

  // Category C: HPP dan Produk
  const hppProduk: SuggestedQuestionItem[] = [
    {
      label: 'Produk mana yang paling menguntungkan?',
      kind: 'general_qa',
      category: 'hpp_produk',
    },
    {
      label: 'Produk mana yang marginnya paling kecil?',
      kind: 'general_qa',
      category: 'hpp_produk',
    },
    {
      label: 'Berapa harga jual untuk mencapai target margin?',
      kind: 'general_qa',
      category: 'hpp_produk',
    },
    {
      label: 'Bahan apa yang paling besar kontribusinya terhadap HPP?',
      kind: 'general_qa',
      category: 'hpp_produk',
    },
  ];

  // Category D: Strategi dan Keputusan
  const strategi: SuggestedQuestionItem[] = [
    {
      label: 'Apakah saya perlu menaikkan harga jual?',
      kind: hasScenarios ? 'scenario_comparison' : 'general_qa',
      category: 'strategi',
    },
    {
      label: 'Apa yang dapat dilakukan untuk mempertahankan margin?',
      kind: 'general_qa',
      category: 'strategi',
    },
    {
      label: 'Skenario mana yang lebih menguntungkan?',
      kind: hasScenarios ? 'scenario_comparison' : 'general_qa',
      category: 'strategi',
    },
    {
      label: 'Berapa minimal penjualan agar keuntungan tidak turun?',
      kind: hasScenarios ? 'scenario_comparison' : 'general_qa',
      category: 'strategi',
    },
  ];

  const dedupe = (list: SuggestedQuestionItem[]) => {
    const seen = new Set<string>();
    return list.filter((item) => {
      if (seen.has(item.label)) return false;
      seen.add(item.label);
      return true;
    });
  };

  const categories: SuggestedQuestionCategory[] = [
    { id: 'kesehatan', title: 'Kesehatan Usaha', questions: dedupe(kesehatan) },
    { id: 'harga_bahan', title: 'Harga Bahan Baku', questions: dedupe(hargaBahan) },
    { id: 'hpp_produk', title: 'HPP dan Produk', questions: dedupe(hppProduk) },
    { id: 'strategi', title: 'Strategi dan Keputusan', questions: dedupe(strategi) },
  ];

  // Select 4-6 highest-relevance featured questions first
  const featured: SuggestedQuestionItem[] = [];
  if (!summary.hasData && productCalcs.length === 0) {
    featured.push(
      {
        label: 'Bagaimana cara mulai menghitung HPP di MarginGuard?',
        kind: 'general_qa',
        category: 'hpp_produk',
      },
      {
        label: 'Data apa saja yang perlu saya catat pertama kali?',
        kind: 'general_qa',
        category: 'kesehatan',
      },
      {
        label: 'Bagaimana kondisi usaha saya saat ini?',
        kind: 'health_analysis',
        category: 'kesehatan',
      },
      {
        label: 'Apakah harga beli saya berbeda dari harga pasar?',
        kind: 'general_qa',
        category: 'harga_bahan',
      }
    );
  } else {
    featured.push({
      label: 'Bagaimana kondisi usaha saya saat ini?',
      kind: 'health_analysis',
      category: 'kesehatan',
    });
    if (firstAlert) {
      featured.push({
        label: bahanAlertQuestion,
        kind: 'risk_explanation',
        category: 'harga_bahan',
      });
    } else {
      featured.push({
        label: 'Bahan apa yang mengalami kenaikan harga?',
        kind: 'general_qa',
        category: 'harga_bahan',
      });
    }
    if (summary.estimatedOperatingProfitRp > 0 && summary.netCashflowRp < 0) {
      featured.push({
        label: 'Mengapa uang kas berkurang meskipun usaha untung?',
        kind: 'health_analysis',
        category: 'kesehatan',
      });
    }
    featured.push({
      label: 'Produk mana yang paling menguntungkan?',
      kind: 'general_qa',
      category: 'hpp_produk',
    });
    if (hasScenarios) {
      featured.push({
        label: 'Skenario mana yang lebih menguntungkan?',
        kind: 'scenario_comparison',
        category: 'strategi',
      });
    } else {
      featured.push({
        label: 'Apa yang dapat dilakukan untuk mempertahankan margin?',
        kind: 'general_qa',
        category: 'strategi',
      });
    }
  }

  return {
    featured: dedupe(featured).slice(0, 5),
    categories,
  };
}

/**
 * Backward-compatible top-N deterministic suggested questions helper.
 */
export function buildDeterministicSuggestedQuestions(params: {
  business: Business;
  summary: FinancialSummary;
  productCalcs: ProductHppCalculation[];
  ingredients?: Ingredient[];
  alerts: Alert[];
  scenarios: Scenario[];
}): Array<{ label: string; kind: 'risk_explanation' | 'health_analysis' | 'scenario_comparison' | 'general_qa' }> {
  const { featured } = buildCategorizedSuggestedQuestions(params);
  return featured.map(({ label, kind }) => ({ label, kind }));
}

const BUSINESS_DOMAIN_KEYWORDS =
  /\b(harga|hpp|margin|laba|untung|rugi|kas|arus kas|omzet|pendapatan|bahan|produk|menu|resep|jual|beli|pembelian|penjualan|stok|persediaan|biaya|operasional|risiko|radar|skenario|simulasi|usaha|warung|kedai|umkm|pemasok|supplier|pasar|komoditas|porsi|batch|modal|keuangan|pengeluaran|target|naik|turun|efisiensi|strategi|data|catat|mulai|marginguard)\b/i;

const CLEARLY_OUT_OF_SCOPE_PATTERNS =
  /\b(presiden|politik|pemilu|sepak\s*bola|liga|skor\s+bola|cuaca|ramalan\s+bintang|zodiak|puisi|cerpen|lagu|film|anime|game|coding|python|javascript|koding|matematika|fisika|kimia|sejarah|ibukota|ibu\s+kota|siapa\s+penemu|berita\s+hari\s+ini|artis|selebriti|bitcoin|saham|kripto|crypto)\b/i;

const AMBIGUOUS_SHORT_INPUTS = new Set([
  '?',
  '??',
  'halo',
  'hai',
  'hi',
  'hello',
  'tes',
  'test',
  'cek',
  'tolong',
  'bantu',
  'gimana',
  'bagaimana',
  'apa',
  'kenapa',
  'oke',
  'ok',
]);

const KNOWN_NON_API_INGREDIENTS = [
  'sawi',
  'sawi hijau',
  'caisim',
  'pakcoy',
  'kangkung',
  'bayam',
  'kecap',
  'garam',
  'saos',
  'saus',
  'mi',
  'mie',
  'mi telur',
  'mie telur',
  'bihun',
  'kwetiau',
  'teh',
  'daun teh',
  'kopi',
  'susu',
  'es batu',
  'cup',
  'kemasan',
  'plastik',
  'sedotan',
  'gas',
  'lpg',
  'bumbu',
  'kaldu',
];

function formatIdrLocal(val: number): string {
  const abs = Math.abs(Math.round(val));
  const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return val < 0 ? `-Rp${formatted}` : `Rp${formatted}`;
}

/**
 * Local deterministic pre-router for MarginGuard AI Chatbot (Section 20).
 * Handles clear out-of-scope questions, ultra-short ambiguous inputs, and manual/non-API
 * ingredient price lookups WITHOUT consuming any Gemini quota.
 * Returns null if the question should proceed to the backend Gemini AI endpoint.
 */
export function evaluateLocalChatShortcut(params: {
  question: string;
  business: Business;
  ingredients: Ingredient[];
  priceEntries: IngredientPriceEntry[];
}): AiAnalyzeResponseDto | null {
  const trimmed = params.question.trim();
  const lower = trimmed.toLowerCase();
  const nowIso = new Date().toISOString();

  const activeIngredients = params.ingredients.filter(
    (i) => i.businessId === params.business.id && !i.archivedAt
  );

  // 1. Ambiguous / greeting / ultra-short input -> ask brief clarification locally
  const cleanTokens = lower.replace(/[?!.,]/g, '').trim();
  if (AMBIGUOUS_SHORT_INPUTS.has(cleanTokens) || cleanTokens.length <= 2) {
    return {
      mode: 'rule_fallback',
      provider: 'local_clarification',
      summary:
        'Pertanyaan Anda masih terlalu singkat. Anda ingin mengecek kondisi keuangan usaha, harga bahan baku tertentu, HPP produk, atau perbandingan strategi harga jual?',
      priority: 'low',
      findings: [],
      actions: [
        {
          type: 'open_risk',
          label: 'Lihat Profit Risk Radar',
          reason: 'Pantau bahan baku yang mengalami perubahan harga.',
          priority: 'medium',
        },
      ],
      assumptions: ['Respons klarifikasi singkat diproses lokal tanpa memakai kuota AI.'],
      limitations: ['Silakan tulis topik usaha yang ingin dianalisis agar jawaban lebih tepat.'],
      suggestedQuestions: [
        'Bagaimana kondisi usaha saya saat ini?',
        'Bahan apa yang mengalami kenaikan harga?',
        'Produk mana yang paling menguntungkan?',
      ],
      generatedAt: nowIso,
    };
  }

  // 2. Direct price lookup for manual / non-API ingredients (e.g., "Harga sawi berapa?")
  const isPriceQuery =
    /(?:berapa\s+harga|harga\s+.+berapa|cek\s+harga|harga\s+\w+\s+sekarang|harga\s+\w+\??$)/i.test(
      trimmed
    );
  if (isPriceQuery) {
    // Check if the user asked about a recorded manual ingredient in their active profile
    const matchedManual = activeIngredients.find((ing) => {
      if (ing.mappingType !== 'manual') return false;
      const ingLower = ing.name.toLowerCase();
      if (lower.includes(ingLower)) return true;
      const words = ingLower.split(/\s+/).filter((w) => w.length >= 3);
      return words.some((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(lower));
    });

    if (matchedManual) {
      const latest = getLatestPriceEntry(params.priceEntries, matchedManual.id, params.business.id);
      if (latest) {
        return {
          mode: 'rule_fallback',
          provider: 'local_manual_price',
          summary: `Harga beli terakhir ${matchedManual.name} yang Anda catat adalah ${formatIdrLocal(latest.unitPricePerBaseRp)}/${matchedManual.baseUnit} (dicatat tanggal ${latest.actualDate}). Data harga pasar untuk ${matchedManual.name} tidak terdapat dalam API harga pangan yang digunakan, sehingga bahan ini dipantau secara manual.`,
          priority: 'low',
          findings: [
            {
              title: `Catatan Harga Beli Manual: ${matchedManual.name}`,
              severity: 'info',
              metricIds: ['manual_ingredient_price'],
              reason: `Tercatat ${formatIdrLocal(latest.unitPricePerBaseRp)}/${matchedManual.baseUnit} pada ${latest.actualDate}. Tidak memakai harga komoditas pasar lain.`,
            },
          ],
          actions: [
            {
              type: 'open_ingredients',
              label: 'Perbarui Harga Beli di Bahan Baku',
              reason: `Catat harga terbaru jika harga ${matchedManual.name} dari pemasok Anda berubah.`,
              priority: 'medium',
            },
          ],
          assumptions: [
            `Menggunakan catatan harga beli aktual terakhir pada profil ${params.business.name}.`,
          ],
          limitations: [
            `Data harga pasar ${matchedManual.name} tidak tersedia dalam API harga pangan yang digunakan.`,
            'MarginGuard tidak mencari harga di internet secara bebas dan tidak mengarang harga pasar.',
          ],
          suggestedQuestions: [
            'Bahan apa yang paling besar kontribusinya terhadap HPP?',
            'Bagaimana kondisi usaha saya saat ini?',
          ],
          generatedAt: nowIso,
        };
      }

      return {
        mode: 'rule_fallback',
        provider: 'local_manual_price',
        summary: `Bahan ${matchedManual.name} tercatat di daftar bahan manual Anda, tetapi belum memiliki catatan harga beli. Selain itu, data harga pasar ${matchedManual.name} tidak terdapat dalam API harga pangan yang digunakan.`,
        priority: 'medium',
        findings: [],
        actions: [
          {
            type: 'open_ingredients',
            label: `Catat Harga ${matchedManual.name}`,
            reason: 'Masukkan harga beli aktual agar HPP produk dapat dihitung lengkap.',
            priority: 'high',
          },
        ],
        assumptions: ['Dijawab langsung dari data profil aktif tanpa memakai kuota AI.'],
        limitations: [
          `Harga pasar ${matchedManual.name} tidak tersedia dalam API harga pangan yang digunakan.`,
        ],
        suggestedQuestions: ['Bagaimana cara mulai menghitung HPP di MarginGuard?'],
        generatedAt: nowIso,
      };
    }

    // Check if user asked about a known non-API ingredient that isn't even in their profile yet
    const matchedNonApiWord = KNOWN_NON_API_INGREDIENTS.find((kw) =>
      new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(lower)
    );
    const matchesMappedIngredient = activeIngredients.some(
      (ing) => ing.mappingType !== 'manual' && lower.includes(ing.name.toLowerCase())
    );
    if (matchedNonApiWord && !matchesMappedIngredient) {
      return {
        mode: 'rule_fallback',
        provider: 'local_manual_price',
        summary: `Data harga pasar untuk "${matchedNonApiWord}" tidak terdapat dalam API harga pangan yang digunakan, dan bahan tersebut belum tercatat di daftar bahan usaha Anda. Anda tetap dapat menambahkan dan mencatat harga belinya secara manual.`,
        priority: 'low',
        findings: [],
        actions: [
          {
            type: 'open_ingredients',
            label: 'Tambah Bahan Manual',
            reason: `Catat ${matchedNonApiWord} beserta harga beli aktualnya untuk dimasukkan ke resep.`,
            priority: 'medium',
          },
        ],
        assumptions: ['Dijawab langsung berdasarkan cakupan katalog API harga pangan aktif.'],
        limitations: [
          `Harga "${matchedNonApiWord}" tidak tersedia pada API harga pangan yang digunakan dan tidak digantikan oleh komoditas lain.`,
        ],
        suggestedQuestions: [
          'Bahan apa yang mengalami kenaikan harga?',
          'Apakah harga beli saya berbeda dari harga pasar?',
        ],
        generatedAt: nowIso,
      };
    }
  }

  // 3. Clearly out-of-scope general knowledge / non-business question
  const mentionsOwnIngredient = activeIngredients.some((i) =>
    lower.includes(i.name.toLowerCase())
  );
  const mentionsDomain = BUSINESS_DOMAIN_KEYWORDS.test(lower) || mentionsOwnIngredient;
  if (!mentionsDomain && (CLEARLY_OUT_OF_SCOPE_PATTERNS.test(lower) || cleanTokens.split(/\s+/).length >= 3)) {
    // Only intercept if clearly out-of-scope OR contains no culinary/business cues at all
    if (CLEARLY_OUT_OF_SCOPE_PATTERNS.test(lower)) {
      return {
        mode: 'rule_fallback',
        provider: 'local_scope_guard',
        summary:
          'Saya dapat membantu menganalisis harga bahan, biaya produksi, keuntungan, dan keputusan usaha Anda.',
        priority: 'low',
        findings: [],
        actions: [
          {
            type: 'open_finances',
            label: 'Lihat Ringkasan Keuangan',
            reason: 'Tinjau omzet, biaya, estimasi laba, dan arus kas usaha Anda.',
            priority: 'low',
          },
        ],
        assumptions: [
          'MarginGuard AI difokuskan khusus untuk analisis usaha UMKM kuliner berdasarkan data profil aktif.',
        ],
        limitations: [
          'Pertanyaan pengetahuan umum di luar bisnis UMKM kuliner tidak diproses ke layanan AI eksternal.',
        ],
        suggestedQuestions: [
          'Bagaimana kondisi usaha saya saat ini?',
          'Bahan apa yang mengalami kenaikan harga?',
          'Produk mana yang paling menguntungkan?',
        ],
        generatedAt: nowIso,
      };
    }
  }

  return null;
}
