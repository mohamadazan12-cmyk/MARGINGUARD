import {
  CALCULATION_VERSION,
  type Alert,
  type AlertResolutionAction,
  type AlertStatus,
  type BaseUnit,
  type Business,
  type CashAdjustment,
  type Commodity,
  type DemoKey,
  type Expense,
  type ExpenseType,
  type Ingredient,
  type IngredientPriceEntry,
  type MappingType,
  type Observation,
  type PaymentMethod,
  type PersistedAppState,
  type Product,
  type Purchase,
  type RecipeItem,
  type ReferenceRegion,
  type Sale,
  type Scenario,
  type Unit,
} from '../domain/types';
import { areUnitsCompatible, computeUnitPricePerBase, convertUnit, normalizeExternalUnit } from '../domain/units';
import { getJakartaToday, getLatestPriceEntry } from '../domain/pricing';
import { calculateProductHpp } from '../domain/hpp';
import {
  evaluateActualCostUpdateAlert,
  evaluateMarketRiskAlerts,
  type MarketInsightItem,
} from '../domain/riskRadar';
import { roundRp, roundToDecimals } from '../domain/math';
import { generateId } from '../lib/format';
import { createDemoSeedByKey, PUTRA_BUSINESS_ID, RANI_BUSINESS_ID } from './demoSeeds';
import { DomainOwnershipError } from './types';

function assertBusinessExists(state: PersistedAppState, businessId: string): Business {
  const business = state.businesses.find((b) => b.id === businessId);
  if (!business) {
    throw new DomainOwnershipError('Profil usaha aktif tidak ditemukan.');
  }
  return business;
}

function assertIngredientOwned(
  state: PersistedAppState,
  businessId: string,
  ingredientId: string
): Ingredient {
  const ing = state.ingredients.find((i) => i.id === ingredientId);
  if (!ing || ing.businessId !== businessId) {
    throw new DomainOwnershipError(
      'Bahan baku tidak ditemukan atau bukan milik profil usaha aktif (BR21).'
    );
  }
  return ing;
}

function assertProductOwned(
  state: PersistedAppState,
  businessId: string,
  productId: string
): Product {
  const prod = state.products.find((p) => p.id === productId);
  if (!prod || prod.businessId !== businessId) {
    throw new DomainOwnershipError(
      'Produk tidak ditemukan atau bukan milik profil usaha aktif (BR21).'
    );
  }
  return prod;
}

export function selectBusinessState(state: PersistedAppState, businessId: string): PersistedAppState {
  assertBusinessExists(state, businessId);
  return { ...state, activeBusinessId: businessId };
}

export function createLocalBusinessState(
  state: PersistedAppState,
  input: {
    name: string;
    type: string;
    locationText?: string | null;
    referenceRegion?: ReferenceRegion | null;
    targetMarginPct?: number | null;
    targetMarginIsExample?: boolean;
  }
): { nextState: PersistedAppState; business: Business } {
  const trimmedName = input.name.trim();
  if (trimmedName.length < 1 || trimmedName.length > 80) {
    throw new Error('Nama usaha harus antara 1 sampai 80 karakter (F01.2).');
  }
  if (
    input.targetMarginPct !== null &&
    input.targetMarginPct !== undefined &&
    (!Number.isFinite(input.targetMarginPct) ||
      input.targetMarginPct < 0 ||
      input.targetMarginPct >= 100)
  ) {
    throw new Error('Target margin harus di antara 0% sampai 99,99% (F01.2).');
  }

  const nowIso = new Date().toISOString();
  const business: Business = {
    id: generateId('biz'),
    name: trimmedName,
    type: input.type.trim() || 'Kuliner',
    locationText: input.locationText?.trim() || null,
    referenceRegion: input.referenceRegion ?? null,
    mode: 'local',
    targetMarginPct: input.targetMarginPct ?? null,
    targetMarginIsExample: input.targetMarginIsExample ?? false,
    priceAlertThresholdPct: 5,
    manualPriceStaleDays: 14,
    timezone: 'Asia/Jakarta',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  // F01.5: Empty local profile NEVER gets synthetic data automatically!
  return {
    business,
    nextState: {
      ...state,
      activeBusinessId: business.id,
      businesses: [...state.businesses, business],
    },
  };
}

export function updateBusinessProfileState(
  state: PersistedAppState,
  businessId: string,
  patch: Partial<
    Pick<
      Business,
      | 'name'
      | 'type'
      | 'locationText'
      | 'referenceRegion'
      | 'targetMarginPct'
      | 'targetMarginIsExample'
      | 'priceAlertThresholdPct'
      | 'manualPriceStaleDays'
    >
  >
): PersistedAppState {
  const existing = assertBusinessExists(state, businessId);
  const nextName = patch.name !== undefined ? patch.name.trim() : existing.name;
  if (nextName.length < 1 || nextName.length > 80) {
    throw new Error('Nama usaha harus antara 1 sampai 80 karakter.');
  }
  if (
    patch.targetMarginPct !== undefined &&
    patch.targetMarginPct !== null &&
    (!Number.isFinite(patch.targetMarginPct) ||
      patch.targetMarginPct < 0 ||
      patch.targetMarginPct >= 100)
  ) {
    throw new Error('Target margin harus berada antara 0% dan 99,99%.');
  }

  const updated: Business = {
    ...existing,
    ...patch,
    name: nextName,
    updatedAt: new Date().toISOString(),
  };

  return {
    ...state,
    businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
  };
}

/**
 * F01.5 & T03: Resets ONLY the chosen demo profile (Putra or Rani).
 * Leaves the other demo profile and all user-created local profiles untouched.
 */
export function resetDemoProfileState(
  state: PersistedAppState,
  demoKey: DemoKey,
  todayJakarta = getJakartaToday()
): PersistedAppState {
  const targetId = demoKey === 'putra' ? PUTRA_BUSINESS_ID : RANI_BUSINESS_ID;
  const fresh = createDemoSeedByKey(demoKey, todayJakarta);

  const otherObs = state.demoObservations.filter((obs) => {
    if (demoKey === 'putra') {
      return !obs.id.startsWith('obs-demo-putra-') && obs.regionKey !== fresh.business.referenceRegion?.key;
    }
    return !obs.id.startsWith('obs-demo-rani-') && obs.regionKey !== fresh.business.referenceRegion?.key;
  });

  return {
    ...state,
    businesses: [
      ...state.businesses.filter((b) => b.id !== targetId),
      fresh.business,
    ],
    ingredients: [
      ...state.ingredients.filter((i) => i.businessId !== targetId),
      ...fresh.ingredients,
    ],
    priceEntries: [
      ...state.priceEntries.filter((e) => e.businessId !== targetId),
      ...fresh.priceEntries,
    ],
    products: [
      ...state.products.filter((p) => p.businessId !== targetId),
      ...fresh.products,
    ],
    recipeItems: [
      ...state.recipeItems.filter((r) => r.businessId !== targetId),
      ...fresh.recipeItems,
    ],
    sales: [
      ...state.sales.filter((s) => s.businessId !== targetId),
      ...fresh.sales,
    ],
    purchases: [
      ...state.purchases.filter((p) => p.businessId !== targetId),
      ...fresh.purchases,
    ],
    expenses: [
      ...state.expenses.filter((e) => e.businessId !== targetId),
      ...fresh.expenses,
    ],
    cashAdjustments: [
      ...state.cashAdjustments.filter((a) => a.businessId !== targetId),
      ...fresh.cashAdjustments,
    ],
    alerts: state.alerts.filter((a) => a.businessId !== targetId),
    scenarios: state.scenarios.filter((sc) => sc.businessId !== targetId),
    demoObservations: [...otherObs, ...fresh.demoObservations],
  };
}

function validateCommodityMapping(params: {
  mappingType: MappingType;
  baseUnit: BaseUnit;
  commodityId?: string | null;
  commodityUnit?: string | null;
  confirmed: boolean;
}) {
  if (params.mappingType === 'manual') return;
  if (!params.commodityId) {
    throw new Error('Pilih komoditas katalog terlebih dahulu untuk mapping direct atau proxy.');
  }
  if (!params.confirmed) {
    throw new Error('Mapping komoditas wajib dikonfirmasi oleh pengguna sebelum disimpan (F02.2).');
  }
  if (params.mappingType === 'direct' && params.commodityUnit) {
    const extUnit = normalizeExternalUnit(params.commodityUnit);
    if (!extUnit || !areUnitsCompatible(params.baseUnit, extUnit)) {
      throw new Error(
        `Satuan bahan (${params.baseUnit}) tidak sepadan dengan satuan referensi pasar (${params.commodityUnit}). Dilarang konversi massa-volume otomatis; gunakan mode Proxy atau Manual (F02.2 / BR02).`
      );
    }
  }
}

export function addIngredientWithInitialPriceState(
  state: PersistedAppState,
  input: {
    businessId: string;
    name: string;
    quantity: number;
    purchaseUnit: Unit;
    totalPriceRp: number;
    isExplicitFree?: boolean;
    actualDate: string;
    supplier?: string | null;
    note?: string | null;
    recordAsCashPurchase: boolean; // F02.5: explicit choice quote/opening (no cash) vs actual purchase (cash out)
    paymentMethod?: PaymentMethod;
    mappingType: MappingType;
    commodityId?: string | null;
    commodityLabel?: string | null;
    commodityUnit?: string | null;
    mappingConfirmed?: boolean;
    idempotencyKey?: string;
  }
): { nextState: PersistedAppState; ingredient: Ingredient } {
  assertBusinessExists(state, input.businessId);
  const trimmedName = input.name.trim();
  if (!trimmedName) {
    throw new Error('Nama bahan baku wajib diisi.');
  }

  const unitCalc = computeUnitPricePerBase({
    totalPriceRp: input.totalPriceRp,
    quantity: input.quantity,
    purchaseUnit: input.purchaseUnit,
    isExplicitFree: input.isExplicitFree,
  });
  if (!unitCalc.ok) {
    throw new Error(unitCalc.error);
  }

  validateCommodityMapping({
    mappingType: input.mappingType,
    baseUnit: unitCalc.baseUnit,
    commodityId: input.commodityId,
    commodityUnit: input.commodityUnit,
    confirmed: Boolean(input.mappingConfirmed),
  });

  const nowIso = new Date().toISOString();
  const ingredient: Ingredient = {
    id: generateId('ing'),
    businessId: input.businessId,
    name: trimmedName,
    baseUnit: unitCalc.baseUnit,
    mappingType: input.mappingType,
    commodityId: input.mappingType === 'manual' ? null : (input.commodityId ?? null),
    commodityLabel: input.mappingType === 'manual' ? null : (input.commodityLabel ?? null),
    commodityUnit: input.mappingType === 'manual' ? null : (input.commodityUnit ?? null),
    confirmedAt: input.mappingType === 'manual' ? null : nowIso,
    archivedAt: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const priceEntryId = generateId('pe');
  const purchaseId = input.recordAsCashPurchase ? generateId('pur') : null;

  const priceEntry: IngredientPriceEntry = {
    id: priceEntryId,
    businessId: input.businessId,
    ingredientId: ingredient.id,
    purchaseId,
    kind: input.recordAsCashPurchase ? 'purchase' : 'opening',
    quantity: input.quantity,
    purchaseUnit: input.purchaseUnit,
    totalPriceRp: roundRp(input.totalPriceRp),
    isExplicitFree: input.isExplicitFree,
    unitPricePerBaseRp: unitCalc.unitPricePerBaseRp,
    actualDate: input.actualDate,
    supplier: input.supplier?.trim() || null,
    note: input.note?.trim() || null,
    recordedAt: nowIso,
    deletedAt: null,
  };

  const nextPurchases = [...state.purchases];
  if (input.recordAsCashPurchase && purchaseId) {
    nextPurchases.push({
      id: purchaseId,
      businessId: input.businessId,
      date: input.actualDate,
      ingredientId: ingredient.id,
      ingredientNameSnapshot: ingredient.name,
      quantity: input.quantity,
      unit: input.purchaseUnit,
      totalRp: roundRp(input.totalPriceRp),
      isExplicitFree: input.isExplicitFree,
      paymentMethod: input.paymentMethod ?? 'cash',
      supplier: input.supplier?.trim() || null,
      note: input.note?.trim() || null,
      priceEntryId,
      idempotencyKey: input.idempotencyKey,
      createdAt: nowIso,
    });
  }

  return {
    ingredient,
    nextState: {
      ...state,
      ingredients: [...state.ingredients, ingredient],
      priceEntries: [...state.priceEntries, priceEntry],
      purchases: nextPurchases,
    },
  };
}

export function updateIngredientMappingState(
  state: PersistedAppState,
  input: {
    businessId: string;
    ingredientId: string;
    name?: string;
    mappingType: MappingType;
    commodityId?: string | null;
    commodityLabel?: string | null;
    commodityUnit?: string | null;
    confirmed: boolean;
  }
): PersistedAppState {
  assertBusinessExists(state, input.businessId);
  const existing = assertIngredientOwned(state, input.businessId, input.ingredientId);

  validateCommodityMapping({
    mappingType: input.mappingType,
    baseUnit: existing.baseUnit,
    commodityId: input.commodityId,
    commodityUnit: input.commodityUnit,
    confirmed: input.confirmed,
  });

  const nowIso = new Date().toISOString();
  const updated: Ingredient = {
    ...existing,
    name: input.name?.trim() || existing.name,
    mappingType: input.mappingType,
    commodityId: input.mappingType === 'manual' ? null : (input.commodityId ?? null),
    commodityLabel: input.mappingType === 'manual' ? null : (input.commodityLabel ?? null),
    commodityUnit: input.mappingType === 'manual' ? null : (input.commodityUnit ?? null),
    confirmedAt: input.mappingType === 'manual' ? null : nowIso,
    updatedAt: nowIso,
  };

  return {
    ...state,
    ingredients: state.ingredients.map((i) => (i.id === existing.id ? updated : i)),
  };
}

/**
 * F02.7 & T40: Hard delete is blocked if ingredient is referenced by any recipe or purchase.
 * Instead archives the ingredient safely so historical snapshots remain intact.
 */
export function archiveOrDeleteIngredientState(
  state: PersistedAppState,
  businessId: string,
  ingredientId: string
): { nextState: PersistedAppState; action: 'archived' | 'deleted' } {
  assertBusinessExists(state, businessId);
  const existing = assertIngredientOwned(state, businessId, ingredientId);

  const referencedInRecipe = state.recipeItems.some(
    (ri) => ri.businessId === businessId && ri.ingredientId === ingredientId
  );
  const referencedInPurchase = state.purchases.some(
    (p) => p.businessId === businessId && p.ingredientId === ingredientId
  );

  if (referencedInRecipe || referencedInPurchase) {
    const nowIso = new Date().toISOString();
    return {
      action: 'archived',
      nextState: {
        ...state,
        ingredients: state.ingredients.map((i) =>
          i.id === existing.id ? { ...i, archivedAt: nowIso, updatedAt: nowIso } : i
        ),
      },
    };
  }

  return {
    action: 'deleted',
    nextState: {
      ...state,
      ingredients: state.ingredients.filter((i) => i.id !== existing.id),
      priceEntries: state.priceEntries.filter((e) => e.ingredientId !== existing.id),
    },
  };
}

/**
 * F02.5, BR11, BR12, T11, T12: Records a supplier price quote (NO cash transaction!).
 * If actualDate is >= current latest date and unit price changes, emits actual_cost_update alert.
 */
export function recordPriceQuoteState(
  state: PersistedAppState,
  input: {
    businessId: string;
    ingredientId: string;
    quantity: number;
    purchaseUnit: Unit;
    totalPriceRp: number;
    isExplicitFree?: boolean;
    actualDate: string;
    supplier?: string | null;
    note?: string | null;
  }
): { nextState: PersistedAppState; entry: IngredientPriceEntry; actualAlert: Alert | null } {
  const business = assertBusinessExists(state, input.businessId);
  const ingredient = assertIngredientOwned(state, input.businessId, input.ingredientId);

  const unitCalc = computeUnitPricePerBase({
    totalPriceRp: input.totalPriceRp,
    quantity: input.quantity,
    purchaseUnit: input.purchaseUnit,
    expectedBaseUnit: ingredient.baseUnit,
    isExplicitFree: input.isExplicitFree,
  });
  if (!unitCalc.ok) {
    throw new Error(unitCalc.error);
  }

  const previousLatest = getLatestPriceEntry(state.priceEntries, ingredient.id, business.id);
  const nowIso = new Date().toISOString();
  const entry: IngredientPriceEntry = {
    id: generateId('pe'),
    businessId: business.id,
    ingredientId: ingredient.id,
    purchaseId: null,
    kind: 'quote',
    quantity: input.quantity,
    purchaseUnit: input.purchaseUnit,
    totalPriceRp: roundRp(input.totalPriceRp),
    isExplicitFree: input.isExplicitFree,
    unitPricePerBaseRp: unitCalc.unitPricePerBaseRp,
    actualDate: input.actualDate,
    supplier: input.supplier?.trim() || null,
    note: input.note?.trim() || null,
    recordedAt: nowIso,
    deletedAt: null,
  };

  const nextPriceEntries = [...state.priceEntries, entry];
  const newLatest = getLatestPriceEntry(nextPriceEntries, ingredient.id, business.id);

  let actualAlert: Alert | null = null;
  if (
    previousLatest &&
    newLatest &&
    newLatest.id === entry.id &&
    previousLatest.unitPricePerBaseRp !== newLatest.unitPricePerBaseRp
  ) {
    actualAlert = evaluateActualCostUpdateAlert({
      business,
      ingredient,
      previousPriceRp: previousLatest.unitPricePerBaseRp,
      newPriceRp: newLatest.unitPricePerBaseRp,
      previousDate: previousLatest.actualDate,
      currentDate: newLatest.actualDate,
      eventId: entry.id,
      products: state.products,
      recipeItems: state.recipeItems,
      ingredients: state.ingredients,
      priceEntries: nextPriceEntries,
      existingAlerts: state.alerts,
    });
  }

  return {
    entry,
    actualAlert,
    nextState: {
      ...state,
      priceEntries: nextPriceEntries,
      alerts: actualAlert ? [actualAlert, ...state.alerts] : state.alerts,
    },
  };
}

/**
 * F02.5, F05.6, F06.3, BR11, BR12, BR25, T11, T12, T22, T42:
 * Records ONE actual purchase (cash outflow) linked 1-to-1 with ONE price entry.
 * Idempotent via idempotencyKey. Backdated purchases never overwrite newer prices.
 */
export function recordPurchaseState(
  state: PersistedAppState,
  input: {
    businessId: string;
    ingredientId: string;
    quantity: number;
    unit: Unit;
    totalRp: number;
    isExplicitFree?: boolean;
    date: string;
    paymentMethod: PaymentMethod;
    supplier?: string | null;
    note?: string | null;
    idempotencyKey?: string;
  }
): {
  nextState: PersistedAppState;
  purchase: Purchase;
  actualAlert: Alert | null;
  deduplicated: boolean;
} {
  const business = assertBusinessExists(state, input.businessId);
  const ingredient = assertIngredientOwned(state, input.businessId, input.ingredientId);

  if (input.idempotencyKey) {
    const existing = state.purchases.find(
      (p) => p.businessId === business.id && p.idempotencyKey === input.idempotencyKey
    );
    if (existing) {
      return { nextState: state, purchase: existing, actualAlert: null, deduplicated: true };
    }
  }

  const unitCalc = computeUnitPricePerBase({
    totalPriceRp: input.totalRp,
    quantity: input.quantity,
    purchaseUnit: input.unit,
    expectedBaseUnit: ingredient.baseUnit,
    isExplicitFree: input.isExplicitFree,
  });
  if (!unitCalc.ok) {
    throw new Error(unitCalc.error);
  }

  const previousLatest = getLatestPriceEntry(state.priceEntries, ingredient.id, business.id);
  const nowIso = new Date().toISOString();
  const purchaseId = generateId('pur');
  const priceEntryId = generateId('pe');

  const purchase: Purchase = {
    id: purchaseId,
    businessId: business.id,
    date: input.date,
    ingredientId: ingredient.id,
    ingredientNameSnapshot: ingredient.name,
    quantity: input.quantity,
    unit: input.unit,
    totalRp: roundRp(input.totalRp),
    isExplicitFree: input.isExplicitFree,
    paymentMethod: input.paymentMethod,
    supplier: input.supplier?.trim() || null,
    note: input.note?.trim() || null,
    priceEntryId,
    idempotencyKey: input.idempotencyKey,
    createdAt: nowIso,
  };

  const priceEntry: IngredientPriceEntry = {
    id: priceEntryId,
    businessId: business.id,
    ingredientId: ingredient.id,
    purchaseId,
    kind: 'purchase',
    quantity: input.quantity,
    purchaseUnit: input.unit,
    totalPriceRp: roundRp(input.totalRp),
    isExplicitFree: input.isExplicitFree,
    unitPricePerBaseRp: unitCalc.unitPricePerBaseRp,
    actualDate: input.date,
    supplier: input.supplier?.trim() || null,
    note: input.note?.trim() || null,
    recordedAt: nowIso,
    deletedAt: null,
  };

  const nextPriceEntries = [...state.priceEntries, priceEntry];
  const newLatest = getLatestPriceEntry(nextPriceEntries, ingredient.id, business.id);

  let actualAlert: Alert | null = null;
  if (
    previousLatest &&
    newLatest &&
    newLatest.id === priceEntry.id &&
    previousLatest.unitPricePerBaseRp !== newLatest.unitPricePerBaseRp
  ) {
    actualAlert = evaluateActualCostUpdateAlert({
      business,
      ingredient,
      previousPriceRp: previousLatest.unitPricePerBaseRp,
      newPriceRp: newLatest.unitPricePerBaseRp,
      previousDate: previousLatest.actualDate,
      currentDate: newLatest.actualDate,
      eventId: purchaseId,
      products: state.products,
      recipeItems: state.recipeItems,
      ingredients: state.ingredients,
      priceEntries: nextPriceEntries,
      existingAlerts: state.alerts,
    });
  }

  return {
    purchase,
    actualAlert,
    deduplicated: false,
    nextState: {
      ...state,
      purchases: [...state.purchases, purchase],
      priceEntries: nextPriceEntries,
      alerts: actualAlert ? [actualAlert, ...state.alerts] : state.alerts,
    },
  };
}

/**
 * F02.6: Deleting a purchase also soft-deletes its linked price entry so latest price
 * recalculates automatically from remaining valid entries. Historical sale snapshots stay intact.
 */
export function deletePurchaseState(
  state: PersistedAppState,
  businessId: string,
  purchaseId: string
): PersistedAppState {
  assertBusinessExists(state, businessId);
  const purchase = state.purchases.find((p) => p.id === purchaseId);
  if (!purchase || purchase.businessId !== businessId) {
    throw new DomainOwnershipError('Catatan pembelian tidak ditemukan pada profil aktif.');
  }

  const nowIso = new Date().toISOString();
  return {
    ...state,
    purchases: state.purchases.filter((p) => p.id !== purchaseId),
    priceEntries: state.priceEntries.map((pe) =>
      pe.id === purchase.priceEntryId || pe.purchaseId === purchaseId
        ? { ...pe, deletedAt: nowIso }
        : pe
    ),
  };
}

export function saveProductWithRecipeState(
  state: PersistedAppState,
  input: {
    businessId: string;
    productId?: string;
    name: string;
    sellingPriceRp: number;
    pricingMode: 'portion' | 'batch';
    batchYield: number;
    extraProductionCostRp: number;
    targetMarginPct?: number | null;
    assumedDailyVolume?: number | null;
    items: Array<{ ingredientId: string; quantity: number; unit: Unit }>;
  }
): { nextState: PersistedAppState; product: Product } {
  assertBusinessExists(state, input.businessId);
  const trimmedName = input.name.trim();
  if (!trimmedName) {
    throw new Error('Nama produk wajib diisi.');
  }
  if (!Number.isInteger(input.batchYield) || input.batchYield <= 0) {
    throw new Error('Jumlah porsi resep wajib bilangan bulat lebih dari 0.');
  }
  if (!Number.isFinite(input.sellingPriceRp) || input.sellingPriceRp <= 0) {
    throw new Error('Harga jual harus lebih dari Rp0.');
  }
  if (!Number.isFinite(input.extraProductionCostRp) || input.extraProductionCostRp < 0) {
    throw new Error('Biaya produksi tambahan harus angka valid Rp0 atau lebih.');
  }

  // Normalize to 1-portion mode & ingredient baseUnit (preserving exact HPP if legacy batchYield > 1 passed)
  const effectiveYield = input.pricingMode === 'portion' ? 1 : input.batchYield;
  const normalizedExtraCostRp =
    effectiveYield > 1
      ? roundToDecimals(input.extraProductionCostRp / effectiveYield, 2)
      : roundRp(input.extraProductionCostRp);

  // Verify EVERY ingredient belongs to active business, has no duplicate rows, and unit matches dimension (BR02, BR21)
  const seenIngredientIds = new Set<string>();
  const normalizedItems: Array<{ ingredientId: string; quantity: number; unit: Unit }> = [];
  for (const item of input.items) {
    if (seenIngredientIds.has(item.ingredientId)) {
      const dupIng = assertIngredientOwned(state, input.businessId, item.ingredientId);
      throw new Error(
        `Bahan "${dupIng.name}" dimasukkan lebih dari satu kali dalam resep yang sama — gabungkan takarannya pada satu baris.`
      );
    }
    seenIngredientIds.add(item.ingredientId);
    const ing = assertIngredientOwned(state, input.businessId, item.ingredientId);
    const conv = convertUnit(item.quantity, item.unit, ing.baseUnit);
    if (!conv.ok) {
      throw new Error(`"${ing.name}": ${conv.error}`);
    }
    const qtyPerPortion = roundToDecimals(
      effectiveYield > 1 ? conv.value / effectiveYield : conv.value,
      6
    );
    if (!Number.isFinite(qtyPerPortion) || qtyPerPortion <= 0) {
      throw new Error(`Takaran "${ing.name}" harus lebih besar dari 0.`);
    }
    normalizedItems.push({
      ingredientId: item.ingredientId,
      quantity: qtyPerPortion,
      unit: ing.baseUnit,
    });
  }

  const nowIso = new Date().toISOString();
  let product: Product;
  let nextProducts: Product[];

  if (input.productId) {
    const existing = assertProductOwned(state, input.businessId, input.productId);
    product = {
      ...existing,
      name: trimmedName,
      sellingPriceRp: roundRp(input.sellingPriceRp),
      pricingMode: 'portion',
      batchYield: 1,
      extraProductionCostRp: normalizedExtraCostRp,
      targetMarginPct: input.targetMarginPct ?? null,
      assumedDailyVolume: input.assumedDailyVolume ?? null,
      recipeVersion: existing.recipeVersion + 1,
      updatedAt: nowIso,
    };
    nextProducts = state.products.map((p) => (p.id === existing.id ? product : p));
  } else {
    product = {
      id: generateId('prod'),
      businessId: input.businessId,
      name: trimmedName,
      sellingPriceRp: roundRp(input.sellingPriceRp),
      pricingMode: 'portion',
      batchYield: 1,
      extraProductionCostRp: normalizedExtraCostRp,
      targetMarginPct: input.targetMarginPct ?? null,
      assumedDailyVolume: input.assumedDailyVolume ?? null,
      recipeVersion: 1,
      archivedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    nextProducts = [...state.products, product];
  }

  const nextRecipeItems: RecipeItem[] = [
    ...state.recipeItems.filter((ri) => ri.productId !== product.id),
    ...normalizedItems.map((item) => ({
      id: generateId('ri'),
      businessId: input.businessId,
      productId: product.id,
      ingredientId: item.ingredientId,
      quantity: item.quantity,
      unit: item.unit,
    })),
  ];

  // Historical sales snapshots are NEVER modified (BR20, T13)
  return {
    product,
    nextState: {
      ...state,
      products: nextProducts,
      recipeItems: nextRecipeItems,
    },
  };
}

export function applyProductSellingPriceState(
  state: PersistedAppState,
  businessId: string,
  productId: string,
  newSellingPriceRp: number
): PersistedAppState {
  assertBusinessExists(state, businessId);
  const product = assertProductOwned(state, businessId, productId);
  if (!Number.isFinite(newSellingPriceRp) || newSellingPriceRp <= 0) {
    throw new Error('Harga jual harus lebih dari Rp0.');
  }
  const updated: Product = {
    ...product,
    sellingPriceRp: roundRp(newSellingPriceRp),
    updatedAt: new Date().toISOString(),
  };
  return {
    ...state,
    products: state.products.map((p) => (p.id === product.id ? updated : p)),
  };
}

export function archiveOrDeleteProductState(
  state: PersistedAppState,
  businessId: string,
  productId: string
): { nextState: PersistedAppState; action: 'archived' | 'deleted' } {
  assertBusinessExists(state, businessId);
  const existing = assertProductOwned(state, businessId, productId);
  const referencedInSale = state.sales.some(
    (s) => s.businessId === businessId && s.productId === productId
  );
  if (referencedInSale) {
    const nowIso = new Date().toISOString();
    return {
      action: 'archived',
      nextState: {
        ...state,
        products: state.products.map((p) =>
          p.id === existing.id ? { ...p, archivedAt: nowIso, updatedAt: nowIso } : p
        ),
      },
    };
  }
  return {
    action: 'deleted',
    nextState: {
      ...state,
      products: state.products.filter((p) => p.id !== existing.id),
      recipeItems: state.recipeItems.filter((ri) => ri.productId !== existing.id),
    },
  };
}

/**
 * F06.1, F06.2, F06.7, BR04, BR20, T13, T14, T42:
 * Records a sale with immutable product name, selling price, and HPP snapshot.
 * Blocks saving incomplete HPP unless user supplies explicit manual HPP override!
 */
export function recordSaleState(
  state: PersistedAppState,
  input: {
    businessId: string;
    productId: string;
    date: string;
    quantity: number;
    sellPriceRpOverride?: number;
    hppManualOverrideRp?: number | null;
    paymentMethod: PaymentMethod;
    note?: string | null;
    idempotencyKey?: string;
  }
): { nextState: PersistedAppState; sale: Sale; deduplicated: boolean } {
  assertBusinessExists(state, input.businessId);
  const product = assertProductOwned(state, input.businessId, input.productId);

  if (input.idempotencyKey) {
    const existing = state.sales.find(
      (s) => s.businessId === input.businessId && s.idempotencyKey === input.idempotencyKey
    );
    if (existing) {
      return { nextState: state, sale: existing, deduplicated: true };
    }
  }

  if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
    throw new Error('Jumlah terjual wajib bilangan bulat lebih dari 0 (F06.7).');
  }

  const sellPrice =
    input.sellPriceRpOverride !== undefined ? input.sellPriceRpOverride : product.sellingPriceRp;
  if (!Number.isFinite(sellPrice) || sellPrice <= 0) {
    throw new Error('Harga jual harus lebih dari Rp0.');
  }

  let hppSnapshot: number;
  let hppManualOverride = false;

  if (
    input.hppManualOverrideRp !== undefined &&
    input.hppManualOverrideRp !== null &&
    Number.isFinite(input.hppManualOverrideRp) &&
    input.hppManualOverrideRp >= 0
  ) {
    hppSnapshot = roundRp(input.hppManualOverrideRp);
    hppManualOverride = true;
  } else {
    // Evaluate HPP valid as of the sale date (F06.1: backdated sales use HPP valid on that date)
    const hppAsOfDate = calculateProductHpp(
      product,
      state.recipeItems,
      state.ingredients,
      state.priceEntries,
      { asOfDate: input.date }
    );

    if (hppAsOfDate.status === 'complete' && hppAsOfDate.hppPerPortionRp !== null) {
      hppSnapshot = hppAsOfDate.hppPerPortionRp;
    } else {
      throw new Error(
        `HPP "${product.name}" belum lengkap untuk tanggal ${input.date} (${hppAsOfDate.incompleteReasons[0] ?? 'data kurang'}). Lengkapi resep/harga bahan atau masukkan HPP manual secara eksplisit (F03.4 / BR04).`
      );
    }
  }

  const nowIso = new Date().toISOString();
  const sale: Sale = {
    id: generateId('sale'),
    businessId: input.businessId,
    date: input.date,
    productId: product.id,
    productNameSnapshot: product.name,
    quantity: input.quantity,
    sellPriceRpSnapshot: roundRp(sellPrice),
    hppRpSnapshot: hppSnapshot,
    calculationVersion: CALCULATION_VERSION,
    hppManualOverride,
    paymentMethod: input.paymentMethod,
    note: input.note?.trim() || null,
    idempotencyKey: input.idempotencyKey,
    editedAt: null,
    editHistory: [],
    createdAt: nowIso,
  };

  return {
    sale,
    deduplicated: false,
    nextState: {
      ...state,
      sales: [...state.sales, sale],
    },
  };
}

export function editSaleState(
  state: PersistedAppState,
  input: {
    businessId: string;
    saleId: string;
    quantity: number;
    sellPriceRpSnapshot: number;
    hppRpSnapshot: number;
    note?: string | null;
    reason: string;
  }
): PersistedAppState {
  assertBusinessExists(state, input.businessId);
  const existing = state.sales.find((s) => s.id === input.saleId);
  if (!existing || existing.businessId !== input.businessId) {
    throw new DomainOwnershipError('Catatan penjualan tidak ditemukan pada profil aktif.');
  }
  if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
    throw new Error('Jumlah terjual harus bilangan bulat > 0.');
  }
  if (!Number.isFinite(input.sellPriceRpSnapshot) || input.sellPriceRpSnapshot <= 0) {
    throw new Error('Harga jual harus lebih dari Rp0.');
  }
  if (!Number.isFinite(input.hppRpSnapshot) || input.hppRpSnapshot < 0) {
    throw new Error('HPP harus >= 0.');
  }

  const nowIso = new Date().toISOString();
  const updated: Sale = {
    ...existing,
    quantity: input.quantity,
    sellPriceRpSnapshot: roundRp(input.sellPriceRpSnapshot),
    hppRpSnapshot: roundRp(input.hppRpSnapshot),
    note: input.note !== undefined ? input.note : existing.note,
    editedAt: nowIso,
    editHistory: [
      ...(existing.editHistory ?? []),
      {
        editedAt: nowIso,
        prevQuantity: existing.quantity,
        prevSellPriceRp: existing.sellPriceRpSnapshot,
        prevHppRp: existing.hppRpSnapshot,
        reason: input.reason.trim() || 'Koreksi eksplisit pengguna',
      },
    ],
  };

  return {
    ...state,
    sales: state.sales.map((s) => (s.id === existing.id ? updated : s)),
  };
}

export function deleteSaleState(
  state: PersistedAppState,
  businessId: string,
  saleId: string
): PersistedAppState {
  assertBusinessExists(state, businessId);
  const existing = state.sales.find((s) => s.id === saleId);
  if (!existing || existing.businessId !== businessId) {
    throw new DomainOwnershipError('Catatan penjualan tidak ditemukan pada profil aktif.');
  }
  return {
    ...state,
    sales: state.sales.filter((s) => s.id !== saleId),
  };
}

export function recordExpenseState(
  state: PersistedAppState,
  input: {
    businessId: string;
    date: string;
    type: ExpenseType;
    category: string;
    amountRp: number;
    note?: string | null;
    idempotencyKey?: string;
  }
): { nextState: PersistedAppState; expense: Expense; deduplicated: boolean } {
  assertBusinessExists(state, input.businessId);
  if (input.idempotencyKey) {
    const existing = state.expenses.find(
      (e) => e.businessId === input.businessId && e.idempotencyKey === input.idempotencyKey
    );
    if (existing) return { nextState: state, expense: existing, deduplicated: true };
  }
  if (!Number.isFinite(input.amountRp) || input.amountRp <= 0) {
    throw new Error('Nominal pengeluaran wajib lebih besar dari Rp0.');
  }
  const cat = input.category.trim();
  if (!cat) throw new Error('Kategori biaya wajib diisi.');

  const expense: Expense = {
    id: generateId('exp'),
    businessId: input.businessId,
    date: input.date,
    type: input.type,
    category: cat,
    amountRp: roundRp(input.amountRp),
    note: input.note?.trim() || null,
    idempotencyKey: input.idempotencyKey,
    createdAt: new Date().toISOString(),
  };

  return {
    expense,
    deduplicated: false,
    nextState: {
      ...state,
      expenses: [...state.expenses, expense],
    },
  };
}

export function deleteExpenseState(
  state: PersistedAppState,
  businessId: string,
  expenseId: string
): PersistedAppState {
  assertBusinessExists(state, businessId);
  const existing = state.expenses.find((e) => e.id === expenseId);
  if (!existing || existing.businessId !== businessId) {
    throw new DomainOwnershipError('Catatan pengeluaran tidak ditemukan pada profil aktif.');
  }
  return {
    ...state,
    expenses: state.expenses.filter((e) => e.id !== expenseId),
  };
}

export function recordCashAdjustmentState(
  state: PersistedAppState,
  input: {
    businessId: string;
    date: string;
    direction: 'in' | 'out';
    amountRp: number;
    reason: 'capital' | 'draw' | 'other';
    note?: string | null;
    idempotencyKey?: string;
  }
): { nextState: PersistedAppState; adjustment: CashAdjustment; deduplicated: boolean } {
  assertBusinessExists(state, input.businessId);
  if (input.idempotencyKey) {
    const existing = state.cashAdjustments.find(
      (a) => a.businessId === input.businessId && a.idempotencyKey === input.idempotencyKey
    );
    if (existing) return { nextState: state, adjustment: existing, deduplicated: true };
  }
  if (!Number.isFinite(input.amountRp) || input.amountRp <= 0) {
    throw new Error('Nominal arus kas tambahan wajib lebih besar dari Rp0.');
  }

  const adjustment: CashAdjustment = {
    id: generateId('adj'),
    businessId: input.businessId,
    date: input.date,
    direction: input.direction,
    amountRp: roundRp(input.amountRp),
    reason: input.reason,
    note: input.note?.trim() || null,
    idempotencyKey: input.idempotencyKey,
    createdAt: new Date().toISOString(),
  };

  return {
    adjustment,
    deduplicated: false,
    nextState: {
      ...state,
      cashAdjustments: [...state.cashAdjustments, adjustment],
    },
  };
}

export function deleteCashAdjustmentState(
  state: PersistedAppState,
  businessId: string,
  adjustmentId: string
): PersistedAppState {
  assertBusinessExists(state, businessId);
  const existing = state.cashAdjustments.find((a) => a.id === adjustmentId);
  if (!existing || existing.businessId !== businessId) {
    throw new DomainOwnershipError('Catatan arus kas tidak ditemukan pada profil aktif.');
  }
  return {
    ...state,
    cashAdjustments: state.cashAdjustments.filter((a) => a.id !== adjustmentId),
  };
}

function mergeObservations(existing: Observation[], incoming: Observation[]): Observation[] {
  const map = new Map<string, Observation>();
  for (const obs of existing) {
    const key = `${obs.provider}|${obs.commodityId}|${obs.regionKey}|${obs.observedDate}|${obs.provenance}`;
    map.set(key, obs);
  }
  for (const obs of incoming) {
    const key = `${obs.provider}|${obs.commodityId}|${obs.regionKey}|${obs.observedDate}|${obs.provenance}`;
    map.set(key, obs);
  }
  return Array.from(map.values()).sort((a, b) => a.observedDate.localeCompare(b.observedDate));
}

export function updateCatalogCacheState(
  state: PersistedAppState,
  commodities: Commodity[]
): PersistedAppState {
  if (commodities.length === 0) return state;
  return {
    ...state,
    catalogCache: commodities,
    catalogCachedAt: new Date().toISOString(),
  };
}

/**
 * Merges synced live market observations into liveObservations (separate from demoObservations!)
 * and evaluates risk alerts strictly for the active business.
 */
export function syncLiveObservationsAndEvaluateRiskState(
  state: PersistedAppState,
  businessId: string,
  incomingLiveObservations: Observation[],
  todayJakarta = getJakartaToday()
): {
  nextState: PersistedAppState;
  newAlerts: Alert[];
  priceDropInsights: MarketInsightItem[];
} {
  const business = assertBusinessExists(state, businessId);
  const mergedLive = mergeObservations(state.liveObservations, incomingLiveObservations);

  // Only local-mode businesses generate live alerts from live observations (BR22)
  if (business.mode !== 'local') {
    return {
      nextState: { ...state, liveObservations: mergedLive },
      newAlerts: [],
      priceDropInsights: [],
    };
  }

  const evalResult = evaluateMarketRiskAlerts({
    business,
    mode: 'local',
    observations: mergedLive,
    ingredients: state.ingredients,
    priceEntries: state.priceEntries,
    products: state.products,
    recipeItems: state.recipeItems,
    existingAlerts: state.alerts,
    todayJakarta,
  });

  return {
    newAlerts: evalResult.newAlerts,
    priceDropInsights: evalResult.priceDropInsights,
    nextState: {
      ...state,
      liveObservations: mergedLive,
      alerts: [...evalResult.newAlerts, ...state.alerts],
    },
  };
}

/**
 * F04.7 & Demo Hero Moment 1:
 * Explicitly simulates a synthetic market price shock (e.g. +20% on Daging Ayam Ras Segar)
 * inside demo mode ONLY. NEVER touches liveObservations or user's actual supplier price!
 */
export function simulateDemoMarketShockState(
  state: PersistedAppState,
  input: {
    businessId: string;
    commodityId: string;
    changePct: number;
    todayJakarta?: string;
  }
): { nextState: PersistedAppState; newAlerts: Alert[] } {
  const business = assertBusinessExists(state, input.businessId);
  if (business.mode !== 'demo') {
    throw new Error('Simulasi lonjakan harga hanya tersedia pada Mode Demo (BR22).');
  }
  if (!business.referenceRegion) {
    throw new Error('Wilayah referensi profil demo belum diatur.');
  }

  const today = input.todayJakarta ?? getJakartaToday();
  const regionKey = business.referenceRegion.key;

  // Always compute shock from latest observation strictly BEFORE today so repeated clicks on the same day are idempotent (BUG-12 fix)
  const existingSeriesBeforeToday = state.demoObservations
    .filter(
      (o) =>
        o.commodityId === input.commodityId &&
        o.regionKey === regionKey &&
        o.observedDate < today
    )
    .sort((a, b) => a.observedDate.localeCompare(b.observedDate));

  const latestPrev = existingSeriesBeforeToday[existingSeriesBeforeToday.length - 1];
  const basePrice = latestPrev?.priceRp ?? 40000;
  const shockedPrice = roundRp(basePrice * (1 + input.changePct / 100));

  const catalogItem = state.catalogCache.find((c) => c.externalId === input.commodityId);

  const syntheticObs: Observation = {
    id: `obs-demo-shock-${business.id}-${input.commodityId}-${today}`,
    provider: 'demo_simulator',
    commodityId: input.commodityId,
    commodityLabel: latestPrev?.commodityLabel ?? catalogItem?.label ?? input.commodityId,
    regionKey,
    regionName: business.referenceRegion.name,
    regionLevel: business.referenceRegion.level,
    marketType: 'pasar_tradisional',
    unit: latestPrev?.unit ?? catalogItem?.referenceUnit ?? 'kg',
    priceRp: Math.max(100, shockedPrice),
    observedDate: today,
    fetchedAt: new Date().toISOString(),
    provenance: 'demo_simulation',
    valid: true,
  };

  const mergedDemo = mergeObservations(state.demoObservations, [syntheticObs]);
  const evalResult = evaluateMarketRiskAlerts({
    business,
    mode: 'demo',
    observations: mergedDemo,
    ingredients: state.ingredients,
    priceEntries: state.priceEntries,
    products: state.products,
    recipeItems: state.recipeItems,
    existingAlerts: state.alerts,
    todayJakarta: today,
  });

  return {
    newAlerts: evalResult.newAlerts,
    nextState: {
      ...state,
      demoObservations: mergedDemo,
      alerts: [...evalResult.newAlerts, ...state.alerts],
    },
  };
}

export function updateAlertStatusState(
  state: PersistedAppState,
  businessId: string,
  alertId: string,
  status: AlertStatus,
  resolutionAction?: AlertResolutionAction | null
): PersistedAppState {
  assertBusinessExists(state, businessId);
  const existing = state.alerts.find((a) => a.id === alertId);
  if (!existing || existing.businessId !== businessId) {
    throw new DomainOwnershipError('Notifikasi risiko tidak ditemukan pada profil aktif.');
  }
  return {
    ...state,
    alerts: state.alerts.map((a) =>
      a.id === alertId
        ? {
            ...a,
            status,
            ...(resolutionAction !== undefined ? { resolutionAction } : {}),
            updatedAt: new Date().toISOString(),
          }
        : a
    ),
  };
}

/**
 * F08.7 & BR19 & T33: Saves a scenario record strictly into scenarios[] without touching
 * products, recipes, sales, purchases, expenses, cash adjustments, or alerts.
 */
export function saveScenarioState(
  state: PersistedAppState,
  scenario: Scenario
): PersistedAppState {
  assertBusinessExists(state, scenario.businessId);
  assertProductOwned(state, scenario.businessId, scenario.productId);
  return {
    ...state,
    scenarios: [scenario, ...state.scenarios.filter((s) => s.id !== scenario.id)],
  };
}

export function deleteScenarioState(
  state: PersistedAppState,
  businessId: string,
  scenarioId: string
): PersistedAppState {
  assertBusinessExists(state, businessId);
  const existing = state.scenarios.find((s) => s.id === scenarioId);
  if (!existing || existing.businessId !== businessId) {
    throw new DomainOwnershipError('Skenario tidak ditemukan pada profil aktif.');
  }
  return {
    ...state,
    scenarios: state.scenarios.filter((s) => s.id !== scenarioId),
  };
}
