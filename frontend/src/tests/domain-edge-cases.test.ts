import { describe, expect, it } from 'vitest';
import {
  buildDailyTrendSeries,
  calculateFinancialSummary,
  calculateProductContributions,
  generateHealthSignals,
  resolvePeriodRange,
} from '../domain/finance';
import {
  computeRelativePriceChangePct,
  evaluateActualCostUpdateAlert,
  evaluateMarketRiskAlerts,
} from '../domain/riskRadar';
import {
  buildProfitVsVolumeSeries,
  calculateMinVolumeForTargetProfit,
  createFrozenBaseline,
  evaluateScenarioCandidates,
} from '../domain/simulator';
import {
  createPutraDemoSeed,
  createRaniDemoSeed,
  PUTRA_BUSINESS_ID,
} from '../repositories/demoSeeds';
import type {
  Alert,
  Expense,
  Ingredient,
  Observation,
  Product,
  RecipeItem,
  Sale,
  ScenarioCandidateInput,
} from '../domain/types';

function makeObs(overrides: Partial<Observation>): Observation {
  return {
    id: `obs-${Math.random().toString(36).slice(2, 7)}`,
    provider: 'pihps_aggregator',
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
    provenance: 'live',
    valid: true,
    ...overrides,
  };
}

describe('Section 5 — Edge Cases & Branch Coverage for riskRadar.ts (BR14–BR16, BR22)', () => {
  it('computeRelativePriceChangePct handles valid, zero, negative, and non-finite inputs', () => {
    expect(computeRelativePriceChangePct(40000, 48000)).toBe(20);
    expect(computeRelativePriceChangePct(40000, 36000)).toBe(-10);
    expect(computeRelativePriceChangePct(0, 48000)).toBeNull();
    expect(computeRelativePriceChangePct(40000, 0)).toBeNull();
    expect(computeRelativePriceChangePct(-100, 48000)).toBeNull();
    expect(computeRelativePriceChangePct(Number.NaN, 48000)).toBeNull();
    expect(computeRelativePriceChangePct(40000, Number.POSITIVE_INFINITY)).toBeNull();
  });

  it('handles local freshness guard, invalid obs, wrong region, conflicting dates, below-threshold, priceDropInsights, and demo separation', () => {
    const today = '2026-12-05';
    const seed = createPutraDemoSeed(today);
    const localBiz = { ...seed.business, mode: 'local' as const, priceAlertThresholdPct: 5 };

    const observations: Observation[] = [
      // Invalid & non-positive prices -> skipped
      makeObs({ valid: false, priceRp: 40000 }),
      makeObs({ priceRp: 0 }),
      makeObs({ priceRp: -1000 }),
      // Demo observation in local mode -> skipped (BR22)
      makeObs({ provenance: 'demo_simulation', observedDate: '2026-12-05', priceRp: 55000 }),
      // Too old (>3 calendar days) & future date -> skipped
      makeObs({ observedDate: '2026-11-30', priceRp: 40000 }),
      makeObs({ observedDate: '2026-12-07', priceRp: 50000 }),
      // Wrong region -> ignored
      makeObs({ regionKey: 'province:Jawa Tengah', observedDate: '2026-12-04', priceRp: 40000 }),
      makeObs({ regionKey: 'province:Jawa Tengah', observedDate: '2026-12-05', priceRp: 55000 }),
      // Conflicting duplicate prices on same date -> rejected, leaving only 1 unambiguous date -> skipped
      makeObs({ commodityId: 'com_10', observedDate: '2026-12-04', priceRp: 28000 }),
      makeObs({ commodityId: 'com_10', observedDate: '2026-12-04', priceRp: 29000 }),
      makeObs({ commodityId: 'com_10', observedDate: '2026-12-05', priceRp: 35000 }),
      // Below threshold (+2.5% < 5%) -> no alert
      makeObs({ commodityId: 'com_1', observedDate: '2026-12-04', priceRp: 14000 }),
      makeObs({ commodityId: 'com_1', observedDate: '2026-12-05', priceRp: 14350 }),
      // Price drop (-10% <= -5%) -> goes to priceDropInsights, NEVER newAlerts (F05.1)
      makeObs({
        commodityId: 'com_17',
        commodityLabel: 'Minyak Goreng Curah',
        observedDate: '2026-12-04',
        priceRp: 20000,
      }),
      makeObs({
        commodityId: 'com_17',
        commodityLabel: 'Minyak Goreng Curah',
        observedDate: '2026-12-05',
        priceRp: 18000,
      }),
      // Unmapped commodity spike (+20% on com_99) -> 0 matched ingredients -> skipped
      makeObs({ commodityId: 'com_99', observedDate: '2026-12-04', priceRp: 10000 }),
      makeObs({ commodityId: 'com_99', observedDate: '2026-12-05', priceRp: 12000 }),
    ];

    const res = evaluateMarketRiskAlerts({
      business: localBiz,
      mode: 'local',
      observations,
      ingredients: seed.ingredients,
      priceEntries: seed.priceEntries,
      products: seed.products,
      recipeItems: seed.recipeItems,
      existingAlerts: [],
      todayJakarta: today,
    });

    expect(res.newAlerts).toHaveLength(0);
    expect(res.skippedStaleOrInvalidCount).toBe(6);
    expect(res.priceDropInsights).toHaveLength(1);
    expect(res.priceDropInsights[0]?.commodityId).toBe('com_17');
    expect(res.priceDropInsights[0]?.changePct).toBe(-10);

    // Demo mode must ignore live provenance observations
    const demoIgnoreLive = evaluateMarketRiskAlerts({
      business: seed.business,
      mode: 'demo',
      observations: [
        makeObs({ provenance: 'live', observedDate: '2026-12-04', priceRp: 40000 }),
        makeObs({ provenance: 'live', observedDate: '2026-12-05', priceRp: 50000 }),
      ],
      ingredients: seed.ingredients,
      priceEntries: seed.priceEntries,
      products: seed.products,
      recipeItems: seed.recipeItems,
      existingAlerts: [],
      todayJakarta: today,
    });
    expect(demoIgnoreLive.newAlerts).toHaveLength(0);
  });

  it('handles proxy trend-only, unit-dimension mismatch trend-only, incomplete product, negative projected margin (critical), missing daily volume, and multi-product sorting', () => {
    const today = '2026-12-05';
    const seed = createPutraDemoSeed(today);
    const localBiz = {
      ...seed.business,
      mode: 'local' as const,
      targetMarginPct: 40,
      priceAlertThresholdPct: 5,
    };

    // 1. Proxy ingredient (com_10) + Unit-mismatched direct ingredient (minyak in 'l' vs 'kg' com_17)
    const proxyIng: Ingredient = {
      id: 'ing-proxy',
      businessId: PUTRA_BUSINESS_ID,
      name: 'Bumbu proxy telur',
      baseUnit: 'kg',
      mappingType: 'proxy',
      commodityId: 'com_10',
      commodityLabel: 'Telur Ayam Ras',
      confirmedAt: '2026-12-01T00:00:00Z',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    };
    const mismatchIng: Ingredient = {
      id: 'ing-oil-l',
      businessId: PUTRA_BUSINESS_ID,
      name: 'Minyak Literan',
      baseUnit: 'l',
      mappingType: 'direct',
      commodityId: 'com_17',
      commodityLabel: 'Minyak Goreng Curah',
      confirmedAt: '2026-12-01T00:00:00Z',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    };

    // Extra products: (a) incomplete product (missing price), (b) negative-margin product (price <= projected HPP), (c) product without assumedDailyVolume & moderate warning
    const prodIncomplete: Product = {
      ...seed.products[0]!,
      id: 'prod-incomplete',
      name: 'Mi Ayam Incomplete',
      sellingPriceRp: 12000,
    };
    const prodLoss: Product = {
      ...seed.products[0]!,
      id: 'prod-loss',
      name: 'Mi Ayam Promo Rugi',
      sellingPriceRp: 2500, // chicken alone is 2000 -> +30% shock = 2600 -> grossProfit <= 0 (critical!)
      assumedDailyVolume: 10,
      targetMarginPct: null,
    };
    const prodNoVol: Product = {
      ...seed.products[0]!,
      id: 'prod-novol',
      name: 'Mi Ayam Premium Tanpa Vol',
      sellingPriceRp: 25000, // high margin even after shock -> warning (not critical)
      assumedDailyVolume: null,
      targetMarginPct: 40,
    };

    const extraRecipes: RecipeItem[] = [
      // Incomplete product references chicken + unpriced ingredient
      {
        id: 'ri-inc-1',
        businessId: PUTRA_BUSINESS_ID,
        productId: 'prod-incomplete',
        ingredientId: 'ing-putra-ayam',
        quantity: 50,
        unit: 'g',
      },
      {
        id: 'ri-inc-2',
        businessId: PUTRA_BUSINESS_ID,
        productId: 'prod-incomplete',
        ingredientId: 'ing-proxy', // no price entry!
        quantity: 10,
        unit: 'g',
      },
      // Loss product uses 50g chicken -> 2000 -> +30% = 2600 > 2500 sell price
      {
        id: 'ri-loss',
        businessId: PUTRA_BUSINESS_ID,
        productId: 'prod-loss',
        ingredientId: 'ing-putra-ayam',
        quantity: 50,
        unit: 'g',
      },
      // No-volume product uses 50g chicken + proxy + mismatch oil
      {
        id: 'ri-novol-1',
        businessId: PUTRA_BUSINESS_ID,
        productId: 'prod-novol',
        ingredientId: 'ing-putra-ayam',
        quantity: 50,
        unit: 'g',
      },
      {
        id: 'ri-novol-2',
        businessId: PUTRA_BUSINESS_ID,
        productId: 'prod-novol',
        ingredientId: 'ing-oil-l',
        quantity: 50,
        unit: 'ml',
      },
    ];

    const extraPrices = [
      ...seed.priceEntries,
      {
        id: 'pe-oil',
        businessId: PUTRA_BUSINESS_ID,
        ingredientId: 'ing-oil-l',
        kind: 'purchase' as const,
        quantity: 1,
        purchaseUnit: 'l' as const,
        totalPriceRp: 18000,
        unitPricePerBaseRp: 18000,
        actualDate: today,
        recordedAt: '2026-12-05T00:00:00Z',
      },
    ];

    // Add price for proxy only in a second product test; here test oil unit mismatch + chicken multi-product
    const obs: Observation[] = [
      makeObs({ commodityId: 'com_7', observedDate: '2026-12-04', priceRp: 40000 }),
      makeObs({ commodityId: 'com_7', observedDate: '2026-12-05', priceRp: 52000 }), // +30%
      makeObs({
        commodityId: 'com_17',
        commodityLabel: 'Minyak Goreng Curah',
        unit: 'kg',
        observedDate: '2026-12-04',
        priceRp: 16000,
      }),
      makeObs({
        commodityId: 'com_17',
        commodityLabel: 'Minyak Goreng Curah',
        unit: 'kg',
        observedDate: '2026-12-05',
        priceRp: 19200, // +20%
      }),
    ];

    const res = evaluateMarketRiskAlerts({
      business: localBiz,
      mode: 'local',
      observations: obs,
      ingredients: [...seed.ingredients, proxyIng, mismatchIng],
      priceEntries: extraPrices,
      products: [...seed.products, prodIncomplete, prodLoss, prodNoVol],
      recipeItems: [...seed.recipeItems, ...extraRecipes],
      existingAlerts: [],
      todayJakarta: today,
    });

    const chickenAlert = res.newAlerts.find((a) => a.ingredientId === 'ing-putra-ayam')!;
    expect(chickenAlert).toBeDefined();
    expect(chickenAlert.severity).toBe('critical');
    expect(chickenAlert.sourceSnapshot.source).toContain('PIHPS');

    const lossImpact = chickenAlert.productImpacts.find((p) => p.productId === 'prod-loss')!;
    expect(lossImpact.severity).toBe('critical');
    expect(lossImpact.projectedGrossProfitPerPortionRp).toBeLessThanOrEqual(0);

    const noVolImpact = chickenAlert.productImpacts.find((p) => p.productId === 'prod-novol')!;
    expect(noVolImpact.severity).toBe('warning');
    expect(noVolImpact.assumedDailyVolume).toBeNull();
    expect(noVolImpact.dailyProfitDeltaRp).toBeNull();
    expect(noVolImpact.assumptions.some((a) => a.includes('Volume harian belum diisi'))).toBe(true);

    const incImpact = chickenAlert.productImpacts.find((p) => p.productId === 'prod-incomplete')!;
    expect(incImpact.incomplete).toBe(true);
    expect(incImpact.severity).toBe('info');

    // Unit-dimension mismatch produces trend-only info alert
    const oilAlert = res.newAlerts.find((a) => a.ingredientId === 'ing-oil-l')!;
    expect(oilAlert).toBeDefined();
    expect(oilAlert.severity).toBe('info');
    expect(oilAlert.productImpacts[0]?.trendOnly).toBe(true);
    expect(oilAlert.productImpacts[0]?.trendOnlyReason).toContain('tidak sepadan');

    // Proxy mapping with complete price produces proxy trend-only alert
    const proxyRes = evaluateMarketRiskAlerts({
      business: localBiz,
      mode: 'local',
      observations: [
        makeObs({ commodityId: 'com_10', commodityLabel: 'Telur Ayam Ras', observedDate: '2026-12-04', priceRp: 25000 }),
        makeObs({ commodityId: 'com_10', commodityLabel: 'Telur Ayam Ras', observedDate: '2026-12-05', priceRp: 30000 }),
      ],
      ingredients: [proxyIng],
      priceEntries: [
        {
          id: 'pe-proxy',
          businessId: PUTRA_BUSINESS_ID,
          ingredientId: 'ing-proxy',
          kind: 'purchase' as const,
          quantity: 1,
          purchaseUnit: 'kg' as const,
          totalPriceRp: 25000,
          unitPricePerBaseRp: 25000,
          actualDate: today,
          recordedAt: '2026-12-05T00:00:00Z',
        },
      ],
      products: [prodNoVol],
      recipeItems: [
        {
          id: 'ri-p',
          businessId: PUTRA_BUSINESS_ID,
          productId: prodNoVol.id,
          ingredientId: proxyIng.id,
          quantity: 100,
          unit: 'g',
        },
      ],
      existingAlerts: [],
      todayJakarta: today,
    });
    expect(proxyRes.newAlerts).toHaveLength(1);
    expect(proxyRes.newAlerts[0]?.productImpacts[0]?.trendOnlyReason).toContain('proxy');
  });

  it('evaluateActualCostUpdateAlert handles no-change, invalid price, dedup, unreferenced ingredient, incomplete recipe, price drop (info), and warning/null-volume branches', () => {
    const today = '2026-12-05';
    const seed = createPutraDemoSeed(today);
    const chicken = seed.ingredients.find((i) => i.id === 'ing-putra-ayam')!;

    // Same price -> null
    expect(
      evaluateActualCostUpdateAlert({
        business: seed.business,
        ingredient: chicken,
        previousPriceRp: 40000,
        newPriceRp: 40000,
        previousDate: '2026-12-01',
        currentDate: today,
        eventId: 'ev-same',
        products: seed.products,
        recipeItems: seed.recipeItems,
        ingredients: seed.ingredients,
        priceEntries: seed.priceEntries,
        existingAlerts: [],
      })
    ).toBeNull();

    // Invalid previous price (0) -> null
    expect(
      evaluateActualCostUpdateAlert({
        business: seed.business,
        ingredient: chicken,
        previousPriceRp: 0,
        newPriceRp: 44000,
        previousDate: '2026-12-01',
        currentDate: today,
        eventId: 'ev-zero',
        products: seed.products,
        recipeItems: seed.recipeItems,
        ingredients: seed.ingredients,
        priceEntries: seed.priceEntries,
        existingAlerts: [],
      })
    ).toBeNull();

    // No referencing recipe -> null
    expect(
      evaluateActualCostUpdateAlert({
        business: seed.business,
        ingredient: chicken,
        previousPriceRp: 40000,
        newPriceRp: 44000,
        previousDate: '2026-12-01',
        currentDate: today,
        eventId: 'ev-noref',
        products: seed.products,
        recipeItems: [],
        ingredients: seed.ingredients,
        priceEntries: seed.priceEntries,
        existingAlerts: [],
      })
    ).toBeNull();

    // Price decrease (40k -> 36k) -> info severity alert
    const dropAlert = evaluateActualCostUpdateAlert({
      business: { ...seed.business, referenceRegion: null, locationText: null },
      ingredient: chicken,
      previousPriceRp: 40000,
      newPriceRp: 36000,
      previousDate: '2026-12-01',
      currentDate: today,
      eventId: 'ev-drop',
      products: [{ ...seed.products[0]!, assumedDailyVolume: null }],
      recipeItems: seed.recipeItems,
      ingredients: seed.ingredients,
      priceEntries: seed.priceEntries,
      existingAlerts: [],
    });
    expect(dropAlert).not.toBeNull();
    expect(dropAlert?.severity).toBe('info');
    expect(dropAlert?.sourceSnapshot.regionKey).toBe('local');
    expect(dropAlert?.sourceSnapshot.regionLabel).toBe('Lokal');
    expect(dropAlert?.productImpacts[0]?.dailyProfitDeltaRp).toBeNull();

    // Duplicate eventId -> null
    expect(
      evaluateActualCostUpdateAlert({
        business: seed.business,
        ingredient: chicken,
        previousPriceRp: 40000,
        newPriceRp: 36000,
        previousDate: '2026-12-01',
        currentDate: today,
        eventId: 'ev-drop',
        products: seed.products,
        recipeItems: seed.recipeItems,
        ingredients: seed.ingredients,
        priceEntries: seed.priceEntries,
        existingAlerts: [dropAlert!],
      })
    ).toBeNull();

    // Incomplete product only -> impacts empty -> returns null
    expect(
      evaluateActualCostUpdateAlert({
        business: seed.business,
        ingredient: chicken,
        previousPriceRp: 40000,
        newPriceRp: 44000,
        previousDate: '2026-12-01',
        currentDate: today,
        eventId: 'ev-inc',
        products: seed.products,
        recipeItems: seed.recipeItems,
        ingredients: seed.ingredients,
        priceEntries: [], // all other ingredients missing prices!
        existingAlerts: [],
      })
    ).toBeNull();
  });
});

describe('Section 5 — Edge Cases & Branch Coverage for simulator.ts (BR18–BR19)', () => {
  it('validates baseline rejections, break-even edge cases, manual/ingredient overrides without double-adjust, all ranking objectives, and Profit vs Volume series', () => {
    const today = '2026-12-05';
    const seed = createPutraDemoSeed(today);
    const prod = seed.products[0]!;

    // Baseline invalid inputs
    expect(
      createFrozenBaseline({
        product: prod,
        recipeItems: seed.recipeItems,
        ingredients: seed.ingredients,
        priceEntries: seed.priceEntries,
        dailyVolume: -5,
        dailyOperatingExpenseRp: 50000,
        targetMarginPct: 45,
      }).ok
    ).toBe(false);

    expect(
      createFrozenBaseline({
        product: prod,
        recipeItems: seed.recipeItems,
        ingredients: seed.ingredients,
        priceEntries: seed.priceEntries,
        dailyVolume: 60,
        dailyOperatingExpenseRp: -10,
        targetMarginPct: 45,
      }).ok
    ).toBe(false);

    expect(
      createFrozenBaseline({
        product: prod,
        recipeItems: [], // incomplete HPP!
        ingredients: seed.ingredients,
        priceEntries: seed.priceEntries,
        dailyVolume: 60,
        dailyOperatingExpenseRp: 50000,
        targetMarginPct: 45,
      }).ok
    ).toBe(false);

    // Break-even edge cases (BR18)
    expect(
      calculateMinVolumeForTargetProfit({
        targetOperatingProfitRp: 100000,
        operatingExpenseRp: 50000,
        sellingPriceRp: 6500,
        hppPerPortionRp: 6500, // contribution = 0 -> null
      })
    ).toBeNull();

    expect(
      calculateMinVolumeForTargetProfit({
        targetOperatingProfitRp: -60000,
        operatingExpenseRp: 50000, // requiredGross = -10000 <= 0 -> 0
        sellingPriceRp: 12000,
        hppPerPortionRp: 6500,
      })
    ).toBe(0);

    // Valid baseline with sellingPrice = 0 test edge case & normal baseline
    const zeroSellRes = createFrozenBaseline({
      product: { ...prod, sellingPriceRp: 0 },
      recipeItems: seed.recipeItems,
      ingredients: seed.ingredients,
      priceEntries: seed.priceEntries,
      dailyVolume: 10,
      dailyOperatingExpenseRp: 0,
      targetMarginPct: null,
    });
    expect(zeroSellRes.ok).toBe(true);
    if (zeroSellRes.ok) {
      expect(zeroSellRes.baseline.grossMarginPct).toBeNull();
    }

    const baseRes = createFrozenBaseline({
      product: prod,
      recipeItems: seed.recipeItems,
      ingredients: seed.ingredients,
      priceEntries: seed.priceEntries,
      dailyVolume: 60,
      dailyOperatingExpenseRp: 50000,
      targetMarginPct: 48,
    });
    expect(baseRes.ok).toBe(true);
    if (!baseRes.ok) return;

    const candidates: ScenarioCandidateInput[] = [
      {
        id: 'c-manual',
        label: 'Manual HPP Override',
        sellingPriceRp: 12000,
        dailyVolume: 60,
        dailyOperatingExpenseRp: 50000,
        ingredientPriceAdjustmentsPct: { 'ing-putra-ayam': 50 }, // ignored because manual override active!
        manualHppOverrideRp: 6000, // margin = 50% >= 48% target, price maintained!
      },
      {
        id: 'c-override-nodouble',
        label: 'Explicit Rp Override + Ignored Pct + Negative Pct',
        sellingPriceRp: 13000,
        dailyVolume: 55,
        dailyOperatingExpenseRp: 50000,
        ingredientPriceOverridesRp: { 'ing-putra-ayam': 48000 }, // explicit override takes precedence
        ingredientPriceAdjustmentsPct: {
          'ing-putra-ayam': 20, // skipped (already overridden!)
          'ing-putra-mi': -10, // negative pct branch
          'ing-zero-noop': 0, // zero pct skipped
          'ing-unknown': 15, // unknown id skipped
        },
        manualHppOverrideRp: null,
      },
      {
        id: 'c-zero-price',
        label: 'Zero Sell Price (Below HPP)',
        sellingPriceRp: 0,
        dailyVolume: 10,
        dailyOperatingExpenseRp: 50000,
        ingredientPriceAdjustmentsPct: {},
        manualHppOverrideRp: null,
      },
    ];

    // 1. Objective: target_margin
    const targetMarginRes = evaluateScenarioCandidates({
      baseline: baseRes.baseline,
      candidates,
      objective: 'target_margin',
      product: prod,
      recipeItems: seed.recipeItems,
      ingredients: seed.ingredients,
      priceEntries: seed.priceEntries,
    });
    const manualRes = targetMarginRes.find((r) => r.candidateId === 'c-manual')!;
    expect(manualRes.hppSource).toBe('manual_override');
    expect(manualRes.hppPerPortionRp).toBe(6000);
    expect(manualRes.meetsTargetMargin).toBe(true);
    expect(manualRes.rank).toBe(1);

    const zeroRes = targetMarginRes.find((r) => r.candidateId === 'c-zero-price')!;
    expect(zeroRes.grossMarginPct).toBeNull();
    expect(zeroRes.isSellingBelowOrEqualHpp).toBe(true);
    expect(zeroRes.minVolumeToMatchBaseline).toBeNull();

    // 2. Objective: maintain_price (with tie-break between identical candidates)
    const maintainRes = evaluateScenarioCandidates({
      baseline: baseRes.baseline,
      candidates: [
        candidates[1]!,
        candidates[0]!,
        { ...candidates[0]!, id: 'c-manual-b' }, // tie profit & maintained price -> sorted by candidateId
      ],
      objective: 'maintain_price',
      product: prod,
      recipeItems: seed.recipeItems,
      ingredients: seed.ingredients,
      priceEntries: seed.priceEntries,
    });
    expect(maintainRes.find((r) => r.candidateId === 'c-manual')?.rank).toBe(1);
    expect(maintainRes.find((r) => r.candidateId === 'c-manual-b')?.rank).toBe(2);

    // 3. Incomplete recalc fallback warning branch (empty priceEntries + empty recipeItems)
    const incompleteRecalc = evaluateScenarioCandidates({
      baseline: baseRes.baseline,
      candidates: [candidates[1]!],
      objective: 'max_operating_profit',
      product: prod,
      recipeItems: [],
      ingredients: seed.ingredients,
      priceEntries: [],
    });
    expect(incompleteRecalc[0]?.hppPerPortionRp).toBe(baseRes.baseline.hppPerPortionRp);
    expect(incompleteRecalc[0]?.warnings.some((w) => w.includes('HPP baseline'))).toBe(true);

    // 4. buildProfitVsVolumeSeries
    const series = buildProfitVsVolumeSeries(baseRes.baseline, targetMarginRes);
    expect(series.length).toBeGreaterThan(5);
    expect(series[0]?.volume).toBe(0);
    expect(series[0]?.baselineProfitRp).toBe(-50000);
  });
});

describe('Section 5 — Edge Cases & Branch Coverage for finance.ts (BR07–BR10, BR13, BR24)', () => {
  it('covers all resolvePeriodRange presets (incl. inverted custom), productionCashPayments, daily trend, product contributions, and all health signals', () => {
    const today = '2026-12-05';
    expect(resolvePeriodRange('today', today).startDate).toBe(today);
    expect(resolvePeriodRange('7d', today).startDate).toBe('2026-11-29');
    expect(resolvePeriodRange('30d', today).startDate).toBe('2026-11-06');
    expect(resolvePeriodRange('this_month', today).startDate).toBe('2026-12-01');
    expect(resolvePeriodRange('custom', today, { startDate: '2026-12-01', endDate: '2026-12-05' }).startDate).toBe('2026-12-01');
    // Inverted custom range auto-swaps
    const swapped = resolvePeriodRange('custom', today, { startDate: '2026-12-05', endDate: '2026-12-01' });
    expect(swapped.startDate).toBe('2026-12-01');
    expect(swapped.endDate).toBe('2026-12-05');
    // Empty custom defaults to today
    expect(resolvePeriodRange('custom', today).startDate).toBe(today);

    const rani = createRaniDemoSeed(today);
    const expensesWithProdCash: Expense[] = [
      ...rani.expenses,
      {
        id: 'exp-prod-cash',
        businessId: rani.business.id,
        date: today,
        type: 'productionCashPayment',
        category: 'Bayar Kas Produksi',
        amountRp: 20000,
        createdAt: '2026-12-05T10:00:00Z',
      },
    ];
    const summaryWithAllCashDrivers = calculateFinancialSummary({
      businessId: rani.business.id,
      sales: rani.sales,
      purchases: rani.purchases,
      expenses: expensesWithProdCash,
      cashAdjustments: [
        {
          id: 'adj-draw-rani',
          businessId: rani.business.id,
          date: today,
          direction: 'out',
          amountRp: 15000,
          reason: 'draw',
          createdAt: '2026-12-05T11:00:00Z',
        },
      ],
      startDate: today,
      endDate: today,
    });
    // production_cash reduces cashflow, NOT operating profit (BR08/BR09)
    expect(summaryWithAllCashDrivers.estimatedOperatingProfitRp).toBe(90000);
    expect(summaryWithAllCashDrivers.productionCashPaymentsRp).toBe(20000);
    expect(summaryWithAllCashDrivers.netCashflowRp).toBe(-80000 - 20000 - 15000);

    // Health signals: profit>0 & cash<0 (all 4 cash drivers), margin_below_target, active_cost_risks (critical + warning), stale manual price
    const oldManualIng: Ingredient = {
      id: 'ing-old-manual',
      businessId: rani.business.id,
      name: 'Gelas Cup',
      baseUnit: 'pcs',
      mappingType: 'manual',
      createdAt: '2026-10-01T00:00:00Z',
      updatedAt: '2026-10-01T00:00:00Z',
    };
    const oldManualPrice = {
      id: 'pe-old-manual',
      businessId: rani.business.id,
      ingredientId: 'ing-old-manual',
      kind: 'purchase' as const,
      quantity: 100,
      purchaseUnit: 'pcs' as const,
      totalPriceRp: 40000,
      unitPricePerBaseRp: 400,
      actualDate: '2026-11-01', // 34 days old > 14 days stale threshold
      recordedAt: '2026-11-01T00:00:00Z',
    };
    const fakeAlert: Alert = {
      id: 'al-crit',
      businessId: rani.business.id,
      mode: 'demo',
      dedupKey: 'k1',
      type: 'market_reference',
      severity: 'critical',
      ingredientId: 'ing-old-manual',
      ingredientName: 'Gelas Cup',
      mappingType: 'manual',
      sourceSnapshot: {
        source: 'Simulasi',
        marketType: 'pasar_tradisional',
        regionKey: 'province:Jawa Tengah',
        regionLabel: 'Jawa Tengah',
        previousDate: '2026-12-04',
        currentDate: today,
        previousPriceRp: 400,
        currentPriceRp: 500,
        changePct: 25,
        provenance: 'demo_simulation',
        unit: 'pcs',
      },
      productImpacts: [],
      status: 'unread',
      createdAt: '2026-12-05T00:00:00Z',
      updatedAt: '2026-12-05T00:00:00Z',
    };

    const signals = generateHealthSignals({
      business: { ...rani.business, targetMarginPct: 75 }, // higher than 60% -> triggers margin_below_target
      summary: summaryWithAllCashDrivers,
      alerts: [fakeAlert],
      ingredients: [...rani.ingredients, oldManualIng],
      priceEntries: [...rani.priceEntries, oldManualPrice],
      todayJakarta: today,
    });
    expect(signals.some((s) => s.id === 'profit_positive_cash_negative')).toBe(true);
    expect(signals.find((s) => s.id === 'profit_positive_cash_negative')?.explanation).toContain('pembayaran kas produksi');
    expect(signals.find((s) => s.id === 'profit_positive_cash_negative')?.explanation).toContain('pengambilan/kas keluar lain');
    expect(signals.some((s) => s.id === 'margin_below_target')).toBe(true);
    expect(signals.find((s) => s.id === 'active_cost_risks')?.severity).toBe('critical');
    expect(signals.some((s) => s.id === 'stale_manual_prices')).toBe(true);

    // Negative operating profit + warning-only alert + insufficient data
    const negSummary = calculateFinancialSummary({
      businessId: rani.business.id,
      sales: rani.sales,
      purchases: [],
      expenses: [
        {
          id: 'exp-huge',
          businessId: rani.business.id,
          date: today,
          type: 'operating',
          category: 'Sewa',
          amountRp: 200000, // gross 120k - 200k = -80k operating profit!
          createdAt: '2026-12-05T10:00:00Z',
        },
      ],
      cashAdjustments: [],
      startDate: today,
      endDate: today,
    });
    const negSignals = generateHealthSignals({
      business: rani.business,
      summary: negSummary,
      alerts: [{ ...fakeAlert, severity: 'warning' }],
      ingredients: [],
      priceEntries: [],
      todayJakarta: today,
    });
    expect(negSignals.some((s) => s.id === 'negative_operating_profit')).toBe(true);
    expect(negSignals.find((s) => s.id === 'active_cost_risks')?.severity).toBe('warning');

    const emptySignals = generateHealthSignals({
      business: rani.business,
      summary: calculateFinancialSummary({
        businessId: rani.business.id,
        sales: [],
        purchases: [],
        expenses: [],
        cashAdjustments: [],
        startDate: today,
        endDate: today,
      }),
      alerts: [],
      ingredients: [],
      priceEntries: [],
      todayJakarta: today,
    });
    expect(emptySignals.some((s) => s.id === 'insufficient_data')).toBe(true);

    // buildDailyTrendSeries across 3 days
    const trend = buildDailyTrendSeries({
      businessId: rani.business.id,
      sales: rani.sales,
      purchases: rani.purchases,
      expenses: rani.expenses,
      cashAdjustments: [],
      startDate: '2026-12-03',
      endDate: '2026-12-05',
    });
    expect(trend).toHaveLength(3);
    expect(trend[0]?.hasTransaction).toBe(false);
    expect(trend[2]?.hasTransaction).toBe(true);

    // calculateProductContributions: aggregates multiple sales, excludes incomplete, handles tie-break & zero revenue
    const multiSales: Sale[] = [
      {
        id: 'ms1',
        businessId: 'b1',
        date: today,
        productId: 'p-b',
        productNameSnapshot: 'Menu B',
        quantity: 2,
        sellPriceRpSnapshot: 10000,
        hppRpSnapshot: 5000,
        calculationVersion: '2.0.0',
        paymentMethod: 'cash',
        createdAt: '2026-12-05T08:00:00Z',
      },
      {
        id: 'ms2',
        businessId: 'b1',
        date: today,
        productId: 'p-b',
        productNameSnapshot: 'Menu B',
        quantity: 2,
        sellPriceRpSnapshot: 10000,
        hppRpSnapshot: 5000,
        calculationVersion: '2.0.0',
        paymentMethod: 'cash',
        createdAt: '2026-12-05T09:00:00Z',
      },
      {
        id: 'ms3',
        businessId: 'b1',
        date: today,
        productId: 'p-a',
        productNameSnapshot: 'Menu A (Tie Profit)',
        quantity: 4,
        sellPriceRpSnapshot: 10000,
        hppRpSnapshot: 5000, // same 20k gross profit -> tie-break by productId 'p-a' before 'p-b'
        calculationVersion: '2.0.0',
        paymentMethod: 'cash',
        createdAt: '2026-12-05T10:00:00Z',
      },
      {
        id: 'ms4',
        businessId: 'b1',
        date: today,
        productId: 'p-inc',
        productNameSnapshot: 'Incomplete',
        quantity: 5,
        sellPriceRpSnapshot: 10000,
        hppRpSnapshot: 5000,
        calculationVersion: '2.0.0',
        paymentMethod: 'cash',
        createdAt: '2026-12-05T11:00:00Z',
      },
      {
        id: 'ms5',
        businessId: 'b1',
        date: today,
        productId: 'p-zero',
        productNameSnapshot: 'Promo Gratis',
        quantity: 1,
        sellPriceRpSnapshot: 0,
        hppRpSnapshot: 0,
        calculationVersion: '2.0.0',
        paymentMethod: 'cash',
        createdAt: '2026-12-05T12:00:00Z',
      },
      {
        id: 'ms6',
        businessId: 'other-biz', // cross-profile ignored
        date: today,
        productId: 'p-other',
        productNameSnapshot: 'Other',
        quantity: 10,
        sellPriceRpSnapshot: 50000,
        hppRpSnapshot: 10000,
        calculationVersion: '2.0.0',
        paymentMethod: 'cash',
        createdAt: '2026-12-05T12:00:00Z',
      },
    ];

    const contrib = calculateProductContributions({
      businessId: 'b1',
      sales: multiSales,
      products: [],
      incompleteProductIds: new Set(['p-inc']),
      startDate: today,
      endDate: today,
    });
    expect(contrib.map((c) => c.productId)).toEqual(['p-a', 'p-b', 'p-zero']);
    expect(contrib.find((c) => c.productId === 'p-b')?.unitsSold).toBe(4);
    expect(contrib.find((c) => c.productId === 'p-zero')?.weightedMarginPct).toBeNull();
  });

  it('Phase 1 Final (Sections 7 & 9): 7-day cumulative price change, profit-impact alert prioritization, supplier_unchanged resolution, and data-grounded health signals', async () => {
    const { updateAlertStatusState } = await import('../repositories/useCases');
    const { createInitialAppState } = await import('../repositories/demoSeeds');

    const today = '2026-12-05';
    const seed = createPutraDemoSeed(today);
    const localBiz = { ...seed.business, mode: 'local' as const, priceAlertThresholdPct: 5 };

    // Add a minor ingredient (minyak goreng, only 5g per portion) that jumps +30%,
    // vs major ingredient (ayam, 50g per portion) that jumps +10% (much larger daily profit impact!).
    const minorOil: Ingredient = {
      id: 'ing-minor-oil',
      businessId: PUTRA_BUSINESS_ID,
      name: 'Minyak Goreng Minor',
      baseUnit: 'kg',
      mappingType: 'direct',
      commodityId: 'com_18',
      commodityLabel: 'Minyak Goreng Kemasan',
      confirmedAt: '2026-12-01T00:00:00Z',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    };
    const minorOilPrice = {
      id: 'pe-minor-oil',
      businessId: PUTRA_BUSINESS_ID,
      ingredientId: 'ing-minor-oil',
      kind: 'purchase' as const,
      quantity: 1,
      purchaseUnit: 'kg' as const,
      totalPriceRp: 18000,
      unitPricePerBaseRp: 18000,
      actualDate: '2026-12-01',
      recordedAt: '2026-12-01T00:00:00Z',
    };
    const minorOilRecipe: RecipeItem = {
      id: 'ri-minor-oil',
      businessId: PUTRA_BUSINESS_ID,
      productId: seed.products[0]!.id,
      ingredientId: 'ing-minor-oil',
      quantity: 5, // tiny 5g per portion -> 30% of Rp90 = only Rp27/portion (-Rp1.620/day)
      unit: 'g',
    };

    const obsWith7d: Observation[] = [
      // Chicken: 7 days ago Rp36.000 -> yesterday Rp40.000 -> today Rp44.000 (+10% latest, +22.22% 7-day cumulative!)
      // 10% of 50g*40k = Rp200/portion = -Rp12.000/day
      makeObs({ commodityId: 'com_7', observedDate: '2026-11-29', priceRp: 36000 }),
      makeObs({ commodityId: 'com_7', observedDate: '2026-12-04', priceRp: 40000 }),
      makeObs({ commodityId: 'com_7', observedDate: '2026-12-05', priceRp: 44000 }),
      // Minor oil: +30% latest (no 7d history -> sevenDayChangePct should be null!)
      makeObs({ commodityId: 'com_18', commodityLabel: 'Minyak Goreng Kemasan', observedDate: '2026-12-04', priceRp: 18000 }),
      makeObs({ commodityId: 'com_18', commodityLabel: 'Minyak Goreng Kemasan', observedDate: '2026-12-05', priceRp: 23400 }),
    ];

    const res = evaluateMarketRiskAlerts({
      business: localBiz,
      mode: 'local',
      observations: obsWith7d,
      ingredients: [...seed.ingredients, minorOil],
      priceEntries: [...seed.priceEntries, minorOilPrice],
      products: seed.products,
      recipeItems: [...seed.recipeItems, minorOilRecipe],
      existingAlerts: [],
      todayJakarta: today,
    });

    expect(res.newAlerts).toHaveLength(2);
    // Major profit-impact alert (chicken -Rp12.000/day) MUST rank BEFORE higher-% minor oil (-Rp1.620/day)!
    expect(res.newAlerts[0]?.ingredientId).toBe('ing-putra-ayam');
    expect(res.newAlerts[0]?.sourceSnapshot.sevenDayChangePct).toBeCloseTo(22.22, 1);
    expect(res.newAlerts[1]?.ingredientId).toBe('ing-minor-oil');
    expect(res.newAlerts[1]?.sourceSnapshot.sevenDayChangePct).toBeNull();

    // Section 7.5: Marking supplier_unchanged preserves alert as resolved history & NEVER mutates actual prices!
    const init = createInitialAppState(today);
    const withAlert = { ...init, alerts: [...init.alerts, res.newAlerts[0]!] };
    const afterUnchanged = updateAlertStatusState(
      withAlert,
      PUTRA_BUSINESS_ID,
      res.newAlerts[0]!.id,
      'resolved',
      'supplier_unchanged'
    );
    const resolvedAlert = afterUnchanged.alerts.find((a) => a.id === res.newAlerts[0]!.id);
    expect(resolvedAlert?.status).toBe('resolved');
    expect(resolvedAlert?.resolutionAction).toBe('supplier_unchanged');
    expect(afterUnchanged.priceEntries).toEqual(init.priceEntries);

    // Section 9: Health signals specific data-grounded text & empty-data honesty
    const emptySignals = generateHealthSignals({
      business: localBiz,
      summary: calculateFinancialSummary({
        businessId: PUTRA_BUSINESS_ID,
        sales: [],
        purchases: [],
        expenses: [],
        cashAdjustments: [],
        startDate: today,
        endDate: today,
      }),
      alerts: [],
      ingredients: seed.ingredients,
      priceEntries: seed.priceEntries,
      todayJakarta: today,
    });
    expect(emptySignals[0]?.title).toContain('Belum cukup data untuk menilai kondisi usaha Anda');

    const activeRiskSignals = generateHealthSignals({
      business: localBiz,
      summary: calculateFinancialSummary({
        businessId: PUTRA_BUSINESS_ID,
        sales: seed.sales,
        purchases: seed.purchases,
        expenses: seed.expenses,
        cashAdjustments: seed.cashAdjustments,
        startDate: '2026-12-01',
        endDate: today,
      }),
      alerts: [res.newAlerts[0]!],
      ingredients: seed.ingredients,
      priceEntries: seed.priceEntries,
      todayJakarta: today,
    });
    const riskSig = activeRiskSignals.find((s) => s.id === 'active_cost_risks');
    expect(riskSig?.explanation).toMatch(/daging ayam/i);
    expect(riskSig?.explanation).toContain('perkiraan laba harian berkurang Rp12.000');
  });
});
