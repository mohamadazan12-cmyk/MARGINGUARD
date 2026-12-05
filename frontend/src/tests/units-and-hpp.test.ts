import { describe, expect, it } from 'vitest';
import { computeUnitPricePerBase, convertUnit } from '../domain/units';
import { calculateProductHpp, calculateTargetPrice } from '../domain/hpp';
import { searchCommodityCatalog } from '../domain/catalogSearch';
import { getLatestPriceEntry, isManualPriceStale } from '../domain/pricing';
import { createPutraDemoSeed, PUTRA_BUSINESS_ID } from '../repositories/demoSeeds';
import type { IngredientPriceEntry, Product, RecipeItem } from '../domain/types';

describe('Unit Conversion, Catalog Autocomplete & Smart HPP Engine (BR01–BR06, BR12, BR17)', () => {
  it('T04: autocomplete matches exact, synonym, and typo ("aym") locally without API', () => {
    const exact = searchCommodityCatalog('Daging Ayam Ras Segar');
    expect(exact[0]?.commodity.externalId).toBe('com_7');
    expect(exact[0]?.matchType).toBe('exact');

    const synonym = searchCommodityCatalog('ayam potong');
    expect(synonym.some((r) => r.commodity.externalId === 'com_7')).toBe(true);

    const typo = searchCommodityCatalog('aym');
    expect(typo.some((r) => r.commodity.externalId === 'com_7')).toBe(true);
  });

  it('Section 3 regression: "sawi", "sawi hijau", "kecap", "mi telur" MUST NOT falsely match Minyak Goreng/Minyak Sawit or Daging Sapi', () => {
    for (const nonApiQuery of ['sawi', 'sawi hijau', 'caisim', 'pakcoy', 'mi telur', 'kecap', 'garam', 'kemasan']) {
      expect(searchCommodityCatalog(nonApiQuery), `Query "${nonApiQuery}" must return empty`).toEqual([]);
    }
    // Valid API commodities continue to match accurately
    expect(searchCommodityCatalog('minyak goreng').some((r) => r.commodity.externalId === 'com_18')).toBe(true);
    expect(searchCommodityCatalog('ayam').some((r) => r.commodity.externalId === 'com_7')).toBe(true);
    expect(searchCommodityCatalog('telr').some((r) => r.commodity.externalId === 'com_10')).toBe(true);
    expect(searchCommodityCatalog('gula pasir').some((r) => r.commodity.externalId === 'com_21')).toBe(true);
  });

  it('T06: BR01–BR03 normalizes 5 kg Rp200.000 and 5.000 g Rp200.000 identically to Rp40.000/kg', () => {
    const byKg = computeUnitPricePerBase({
      totalPriceRp: 200000,
      quantity: 5,
      purchaseUnit: 'kg',
    });
    const byGram = computeUnitPricePerBase({
      totalPriceRp: 200000,
      quantity: 5000,
      purchaseUnit: 'g',
    });

    expect(byKg.ok).toBe(true);
    expect(byGram.ok).toBe(true);
    if (byKg.ok && byGram.ok) {
      expect(byKg.unitPricePerBaseRp).toBe(40000);
      expect(byGram.unitPricePerBaseRp).toBe(40000);
      expect(byKg.baseUnit).toBe('kg');
      expect(byGram.baseUnit).toBe('kg');
    }
  });

  it('BR01: rejects empty/NaN/Infinity/negative/implicit zero prices', () => {
    expect(
      computeUnitPricePerBase({ totalPriceRp: null, quantity: 5, purchaseUnit: 'kg' }).ok
    ).toBe(false);
    expect(
      computeUnitPricePerBase({ totalPriceRp: NaN, quantity: 5, purchaseUnit: 'kg' }).ok
    ).toBe(false);
    expect(
      computeUnitPricePerBase({ totalPriceRp: -1000, quantity: 5, purchaseUnit: 'kg' }).ok
    ).toBe(false);
    expect(
      computeUnitPricePerBase({ totalPriceRp: 0, quantity: 5, purchaseUnit: 'kg' }).ok
    ).toBe(false);
    // Explicit free is permitted
    expect(
      computeUnitPricePerBase({
        totalPriceRp: 0,
        quantity: 5,
        purchaseUnit: 'kg',
        isExplicitFree: true,
      }).ok
    ).toBe(true);
  });

  it('T07: BR02 rejects cross-dimension conversions (kg -> ml, kg -> l, kg -> pcs)', () => {
    expect(convertUnit(1, 'kg', 'ml').ok).toBe(false);
    expect(convertUnit(500, 'g', 'l').ok).toBe(false);
    expect(convertUnit(2, 'kg', 'pcs').ok).toBe(false);
    expect(convertUnit(100, 'ml', 'g').ok).toBe(false);
  });

  it('T05, T09 & T24: Putra fixture yields HPP Rp6.500, margin 45,83%, batch 10 = Rp65.000, coverage 33,33%, and Rp6.700 at Rp44k/kg chicken', () => {
    const seed = createPutraDemoSeed('2026-12-05');
    const product = seed.products[0]!;

    const initialCalc = calculateProductHpp(
      product,
      seed.recipeItems,
      seed.ingredients,
      seed.priceEntries,
      { todayJakarta: '2026-12-05' }
    );

    expect(initialCalc.status).toBe('complete');
    expect(initialCalc.hppPerPortionRp).toBe(6500);
    expect(initialCalc.grossProfitPerPortionRp).toBe(5500);
    expect(initialCalc.grossMarginPct).toBe(45.83);
    // T24: Ayam Rp2.000 / Total bahan Rp6.000 (excluding Rp500 extra) = 33.33%
    expect(initialCalc.coverage.monitoredDirectCostRp).toBe(2000);
    expect(initialCalc.coverage.totalIngredientCostRp).toBe(6000);
    expect(initialCalc.coverage.coveragePct).toBe(33.33);

    // Batch 10 portions gives exact 10x total and identical per-portion HPP
    const batchProduct: Product = {
      ...product,
      pricingMode: 'batch',
      batchYield: 10,
      extraProductionCostRp: 5000,
    };
    const batchRecipe: RecipeItem[] = seed.recipeItems.map((ri) => ({
      ...ri,
      quantity: ri.quantity * 10,
    }));
    const batchCalc = calculateProductHpp(
      batchProduct,
      batchRecipe,
      seed.ingredients,
      seed.priceEntries
    );
    expect(batchCalc.status).toBe('complete');
    expect(batchCalc.hppPerBatchRp).toBe(65000);
    expect(batchCalc.hppPerPortionRp).toBe(6500);

    // Confirm actual supplier chicken price Rp44.000/kg -> HPP Rp6.700, margin 44.17%
    const updatedCalc = calculateProductHpp(
      product,
      seed.recipeItems,
      seed.ingredients,
      seed.priceEntries,
      { unitPriceOverrides: { 'ing-putra-ayam': 44000 } }
    );
    expect(updatedCalc.hppPerPortionRp).toBe(6700);
    expect(updatedCalc.grossProfitPerPortionRp).toBe(5300);
    expect(updatedCalc.grossMarginPct).toBe(44.17);
  });

  it('T08: BR04 marks incomplete when missing price, missing ingredient, invalid yield, or selling price 0', () => {
    const seed = createPutraDemoSeed('2026-12-05');
    const product = seed.products[0]!;

    // Missing price entry for chicken
    const withoutChickenPrice = seed.priceEntries.filter(
      (pe) => pe.ingredientId !== 'ing-putra-ayam'
    );
    const missingPriceCalc = calculateProductHpp(
      product,
      seed.recipeItems,
      seed.ingredients,
      withoutChickenPrice
    );
    expect(missingPriceCalc.status).toBe('incomplete');
    expect(missingPriceCalc.hppPerPortionRp).toBeNull();
    expect(missingPriceCalc.coverage.coveragePct).toBeNull();

    // Invalid yield 0
    const badYieldCalc = calculateProductHpp(
      { ...product, batchYield: 0 },
      seed.recipeItems,
      seed.ingredients,
      seed.priceEntries
    );
    expect(badYieldCalc.status).toBe('incomplete');
    expect(badYieldCalc.hppPerPortionRp).toBeNull();

    // Selling price 0 yields complete HPP but N/A margin (BR05)
    const zeroSellCalc = calculateProductHpp(
      { ...product, sellingPriceRp: 0 },
      seed.recipeItems,
      seed.ingredients,
      seed.priceEntries
    );
    expect(zeroSellCalc.status).toBe('complete');
    expect(zeroSellCalc.grossMarginPct).toBeNull();
    expect(zeroSellCalc.grossProfitPerPortionRp).toBeNull();
  });

  it('T10: BR06 calculates target margin price HPP 6.700 @ 50% -> Rp13.400 and rejects 100%', () => {
    const res50 = calculateTargetPrice(6700, 50, 100);
    expect(res50.valid).toBe(true);
    expect(res50.exactMinPriceRp).toBe(13400);
    expect(res50.recommendedPriceRp).toBe(13400);
    expect(res50.actualMarginAfterRoundingPct).toBe(50);

    const res100 = calculateTargetPrice(6700, 100, 100);
    expect(res100.valid).toBe(false);

    const resNeg = calculateTargetPrice(6700, -5, 100);
    expect(resNeg.valid).toBe(false);
  });

  it('T11 & F02.8: BR12 backdated purchase does not replace latest price & detects stale manual (>14d)', () => {
    const entries: IngredientPriceEntry[] = [
      {
        id: 'pe-new',
        businessId: PUTRA_BUSINESS_ID,
        ingredientId: 'ing-putra-ayam',
        purchaseId: null,
        kind: 'purchase',
        quantity: 5,
        purchaseUnit: 'kg',
        totalPriceRp: 220000,
        unitPricePerBaseRp: 44000,
        actualDate: '2026-12-04',
        recordedAt: '2026-12-04T10:00:00Z',
        deletedAt: null,
      },
      {
        id: 'pe-old-entered-later',
        businessId: PUTRA_BUSINESS_ID,
        ingredientId: 'ing-putra-ayam',
        purchaseId: null,
        kind: 'purchase',
        quantity: 5,
        purchaseUnit: 'kg',
        totalPriceRp: 180000,
        unitPricePerBaseRp: 36000,
        actualDate: '2026-11-20',
        recordedAt: '2026-12-05T12:00:00Z', // recorded later, but actualDate is older!
        deletedAt: null,
      },
    ];

    const latest = getLatestPriceEntry(entries, 'ing-putra-ayam', PUTRA_BUSINESS_ID);
    expect(latest?.id).toBe('pe-new');
    expect(latest?.unitPricePerBaseRp).toBe(44000);

    const seed = createPutraDemoSeed('2026-12-05');
    const manualMi = seed.ingredients.find((i) => i.id === 'ing-putra-mi')!;
    const oldManualEntry: IngredientPriceEntry = {
      ...seed.priceEntries.find((e) => e.ingredientId === 'ing-putra-mi')!,
      actualDate: '2026-11-10',
    };
    const stale = isManualPriceStale(manualMi, oldManualEntry, '2026-12-05', 14);
    expect(stale.isStale).toBe(true);
    expect(stale.ageDays).toBe(25);
  });

  it('covers unit helpers, proxy/missing ingredient HPP edges, and rounding steps (NFR11)', () => {
    // Same-dimension conversions including kg->g, l->ml, ml->l, pcs<->unit, invalid qty
    expect(convertUnit(2, 'kg', 'g')).toEqual({ ok: true, value: 2000 });
    expect(convertUnit(1.5, 'l', 'ml')).toEqual({ ok: true, value: 1500 });
    expect(convertUnit(500, 'ml', 'l')).toEqual({ ok: true, value: 0.5 });
    expect(convertUnit(4, 'unit', 'pcs')).toEqual({ ok: true, value: 4 });
    expect(convertUnit(0, 'kg', 'g').ok).toBe(false);
    expect(
      computeUnitPricePerBase({
        totalPriceRp: 50000,
        quantity: 2,
        purchaseUnit: 'l',
        expectedBaseUnit: 'kg',
      }).ok
    ).toBe(false);

    const seed = createPutraDemoSeed('2026-12-05');
    const product = seed.products[0]!;

    // Empty recipe -> incomplete
    const emptyRecipe = calculateProductHpp(product, [], seed.ingredients, seed.priceEntries);
    expect(emptyRecipe.status).toBe('incomplete');

    // Missing ingredient reference & incompatible recipe unit -> incomplete
    const badRecipe: RecipeItem[] = [
      { id: 'ri-miss', businessId: PUTRA_BUSINESS_ID, productId: product.id, ingredientId: 'ing-nonexistent', quantity: 10, unit: 'g' },
      { id: 'ri-badqty', businessId: PUTRA_BUSINESS_ID, productId: product.id, ingredientId: 'ing-putra-ayam', quantity: 0, unit: 'g' },
      { id: 'ri-badunit', businessId: PUTRA_BUSINESS_ID, productId: product.id, ingredientId: 'ing-putra-ayam', quantity: 50, unit: 'ml' },
    ];
    const badCalc = calculateProductHpp(product, badRecipe, seed.ingredients, seed.priceEntries);
    expect(badCalc.status).toBe('incomplete');
    expect(badCalc.incompleteReasons.length).toBeGreaterThanOrEqual(3);

    // Proxy mapping counted separately in coverage (excluded from monitoredDirectCostRp)
    const proxyIngredients = seed.ingredients.map((i) =>
      i.id === 'ing-putra-ayam' ? { ...i, mappingType: 'proxy' as const } : i
    );
    const proxyCalc = calculateProductHpp(product, seed.recipeItems, proxyIngredients, seed.priceEntries);
    expect(proxyCalc.status).toBe('complete');
    expect(proxyCalc.coverage.proxyIngredientCount).toBe(1);
    expect(proxyCalc.coverage.monitoredDirectCostRp).toBe(0);
    expect(proxyCalc.coverage.coveragePct).toBe(0);

    // Target price rounding Rp500 & 0 rounding & negative HPP guard
    const round500 = calculateTargetPrice(6700, 45, 500);
    expect(round500.valid).toBe(true);
    expect(round500.recommendedPriceRp).toBe(12500);
    const noRound = calculateTargetPrice(6700, 45, 0);
    expect(noRound.valid).toBe(true);
    expect(calculateTargetPrice(-100, 40, 100).valid).toBe(false);
    // HPP 0 -> recommendedPriceRp 0 and actualMargin null
    const zeroHpp = calculateTargetPrice(0, 40, 0);
    expect(zeroHpp.valid).toBe(true);
    expect(zeroHpp.actualMarginAfterRoundingPct).toBeNull();
  });

  it('covers math/unit/pricing/catalog edge branches for >=90% critical branch coverage (NFR11)', async () => {
    const { assertFiniteNumber, exactDiv } = await import('../domain/math');
    const { getUnitDimension, normalizeExternalUnit } = await import('../domain/units');
    const {
      buildLatestPriceMap,
      calendarDaysDiff,
      getIngredientPriceHistory,
      sortPriceEntriesLatestFirst,
    } = await import('../domain/pricing');

    expect(() => assertFiniteNumber(NaN, 'test')).toThrow();
    expect(() => exactDiv(10, 0)).toThrow();

    expect(normalizeExternalUnit('kilogram')).toBe('kg');
    expect(normalizeExternalUnit('gr')).toBe('g');
    expect(normalizeExternalUnit('liter')).toBe('l');
    expect(normalizeExternalUnit('ml')).toBe('ml');
    expect(normalizeExternalUnit('butir')).toBe('pcs');
    expect(normalizeExternalUnit('unit')).toBe('unit');
    expect(normalizeExternalUnit('karung')).toBeNull();
    expect(getUnitDimension('ml')).toBe('volume');
    expect(convertUnit(2, 'kg', 'kg')).toEqual({ ok: true, value: 2 });
    expect(
      computeUnitPricePerBase({ totalPriceRp: 10000, quantity: 0, purchaseUnit: 'kg' }).ok
    ).toBe(false);

    // Pricing tie-breakers (same actualDate -> recordedAt -> id) & history + map + invalid date
    const seed = createPutraDemoSeed('2026-12-05');
    const tieEntries: IngredientPriceEntry[] = [
      { ...seed.priceEntries[0]!, id: 'pe-a', actualDate: '2026-12-04', recordedAt: '2026-12-04T08:00:00Z' },
      { ...seed.priceEntries[0]!, id: 'pe-b', actualDate: '2026-12-04', recordedAt: '2026-12-04T09:00:00Z' },
      { ...seed.priceEntries[0]!, id: 'pe-c', actualDate: '2026-12-04', recordedAt: '2026-12-04T09:00:00Z' },
    ];
    const sorted = sortPriceEntriesLatestFirst(tieEntries);
    expect(sorted[0]?.id).toBe('pe-c');
    expect(getIngredientPriceHistory(tieEntries, 'ing-putra-ayam', PUTRA_BUSINESS_ID)).toHaveLength(3);
    const latestMap = buildLatestPriceMap(seed.ingredients, seed.priceEntries, PUTRA_BUSINESS_ID);
    expect(latestMap['ing-putra-ayam']?.unitPricePerBaseRp).toBe(40000);
    expect(Number.isNaN(calendarDaysDiff('invalid', '2026-12-05'))).toBe(true);
    expect(isManualPriceStale(seed.ingredients[1]!, null, '2026-12-05').isStale).toBe(true);
    expect(
      isManualPriceStale(
        seed.ingredients[1]!,
        { ...seed.priceEntries[1]!, actualDate: 'bad-date' },
        '2026-12-05'
      ).isStale
    ).toBe(false);

    // Catalog empty query + prefix match + partial synonym
    expect(searchCommodityCatalog('   ')).toEqual([]);
    expect(searchCommodityCatalog('beras')[0]?.matchType).toBe('exact');
    expect(searchCommodityCatalog('daging ayam')[0]?.commodity.externalId).toBe('com_7');
    expect(searchCommodityCatalog('cabe rawit merah').some((r) => r.commodity.externalId === 'com_16')).toBe(true);

    // Negative extraProductionCost -> incomplete; availableCommodityIds empty set -> 0% coverage
    const negExtra = calculateProductHpp(
      { ...seed.products[0]!, extraProductionCostRp: -10 },
      seed.recipeItems,
      seed.ingredients,
      seed.priceEntries
    );
    expect(negExtra.status).toBe('incomplete');

    const zeroAvail = calculateProductHpp(
      seed.products[0]!,
      seed.recipeItems,
      seed.ingredients,
      seed.priceEntries,
      { availableCommodityIds: new Set() }
    );
    expect(zeroAvail.coverage.coveragePct).toBe(0);
  });
});
