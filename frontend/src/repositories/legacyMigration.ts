import { PersistedAppStateSchema } from '../domain/schemas';
import type {
  Business,
  CashAdjustment,
  Expense,
  Ingredient,
  IngredientPriceEntry,
  PersistedAppState,
  Product,
  Purchase,
  RecipeItem,
  Sale,
  Scenario,
} from '../domain/types';
import { STORAGE_KEY } from './localStorageRepository';

export interface LegacyLocalBusinessCandidate {
  business: Business;
  idempotencyKey: string;
  sourceFingerprint: string;
  counts: {
    ingredients: number;
    purchases: number;
    priceEntries: number;
    products: number;
    recipeItems: number;
    sales: number;
    expenses: number;
    cashAdjustments: number;
    scenarios: number;
  };
  payload: {
    ingredients: Ingredient[];
    purchases: Purchase[];
    priceEntries: IngredientPriceEntry[];
    products: Product[];
    recipeItems: RecipeItem[];
    sales: Sale[];
    expenses: Expense[];
    cashAdjustments: CashAdjustment[];
    scenarios: Scenario[];
  };
}

function stableHash(input: string): string {
  // Deterministic FNV-1a 64-bit-like hex hash (browser-safe without async subtleCrypto)
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

/**
 * Inspects legacy LocalStorage (`marginguard:v2:state`) for genuine non-demo user businesses
 * (`mode === 'local'`) that may be optionally imported into an authenticated Supabase cloud account.
 *
 * Security & Integrity guarantees (Phase 3.6):
 * - STRICTLY excludes Demo profiles (`mode === 'demo'`, `demo-putra`, `demo-rani`).
 * - Validates full schema before offering migration.
 * - Produces deterministic idempotencyKey so retries never create duplicate cloud rows.
 * - Never deletes local data until cloud import is explicitly verified complete.
 */
export function detectLegacyLocalBusinesses(
  storage: Pick<Storage, 'getItem'> | null = typeof window !== 'undefined'
    ? window.localStorage
    : null
): LegacyLocalBusinessCandidate[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = PersistedAppStateSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return [];

    const state = parsed.data as PersistedAppState;
    const localBusinesses = state.businesses.filter(
      (b) => b.mode === 'local' && !b.demoKey && !b.id.startsWith('demo-')
    );

    return localBusinesses.map((biz) => {
      const ingredients = state.ingredients.filter((i) => i.businessId === biz.id);
      const purchases = state.purchases.filter((p) => p.businessId === biz.id);
      const priceEntries = state.priceEntries.filter((p) => p.businessId === biz.id);
      const products = state.products.filter((p) => p.businessId === biz.id);
      const recipeItems = state.recipeItems.filter((r) => r.businessId === biz.id);
      const sales = state.sales.filter((s) => s.businessId === biz.id);
      const expenses = state.expenses.filter((e) => e.businessId === biz.id);
      const cashAdjustments = state.cashAdjustments.filter((c) => c.businessId === biz.id);
      const scenarios = state.scenarios.filter((s) => s.businessId === biz.id);

      const payload = {
        ingredients,
        purchases,
        priceEntries,
        products,
        recipeItems,
        sales,
        expenses,
        cashAdjustments,
        scenarios,
      };
      const sourceFingerprint = stableHash(JSON.stringify({ bizId: biz.id, payload }));
      const idempotencyKey = `legacy-v2:${biz.id}:${sourceFingerprint}`;

      return {
        business: biz,
        idempotencyKey,
        sourceFingerprint,
        counts: {
          ingredients: ingredients.length,
          purchases: purchases.length,
          priceEntries: priceEntries.length,
          products: products.length,
          recipeItems: recipeItems.length,
          sales: sales.length,
          expenses: expenses.length,
          cashAdjustments: cashAdjustments.length,
          scenarios: scenarios.length,
        },
        payload,
      };
    });
  } catch {
    return [];
  }
}

/**
 * Safely removes ONLY the imported legacy local business from LocalStorage AFTER cloud import
 * has been explicitly confirmed by the server. Demo profiles remain completely untouched.
 */
export function removeImportedLegacyBusiness(
  businessId: string,
  storage: Pick<Storage, 'getItem' | 'setItem'> | null = typeof window !== 'undefined'
    ? window.localStorage
    : null
): boolean {
  if (!storage || businessId.startsWith('demo-')) return false;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return false;
    const parsed = PersistedAppStateSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return false;
    const prev = parsed.data as PersistedAppState;
    const target = prev.businesses.find((b) => b.id === businessId && b.mode === 'local');
    if (!target) return false;

    const next: PersistedAppState = {
      ...prev,
      activeBusinessId: prev.activeBusinessId === businessId ? null : prev.activeBusinessId,
      businesses: prev.businesses.filter((b) => b.id !== businessId),
      ingredients: prev.ingredients.filter((i) => i.businessId !== businessId),
      priceEntries: prev.priceEntries.filter((p) => p.businessId !== businessId),
      products: prev.products.filter((p) => p.businessId !== businessId),
      recipeItems: prev.recipeItems.filter((r) => r.businessId !== businessId),
      sales: prev.sales.filter((s) => s.businessId !== businessId),
      purchases: prev.purchases.filter((p) => p.businessId !== businessId),
      expenses: prev.expenses.filter((e) => e.businessId !== businessId),
      cashAdjustments: prev.cashAdjustments.filter((c) => c.businessId !== businessId),
      alerts: prev.alerts.filter((a) => a.businessId !== businessId),
      scenarios: prev.scenarios.filter((s) => s.businessId !== businessId),
    };
    storage.setItem(STORAGE_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}
