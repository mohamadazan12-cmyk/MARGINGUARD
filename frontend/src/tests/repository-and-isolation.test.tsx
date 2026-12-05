import { describe, expect, it, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import {
  LocalStorageAppRepository,
  STORAGE_KEY,
  type StorageLike,
} from '../repositories/localStorageRepository';
import { DomainOwnershipError, StoragePersistenceError } from '../repositories/types';
import {
  archiveOrDeleteIngredientState,
  createLocalBusinessState,
  deletePurchaseState,
  recordPriceQuoteState,
  recordPurchaseState,
  recordSaleState,
  resetDemoProfileState,
  saveProductWithRecipeState,
  saveScenarioState,
} from '../repositories/useCases';
import {
  createInitialAppState,
  PUTRA_BUSINESS_ID,
  RANI_BUSINESS_ID,
} from '../repositories/demoSeeds';
import { getLatestPriceEntry } from '../domain/pricing';
import { AppProvider, useApp } from '../app/AppProvider';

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

describe('Repository Persistence, Profile Isolation & Mutation Invariants (T01–T03, T12–T14, T33, T37, T40–T42)', () => {
  it('T01 & T03: new local profile starts empty and resetting Putra demo preserves Rani and local profile', () => {
    const initial = createInitialAppState('2026-12-05');
    const { nextState: withLocal, business: localBiz } = createLocalBusinessState(initial, {
      name: 'Warung Bu Ani',
      type: 'Warung Nasi',
      targetMarginPct: 40,
    });

    // T01: zero synthetic items injected into new local profile
    expect(withLocal.ingredients.filter((i) => i.businessId === localBiz.id)).toHaveLength(0);
    expect(withLocal.products.filter((p) => p.businessId === localBiz.id)).toHaveLength(0);
    expect(withLocal.sales.filter((s) => s.businessId === localBiz.id)).toHaveLength(0);

    // Mutate Putra and Rani
    const { nextState: mutatedPutra } = recordPurchaseState(withLocal, {
      businessId: PUTRA_BUSINESS_ID,
      ingredientId: 'ing-putra-ayam',
      quantity: 5,
      unit: 'kg',
      totalRp: 220000,
      date: '2026-12-05',
      paymentMethod: 'cash',
    });
    const { nextState: mutatedBoth } = recordSaleState(mutatedPutra, {
      businessId: RANI_BUSINESS_ID,
      productId: 'prod-rani-es-teh',
      date: '2026-12-05',
      quantity: 10,
      paymentMethod: 'cash',
    });

    // T03: Reset ONLY Putra
    const afterReset = resetDemoProfileState(mutatedBoth, 'putra', '2026-12-05');
    expect(afterReset.purchases.filter((p) => p.businessId === PUTRA_BUSINESS_ID)).toHaveLength(0);
    // Rani's extra sale survives
    expect(afterReset.sales.filter((s) => s.businessId === RANI_BUSINESS_ID)).toHaveLength(2);
    // Local profile survives
    expect(afterReset.businesses.some((b) => b.id === localBiz.id)).toBe(true);
  });

  it('T12 & F02.6: price quote adds no cash; purchase adds one cash record and deletion recalculates latest price', () => {
    const initial = createInitialAppState('2026-12-05');

    // Quote adds 0 purchases
    const { nextState: afterQuote } = recordPriceQuoteState(initial, {
      businessId: PUTRA_BUSINESS_ID,
      ingredientId: 'ing-putra-ayam',
      quantity: 1,
      purchaseUnit: 'kg',
      totalPriceRp: 43000,
      actualDate: '2026-12-04',
    });
    expect(afterQuote.purchases.filter((p) => p.businessId === PUTRA_BUSINESS_ID)).toHaveLength(0);
    expect(
      getLatestPriceEntry(afterQuote.priceEntries, 'ing-putra-ayam', PUTRA_BUSINESS_ID)
        ?.unitPricePerBaseRp
    ).toBe(43000);

    // Purchase adds 1 purchase and updates latest price to 44.000
    const { nextState: afterPur, purchase } = recordPurchaseState(afterQuote, {
      businessId: PUTRA_BUSINESS_ID,
      ingredientId: 'ing-putra-ayam',
      quantity: 5,
      unit: 'kg',
      totalRp: 220000,
      date: '2026-12-05',
      paymentMethod: 'cash',
    });
    expect(afterPur.purchases.filter((p) => p.businessId === PUTRA_BUSINESS_ID)).toHaveLength(1);
    expect(
      getLatestPriceEntry(afterPur.priceEntries, 'ing-putra-ayam', PUTRA_BUSINESS_ID)
        ?.unitPricePerBaseRp
    ).toBe(44000);

    // Deleting that purchase recalculates latest price back to 43.000
    const afterDelete = deletePurchaseState(afterPur, PUTRA_BUSINESS_ID, purchase.id);
    expect(
      getLatestPriceEntry(afterDelete.priceEntries, 'ing-putra-ayam', PUTRA_BUSINESS_ID)
        ?.unitPricePerBaseRp
    ).toBe(43000);
  });

  it('T13: historical sale snapshots remain immutable after subsequent price or recipe edits', () => {
    const initial = createInitialAppState('2026-12-05');
    const histSaleBefore = initial.sales.find((s) => s.id === 'sale-putra-hist-1')!;
    expect(histSaleBefore.hppRpSnapshot).toBe(6500);
    expect(histSaleBefore.sellPriceRpSnapshot).toBe(12000);

    // Update chicken price & edit recipe selling price
    const { nextState: afterPrice } = recordPurchaseState(initial, {
      businessId: PUTRA_BUSINESS_ID,
      ingredientId: 'ing-putra-ayam',
      quantity: 5,
      unit: 'kg',
      totalRp: 250000, // 50k/kg
      date: '2026-12-05',
      paymentMethod: 'cash',
    });
    const { nextState: afterRecipe } = saveProductWithRecipeState(afterPrice, {
      businessId: PUTRA_BUSINESS_ID,
      productId: 'prod-putra-mi-ayam',
      name: 'Mi Ayam Komplit',
      sellingPriceRp: 15000,
      pricingMode: 'portion',
      batchYield: 1,
      extraProductionCostRp: 1000,
      items: [{ ingredientId: 'ing-putra-ayam', quantity: 100, unit: 'g' }],
    });

    const histSaleAfter = afterRecipe.sales.find((s) => s.id === 'sale-putra-hist-1')!;
    expect(histSaleAfter.hppRpSnapshot).toBe(6500);
    expect(histSaleAfter.sellPriceRpSnapshot).toBe(12000);
  });

  it('T14 & T40: blocks cross-profile foreign keys (BR21) and archives referenced ingredients instead of hard delete', () => {
    const initial = createInitialAppState('2026-12-05');

    // Attempt to record sale for Putra using Rani's product -> DomainOwnershipError
    expect(() =>
      recordSaleState(initial, {
        businessId: PUTRA_BUSINESS_ID,
        productId: 'prod-rani-es-teh',
        date: '2026-12-05',
        quantity: 5,
        paymentMethod: 'cash',
      })
    ).toThrow(DomainOwnershipError);

    // Attempt to reference Rani's ingredient inside Putra's recipe -> DomainOwnershipError
    expect(() =>
      saveProductWithRecipeState(initial, {
        businessId: PUTRA_BUSINESS_ID,
        name: 'Menu Lintas Profil',
        sellingPriceRp: 10000,
        pricingMode: 'portion',
        batchYield: 1,
        extraProductionCostRp: 0,
        items: [{ ingredientId: 'ing-rani-gula', quantity: 50, unit: 'g' }],
      })
    ).toThrow(DomainOwnershipError);

    // T40: Ingredient used in recipe is archived, NOT hard deleted
    const { nextState: afterArchive, action } = archiveOrDeleteIngredientState(
      initial,
      PUTRA_BUSINESS_ID,
      'ing-putra-ayam'
    );
    expect(action).toBe('archived');
    const archived = afterArchive.ingredients.find((i) => i.id === 'ing-putra-ayam');
    expect(archived?.archivedAt).toBeTruthy();
  });

  it('T33 & T42: saving scenario mutates only scenarios[] and duplicate idempotencyKey creates only one transaction', () => {
    const initial = createInitialAppState('2026-12-05');
    const afterScen = saveScenarioState(initial, {
      id: 'scen-1',
      businessId: PUTRA_BUSINESS_ID,
      productId: 'prod-putra-mi-ayam',
      productNameSnapshot: 'Mi Ayam Komplit',
      title: 'Test Scenario',
      objective: 'max_operating_profit',
      baselineSnapshot: {
        lockedAt: '2026-12-05T00:00:00Z',
        productId: 'prod-putra-mi-ayam',
        productName: 'Mi Ayam Komplit',
        recipeVersion: 1,
        horizonDays: 1,
        sellingPriceRp: 12000,
        hppPerPortionRp: 6500,
        dailyVolume: 60,
        dailyOperatingExpenseRp: 50000,
        targetMarginPct: 45,
        grossProfitPerPortionRp: 5500,
        grossMarginPct: 45.83,
        revenueRp: 720000,
        totalHppRp: 390000,
        grossProfitRp: 330000,
        operatingProfitRp: 280000,
        ingredientUnitPrices: {},
      },
      candidates: [],
      results: [],
      calculationVersion: '2.0.0',
      createdAt: '2026-12-05T00:00:00Z',
    });

    expect(afterScen.scenarios).toHaveLength(1);
    expect(afterScen.sales).toEqual(initial.sales);
    expect(afterScen.purchases).toEqual(initial.purchases);
    expect(afterScen.products).toEqual(initial.products);

    // T42: Double submit with same idempotencyKey creates 1 sale only
    const first = recordSaleState(initial, {
      businessId: PUTRA_BUSINESS_ID,
      productId: 'prod-putra-mi-ayam',
      date: '2026-12-05',
      quantity: 10,
      paymentMethod: 'cash',
      idempotencyKey: 'key-same-1',
    });
    const second = recordSaleState(first.nextState, {
      businessId: PUTRA_BUSINESS_ID,
      productId: 'prod-putra-mi-ayam',
      date: '2026-12-05',
      quantity: 10,
      paymentMethod: 'cash',
      idempotencyKey: 'key-same-1',
    });
    expect(second.deduplicated).toBe(true);
    expect(second.nextState.sales.length).toBe(first.nextState.sales.length);
  });

  it('T41: StoragePersistenceError on quota failure and corrupt JSON quarantine on load', () => {
    const failingStorage: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {},
    };
    const repoFail = new LocalStorageAppRepository(failingStorage);
    expect(() => repoFail.save(createInitialAppState('2026-12-05'))).toThrow(
      StoragePersistenceError
    );

    const mem = createMemoryStorage();
    mem.setItem(STORAGE_KEY, '{corrupt json!!!');
    const repoCorrupt = new LocalStorageAppRepository(mem);
    const loaded = repoCorrupt.load();
    expect(loaded.quarantinedNotice).toBeTruthy();
    expect(loaded.state.businesses.length).toBeGreaterThanOrEqual(2);
    const quarantineKeys = Array.from(mem.store.keys()).filter((k) =>
      k.startsWith('marginguard:v2:quarantine:')
    );
    expect(quarantineKeys).toHaveLength(1);
  });

  it('T37: ignores late async AI response from Profile A after switching to Profile B', async () => {
    let resolveFetch!: (val: Response) => void;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        })
    );

    const mem = createMemoryStorage();
    const repo = new LocalStorageAppRepository(mem);

    function Harness() {
      const app = useApp();
      return (
        <div>
          <button type="button" onClick={() => app.selectDemoProfile('putra')}>
            select-putra
          </button>
          <button type="button" onClick={() => app.selectDemoProfile('rani')}>
            select-rani
          </button>
          <button
            type="button"
            onClick={() => {
              void app.runAiAnalysis({
                kind: 'general_qa',
                question: 'Analisis Putra',
                context: {
                  period: { label: 'Hari ini' },
                  mode: 'demo',
                  metrics: [{ id: 'm1', label: 'Omzet', value: 720000, unit: 'IDR' }],
                  assumptions: [],
                  dataWarnings: [],
                },
              });
            }}
          >
            run-ai
          </button>
          <div data-testid="active-id">{app.activeBusiness?.id ?? 'none'}</div>
          <div data-testid="ai-summary">{app.aiSession.result?.summary ?? 'empty'}</div>
        </div>
      );
    }

    render(
      <AppProvider repository={repo}>
        <Harness />
      </AppProvider>
    );

    act(() => {
      screen.getByText('select-putra').click();
    });
    expect(screen.getByTestId('active-id').textContent).toBe(PUTRA_BUSINESS_ID);

    act(() => {
      screen.getByText('run-ai').click();
    });

    // Switch to Rani BEFORE Putra's AI response resolves!
    act(() => {
      screen.getByText('select-rani').click();
    });
    expect(screen.getByTestId('active-id').textContent).toBe(RANI_BUSINESS_ID);

    // Now resolve the stale response for Putra
    await act(async () => {
      resolveFetch(
        new Response(
          JSON.stringify({
            mode: 'rule_fallback',
            summary: 'STALE PUTRA RESPONSE',
            findings: [],
            actions: [],
            assumptions: [],
            limitations: [],
            generatedAt: '2026-12-05T00:00:00Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
      await Promise.resolve();
    });

    // Stale response MUST be discarded and NEVER rendered under Bu Rani!
    expect(screen.getByTestId('ai-summary').textContent).toBe('empty');
    fetchSpy.mockRestore();
  });

  it('BUG-02, BUG-09, BUG-12 regressions: strict Alert/Scenario Zod quarantine, duplicate recipe ingredient blocked, idempotent same-day demo shock', async () => {
    const { simulateDemoMarketShockState } = await import('../repositories/useCases');
    const today = '2026-12-05';
    const initial = createInitialAppState(today);

    // BUG-02: corrupt alert entry in LocalStorage must be quarantined by strict AlertSchema
    const mem = createMemoryStorage();
    const corruptState = {
      ...initial,
      alerts: [{ broken: 'missing-all-required-fields' }],
    };
    mem.setItem(STORAGE_KEY, JSON.stringify(corruptState));
    const repo = new LocalStorageAppRepository(mem);
    const loaded = repo.load();
    expect(loaded.quarantinedNotice).toBeTruthy();
    expect(loaded.state.alerts).toEqual([]);

    // BUG-09: duplicate ingredient in one recipe must be rejected
    expect(() =>
      saveProductWithRecipeState(initial, {
        businessId: PUTRA_BUSINESS_ID,
        name: 'Menu Duplikat',
        sellingPriceRp: 15000,
        pricingMode: 'portion',
        batchYield: 1,
        extraProductionCostRp: 0,
        items: [
          { ingredientId: 'ing-putra-ayam', quantity: 50, unit: 'g' },
          { ingredientId: 'ing-putra-ayam', quantity: 25, unit: 'g' },
        ],
      })
    ).toThrow(/lebih dari satu kali/i);

    // BUG-12: clicking +20% demo shock twice on the same day stays Rp48.000 (never compounds to Rp57.600!)
    const shock1 = simulateDemoMarketShockState(initial, {
      businessId: PUTRA_BUSINESS_ID,
      commodityId: 'com_7',
      changePct: 20,
      todayJakarta: today,
    });
    const shock2 = simulateDemoMarketShockState(shock1.nextState, {
      businessId: PUTRA_BUSINESS_ID,
      commodityId: 'com_7',
      changePct: 20,
      todayJakarta: today,
    });
    const todayObs = shock2.nextState.demoObservations.find(
      (o) => o.commodityId === 'com_7' && o.observedDate === today
    );
    expect(todayObs?.priceRp).toBe(48000);
    expect(shock2.newAlerts).toHaveLength(0);
  });

  it('UAT Regression (BUG-30): AppProvider activeDataFingerprint stays compact (<=64 chars) and changes on data mutation', () => {
    const mem = createMemoryStorage();
    const repo = new LocalStorageAppRepository(mem);

    function FingerprintHarness() {
      const app = useApp();
      return (
        <div>
          <button type="button" onClick={() => app.selectDemoProfile('putra')}>
            sel-putra
          </button>
          <button
            type="button"
            onClick={() => app.simulateDemoShock('com_7', 20)}
          >
            trigger-shock
          </button>
          <div data-testid="fp-val">{app.activeDataFingerprint}</div>
        </div>
      );
    }

    render(
      <AppProvider repository={repo}>
        <FingerprintHarness />
      </AppProvider>
    );

    act(() => {
      screen.getByText('sel-putra').click();
    });
    const fpBefore = screen.getByTestId('fp-val').textContent ?? '';
    expect(fpBefore.startsWith('fp-')).toBe(true);
    expect(fpBefore.length).toBeLessThanOrEqual(64);

    act(() => {
      screen.getByText('trigger-shock').click();
    });
    const fpAfter = screen.getByTestId('fp-val').textContent ?? '';
    expect(fpAfter.length).toBeLessThanOrEqual(64);
    expect(fpAfter).not.toBe(fpBefore);
  });
});
