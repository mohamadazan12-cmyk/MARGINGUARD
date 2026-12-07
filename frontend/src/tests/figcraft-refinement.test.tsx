import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Modal } from '../components/ui';
import { calculateProductHpp, migrateLegacyRecipesState } from '../domain/hpp';
import { evaluateMarketRiskAlerts } from '../domain/riskRadar';
import { createFrozenBaseline, evaluateScenarioCandidates } from '../domain/simulator';
import { buildBusinessAiContext } from '../domain/aiContextBuilder';
import { formatPct, formatRp } from '../lib/format';
import {
  createInitialAppState,
  createPutraDemoSeed,
  PUTRA_BUSINESS_ID,
} from '../repositories/demoSeeds';
import {
  LocalStorageAppRepository,
  STORAGE_KEY,
  type StorageLike,
} from '../repositories/localStorageRepository';
import {
  applyProductSellingPriceState,
  editSaleState,
  recordSaleState,
  saveProductWithRecipeState,
} from '../repositories/useCases';
import type { Observation, PersistedAppState } from '../domain/types';

function createMemoryStorage(): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => {
      store.set(k, v);
    },
    removeItem: (k) => {
      store.delete(k);
    },
  };
}

describe('FigCraft Functional Fixes & UX Refinement Regressions (FR-01 to FR-13, Section 18)', () => {
  it('FR-01 & FR-02: Modal retains input focus across multi-char typing with inline onClose and portals full-viewport backdrop into document.body', () => {
    function TestModalForm() {
      const [open, setOpen] = useState(true);
      const [text, setText] = useState('');
      return (
        <div className="mg-page-enter" data-testid="transformed-ancestor">
          <Modal open={open} title="Tambah Bahan" onClose={() => setOpen(false)}>
            <input
              data-testid="modal-text-input"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </Modal>
        </div>
      );
    }

    render(<TestModalForm />);

    // FR-02: Backdrop must portal directly into document.body (NOT trapped inside .mg-page-enter!)
    const backdrop = screen.getByTestId('modal-backdrop');
    const ancestor = screen.getByTestId('transformed-ancestor');
    expect(backdrop.parentElement).toBe(document.body);
    expect(ancestor.contains(backdrop)).toBe(false);
    expect(backdrop.className).toContain('fixed');
    expect(backdrop.className).toContain('inset-0');
    expect(backdrop.className).toContain('w-screen');
    expect(backdrop.className).toContain('h-dvh');
    expect(document.body.style.overflow).toBe('hidden');

    // FR-01: Focus input and type character-by-character while parent re-renders with new inline onClose every keystroke
    const input = screen.getByTestId('modal-text-input') as HTMLInputElement;
    input.focus();
    expect(document.activeElement).toBe(input);

    let current = '';
    for (const ch of 'Mi Ayam Spesial') {
      current += ch;
      fireEvent.change(input, { target: { value: current } });
      expect(document.activeElement, `Lost focus after typing "${current}"`).toBe(input);
    }
    expect(input.value).toBe('Mi Ayam Spesial');

    // Escape closes modal and unlocks body scroll
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('modal-backdrop')).toBeNull();
    expect(document.body.style.overflow).toBe('');
  });

  it('FR-04, FR-06 & Section 18: Migrates legacy batch-10 recipe (0.5 kg ayam) and sub-units (g/ml) to 1-portion baseUnit (0.05 kg ayam) with IDENTICAL HPP and untouched historical sales', () => {
    const today = '2026-12-06';
    const baseState = createInitialAppState(today);
    const putraProduct = baseState.products.find((p) => p.id === 'prod-putra-mi-ayam')!;

    // Construct legacy batch-10 state: 0.5 kg ayam, 1200 g mi, 200 ml racikan, 400 g sawi, 10 pcs kemasan, Rp5.000 extra
    const legacyState: PersistedAppState = {
      ...baseState,
      products: baseState.products.map((p) =>
        p.id === putraProduct.id
          ? { ...p, pricingMode: 'batch', batchYield: 10, extraProductionCostRp: 5000 }
          : p
      ),
      recipeItems: baseState.recipeItems.map((ri) => {
        if (ri.productId !== putraProduct.id) return ri;
        if (ri.ingredientId === 'ing-putra-ayam') return { ...ri, quantity: 0.5, unit: 'kg' };
        if (ri.ingredientId === 'ing-putra-mi') return { ...ri, quantity: 1200, unit: 'g' };
        if (ri.ingredientId === 'ing-putra-racikan') return { ...ri, quantity: 200, unit: 'ml' };
        if (ri.ingredientId === 'ing-putra-sawi') return { ...ri, quantity: 400, unit: 'g' };
        if (ri.ingredientId === 'ing-putra-kemasan') return { ...ri, quantity: 10, unit: 'pcs' };
        return ri;
      }),
    };

    // HPP BEFORE migration must be Rp6.500
    const hppBefore = calculateProductHpp(
      legacyState.products.find((p) => p.id === putraProduct.id)!,
      legacyState.recipeItems,
      legacyState.ingredients,
      legacyState.priceEntries,
      { todayJakarta: today }
    );
    expect(hppBefore.status).toBe('complete');
    expect(hppBefore.hppPerPortionRp).toBe(6500);

    // Run migration directly & via LocalStorageAppRepository.load()
    const mem = createMemoryStorage();
    mem.setItem(STORAGE_KEY, JSON.stringify(legacyState));
    const repo = new LocalStorageAppRepository(mem);
    const loaded = repo.load();
    expect(loaded.quarantinedNotice).toBeNull();

    const migratedProd = loaded.state.products.find((p) => p.id === putraProduct.id)!;
    expect(migratedProd.pricingMode).toBe('portion');
    expect(migratedProd.batchYield).toBe(1);
    expect(migratedProd.extraProductionCostRp).toBe(500);

    const migratedAyam = loaded.state.recipeItems.find(
      (r) => r.productId === putraProduct.id && r.ingredientId === 'ing-putra-ayam'
    )!;
    const migratedMi = loaded.state.recipeItems.find(
      (r) => r.productId === putraProduct.id && r.ingredientId === 'ing-putra-mi'
    )!;
    const migratedRacikan = loaded.state.recipeItems.find(
      (r) => r.productId === putraProduct.id && r.ingredientId === 'ing-putra-racikan'
    )!;
    expect(migratedAyam).toMatchObject({ quantity: 0.05, unit: 'kg' });
    expect(migratedMi).toMatchObject({ quantity: 0.12, unit: 'kg' });
    expect(migratedRacikan).toMatchObject({ quantity: 0.02, unit: 'l' });

    // HPP AFTER migration MUST stay identically Rp6.500!
    const hppAfter = calculateProductHpp(
      migratedProd,
      loaded.state.recipeItems,
      loaded.state.ingredients,
      loaded.state.priceEntries,
      { todayJakarta: today }
    );
    expect(hppAfter.status).toBe('complete');
    expect(hppAfter.hppPerPortionRp).toBe(6500);
    expect(hppAfter.grossMarginPct).toBe(45.83);

    // Historical sales snapshots untouched!
    expect(loaded.state.sales).toEqual(legacyState.sales);

    // Cross-dimension kg <-> liter MUST NOT be silently converted
    const badUnitState: PersistedAppState = {
      ...baseState,
      recipeItems: baseState.recipeItems.map((ri) =>
        ri.id === 'ri-putra-1' ? { ...ri, quantity: 0.05, unit: 'l' } : ri
      ),
    };
    const crossResult = migrateLegacyRecipesState(badUnitState);
    const untouchedBad = crossResult.state.recipeItems.find((ri) => ri.id === 'ri-putra-1')!;
    expect(untouchedBad.unit).toBe('l'); // Never converted l -> kg!
  });

  it('FR-05: Rejects selling price <= Rp0 across product & sale mutations while allowing valid zeros (extra cost, target margin, simulator volume)', () => {
    const state = createInitialAppState('2026-12-06');

    for (const invalidPrice of [0, -5000, Number.NaN]) {
      expect(() =>
        saveProductWithRecipeState(state, {
          businessId: PUTRA_BUSINESS_ID,
          name: 'Menu Harga Nol',
          sellingPriceRp: invalidPrice,
          pricingMode: 'portion',
          batchYield: 1,
          extraProductionCostRp: 0,
          items: [{ ingredientId: 'ing-putra-ayam', quantity: 0.05, unit: 'kg' }],
        })
      ).toThrow('Harga jual harus lebih dari Rp0.');
    }

    expect(() =>
      applyProductSellingPriceState(state, PUTRA_BUSINESS_ID, 'prod-putra-mi-ayam', 0)
    ).toThrow('Harga jual harus lebih dari Rp0.');

    expect(() =>
      recordSaleState(state, {
        businessId: PUTRA_BUSINESS_ID,
        productId: 'prod-putra-mi-ayam',
        date: '2026-12-06',
        quantity: 5,
        sellPriceRpOverride: 0,
        paymentMethod: 'cash',
      })
    ).toThrow('Harga jual harus lebih dari Rp0.');

    expect(() =>
      editSaleState(state, {
        businessId: PUTRA_BUSINESS_ID,
        saleId: 'sale-putra-hist-1',
        quantity: 60,
        sellPriceRpSnapshot: 0,
        hppRpSnapshot: 6500,
        reason: 'Uji harga nol',
      })
    ).toThrow('Harga jual harus lebih dari Rp0.');

    // Allowed zeros MUST SUCCEED: extraProductionCostRp = 0, assumedDailyVolume = 0, targetMarginPct = 0
    const { product } = saveProductWithRecipeState(state, {
      businessId: PUTRA_BUSINESS_ID,
      name: 'Menu Tambahan Nol',
      sellingPriceRp: 10000,
      pricingMode: 'portion',
      batchYield: 1,
      extraProductionCostRp: 0,
      assumedDailyVolume: 0,
      targetMarginPct: 0,
      items: [{ ingredientId: 'ing-putra-ayam', quantity: 0.05, unit: 'kg' }],
    });
    expect(product.sellingPriceRp).toBe(10000);
    expect(product.extraProductionCostRp).toBe(0);
    expect(product.batchYield).toBe(1);
    expect(product.pricingMode).toBe('portion');
  });

  it('Section 18 Main Business Scenario: Mi Ayam Putra +20% chicken yields exact figures consistently across Smart HPP, Risk Radar, Simulator & AI Context without mutating actual HPP', () => {
    const today = '2026-12-06';
    const seed = createPutraDemoSeed(today);
    const prod = seed.products[0]!;

    // 1. Initial Smart HPP
    const hppInitial = calculateProductHpp(prod, seed.recipeItems, seed.ingredients, seed.priceEntries, {
      todayJakarta: today,
    });
    expect(hppInitial.hppPerPortionRp).toBe(6500);
    expect(hppInitial.grossMarginPct).toBe(45.83);

    // 2. Profit Risk Radar (+20% market shock on chicken: Rp40.000 -> Rp48.000/kg)
    const shockObs: Observation[] = [
      ...seed.demoObservations,
      {
        id: 'obs-shock-20',
        provider: 'demo_simulator',
        commodityId: 'com_7',
        commodityLabel: 'Daging Ayam Ras Segar',
        regionKey: 'province:Banten',
        regionName: 'Banten',
        regionLevel: 'province',
        marketType: 'pasar_tradisional',
        unit: 'kg',
        priceRp: 48000,
        observedDate: today,
        fetchedAt: `${today}T02:00:00.000Z`,
        provenance: 'demo_simulation',
        valid: true,
      },
    ];
    const radar = evaluateMarketRiskAlerts({
      business: seed.business,
      mode: 'demo',
      observations: shockObs,
      ingredients: seed.ingredients,
      priceEntries: seed.priceEntries,
      products: seed.products,
      recipeItems: seed.recipeItems,
      existingAlerts: [],
      todayJakarta: today,
    });

    expect(radar.newAlerts).toHaveLength(1);
    const alert = radar.newAlerts[0]!;
    const impact = alert.productImpacts[0]!;
    expect(alert.sourceSnapshot.currentPriceRp).toBe(48000);
    expect(alert.sourceSnapshot.changePct).toBe(20);
    expect(impact.deltaHppRp).toBe(400);
    expect(impact.projectedHppRp).toBe(6900);
    expect(impact.oldMarginPct).toBe(45.83);
    expect(impact.projectedMarginPct).toBe(42.5);
    expect(impact.deltaMarginPp).toBe(-3.33);
    expect(impact.dailyProfitDeltaRp).toBe(-24000);

    // Actual HPP MUST remain Rp6.500 before supplier confirmation!
    const hppUnchanged = calculateProductHpp(
      prod,
      seed.recipeItems,
      seed.ingredients,
      seed.priceEntries,
      { todayJakarta: today }
    );
    expect(hppUnchanged.hppPerPortionRp).toBe(6500);

    // 3. Decision Simulator (+20% chicken stress on locked baseline of 60 portions/day)
    const baseRes = createFrozenBaseline({
      product: prod,
      recipeItems: seed.recipeItems,
      ingredients: seed.ingredients,
      priceEntries: seed.priceEntries,
      dailyVolume: 60,
      dailyOperatingExpenseRp: 50000,
      targetMarginPct: 45,
    });
    expect(baseRes.ok).toBe(true);
    if (!baseRes.ok) return;

    const simResults = evaluateScenarioCandidates({
      baseline: baseRes.baseline,
      candidates: [
        {
          id: 'stress-ayam-20',
          label: 'Kenaikan Ayam +20%',
          sellingPriceRp: 12000,
          dailyVolume: 60,
          dailyOperatingExpenseRp: 50000,
          ingredientPriceAdjustmentsPct: { 'ing-putra-ayam': 20 },
          manualHppOverrideRp: null,
        },
      ],
      objective: 'max_operating_profit',
      product: prod,
      recipeItems: seed.recipeItems,
      ingredients: seed.ingredients,
      priceEntries: seed.priceEntries,
    });
    expect(simResults[0]?.hppPerPortionRp).toBe(6900);
    expect(simResults[0]?.grossMarginPct).toBe(42.5);
    expect(simResults[0]?.operatingProfitDeltaRp).toBe(-24000);

    // 4. AI Context carries exact matching grounded metrics
    const aiCtx = buildBusinessAiContext({
      kind: 'risk_explanation',
      business: seed.business,
      period: { label: 'Simulasi +20%' },
      productCalcs: [hppInitial],
      ingredients: seed.ingredients,
      priceEntries: seed.priceEntries,
      alerts: radar.newAlerts,
      observations: shockObs,
      focusedAlert: radar.newAlerts[0],
    });
    expect(aiCtx.metrics.find((m) => m.id === 'hpp_projected')?.value).toBe(6900);
    expect(aiCtx.metrics.find((m) => m.id === 'delta_profit_day')?.value).toBe(-24000);
    expect(aiCtx.metrics.find((m) => m.id === 'delta_margin_pp')?.value).toBe(-3.33);
  });

  it('FR-09: formatRp and formatPct display "Belum dapat dihitung" instead of raw "N/A"', () => {
    expect(formatRp(null)).toBe('Belum dapat dihitung');
    expect(formatPct(null)).toBe('Belum dapat dihitung');
  });
});
