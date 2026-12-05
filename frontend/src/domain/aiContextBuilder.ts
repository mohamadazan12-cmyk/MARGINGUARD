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

export interface AiMetricContextItem {
  id: string;
  label: string;
  value: number | string | null;
  unit: string;
  basis?: 'actual' | 'projected' | 'reference' | 'simulation';
}

export interface AiBusinessContextPayload {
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
    hppRp: number;
    dailyVolume: number;
    operatingProfitRp: number;
    deltaVsBaselineRp: number;
    grossMarginPct: number | null;
    minVolumeToMatchBaseline: number | null;
  }>;
  assumptions: string[];
  dataWarnings: string[];
}

export interface BuildContextParams {
  kind: 'risk_explanation' | 'health_analysis' | 'scenario_comparison' | 'general_qa';
  question?: string;
  business: Business;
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
 * Pure deterministic Business Context Builder (Sections 7, 16, 20).
 * - Strictly isolates active businessId (zero cross-profile leakage).
 * - Minimizes payload (no PII, no supplier names, no raw transactions, no localStorage dump).
 * - Explicitly distinguishes actual, projected, reference, simulation, and missing (null) data.
 */
export function buildBusinessAiContext(params: BuildContextParams): AiBusinessContextPayload {
  const {
    kind,
    question,
    business,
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
    /bahan|harga|ayam|minyak|cabai|telur|gula|teh|stok|pemasok|pasar|komoditas|hpp/.test(qLower);
  const mentionsScenario = /skenario|simulasi|naikkan harga|turunkan harga|strategi/.test(qLower);

  const ingredientSummaries = (() => {
    if (kind === 'scenario_comparison' && !mentionsIngredient) return [];
    if (kind === 'risk_explanation' && alertedIngredientIds.size > 0) {
      return allIngredientSummaries.filter((i) => alertedIngredientIds.has(i.id));
    }
    if (kind === 'health_analysis' && targetAlerts.length === 0 && !mentionsIngredient) {
      return [];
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
  const scenarioSummaries = scenarioContext
    ? scenarioContext.results.slice(0, 4).map((r) => ({
        label: r.label,
        sellingPriceRp: r.sellingPriceRp,
        hppRp: r.hppPerPortionRp,
        dailyVolume: r.dailyVolume,
        operatingProfitRp: r.operatingProfitRp,
        deltaVsBaselineRp: r.operatingProfitDeltaRp,
        grossMarginPct: r.grossMarginPct,
        minVolumeToMatchBaseline: r.minVolumeToMatchBaseline,
      }))
    : includeSavedScenarios && scopedSavedScenarios[0]
      ? scopedSavedScenarios[0].results.slice(0, 4).map((r) => ({
          label: r.label,
          sellingPriceRp: r.sellingPriceRp,
          hppRp: r.hppPerPortionRp,
          dailyVolume: r.dailyVolume,
          operatingProfitRp: r.operatingProfitRp,
          deltaVsBaselineRp: r.operatingProfitDeltaRp,
          grossMarginPct: r.grossMarginPct,
          minVolumeToMatchBaseline: r.minVolumeToMatchBaseline,
        }))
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
      label: 'Harga jual baseline',
      value: base.sellingPriceRp,
      unit: 'IDR/portion',
      basis: 'simulation',
    });
    pushMetric({
      id: 'baseline_hpp',
      label: 'HPP baseline',
      value: base.hppPerPortionRp,
      unit: 'IDR/portion',
      basis: 'actual',
    });
    pushMetric({
      id: 'baseline_operating_profit',
      label: 'Laba operasional baseline',
      value: base.operatingProfitRp,
      unit: 'IDR/day',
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
      label: `Selisih laba vs baseline (${best.label})`,
      value: best.operatingProfitDeltaRp,
      unit: 'IDR/day',
      basis: 'simulation',
    });
    pushMetric({
      id: 'best_scenario_margin_pct',
      label: `Margin kotor (${best.label})`,
      value: best.grossMarginPct,
      unit: '%',
      basis: 'simulation',
    });
    pushMetric({
      id: 'min_volume_match_baseline',
      label: `Volume minimal menyamai baseline (${best.label})`,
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

  // Add top complete product HPP metric if space remains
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
      `Simulasi memakai baseline terkunci: harga Rp${scenarioContext.baseline.sellingPriceRp.toLocaleString('id-ID')}, HPP Rp${scenarioContext.baseline.hppPerPortionRp.toLocaleString('id-ID')}, volume ${scenarioContext.baseline.dailyVolume} porsi/hari, biaya ops Rp${scenarioContext.baseline.dailyOperatingExpenseRp.toLocaleString('id-ID')}/hari.`,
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
    dataWarnings.push('Sebagian data referensi pasar berstatus stale.');
  }

  return {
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
    assumptions: Array.from(new Set(assumptions)).slice(0, 10),
    dataWarnings: Array.from(new Set(dataWarnings)).slice(0, 10),
  };
}

/**
 * Deterministic rule-based Suggested Questions tailored to active business state (Section 13).
 * Uses ZERO external AI requests.
 */
export function buildDeterministicSuggestedQuestions(params: {
  business: Business;
  summary: FinancialSummary;
  productCalcs: ProductHppCalculation[];
  alerts: Alert[];
  scenarios: Scenario[];
}): Array<{ label: string; kind: 'risk_explanation' | 'health_analysis' | 'scenario_comparison' | 'general_qa' }> {
  const { business, summary, productCalcs, alerts, scenarios } = params;
  const suggestions: Array<{
    label: string;
    kind: 'risk_explanation' | 'health_analysis' | 'scenario_comparison' | 'general_qa';
  }> = [];

  const activeAlerts = alerts.filter(
    (a) => a.businessId === business.id && a.status !== 'resolved'
  );
  const firstAlert = activeAlerts[0];

  if (!summary.hasData && productCalcs.length === 0) {
    return [
      { label: 'Bagaimana cara mulai menghitung HPP di MarginGuard?', kind: 'general_qa' },
      { label: 'Data apa saja yang perlu saya catat pertama kali?', kind: 'general_qa' },
    ];
  }

  if (!summary.hasData) {
    suggestions.push({
      label: 'Apa rekomendasi untuk usaha yang belum mempunyai data penjualan?',
      kind: 'general_qa',
    });
  }

  if (firstAlert) {
    suggestions.push({
      label: `Apa dampak kenaikan harga ${firstAlert.ingredientName} terhadap keuntungan saya?`,
      kind: 'risk_explanation',
    });
  }

  if (summary.estimatedOperatingProfitRp > 0 && summary.netCashflowRp < 0) {
    suggestions.push({
      label: 'Kenapa usaha saya untung tetapi arus kas negatif?',
      kind: 'health_analysis',
    });
  }

  const lowMarginProd = productCalcs.find(
    (c) =>
      c.status === 'complete' &&
      c.grossMarginPct !== null &&
      business.targetMarginPct != null &&
      c.grossMarginPct < business.targetMarginPct
  );
  if (lowMarginProd) {
    suggestions.push({
      label: `Bagaimana cara melindungi margin ${lowMarginProd.productName}?`,
      kind: 'general_qa',
    });
  }

  if (scenarios.some((s) => s.businessId === business.id)) {
    suggestions.push({
      label: 'Strategi skenario mana yang memberikan hasil simulasi terbaik?',
      kind: 'scenario_comparison',
    });
  }

  suggestions.push(
    { label: 'Bagaimana kondisi usaha saya saat ini?', kind: 'health_analysis' },
    { label: 'Produk mana yang paling menguntungkan dan mana yang perlu dipantau?', kind: 'general_qa' }
  );

  // Deduplicate and return top 4
  const seen = new Set<string>();
  return suggestions
    .filter((s) => {
      if (seen.has(s.label)) return false;
      seen.add(s.label);
      return true;
    })
    .slice(0, 4);
}
