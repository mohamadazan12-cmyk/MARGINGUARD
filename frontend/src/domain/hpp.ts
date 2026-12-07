import type {
  Ingredient,
  IngredientPriceEntry,
  MappingType,
  PersistedAppState,
  Product,
  RecipeItem,
  Unit,
} from './types';
import { exactMul, exactSum, roundRp, roundToDecimals } from './math';
import { areUnitsCompatible, convertUnit, normalizeExternalUnit } from './units';
import { getJakartaToday, getLatestPriceEntry, isManualPriceStale } from './pricing';

export interface RecipeItemCostBreakdown {
  recipeItemId: string;
  ingredientId: string;
  ingredientName: string;
  quantity: number;
  unit: Unit;
  baseUnit: Ingredient['baseUnit'] | null;
  mappingType: MappingType | 'missing';
  unitPricePerBaseRp: number | null;
  itemCostBatchRp: number | null;
  itemCostPerPortionRp: number | null;
  valid: boolean;
  error?: string;
  isStaleManual?: boolean;
  hasValidReferenceMapping: boolean;
}

export interface ProductCoverageInfo {
  status: 'available' | 'na';
  monitoredDirectCostRp: number;
  directMappedCostRp: number;
  proxyCostRp: number;
  manualCostRp: number;
  staleManualCostRp: number;
  totalIngredientCostRp: number;
  coveragePct: number | null;
  monitoredIngredientCount: number;
  proxyIngredientCount: number;
  manualIngredientCount: number;
  staleManualIngredientCount: number;
}

export interface ProductHppCalculation {
  productId: string;
  productName: string;
  status: 'complete' | 'incomplete';
  incompleteReasons: string[];
  batchYield: number;
  extraProductionCostRp: number;
  ingredientSubtotalBatchRp: number | null;
  hppPerBatchRp: number | null;
  hppPerPortionRp: number | null;
  hppPerPortionExact: number | null;
  sellingPriceRp: number;
  grossProfitPerPortionRp: number | null;
  grossMarginPct: number | null;
  items: RecipeItemCostBreakdown[];
  coverage: ProductCoverageInfo;
  costBasisLabel: string;
}

export interface CalculateHppOptions {
  /** Optional unit price overrides keyed by ingredientId (Rp per baseUnit) — used for risk projection or simulation without mutating state */
  unitPriceOverrides?: Record<string, number>;
  /** Optional recipe quantity overrides keyed by recipeItemId — used in simulator */
  recipeQuantityOverrides?: Record<string, number>;
  /** Optional date YYYY-MM-DD to evaluate historical HPP */
  asOfDate?: string;
  /** Today in Asia/Jakarta for stale manual price check */
  todayJakarta?: string;
  /** Manual price stale threshold days (default 14) */
  manualStaleDays?: number;
  /** Optional set of commodityIds that currently have valid/available reference observations */
  availableCommodityIds?: Set<string>;
}

/**
 * BR03, BR04, BR05, BR17: Pure deterministic HPP & Market Cost Coverage engine.
 * Never publishes partial subtotals as final HPP when any item or yield is invalid.
 */
export function calculateProductHpp(
  product: Product,
  recipeItems: RecipeItem[],
  ingredients: Ingredient[],
  priceEntries: IngredientPriceEntry[],
  options: CalculateHppOptions = {}
): ProductHppCalculation {
  const todayJakarta = options.todayJakarta ?? getJakartaToday();
  const staleDays = options.manualStaleDays ?? 14;
  const incompleteReasons: string[] = [];

  const validYield = Number.isInteger(product.batchYield) && product.batchYield > 0;
  if (!validYield) {
    incompleteReasons.push('Jumlah porsi resep harus bilangan bulat lebih dari 0.');
  }

  if (!Number.isFinite(product.extraProductionCostRp) || product.extraProductionCostRp < 0) {
    incompleteReasons.push('Biaya produksi tambahan tidak valid.');
  }

  const productItems = recipeItems.filter(
    (item) => item.productId === product.id && item.businessId === product.businessId
  );

  if (productItems.length === 0) {
    incompleteReasons.push('Resep belum memiliki bahan baku (BR04).');
  }

  const ingredientById = new Map(
    ingredients
      .filter((ing) => ing.businessId === product.businessId)
      .map((ing) => [ing.id, ing])
  );

  const breakdown: RecipeItemCostBreakdown[] = [];
  let monitoredDirectCost = 0;
  let directMappedCost = 0;
  let proxyCost = 0;
  let manualCost = 0;
  let staleManualCost = 0;
  let monitoredCount = 0;
  let proxyCount = 0;
  let manualCount = 0;
  let staleManualCount = 0;

  for (const item of productItems) {
    const qty = options.recipeQuantityOverrides?.[item.id] ?? item.quantity;
    const ing = ingredientById.get(item.ingredientId);

    if (!ing) {
      const msg = `Bahan (${item.ingredientId}) tidak ditemukan atau bukan milik profil ini.`;
      incompleteReasons.push(msg);
      breakdown.push({
        recipeItemId: item.id,
        ingredientId: item.ingredientId,
        ingredientName: 'Bahan tidak ditemukan',
        quantity: qty,
        unit: item.unit,
        baseUnit: null,
        mappingType: 'missing',
        unitPricePerBaseRp: null,
        itemCostBatchRp: null,
        itemCostPerPortionRp: null,
        valid: false,
        error: msg,
        hasValidReferenceMapping: false,
      });
      continue;
    }

    if (!Number.isFinite(qty) || qty <= 0) {
      const msg = `Takaran "${ing.name}" harus lebih besar dari 0.`;
      incompleteReasons.push(msg);
      breakdown.push({
        recipeItemId: item.id,
        ingredientId: ing.id,
        ingredientName: ing.name,
        quantity: qty,
        unit: item.unit,
        baseUnit: ing.baseUnit,
        mappingType: ing.mappingType,
        unitPricePerBaseRp: null,
        itemCostBatchRp: null,
        itemCostPerPortionRp: null,
        valid: false,
        error: msg,
        hasValidReferenceMapping: false,
      });
      continue;
    }

    const converted = convertUnit(qty, item.unit, ing.baseUnit);
    if (!converted.ok) {
      const msg = `"${ing.name}": ${converted.error}`;
      incompleteReasons.push(msg);
      breakdown.push({
        recipeItemId: item.id,
        ingredientId: ing.id,
        ingredientName: ing.name,
        quantity: qty,
        unit: item.unit,
        baseUnit: ing.baseUnit,
        mappingType: ing.mappingType,
        unitPricePerBaseRp: null,
        itemCostBatchRp: null,
        itemCostPerPortionRp: null,
        valid: false,
        error: msg,
        hasValidReferenceMapping: false,
      });
      continue;
    }

    const latestEntry = getLatestPriceEntry(
      priceEntries,
      ing.id,
      product.businessId,
      options.asOfDate
    );
    const overridePrice = options.unitPriceOverrides?.[ing.id];
    const effectiveUnitPrice =
      overridePrice !== undefined
        ? overridePrice
        : latestEntry !== null
          ? latestEntry.unitPricePerBaseRp
          : null;

    if (effectiveUnitPrice === null || !Number.isFinite(effectiveUnitPrice) || effectiveUnitPrice < 0) {
      const msg = `Harga beli "${ing.name}" belum tercatat.`;
      incompleteReasons.push(msg);
      breakdown.push({
        recipeItemId: item.id,
        ingredientId: ing.id,
        ingredientName: ing.name,
        quantity: qty,
        unit: item.unit,
        baseUnit: ing.baseUnit,
        mappingType: ing.mappingType,
        unitPricePerBaseRp: null,
        itemCostBatchRp: null,
        itemCostPerPortionRp: null,
        valid: false,
        error: msg,
        hasValidReferenceMapping: false,
      });
      continue;
    }

    const itemCostExact = exactMul(converted.value, effectiveUnitPrice);
    const itemCostPerPortion = validYield ? itemCostExact / product.batchYield : null;

    // Check valid direct reference mapping compatibility (BR17)
    const commUnit = ing.commodityUnit ? normalizeExternalUnit(ing.commodityUnit) : null;
    const unitMatchesCommodity = commUnit ? areUnitsCompatible(ing.baseUnit, commUnit) : false;
    const hasConfirmedDirectMapping =
      ing.mappingType === 'direct' &&
      Boolean(ing.commodityId) &&
      Boolean(ing.confirmedAt) &&
      unitMatchesCommodity;

    const hasAvailableMarketData =
      hasConfirmedDirectMapping &&
      (!options.availableCommodityIds || options.availableCommodityIds.has(ing.commodityId!));

    const staleCheck = isManualPriceStale(ing, latestEntry, todayJakarta, staleDays);

    if (hasConfirmedDirectMapping) {
      directMappedCost = exactSum([directMappedCost, itemCostExact]);
      if (hasAvailableMarketData) {
        monitoredDirectCost = exactSum([monitoredDirectCost, itemCostExact]);
        monitoredCount += 1;
      }
    } else if (ing.mappingType === 'proxy') {
      proxyCost = exactSum([proxyCost, itemCostExact]);
      proxyCount += 1;
    } else {
      manualCost = exactSum([manualCost, itemCostExact]);
      manualCount += 1;
      if (staleCheck.isStale) {
        staleManualCost = exactSum([staleManualCost, itemCostExact]);
        staleManualCount += 1;
      }
    }

    breakdown.push({
      recipeItemId: item.id,
      ingredientId: ing.id,
      ingredientName: ing.name,
      quantity: qty,
      unit: item.unit,
      baseUnit: ing.baseUnit,
      mappingType: ing.mappingType,
      unitPricePerBaseRp: effectiveUnitPrice,
      itemCostBatchRp: roundRp(itemCostExact),
      itemCostPerPortionRp: itemCostPerPortion !== null ? roundRp(itemCostPerPortion) : null,
      valid: true,
      isStaleManual: staleCheck.isStale,
      hasValidReferenceMapping: hasAvailableMarketData,
    });
  }

  const isComplete = incompleteReasons.length === 0 && breakdown.every((b) => b.valid);

  if (!isComplete) {
    return {
      productId: product.id,
      productName: product.name,
      status: 'incomplete',
      incompleteReasons,
      batchYield: product.batchYield,
      extraProductionCostRp: product.extraProductionCostRp,
      ingredientSubtotalBatchRp: null,
      hppPerBatchRp: null,
      hppPerPortionRp: null,
      hppPerPortionExact: null,
      sellingPriceRp: product.sellingPriceRp,
      grossProfitPerPortionRp: null,
      grossMarginPct: null,
      items: breakdown,
      coverage: {
        status: 'na',
        monitoredDirectCostRp: roundRp(monitoredDirectCost),
        directMappedCostRp: roundRp(directMappedCost),
        proxyCostRp: roundRp(proxyCost),
        manualCostRp: roundRp(manualCost),
        staleManualCostRp: roundRp(staleManualCost),
        totalIngredientCostRp: 0,
        coveragePct: null,
        monitoredIngredientCount: monitoredCount,
        proxyIngredientCount: proxyCount,
        manualIngredientCount: manualCount,
        staleManualIngredientCount: staleManualCount,
      },
      costBasisLabel: 'HPP belum lengkap',
    };
  }

  const exactIngredientCosts = breakdown.map((b) => {
    const ing = ingredientById.get(b.ingredientId)!;
    const conv = convertUnit(b.quantity, b.unit, ing.baseUnit);
    return exactMul(conv.ok ? conv.value : 0, b.unitPricePerBaseRp!);
  });

  const ingredientSubtotalExact = exactSum(exactIngredientCosts);
  const hppBatchExact = exactSum([ingredientSubtotalExact, product.extraProductionCostRp]);
  const hppPerPortionExact = hppBatchExact / product.batchYield;
  const hppPerBatchRp = roundRp(hppBatchExact);
  const hppPerPortionRp = roundRp(hppPerPortionExact);

  // BR05: selling price <= 0 yields N/A margin, never Infinity or NaN
  const hasValidSellingPrice =
    Number.isFinite(product.sellingPriceRp) && product.sellingPriceRp > 0;
  const grossProfitPerPortionRp = hasValidSellingPrice
    ? roundRp(product.sellingPriceRp - hppPerPortionExact)
    : null;
  const grossMarginPct = hasValidSellingPrice
    ? roundToDecimals(((product.sellingPriceRp - hppPerPortionExact) / product.sellingPriceRp) * 100, 2)
    : null;

  // BR17: Coverage = monitored direct ingredient cost / total ingredient cost (excluding extraProductionCostRp)
  const coverageAvailable = ingredientSubtotalExact > 0;
  const coveragePct = coverageAvailable
    ? roundToDecimals((monitoredDirectCost / ingredientSubtotalExact) * 100, 2)
    : null;

  return {
    productId: product.id,
    productName: product.name,
    status: 'complete',
    incompleteReasons: [],
    batchYield: product.batchYield,
    extraProductionCostRp: product.extraProductionCostRp,
    ingredientSubtotalBatchRp: roundRp(ingredientSubtotalExact),
    hppPerBatchRp,
    hppPerPortionRp,
    hppPerPortionExact,
    sellingPriceRp: product.sellingPriceRp,
    grossProfitPerPortionRp,
    grossMarginPct,
    items: breakdown,
    coverage: {
      status: coverageAvailable ? 'available' : 'na',
      monitoredDirectCostRp: roundRp(monitoredDirectCost),
      directMappedCostRp: roundRp(directMappedCost),
      proxyCostRp: roundRp(proxyCost),
      manualCostRp: roundRp(manualCost),
      staleManualCostRp: roundRp(staleManualCost),
      totalIngredientCostRp: roundRp(ingredientSubtotalExact),
      coveragePct,
      monitoredIngredientCount: monitoredCount,
      proxyIngredientCount: proxyCount,
      manualIngredientCount: manualCount,
      staleManualIngredientCount: staleManualCount,
    },
    costBasisLabel: 'Estimasi biaya produksi (harga beli terakhir)',
  };
}

export interface TargetPriceRecommendation {
  valid: boolean;
  error?: string;
  hppRp: number;
  targetMarginPct: number;
  exactMinPriceRp: number | null;
  recommendedPriceRp: number | null;
  roundingStepRp: number;
  actualMarginAfterRoundingPct: number | null;
}

/**
 * BR06: Minimum price for target gross margin m = HPP / (1 - m), where 0 <= m < 1 (0% <= pct < 100%).
 * Optional upward rounding (e.g. Rp100 or Rp500) with actual post-rounding margin displayed.
 */
export function calculateTargetPrice(
  hppRp: number,
  targetMarginPct: number,
  roundingStepRp: 0 | 100 | 500 = 100
): TargetPriceRecommendation {
  if (!Number.isFinite(hppRp) || hppRp < 0) {
    return {
      valid: false,
      error: 'HPP harus berupa angka valid non-negatif.',
      hppRp,
      targetMarginPct,
      exactMinPriceRp: null,
      recommendedPriceRp: null,
      roundingStepRp,
      actualMarginAfterRoundingPct: null,
    };
  }

  if (!Number.isFinite(targetMarginPct) || targetMarginPct < 0 || targetMarginPct >= 100) {
    return {
      valid: false,
      error: 'Target margin harus berada di rentang 0% sampai di bawah 100% (BR06).',
      hppRp,
      targetMarginPct,
      exactMinPriceRp: null,
      recommendedPriceRp: null,
      roundingStepRp,
      actualMarginAfterRoundingPct: null,
    };
  }

  const m = targetMarginPct / 100;
  const exactMin = hppRp / (1 - m);
  const roundedUpExact = Math.ceil(exactMin - 1e-9);
  const recommendedPriceRp =
    roundingStepRp > 0
      ? Math.ceil(roundedUpExact / roundingStepRp) * roundingStepRp
      : roundedUpExact;

  const actualMarginAfterRoundingPct =
    recommendedPriceRp > 0
      ? roundToDecimals(((recommendedPriceRp - hppRp) / recommendedPriceRp) * 100, 2)
      : null;

  return {
    valid: true,
    hppRp,
    targetMarginPct,
    exactMinPriceRp: roundedUpExact,
    recommendedPriceRp,
    roundingStepRp,
    actualMarginAfterRoundingPct,
  };
}

/**
 * Non-destructive migration of legacy batch recipes (batchYield > 1) and sub-unit recipe items (g/ml/unit)
 * into MarginGuard's simplified single-portion (yield = 1) + ingredient baseUnit format.
 *
 * Economic invariant:
 * - Ingredient quantities and extraProductionCostRp are divided by oldYield so per-portion HPP stays identical.
 * - Sub-unit quantities (g -> kg, ml -> l, unit -> pcs) convert cleanly to ingredient.baseUnit.
 * - Cross-dimension items (e.g. kg <-> l) are NEVER blindly converted so BR04 catches them honestly.
 * - Historical sales snapshots are NEVER modified.
 */
export function migrateLegacyRecipesState(state: PersistedAppState): {
  state: PersistedAppState;
  migratedProductsCount: number;
  migratedItemsCount: number;
} {
  let migratedProductsCount = 0;
  let migratedItemsCount = 0;

  const oldYieldByProductId = new Map<string, number>();
  const ingredientsByBizAndId = new Map<string, Ingredient>();
  for (const ing of state.ingredients) {
    ingredientsByBizAndId.set(`${ing.businessId}:${ing.id}`, ing);
  }

  const nextProducts = state.products.map((prod) => {
    const validOldYield =
      Number.isInteger(prod.batchYield) && prod.batchYield > 0 ? prod.batchYield : 1;
    oldYieldByProductId.set(prod.id, validOldYield);

    if (prod.pricingMode === 'batch' || validOldYield > 1) {
      migratedProductsCount += 1;
      const nextExtra =
        validOldYield > 1
          ? roundToDecimals(prod.extraProductionCostRp / validOldYield, 2)
          : prod.extraProductionCostRp;
      return {
        ...prod,
        pricingMode: 'portion' as const,
        batchYield: 1,
        extraProductionCostRp: nextExtra,
      };
    }
    return prod;
  });

  const nextRecipeItems = state.recipeItems.map((item) => {
    const oldYield = oldYieldByProductId.get(item.productId) ?? 1;
    const ing = ingredientsByBizAndId.get(`${item.businessId}:${item.ingredientId}`);

    let nextQty = item.quantity;
    let nextUnit: Unit = item.unit;

    if (ing) {
      const converted = convertUnit(item.quantity, item.unit, ing.baseUnit);
      if (converted.ok) {
        nextQty = converted.value;
        nextUnit = ing.baseUnit;
      }
    }

    if (oldYield > 1) {
      nextQty = nextQty / oldYield;
    }

    // Preserve up to 6 decimal places to avoid IEEE 754 drift (e.g. 0.05 kg, 0.005 kg)
    nextQty = roundToDecimals(nextQty, 6);

    if (nextQty !== item.quantity || nextUnit !== item.unit) {
      migratedItemsCount += 1;
      return {
        ...item,
        quantity: nextQty,
        unit: nextUnit,
      };
    }
    return item;
  });

  if (migratedProductsCount === 0 && migratedItemsCount === 0) {
    return { state, migratedProductsCount: 0, migratedItemsCount: 0 };
  }

  return {
    state: {
      ...state,
      products: nextProducts,
      recipeItems: nextRecipeItems,
    },
    migratedProductsCount,
    migratedItemsCount,
  };
}
