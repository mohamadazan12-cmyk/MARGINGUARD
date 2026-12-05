import type {
  Ingredient,
  IngredientPriceEntry,
  Product,
  RecipeItem,
  ScenarioBaselineSnapshot,
  ScenarioCandidateInput,
  ScenarioObjective,
  ScenarioResultSnapshot,
} from './types';
import { exactMul, roundRp, roundToDecimals } from './math';
import { calculateProductHpp } from './hpp';
import { getLatestPriceEntry } from './pricing';

/**
 * F08.2 & BR19: Locks an immutable baseline snapshot before scenario evaluation.
 */
export function createFrozenBaseline(params: {
  product: Product;
  recipeItems: RecipeItem[];
  ingredients: Ingredient[];
  priceEntries: IngredientPriceEntry[];
  dailyVolume: number;
  dailyOperatingExpenseRp: number;
  targetMarginPct: number | null;
  horizonDays?: number;
}): { ok: true; baseline: ScenarioBaselineSnapshot } | { ok: false; error: string } {
  const {
    product,
    recipeItems,
    ingredients,
    priceEntries,
    dailyVolume,
    dailyOperatingExpenseRp,
    targetMarginPct,
    horizonDays = 1,
  } = params;

  if (!Number.isFinite(dailyVolume) || dailyVolume < 0) {
    return { ok: false, error: 'Asumsi volume harian harus angka valid >= 0.' };
  }
  if (!Number.isFinite(dailyOperatingExpenseRp) || dailyOperatingExpenseRp < 0) {
    return { ok: false, error: 'Asumsi biaya operasional harus angka valid >= 0.' };
  }

  const hppCalc = calculateProductHpp(product, recipeItems, ingredients, priceEntries);
  if (hppCalc.status === 'incomplete' || hppCalc.hppPerPortionRp === null) {
    return {
      ok: false,
      error: `Produk "${product.name}" belum memiliki HPP lengkap (${hppCalc.incompleteReasons[0] ?? 'lengkapi resep'}).`,
    };
  }

  const ingredientUnitPrices: Record<string, number> = {};
  for (const item of recipeItems) {
    if (item.productId !== product.id || item.businessId !== product.businessId) continue;
    const latest = getLatestPriceEntry(priceEntries, item.ingredientId, product.businessId);
    if (latest) {
      ingredientUnitPrices[item.ingredientId] = latest.unitPricePerBaseRp;
    }
  }

  const hppRp = hppCalc.hppPerPortionRp;
  const sellRp = product.sellingPriceRp;
  const gpPortion = sellRp - hppRp;
  const revenueRp = roundRp(sellRp * dailyVolume * horizonDays);
  const totalHppRp = roundRp(hppRp * dailyVolume * horizonDays);
  const grossProfitRp = revenueRp - totalHppRp;
  const operatingProfitRp = grossProfitRp - roundRp(dailyOperatingExpenseRp * horizonDays);
  const grossMarginPct =
    sellRp > 0 ? roundToDecimals(((sellRp - hppRp) / sellRp) * 100, 2) : null;

  return {
    ok: true,
    baseline: {
      lockedAt: new Date().toISOString(),
      productId: product.id,
      productName: product.name,
      recipeVersion: product.recipeVersion,
      horizonDays,
      sellingPriceRp: sellRp,
      hppPerPortionRp: hppRp,
      dailyVolume,
      dailyOperatingExpenseRp: roundRp(dailyOperatingExpenseRp),
      targetMarginPct,
      grossProfitPerPortionRp: gpPortion,
      grossMarginPct,
      revenueRp,
      totalHppRp,
      grossProfitRp,
      operatingProfitRp,
      ingredientUnitPrices,
    },
  };
}

/**
 * BR18: Minimum volume to achieve target operating profit =
 * max(0, ceil((targetProfit + fixedOperatingExpense) / unitContribution)) when unitContribution > 0.
 * Returns null if unitContribution <= 0 (never suggests selling more at a loss!).
 */
export function calculateMinVolumeForTargetProfit(params: {
  targetOperatingProfitRp: number;
  operatingExpenseRp: number;
  sellingPriceRp: number;
  hppPerPortionRp: number;
}): number | null {
  const contribution = params.sellingPriceRp - params.hppPerPortionRp;
  if (!Number.isFinite(contribution) || contribution <= 0) {
    return null;
  }
  const requiredGross = params.targetOperatingProfitRp + params.operatingExpenseRp;
  if (requiredGross <= 0) return 0;
  return Math.max(0, Math.ceil(requiredGross / contribution - 1e-12));
}

/**
 * F08.3–F08.6 & BR18–BR19: Evaluates scenario candidates purely from the frozen baseline.
 * Never mutates actual products, prices, sales, or cash.
 */
export function evaluateScenarioCandidates(params: {
  baseline: ScenarioBaselineSnapshot;
  candidates: ScenarioCandidateInput[];
  objective: ScenarioObjective;
  product: Product;
  recipeItems: RecipeItem[];
  ingredients: Ingredient[];
  priceEntries: IngredientPriceEntry[];
}): ScenarioResultSnapshot[] {
  const { baseline, candidates, objective, product, recipeItems, ingredients, priceEntries } = params;
  const horizon = baseline.horizonDays;

  const evaluated = candidates.map((cand): ScenarioResultSnapshot => {
    const warnings: string[] = [];
    const assumptions: string[] = [];
    let hppPerPortionRp = baseline.hppPerPortionRp;
    let hppSource: 'recipe_recalculated' | 'manual_override' = 'recipe_recalculated';

    // F08.3: Manual HPP override is marked explicitly and does NOT double-adjust with ingredient overrides
    if (
      cand.manualHppOverrideRp !== null &&
      cand.manualHppOverrideRp !== undefined &&
      Number.isFinite(cand.manualHppOverrideRp) &&
      cand.manualHppOverrideRp >= 0
    ) {
      hppPerPortionRp = roundRp(cand.manualHppOverrideRp);
      hppSource = 'manual_override';
      assumptions.push(`HPP diubah manual menjadi Rp${hppPerPortionRp.toLocaleString('id-ID')}/porsi (override bahan dinonaktifkan agar tidak ganda).`);
    } else {
      // Build effective ingredient prices from frozen baseline prices (applied ONCE per ingredient)
      const effectiveOverrides: Record<string, number> = { ...baseline.ingredientUnitPrices };
      const touchedIds = new Set<string>();

      if (cand.ingredientPriceOverridesRp) {
        for (const [ingId, rp] of Object.entries(cand.ingredientPriceOverridesRp)) {
          if (Number.isFinite(rp) && rp >= 0) {
            effectiveOverrides[ingId] = rp;
            touchedIds.add(ingId);
          }
        }
      }

      for (const [ingId, pct] of Object.entries(cand.ingredientPriceAdjustmentsPct)) {
        if (touchedIds.has(ingId)) continue; // prevent double-adjust
        if (!Number.isFinite(pct) || pct === 0) continue;
        const basePrice = baseline.ingredientUnitPrices[ingId];
        if (basePrice !== undefined) {
          effectiveOverrides[ingId] = Math.max(0, exactMul(basePrice, 1 + pct / 100));
          const ingName = ingredients.find((i) => i.id === ingId)?.name ?? ingId;
          assumptions.push(
            `Asumsi harga "${ingName}" berubah ${pct > 0 ? '+' : ''}${pct}% dalam simulasi.`
          );
        }
      }

      const recalc = calculateProductHpp(product, recipeItems, ingredients, priceEntries, {
        unitPriceOverrides: effectiveOverrides,
        recipeQuantityOverrides: cand.recipeQuantityOverrides,
      });

      if (recalc.status === 'complete' && recalc.hppPerPortionRp !== null) {
        hppPerPortionRp = recalc.hppPerPortionRp;
      } else {
        warnings.push('Kalkulasi ulang resep tidak lengkap; menggunakan HPP baseline.');
      }
    }

    const sellingPriceRp = Math.max(0, roundRp(cand.sellingPriceRp));
    const dailyVolume = Math.max(0, Math.floor(cand.dailyVolume));
    const dailyOpexRp = Math.max(0, roundRp(cand.dailyOperatingExpenseRp));

    const unitContributionRp = sellingPriceRp - hppPerPortionRp;
    const isSellingBelowOrEqualHpp = sellingPriceRp <= hppPerPortionRp;

    if (isSellingBelowOrEqualHpp) {
      warnings.push(
        'Harga jual lebih rendah atau sama dengan HPP — setiap porsi tidak menghasilkan kontribusi laba positif (BR18).'
      );
    }

    const revenueRp = roundRp(sellingPriceRp * dailyVolume * horizon);
    const totalHppRp = roundRp(hppPerPortionRp * dailyVolume * horizon);
    const grossProfitRp = revenueRp - totalHppRp;
    const totalOpexRp = roundRp(dailyOpexRp * horizon);
    const operatingProfitRp = grossProfitRp - totalOpexRp;
    const operatingProfitDeltaRp = operatingProfitRp - baseline.operatingProfitRp;

    const grossMarginPct =
      sellingPriceRp > 0
        ? roundToDecimals(((sellingPriceRp - hppPerPortionRp) / sellingPriceRp) * 100, 2)
        : null;
    const marginDeltaPp =
      grossMarginPct !== null && baseline.grossMarginPct !== null
        ? roundToDecimals(grossMarginPct - baseline.grossMarginPct, 2)
        : null;

    const minVolumeToMatchBaseline = calculateMinVolumeForTargetProfit({
      targetOperatingProfitRp: baseline.operatingProfitRp,
      operatingExpenseRp: totalOpexRp,
      sellingPriceRp,
      hppPerPortionRp,
    });

    const breakEvenVolume = calculateMinVolumeForTargetProfit({
      targetOperatingProfitRp: 0,
      operatingExpenseRp: totalOpexRp,
      sellingPriceRp,
      hppPerPortionRp,
    });

    const volumeBufferVsBaseline =
      minVolumeToMatchBaseline !== null
        ? baseline.dailyVolume * horizon - minVolumeToMatchBaseline
        : null;

    const meetsTargetMargin =
      baseline.targetMarginPct !== null && grossMarginPct !== null
        ? grossMarginPct >= baseline.targetMarginPct
        : null;

    assumptions.push(
      `Harga jual Rp${sellingPriceRp.toLocaleString('id-ID')}, asumsi volume ${dailyVolume} porsi/hari, biaya operasional Rp${dailyOpexRp.toLocaleString('id-ID')}/hari.`,
      'Angka volume adalah asumsi pengguna, bukan prediksi permintaan pasar.'
    );

    return {
      candidateId: cand.id,
      label: cand.label,
      sellingPriceRp,
      hppPerPortionRp,
      hppSource,
      dailyVolume,
      dailyOperatingExpenseRp: dailyOpexRp,
      unitContributionRp,
      isSellingBelowOrEqualHpp,
      revenueRp,
      totalHppRp,
      grossProfitRp,
      grossMarginPct,
      marginDeltaPp,
      operatingProfitRp,
      operatingProfitDeltaRp,
      minVolumeToMatchBaseline,
      breakEvenVolume,
      volumeBufferVsBaseline,
      meetsTargetMargin,
      warnings,
      assumptions,
      rank: 0,
    };
  });

  // Deterministic ranking by selected objective (F08.6)
  const sorted = [...evaluated].sort((a, b) => {
    if (objective === 'target_margin') {
      const aMeets = a.meetsTargetMargin ? 1 : 0;
      const bMeets = b.meetsTargetMargin ? 1 : 0;
      if (bMeets !== aMeets) return bMeets - aMeets;
      if (b.operatingProfitRp !== a.operatingProfitRp) {
        return b.operatingProfitRp - a.operatingProfitRp;
      }
    } else if (objective === 'maintain_price') {
      const aMaintained = a.sellingPriceRp === baseline.sellingPriceRp ? 1 : 0;
      const bMaintained = b.sellingPriceRp === baseline.sellingPriceRp ? 1 : 0;
      if (bMaintained !== aMaintained) return bMaintained - aMaintained;
      if (b.operatingProfitRp !== a.operatingProfitRp) {
        return b.operatingProfitRp - a.operatingProfitRp;
      }
    } else {
      if (b.operatingProfitRp !== a.operatingProfitRp) {
        return b.operatingProfitRp - a.operatingProfitRp;
      }
    }
    return a.candidateId.localeCompare(b.candidateId);
  });

  const rankById = new Map(sorted.map((item, idx) => [item.candidateId, idx + 1]));
  return evaluated.map((item) => ({
    ...item,
    rank: rankById.get(item.candidateId) ?? 1,
  }));
}

export interface ProfitVolumeChartPoint {
  volume: number;
  baselineProfitRp: number;
  [scenarioKey: string]: number;
}

/**
 * Generates Profit vs Volume series for Recharts and accessible text table (Section 8.3).
 */
export function buildProfitVsVolumeSeries(
  baseline: ScenarioBaselineSnapshot,
  results: ScenarioResultSnapshot[]
): ProfitVolumeChartPoint[] {
  const maxRefVol = Math.max(
    baseline.dailyVolume,
    ...results.map((r) => r.dailyVolume),
    20
  );
  const maxVol = Math.ceil((maxRefVol * 1.3) / 10) * 10;
  const step = Math.max(5, Math.round(maxVol / 8));

  const volumes = new Set<number>([0, baseline.dailyVolume]);
  for (const r of results) {
    volumes.add(r.dailyVolume);
    if (r.minVolumeToMatchBaseline !== null && r.minVolumeToMatchBaseline <= maxVol) {
      volumes.add(r.minVolumeToMatchBaseline);
    }
  }
  for (let v = step; v <= maxVol; v += step) {
    volumes.add(v);
  }

  return Array.from(volumes)
    .sort((a, b) => a - b)
    .map((volume) => {
      const pt: ProfitVolumeChartPoint = {
        volume,
        baselineProfitRp:
          roundRp(volume * (baseline.sellingPriceRp - baseline.hppPerPortionRp)) -
          baseline.dailyOperatingExpenseRp,
      };
      for (const r of results) {
        pt[r.candidateId] =
          roundRp(volume * (r.sellingPriceRp - r.hppPerPortionRp)) - r.dailyOperatingExpenseRp;
      }
      return pt;
    });
}
