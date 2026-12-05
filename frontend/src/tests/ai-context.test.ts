import { describe, expect, it } from 'vitest';
import {
  buildBusinessAiContext,
  buildDeterministicSuggestedQuestions,
} from '../domain/aiContextBuilder';
import { calculateFinancialSummary } from '../domain/finance';
import { calculateProductHpp } from '../domain/hpp';
import { createFrozenBaseline, evaluateScenarioCandidates } from '../domain/simulator';
import {
  createInitialAppState,
  PUTRA_BUSINESS_ID,
  RANI_BUSINESS_ID,
} from '../repositories/demoSeeds';
import {
  createLocalBusinessState,
  recordPurchaseState,
  simulateDemoMarketShockState,
} from '../repositories/useCases';

describe('Business Context Builder & Deterministic Suggested Questions (Sections 7, 13, 27)', () => {
  it('strictly isolates active profile context, minimizes data (no supplier PII), and distinguishes actual vs projected', () => {
    const today = '2026-12-05';
    const initial = createInitialAppState(today);
    const { nextState: shocked, newAlerts } = simulateDemoMarketShockState(initial, {
      businessId: PUTRA_BUSINESS_ID,
      commodityId: 'com_7',
      changePct: 20,
      todayJakarta: today,
    });

    const putra = shocked.businesses.find((b) => b.id === PUTRA_BUSINESS_ID)!;
    const putraProducts = shocked.products.filter((p) => p.businessId === PUTRA_BUSINESS_ID);
    const putraCalcs = putraProducts.map((p) =>
      calculateProductHpp(p, shocked.recipeItems, shocked.ingredients, shocked.priceEntries)
    );
    const putraSummary = calculateFinancialSummary({
      businessId: PUTRA_BUSINESS_ID,
      sales: shocked.sales,
      purchases: shocked.purchases,
      expenses: shocked.expenses,
      cashAdjustments: shocked.cashAdjustments,
      startDate: '2026-12-01',
      endDate: today,
    });

    // Pass ALL businesses' ingredients, priceEntries, alerts to verify strict isolation!
    const ctx = buildBusinessAiContext({
      kind: 'risk_explanation',
      business: putra,
      period: { label: '7 hari terakhir', startDate: '2026-11-29', endDate: today },
      summary: putraSummary,
      productCalcs: putraCalcs,
      ingredients: shocked.ingredients,
      priceEntries: shocked.priceEntries,
      alerts: shocked.alerts,
      observations: shocked.demoObservations,
      focusedAlert: newAlerts[0],
    });

    // Zero leakage from Bu Rani!
    expect(ctx.ingredients.every((i) => i.id.startsWith('ing-putra-'))).toBe(true);
    expect(ctx.ingredients.some((i) => i.name.toLowerCase().includes('gula'))).toBe(false);
    // Data minimization: no supplier field serialized
    expect(JSON.stringify(ctx)).not.toContain('Pemasok Ayam Ciputat');

    // Actual vs projected distinction
    const hppOld = ctx.metrics.find((m) => m.id === 'hpp_old');
    const hppProj = ctx.metrics.find((m) => m.id === 'hpp_projected');
    expect(hppOld?.value).toBe(6500);
    expect(hppOld?.basis).toBe('actual');
    expect(hppProj?.value).toBe(6900);
    expect(hppProj?.basis).toBe('projected');
    expect(ctx.dataWarnings.some((w) => w.includes('bukan harga beli pemasok'))).toBe(true);
  });

  it('preserves missing data as null (never coerces missing sales to 0) and generates empty-state suggested questions', () => {
    const today = '2026-12-05';
    const initial = createInitialAppState(today);
    const { nextState, business: localBiz } = createLocalBusinessState(initial, {
      name: 'Warung Baru',
      type: 'Warung Nasi',
    });

    const emptySummary = calculateFinancialSummary({
      businessId: localBiz.id,
      sales: nextState.sales,
      purchases: nextState.purchases,
      expenses: nextState.expenses,
      cashAdjustments: nextState.cashAdjustments,
      startDate: today,
      endDate: today,
    });

    const ctx = buildBusinessAiContext({
      kind: 'general_qa',
      business: localBiz,
      period: { label: 'Hari ini' },
      summary: emptySummary,
      productCalcs: [],
      ingredients: nextState.ingredients,
      priceEntries: nextState.priceEntries,
      alerts: nextState.alerts,
      observations: [],
    });

    expect(ctx.dataAvailability.hasSales).toBe(false);
    expect(ctx.dataAvailability.hasProducts).toBe(false);
    // Missing revenue/operating_profit represented as null, NOT fake 0
    expect(ctx.metrics.find((m) => m.id === 'revenue')?.value).toBeNull();
    expect(ctx.metrics.find((m) => m.id === 'operating_profit')?.value).toBeNull();

    const suggestions = buildDeterministicSuggestedQuestions({
      business: localBiz,
      summary: emptySummary,
      productCalcs: [],
      alerts: [],
      scenarios: [],
    });
    expect(suggestions.some((s) => s.label.includes('mulai menghitung HPP'))).toBe(true);
  });

  it('builds Rani profit-vs-cash context + suggested question and Putra scenario context accurately', () => {
    const today = '2026-12-05';
    const initial = createInitialAppState(today);
    const rani = initial.businesses.find((b) => b.id === RANI_BUSINESS_ID)!;
    const raniSummary = calculateFinancialSummary({
      businessId: RANI_BUSINESS_ID,
      sales: initial.sales,
      purchases: initial.purchases,
      expenses: initial.expenses,
      cashAdjustments: initial.cashAdjustments,
      startDate: today,
      endDate: today,
    });
    const raniCalcs = initial.products
      .filter((p) => p.businessId === RANI_BUSINESS_ID)
      .map((p) =>
        calculateProductHpp(p, initial.recipeItems, initial.ingredients, initial.priceEntries)
      );

    const raniQuestions = buildDeterministicSuggestedQuestions({
      business: rani,
      summary: raniSummary,
      productCalcs: raniCalcs,
      alerts: [],
      scenarios: [],
    });
    expect(raniQuestions.some((q) => q.label.includes('untung tetapi arus kas negatif'))).toBe(true);

    // Putra Scenario context
    const putra = initial.businesses.find((b) => b.id === PUTRA_BUSINESS_ID)!;
    const prod = initial.products.find((p) => p.id === 'prod-putra-mi-ayam')!;
    const baseRes = createFrozenBaseline({
      product: prod,
      recipeItems: initial.recipeItems,
      ingredients: initial.ingredients,
      priceEntries: initial.priceEntries,
      dailyVolume: 60,
      dailyOperatingExpenseRp: 50000,
      targetMarginPct: 45,
    });
    expect(baseRes.ok).toBe(true);
    if (!baseRes.ok) return;

    const results = evaluateScenarioCandidates({
      baseline: baseRes.baseline,
      objective: 'max_operating_profit',
      product: prod,
      recipeItems: initial.recipeItems,
      ingredients: initial.ingredients,
      priceEntries: initial.priceEntries,
      candidates: [
        {
          id: 'c1',
          label: 'Naik Rp13.000 (55 porsi)',
          sellingPriceRp: 13000,
          dailyVolume: 55,
          dailyOperatingExpenseRp: 50000,
          ingredientPriceAdjustmentsPct: {},
          manualHppOverrideRp: null,
        },
      ],
    });

    const scenCtx = buildBusinessAiContext({
      kind: 'scenario_comparison',
      business: putra,
      period: { label: 'Simulasi 1 hari' },
      productCalcs: [],
      ingredients: initial.ingredients,
      priceEntries: initial.priceEntries,
      alerts: [],
      observations: [],
      scenarioContext: { baseline: baseRes.baseline, results },
    });
    expect(scenCtx.scenarios).toHaveLength(1);
    expect(scenCtx.metrics.find((m) => m.id === 'baseline_operating_profit')?.value).toBe(280000);
    expect(scenCtx.metrics.find((m) => m.id === 'min_volume_match_baseline')?.value).toBe(51);
  });

  it('handles actual purchase confirmation alerts, saved scenarios, low-margin/stale/incomplete warnings, and products-without-sales suggestions', () => {
    const today = '2026-12-05';
    const initial = createInitialAppState(today);
    // Putra confirms actual chicken purchase at Rp44.000/kg -> actual_cost_update alert (HPP 6500 -> 6700)
    const { nextState: confirmed, actualAlert } = recordPurchaseState(initial, {
      businessId: PUTRA_BUSINESS_ID,
      date: today,
      ingredientId: 'ing-putra-ayam',
      quantity: 5,
      unit: 'kg',
      totalRp: 220_000,
      paymentMethod: 'cash',
      note: 'Pembelian ayam 44k/kg',
    });
    expect(actualAlert).not.toBeNull();
    expect(actualAlert?.type).toBe('actual_cost_update');

    const putra = {
      ...confirmed.businesses.find((b) => b.id === PUTRA_BUSINESS_ID)!,
      targetMarginPct: 50, // higher than 44.17% so low-margin suggestion triggers
      referenceRegion: {
        key: 'city_3674',
        level: 'city' as const,
        name: 'Kota Tangerang Selatan',
        parentProvince: 'Banten',
      },
    };
    const putraProducts = confirmed.products.filter((p) => p.businessId === PUTRA_BUSINESS_ID);
    const putraCalcs = putraProducts.map((p) =>
      calculateProductHpp(p, confirmed.recipeItems, confirmed.ingredients, confirmed.priceEntries)
    );
    // Add a synthetic incomplete product calc to exercise incomplete-HPP warning branch
    const calcsWithIncomplete = [
      ...putraCalcs,
      {
        ...putraCalcs[0]!,
        productId: 'prod-incomplete',
        productName: 'Menu Belum Lengkap',
        status: 'incomplete' as const,
        hppPerPortionRp: null,
        grossMarginPct: null,
      },
    ];

    const staleObs = confirmed.demoObservations.map((o) => ({
      ...o,
      regionKey: 'city_3674',
      provenance: 'stale' as const,
    }));

    const miAyam = putraProducts.find((p) => p.id === 'prod-putra-mi-ayam')!;
    const baseRes = createFrozenBaseline({
      product: miAyam,
      recipeItems: confirmed.recipeItems,
      ingredients: confirmed.ingredients,
      priceEntries: confirmed.priceEntries,
      dailyVolume: 60,
      dailyOperatingExpenseRp: 50000,
      targetMarginPct: 45,
    });
    expect(baseRes.ok).toBe(true);
    if (!baseRes.ok) return;

    const scenResults = evaluateScenarioCandidates({
      baseline: baseRes.baseline,
      objective: 'max_operating_profit',
      product: miAyam,
      recipeItems: confirmed.recipeItems,
      ingredients: confirmed.ingredients,
      priceEntries: confirmed.priceEntries,
      candidates: [
        {
          id: 'c1',
          label: 'Naik Rp13.000 (55 porsi)',
          sellingPriceRp: 13000,
          dailyVolume: 55,
          dailyOperatingExpenseRp: 50000,
          ingredientPriceAdjustmentsPct: {},
          manualHppOverrideRp: null,
        },
      ],
    });

    const savedScenario = {
      id: 'scen-saved-1',
      businessId: PUTRA_BUSINESS_ID,
      productId: miAyam.id,
      productNameSnapshot: miAyam.name,
      title: 'Naik Rp13.000',
      objective: 'max_operating_profit' as const,
      baselineSnapshot: baseRes.baseline,
      candidates: [],
      results: scenResults,
      calculationVersion: '2.0.0',
      createdAt: '2026-12-05T00:00:00Z',
    };

    const emptySalesSummary = calculateFinancialSummary({
      businessId: PUTRA_BUSINESS_ID,
      sales: [],
      purchases: [],
      expenses: [],
      cashAdjustments: [],
      startDate: today,
      endDate: today,
    });

    const ctx = buildBusinessAiContext({
      kind: 'general_qa',
      business: putra,
      period: { label: 'Hari ini' },
      summary: emptySalesSummary,
      productCalcs: calcsWithIncomplete,
      ingredients: confirmed.ingredients,
      priceEntries: confirmed.priceEntries,
      alerts: confirmed.alerts,
      observations: staleObs,
      focusedAlert: actualAlert,
      savedScenarios: [savedScenario],
    });

    expect(ctx.regionLabel).toContain('Kota/Kabupaten');
    expect(ctx.metrics.find((m) => m.id === 'hpp_actual')?.value).toBe(6700);
    expect(ctx.metrics.find((m) => m.id === 'hpp_actual')?.basis).toBe('actual');
    expect(ctx.metrics.find((m) => m.id === 'delta_profit_portion')?.value).toBe(-200);
    expect(ctx.metrics.find((m) => m.id === 'delta_profit_day')?.value).toBe(-12000);
    expect(ctx.scenarios).toHaveLength(1);
    expect(ctx.dataWarnings.some((w) => w.includes('belum lengkap'))).toBe(true);
    expect(ctx.dataWarnings.some((w) => w.includes('stale'))).toBe(true);

    const suggestions = buildDeterministicSuggestedQuestions({
      business: putra,
      summary: emptySalesSummary,
      productCalcs: putraCalcs,
      alerts: confirmed.alerts,
      scenarios: [savedScenario],
    });
    expect(suggestions.some((s) => s.label.includes('belum mempunyai data penjualan'))).toBe(true);
    expect(suggestions.some((s) => s.label.includes('dampak kenaikan harga'))).toBe(true);
    expect(suggestions.some((s) => s.label.includes('melindungi margin'))).toBe(true);
    expect(suggestions.some((s) => s.label.includes('skenario'))).toBe(true);
  });
});
