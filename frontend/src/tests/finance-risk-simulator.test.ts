import { describe, expect, it } from 'vitest';
import {
  calculateFinancialSummary,
  generateHealthSignals,
} from '../domain/finance';
import { evaluateMarketRiskAlerts } from '../domain/riskRadar';
import {
  calculateMinVolumeForTargetProfit,
  createFrozenBaseline,
  evaluateScenarioCandidates,
} from '../domain/simulator';
import {
  createInitialAppState,
  createPutraDemoSeed,
  createRaniDemoSeed,
  PUTRA_BUSINESS_ID,
  RANI_BUSINESS_ID,
} from '../repositories/demoSeeds';
import {
  recordPurchaseState,
  simulateDemoMarketShockState,
} from '../repositories/useCases';
import type { CashAdjustment, Observation, Sale } from '../domain/types';

describe('Financial Engine, Profit Risk Radar & Decision Simulator (BR07–BR24)', () => {
  it('T25: Putra finance after confirmation (60 x Rp12k, HPP Rp6.700, opex Rp50k) -> rev 720k, COGS 402k, gross 318k, opProfit 268k', () => {
    const sales: Sale[] = [
      {
        id: 'sale-1',
        businessId: PUTRA_BUSINESS_ID,
        date: '2026-12-05',
        productId: 'prod-putra-mi-ayam',
        productNameSnapshot: 'Mi Ayam Komplit',
        quantity: 60,
        sellPriceRpSnapshot: 12000,
        hppRpSnapshot: 6700,
        calculationVersion: '2.0.0',
        paymentMethod: 'cash',
        createdAt: '2026-12-05T12:00:00Z',
      },
    ];

    const summary = calculateFinancialSummary({
      businessId: PUTRA_BUSINESS_ID,
      sales,
      purchases: [],
      expenses: [
        {
          id: 'exp-1',
          businessId: PUTRA_BUSINESS_ID,
          date: '2026-12-05',
          type: 'operating',
          category: 'Sewa & Listrik',
          amountRp: 50000,
          createdAt: '2026-12-05T12:00:00Z',
        },
      ],
      cashAdjustments: [],
      startDate: '2026-12-05',
      endDate: '2026-12-05',
    });

    expect(summary.revenueRp).toBe(720000);
    expect(summary.estimatedCogsRp).toBe(402000);
    expect(summary.grossProfitRp).toBe(318000);
    expect(summary.weightedGrossMarginPct).toBe(44.17);
    expect(summary.estimatedOperatingProfitRp).toBe(268000);
  });

  it('T26: Bu Rani fixture yields operating profit +Rp90.000, net cashflow -Rp80.000, and exact explanation', () => {
    const today = '2026-12-05';
    const rani = createRaniDemoSeed(today);

    const summary = calculateFinancialSummary({
      businessId: RANI_BUSINESS_ID,
      sales: rani.sales,
      purchases: rani.purchases,
      expenses: rani.expenses,
      cashAdjustments: rani.cashAdjustments,
      startDate: today,
      endDate: today,
    });

    expect(summary.revenueRp).toBe(200000);
    expect(summary.estimatedCogsRp).toBe(80000);
    expect(summary.grossProfitRp).toBe(120000);
    expect(summary.operatingExpensesRp).toBe(30000);
    expect(summary.estimatedOperatingProfitRp).toBe(90000);
    expect(summary.purchasesCashOutRp).toBe(250000);
    expect(summary.netCashflowRp).toBe(-80000);

    const signals = generateHealthSignals({
      business: rani.business,
      summary,
      alerts: [],
      ingredients: rani.ingredients,
      priceEntries: rani.priceEntries,
      todayJakarta: today,
    });
    const cashSignal = signals.find((s) => s.id === 'profit_positive_cash_negative');
    expect(cashSignal).toBeDefined();
    expect(cashSignal?.explanation).toContain('Rp90.000');
    expect(cashSignal?.explanation).toContain('-Rp80.000');
    expect(cashSignal?.explanation).toContain('Rp250.000');
  });

  it('T27, T28, T29: BR10 weighted margin 40% (not 30%), owner capital/draw cash-only, zero revenue N/A', () => {
    const sales: Sale[] = [
      {
        id: 's1',
        businessId: 'biz-x',
        date: '2026-12-05',
        productId: 'p1',
        productNameSnapshot: 'Menu A (10% margin)',
        quantity: 10,
        sellPriceRpSnapshot: 10000,
        hppRpSnapshot: 9000,
        calculationVersion: '2.0.0',
        paymentMethod: 'cash',
        createdAt: '2026-12-05T08:00:00Z',
      },
      {
        id: 's2',
        businessId: 'biz-x',
        date: '2026-12-05',
        productId: 'p2',
        productNameSnapshot: 'Menu B (50% margin)',
        quantity: 30,
        sellPriceRpSnapshot: 10000,
        hppRpSnapshot: 5000,
        calculationVersion: '2.0.0',
        paymentMethod: 'cash',
        createdAt: '2026-12-05T09:00:00Z',
      },
    ];
    const adjustments: CashAdjustment[] = [
      {
        id: 'adj-cap',
        businessId: 'biz-x',
        date: '2026-12-05',
        direction: 'in',
        amountRp: 500000,
        reason: 'capital',
        createdAt: '2026-12-05T07:00:00Z',
      },
      {
        id: 'adj-draw',
        businessId: 'biz-x',
        date: '2026-12-05',
        direction: 'out',
        amountRp: 100000,
        reason: 'draw',
        createdAt: '2026-12-05T15:00:00Z',
      },
    ];

    const summary = calculateFinancialSummary({
      businessId: 'biz-x',
      sales,
      purchases: [],
      expenses: [],
      cashAdjustments: adjustments,
      startDate: '2026-12-05',
      endDate: '2026-12-05',
    });

    // Revenue 100k + 300k = 400k; Gross 10k + 150k = 160k -> 40.00% (NOT 30% simple average!)
    expect(summary.revenueRp).toBe(400000);
    expect(summary.grossProfitRp).toBe(160000);
    expect(summary.weightedGrossMarginPct).toBe(40);
    // Owner capital & draw do NOT affect operating profit, ONLY cashflow
    expect(summary.estimatedOperatingProfitRp).toBe(160000);
    expect(summary.netCashflowRp).toBe(400000 + 500000 - 100000);

    // Zero revenue period returns null (N/A)
    const emptySummary = calculateFinancialSummary({
      businessId: 'biz-x',
      sales,
      purchases: [],
      expenses: [],
      cashAdjustments: [],
      startDate: '2026-12-01',
      endDate: '2026-12-04',
    });
    expect(emptySummary.revenueRp).toBe(0);
    expect(emptySummary.weightedGrossMarginPct).toBeNull();
  });

  it('T17, T18, T19, T20, T21, T22, T23: Profit Risk Radar projection, dedup, stale guard, 5kg vs 5000g parity, actual confirm, and profile isolation', () => {
    const today = '2026-12-05';
    const state = createInitialAppState(today);

    // T19: Simulate +20% chicken shock on Putra Demo
    const { nextState: afterShock, newAlerts } = simulateDemoMarketShockState(state, {
      businessId: PUTRA_BUSINESS_ID,
      commodityId: 'com_7',
      changePct: 20,
      todayJakarta: today,
    });

    expect(newAlerts).toHaveLength(1);
    const alert = newAlerts[0]!;
    expect(alert.type).toBe('market_reference');
    const impact = alert.productImpacts[0]!;
    expect(impact.oldHppRp).toBe(6500);
    expect(impact.projectedHppRp).toBe(6900);
    expect(impact.deltaHppRp).toBe(400);
    expect(impact.deltaMarginPp).toBe(-3.33);
    expect(impact.dailyProfitDeltaRp).toBe(-24000);
    expect(impact.monthlyProfitDeltaRp).toBe(-720000);

    // T23: Rani must NOT receive any chicken alert!
    expect(afterShock.alerts.filter((a) => a.businessId === RANI_BUSINESS_ID)).toHaveLength(0);

    // T21: Running exact same shock twice does NOT create duplicate alerts (idempotent dedup)
    const { newAlerts: dupAlerts } = simulateDemoMarketShockState(afterShock, {
      businessId: PUTRA_BUSINESS_ID,
      commodityId: 'com_7',
      changePct: 20,
      todayJakarta: today,
    });
    expect(dupAlerts).toHaveLength(0);

    // T22: Confirm supplier purchase 5 kg Rp220.000 (Rp44.000/kg) -> actual HPP Rp6.700, actual alert -Rp12.000/day
    const { nextState: afterConfirm, actualAlert } = recordPurchaseState(afterShock, {
      businessId: PUTRA_BUSINESS_ID,
      ingredientId: 'ing-putra-ayam',
      quantity: 5,
      unit: 'kg',
      totalRp: 220000,
      date: today,
      paymentMethod: 'cash',
    });
    expect(actualAlert).not.toBeNull();
    expect(actualAlert?.type).toBe('actual_cost_update');
    expect(actualAlert?.productImpacts[0]?.oldHppRp).toBe(6500);
    expect(actualAlert?.productImpacts[0]?.projectedHppRp).toBe(6700);
    expect(actualAlert?.productImpacts[0]?.dailyProfitDeltaRp).toBe(-12000);
    expect(actualAlert?.productImpacts[0]?.monthlyProfitDeltaRp).toBe(-360000);

    // T20: 5.000 g Rp220.000 yields identical Rp6.700 & -Rp12.000/day impact
    const { actualAlert: gramAlert } = recordPurchaseState(afterShock, {
      businessId: PUTRA_BUSINESS_ID,
      ingredientId: 'ing-putra-ayam',
      quantity: 5000,
      unit: 'g',
      totalRp: 220000,
      date: today,
      paymentMethod: 'cash',
    });
    expect(gramAlert?.productImpacts[0]?.projectedHppRp).toBe(6700);
    expect(gramAlert?.productImpacts[0]?.dailyProfitDeltaRp).toBe(-12000);

    // T17: Stale & demo observations NEVER create live alerts in local mode (BR22)
    const putraSeed = createPutraDemoSeed(today);
    const localBiz = { ...putraSeed.business, mode: 'local' as const };
    const staleObs: Observation[] = [
      {
        id: 'o1',
        provider: 'pihps_aggregator',
        commodityId: 'com_7',
        commodityLabel: 'Daging Ayam Ras Segar',
        regionKey: 'province:Banten',
        regionName: 'Banten',
        regionLevel: 'province',
        marketType: 'pasar_tradisional',
        unit: 'kg',
        priceRp: 40000,
        observedDate: '2026-11-20',
        fetchedAt: '2026-12-05T00:00:00Z',
        provenance: 'stale',
        valid: true,
      },
      {
        id: 'o2',
        provider: 'pihps_aggregator',
        commodityId: 'com_7',
        commodityLabel: 'Daging Ayam Ras Segar',
        regionKey: 'province:Banten',
        regionName: 'Banten',
        regionLevel: 'province',
        marketType: 'pasar_tradisional',
        unit: 'kg',
        priceRp: 52000,
        observedDate: '2026-11-25',
        fetchedAt: '2026-12-05T00:00:00Z',
        provenance: 'stale',
        valid: true,
      },
    ];
    const staleEval = evaluateMarketRiskAlerts({
      business: localBiz,
      mode: 'local',
      observations: staleObs,
      ingredients: putraSeed.ingredients,
      priceEntries: putraSeed.priceEntries,
      products: putraSeed.products,
      recipeItems: putraSeed.recipeItems,
      existingAlerts: [],
      todayJakarta: today,
    });
    expect(staleEval.newAlerts).toHaveLength(0);

    // T18: No recipe referencing commodity -> 0 alerts
    const noRecipeEval = evaluateMarketRiskAlerts({
      business: putraSeed.business,
      mode: 'demo',
      observations: afterShock.demoObservations,
      ingredients: putraSeed.ingredients,
      priceEntries: putraSeed.priceEntries,
      products: putraSeed.products,
      recipeItems: [], // no recipes!
      existingAlerts: [],
      todayJakarta: today,
    });
    expect(noRecipeEval.newAlerts).toHaveLength(0);
    expect(afterConfirm.sales[0]?.hppRpSnapshot).toBe(6500);
  });

  it('T30, T31, T32: Decision Simulator Putra baseline Rp268k, Rp13k x 55 -> Rp296.5k (+Rp28.5k), min volume 51, below-HPP warning', () => {
    const today = '2026-12-05';
    const state = createInitialAppState(today);
    const { nextState } = recordPurchaseState(state, {
      businessId: PUTRA_BUSINESS_ID,
      ingredientId: 'ing-putra-ayam',
      quantity: 5,
      unit: 'kg',
      totalRp: 220000,
      date: today,
      paymentMethod: 'cash',
    });

    const product = nextState.products.find((p) => p.id === 'prod-putra-mi-ayam')!;
    const baseRes = createFrozenBaseline({
      product,
      recipeItems: nextState.recipeItems,
      ingredients: nextState.ingredients,
      priceEntries: nextState.priceEntries,
      dailyVolume: 60,
      dailyOperatingExpenseRp: 50000,
      targetMarginPct: 45,
      horizonDays: 1,
    });

    expect(baseRes.ok).toBe(true);
    if (!baseRes.ok) return;

    expect(baseRes.baseline.hppPerPortionRp).toBe(6700);
    expect(baseRes.baseline.operatingProfitRp).toBe(268000);
    expect(baseRes.baseline.grossMarginPct).toBe(44.17);

    const results = evaluateScenarioCandidates({
      baseline: baseRes.baseline,
      objective: 'max_operating_profit',
      product,
      recipeItems: nextState.recipeItems,
      ingredients: nextState.ingredients,
      priceEntries: nextState.priceEntries,
      candidates: [
        {
          id: 'price-up',
          label: 'Ubah harga Rp13.000 (55 porsi)',
          sellingPriceRp: 13000,
          dailyVolume: 55,
          dailyOperatingExpenseRp: 50000,
          ingredientPriceAdjustmentsPct: {},
          manualHppOverrideRp: null,
        },
        {
          id: 'cost-up',
          label: 'Biaya ayam makin naik (HPP Rp6.900)',
          sellingPriceRp: 12000,
          dailyVolume: 60,
          dailyOperatingExpenseRp: 50000,
          ingredientPriceAdjustmentsPct: {},
          manualHppOverrideRp: 6900,
        },
        {
          id: 'below-hpp',
          label: 'Harga di bawah HPP',
          sellingPriceRp: 6500,
          dailyVolume: 60,
          dailyOperatingExpenseRp: 50000,
          ingredientPriceAdjustmentsPct: {},
          manualHppOverrideRp: null,
        },
      ],
    });

    const priceUp = results.find((r) => r.candidateId === 'price-up')!;
    expect(priceUp.operatingProfitRp).toBe(296500);
    expect(priceUp.operatingProfitDeltaRp).toBe(28500);
    expect(priceUp.grossMarginPct).toBe(48.46);
    expect(priceUp.minVolumeToMatchBaseline).toBe(51);
    expect(priceUp.rank).toBe(1);

    const costUp = results.find((r) => r.candidateId === 'cost-up')!;
    expect(costUp.hppPerPortionRp).toBe(6900);
    expect(costUp.operatingProfitRp).toBe(256000);
    expect(costUp.operatingProfitDeltaRp).toBe(-12000);
    expect(costUp.grossMarginPct).toBe(42.5);

    const belowHpp = results.find((r) => r.candidateId === 'below-hpp')!;
    expect(belowHpp.isSellingBelowOrEqualHpp).toBe(true);
    expect(belowHpp.minVolumeToMatchBaseline).toBeNull();
    expect(belowHpp.warnings.length).toBeGreaterThan(0);

    expect(
      calculateMinVolumeForTargetProfit({
        targetOperatingProfitRp: 268000,
        operatingExpenseRp: 50000,
        sellingPriceRp: 13000,
        hppPerPortionRp: 6700,
      })
    ).toBe(51);
  });

  it('covers daily trends, product profit ranking, negative profit signals, proxy alerts, price drops & simulator chart/objectives (NFR11)', async () => {
    const {
      buildDailyTrendSeries,
      calculateProductContributions,
      resolvePeriodRange,
    } = await import('../domain/finance');
    const { buildProfitVsVolumeSeries } = await import('../domain/simulator');
    const today = '2026-12-05';

    expect(resolvePeriodRange('today', today).startDate).toBe(today);
    expect(resolvePeriodRange('7d', today).startDate).toBe('2026-11-29');
    expect(resolvePeriodRange('30d', today).startDate).toBe('2026-11-06');
    expect(resolvePeriodRange('this_month', today).startDate).toBe('2026-12-01');
    expect(resolvePeriodRange('custom', today, { startDate: '2026-12-05', endDate: '2026-12-01' }).startDate).toBe('2026-12-01');

    const putra = createPutraDemoSeed(today);
    const trend = buildDailyTrendSeries({
      businessId: PUTRA_BUSINESS_ID,
      sales: putra.sales,
      purchases: putra.purchases,
      expenses: putra.expenses,
      cashAdjustments: [],
      startDate: '2026-12-03',
      endDate: '2026-12-05',
    });
    expect(trend).toHaveLength(3);
    expect(trend[1]?.hasTransaction).toBe(true); // 2026-12-04 sale
    expect(trend[0]?.hasTransaction).toBe(false);

    const contrib = calculateProductContributions({
      businessId: PUTRA_BUSINESS_ID,
      sales: putra.sales,
      products: putra.products,
      startDate: '2026-12-01',
      endDate: '2026-12-05',
    });
    expect(contrib[0]?.grossProfitRp).toBe(330000);

    // Negative operating profit & below-target margin signals
    const lossSummary = calculateFinancialSummary({
      businessId: PUTRA_BUSINESS_ID,
      sales: putra.sales,
      purchases: [],
      expenses: [
        {
          id: 'exp-big',
          businessId: PUTRA_BUSINESS_ID,
          date: '2026-12-04',
          type: 'operating',
          category: 'Sewa Bulanan',
          amountRp: 500000,
          createdAt: '2026-12-04T12:00:00Z',
        },
        {
          id: 'exp-prod-cash',
          businessId: PUTRA_BUSINESS_ID,
          date: '2026-12-04',
          type: 'productionCashPayment',
          category: 'Beli Gas Tabung',
          amountRp: 25000,
          createdAt: '2026-12-04T12:00:00Z',
        },
      ],
      cashAdjustments: [],
      startDate: '2026-12-04',
      endDate: '2026-12-04',
    });
    expect(lossSummary.estimatedOperatingProfitRp).toBe(330000 - 500000);
    expect(lossSummary.productionCashPaymentsRp).toBe(25000);

    const lossSignals = generateHealthSignals({
      business: { ...putra.business, targetMarginPct: 60 },
      summary: lossSummary,
      alerts: [],
      ingredients: putra.ingredients,
      priceEntries: putra.priceEntries,
      todayJakarta: today,
    });
    expect(lossSignals.some((s) => s.id === 'negative_operating_profit')).toBe(true);
    expect(lossSignals.some((s) => s.id === 'margin_below_target')).toBe(true);

    // Risk Radar: proxy mapping -> trendOnly, plus price drop -> priceDropInsights (no risk alarm!)
    const proxyIngs = putra.ingredients.map((i) =>
      i.id === 'ing-putra-ayam' ? { ...i, mappingType: 'proxy' as const } : i
    );
    const obsRiseAndDrop: Observation[] = [
      {
        id: 'o-a1',
        provider: 'demo_simulator',
        commodityId: 'com_7',
        commodityLabel: 'Daging Ayam Ras Segar',
        regionKey: 'province:Banten',
        regionName: 'Banten',
        regionLevel: 'province',
        marketType: 'pasar_tradisional',
        unit: 'kg',
        priceRp: 40000,
        observedDate: '2026-12-04',
        fetchedAt: '2026-12-05T00:00:00Z',
        provenance: 'demo_simulation',
        valid: true,
      },
      {
        id: 'o-a2',
        provider: 'demo_simulator',
        commodityId: 'com_7',
        commodityLabel: 'Daging Ayam Ras Segar',
        regionKey: 'province:Banten',
        regionName: 'Banten',
        regionLevel: 'province',
        marketType: 'pasar_tradisional',
        unit: 'kg',
        priceRp: 48000,
        observedDate: '2026-12-05',
        fetchedAt: '2026-12-05T00:00:00Z',
        provenance: 'demo_simulation',
        valid: true,
      },
      {
        id: 'o-b1',
        provider: 'demo_simulator',
        commodityId: 'com_21',
        commodityLabel: 'Gula Pasir Lokal',
        regionKey: 'province:Banten',
        regionName: 'Banten',
        regionLevel: 'province',
        marketType: 'pasar_tradisional',
        unit: 'kg',
        priceRp: 20000,
        observedDate: '2026-12-04',
        fetchedAt: '2026-12-05T00:00:00Z',
        provenance: 'demo_simulation',
        valid: true,
      },
      {
        id: 'o-b2',
        provider: 'demo_simulator',
        commodityId: 'com_21',
        commodityLabel: 'Gula Pasir Lokal',
        regionKey: 'province:Banten',
        regionName: 'Banten',
        regionLevel: 'province',
        marketType: 'pasar_tradisional',
        unit: 'kg',
        priceRp: 17000,
        observedDate: '2026-12-05',
        fetchedAt: '2026-12-05T00:00:00Z',
        provenance: 'demo_simulation',
        valid: true,
      },
    ];
    const proxyEval = evaluateMarketRiskAlerts({
      business: putra.business,
      mode: 'demo',
      observations: obsRiseAndDrop,
      ingredients: proxyIngs,
      priceEntries: putra.priceEntries,
      products: putra.products,
      recipeItems: putra.recipeItems,
      existingAlerts: [],
      todayJakarta: today,
    });
    expect(proxyEval.newAlerts).toHaveLength(1);
    expect(proxyEval.newAlerts[0]?.productImpacts[0]?.trendOnly).toBe(true);
    expect(proxyEval.newAlerts[0]?.productImpacts[0]?.projectedHppRp).toBeNull();
    expect(proxyEval.priceDropInsights).toHaveLength(1);
    expect(proxyEval.priceDropInsights[0]?.changePct).toBe(-15);

    // Simulator: ingredient % adjustment + target_margin / maintain_price objectives + profit vs volume series
    const baseRes = createFrozenBaseline({
      product: putra.products[0]!,
      recipeItems: putra.recipeItems,
      ingredients: putra.ingredients,
      priceEntries: putra.priceEntries,
      dailyVolume: 60,
      dailyOperatingExpenseRp: 50000,
      targetMarginPct: 45,
    });
    expect(baseRes.ok).toBe(true);
    if (baseRes.ok) {
      const simRes = evaluateScenarioCandidates({
        baseline: baseRes.baseline,
        objective: 'target_margin',
        product: putra.products[0]!,
        recipeItems: putra.recipeItems,
        ingredients: putra.ingredients,
        priceEntries: putra.priceEntries,
        candidates: [
          {
            id: 'c-stress',
            label: 'Stres ayam +20%',
            sellingPriceRp: 12000,
            dailyVolume: 60,
            dailyOperatingExpenseRp: 50000,
            ingredientPriceAdjustmentsPct: { 'ing-putra-ayam': 20 },
            manualHppOverrideRp: null,
          },
          {
            id: 'c-maintain',
            label: 'Harga naik Rp13k',
            sellingPriceRp: 13000,
            dailyVolume: 55,
            dailyOperatingExpenseRp: 50000,
            ingredientPriceAdjustmentsPct: {},
            manualHppOverrideRp: null,
          },
        ],
      });
      expect(simRes.find((r) => r.candidateId === 'c-stress')?.hppPerPortionRp).toBe(6900);
      expect(simRes.find((r) => r.candidateId === 'c-maintain')?.meetsTargetMargin).toBe(true);

      const chartPts = buildProfitVsVolumeSeries(baseRes.baseline, simRes);
      expect(chartPts.length).toBeGreaterThan(4);
      expect(chartPts.some((p) => p.volume === 60)).toBe(true);

      // maintain_price objective & ingredientPriceOverridesRp & invalid baseline guards
      const maintRes = evaluateScenarioCandidates({
        baseline: baseRes.baseline,
        objective: 'maintain_price',
        product: putra.products[0]!,
        recipeItems: putra.recipeItems,
        ingredients: putra.ingredients,
        priceEntries: putra.priceEntries,
        candidates: [
          {
            id: 'c-a',
            label: 'Naik harga',
            sellingPriceRp: 13000,
            dailyVolume: 60,
            dailyOperatingExpenseRp: 50000,
            ingredientPriceAdjustmentsPct: {},
            manualHppOverrideRp: null,
          },
          {
            id: 'c-b',
            label: 'Tetap harga + override Rp44k',
            sellingPriceRp: 12000,
            dailyVolume: 60,
            dailyOperatingExpenseRp: 50000,
            ingredientPriceAdjustmentsPct: { 'ing-putra-ayam': 20 }, // must NOT double-adjust over override!
            ingredientPriceOverridesRp: { 'ing-putra-ayam': 44000 },
            manualHppOverrideRp: null,
          },
        ],
      });
      const keptPrice = maintRes.find((r) => r.candidateId === 'c-b')!;
      expect(keptPrice.rank).toBe(1);
      expect(keptPrice.hppPerPortionRp).toBe(6700); // override won cleanly without stacking +20%
    }

    // Invalid baseline volume / expense / incomplete HPP
    expect(
      createFrozenBaseline({
        product: putra.products[0]!,
        recipeItems: putra.recipeItems,
        ingredients: putra.ingredients,
        priceEntries: putra.priceEntries,
        dailyVolume: -5,
        dailyOperatingExpenseRp: 0,
        targetMarginPct: null,
      }).ok
    ).toBe(false);
    expect(
      createFrozenBaseline({
        product: putra.products[0]!,
        recipeItems: putra.recipeItems,
        ingredients: putra.ingredients,
        priceEntries: putra.priceEntries,
        dailyVolume: 10,
        dailyOperatingExpenseRp: -100,
        targetMarginPct: null,
      }).ok
    ).toBe(false);
    expect(
      createFrozenBaseline({
        product: putra.products[0]!,
        recipeItems: [],
        ingredients: putra.ingredients,
        priceEntries: putra.priceEntries,
        dailyVolume: 10,
        dailyOperatingExpenseRp: 0,
        targetMarginPct: null,
      }).ok
    ).toBe(false);
    expect(
      calculateMinVolumeForTargetProfit({
        targetOperatingProfitRp: -100000,
        operatingExpenseRp: 10000,
        sellingPriceRp: 12000,
        hppPerPortionRp: 6000,
      })
    ).toBe(0);

    // Risk Radar additional branches: incomplete product, missing daily volume, conflicting duplicate dates, below-threshold rise, stale manual signal
    const incompleteRiskEval = evaluateMarketRiskAlerts({
      business: putra.business,
      mode: 'demo',
      observations: obsRiseAndDrop,
      ingredients: putra.ingredients,
      priceEntries: [], // no prices -> incomplete HPP
      products: [{ ...putra.products[0]!, assumedDailyVolume: null }],
      recipeItems: putra.recipeItems,
      existingAlerts: [],
      todayJakarta: today,
    });
    expect(incompleteRiskEval.newAlerts[0]?.productImpacts[0]?.incomplete).toBe(true);

    const noVolumeRiskEval = evaluateMarketRiskAlerts({
      business: { ...putra.business, targetMarginPct: null },
      mode: 'demo',
      observations: obsRiseAndDrop,
      ingredients: putra.ingredients,
      priceEntries: putra.priceEntries,
      products: [{ ...putra.products[0]!, assumedDailyVolume: null }],
      recipeItems: putra.recipeItems,
      existingAlerts: [],
      todayJakarta: today,
    });
    expect(noVolumeRiskEval.newAlerts[0]?.productImpacts[0]?.dailyProfitDeltaRp).toBeNull();
    expect(noVolumeRiskEval.newAlerts[0]?.productImpacts[0]?.deltaProfitPerPortionRp).toBe(-400);

    const oldManualEntries = putra.priceEntries.map((pe) => ({
      ...pe,
      actualDate: '2026-11-01',
    }));
    const staleSignalList = generateHealthSignals({
      business: putra.business,
      summary: calculateFinancialSummary({
        businessId: PUTRA_BUSINESS_ID,
        sales: [],
        purchases: [],
        expenses: [],
        cashAdjustments: [],
        startDate: today,
        endDate: today,
      }),
      alerts: noVolumeRiskEval.newAlerts,
      ingredients: putra.ingredients,
      priceEntries: oldManualEntries,
      todayJakarta: today,
    });
    expect(staleSignalList.some((s) => s.id === 'insufficient_data')).toBe(true);
    expect(staleSignalList.some((s) => s.id === 'active_cost_risks')).toBe(true);
    expect(staleSignalList.some((s) => s.id === 'stale_manual_prices')).toBe(true);
  });
});
