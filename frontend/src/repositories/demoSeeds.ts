import {
  CALCULATION_VERSION,
  STATE_SCHEMA_VERSION,
  type Business,
  type CashAdjustment,
  type DemoKey,
  type Expense,
  type Ingredient,
  type IngredientPriceEntry,
  type Observation,
  type PersistedAppState,
  type Product,
  type Purchase,
  type RecipeItem,
  type Sale,
} from '../domain/types';
import { DEFAULT_CATALOG_METADATA } from '../domain/catalogMetadata';
import { getJakartaToday } from '../domain/pricing';
import { shiftJakartaDate } from '../domain/finance';

export const PUTRA_BUSINESS_ID = 'demo-putra';
export const RANI_BUSINESS_ID = 'demo-rani';

export interface DemoBundle {
  business: Business;
  ingredients: Ingredient[];
  priceEntries: IngredientPriceEntry[];
  products: Product[];
  recipeItems: RecipeItem[];
  sales: Sale[];
  purchases: Purchase[];
  expenses: Expense[];
  cashAdjustments: CashAdjustment[];
  demoObservations: Observation[];
}

/**
 * Deterministic synthetic seed for Putra — Mi Ayam (PRD Section 7.1–7.4).
 * Uses relative dates anchored to Asia/Jakarta today so default period filters work on any date.
 */
export function createPutraDemoSeed(todayJakarta = getJakartaToday()): DemoBundle {
  const yesterday = shiftJakartaDate(todayJakarta, -1);
  const fourDaysAgo = shiftJakartaDate(todayJakarta, -4);
  const fiveDaysAgo = shiftJakartaDate(todayJakarta, -5);
  const nowIso = `${todayJakarta}T01:00:00.000Z`;
  const initIso = `${fiveDaysAgo}T01:00:00.000Z`;

  const business: Business = {
    id: PUTRA_BUSINESS_ID,
    name: 'Mi Ayam Putra (Demo)',
    type: 'Mi Ayam',
    locationText: 'Ciputat, Tangerang Selatan',
    referenceRegion: {
      key: 'province:Banten',
      level: 'province',
      name: 'Banten',
      parentProvince: null,
    },
    mode: 'demo',
    demoKey: 'putra',
    targetMarginPct: 45,
    targetMarginIsExample: true,
    priceAlertThresholdPct: 5,
    manualPriceStaleDays: 14,
    timezone: 'Asia/Jakarta',
    createdAt: initIso,
    updatedAt: nowIso,
  };

  const ingredients: Ingredient[] = [
    {
      id: 'ing-putra-ayam',
      businessId: PUTRA_BUSINESS_ID,
      name: 'Daging ayam ras',
      baseUnit: 'kg',
      mappingType: 'direct',
      commodityId: 'com_7',
      commodityLabel: 'Daging Ayam Ras Segar',
      commodityUnit: 'kg',
      confirmedAt: initIso,
      archivedAt: null,
      createdAt: initIso,
      updatedAt: initIso,
    },
    {
      id: 'ing-putra-mi',
      businessId: PUTRA_BUSINESS_ID,
      name: 'Mi basah',
      baseUnit: 'kg',
      mappingType: 'manual',
      commodityId: null,
      commodityLabel: null,
      commodityUnit: null,
      confirmedAt: null,
      archivedAt: null,
      createdAt: initIso,
      updatedAt: initIso,
    },
    {
      id: 'ing-putra-racikan',
      businessId: PUTRA_BUSINESS_ID,
      name: 'Racikan minyak & kecap',
      baseUnit: 'l',
      mappingType: 'manual',
      commodityId: null,
      commodityLabel: null,
      commodityUnit: null,
      confirmedAt: null,
      archivedAt: null,
      createdAt: initIso,
      updatedAt: initIso,
    },
    {
      id: 'ing-putra-sawi',
      businessId: PUTRA_BUSINESS_ID,
      name: 'Sawi & daun bawang',
      baseUnit: 'kg',
      mappingType: 'manual',
      commodityId: null,
      commodityLabel: null,
      commodityUnit: null,
      confirmedAt: null,
      archivedAt: null,
      createdAt: initIso,
      updatedAt: initIso,
    },
    {
      id: 'ing-putra-kemasan',
      businessId: PUTRA_BUSINESS_ID,
      name: 'Kemasan mangkuk & sumpit',
      baseUnit: 'pcs',
      mappingType: 'manual',
      commodityId: null,
      commodityLabel: null,
      commodityUnit: null,
      confirmedAt: null,
      archivedAt: null,
      createdAt: initIso,
      updatedAt: initIso,
    },
  ];

  // Initial opening/supplier prices matching PRD 7.1 exactly:
  // Ayam Rp40.000/kg, Mi basah Rp15.000/kg, Racikan Rp40.000/l, Sawi Rp10.000/kg, Kemasan Rp1.000/pcs
  const priceEntries: IngredientPriceEntry[] = [
    {
      id: 'pe-putra-ayam-1',
      businessId: PUTRA_BUSINESS_ID,
      ingredientId: 'ing-putra-ayam',
      purchaseId: null,
      kind: 'opening',
      quantity: 5,
      purchaseUnit: 'kg',
      totalPriceRp: 200000,
      unitPricePerBaseRp: 40000,
      actualDate: fourDaysAgo,
      supplier: 'Pemasok Ayam Ciputat (Demo)',
      note: 'Harga beli awal demo (bukan kas periode hari ini)',
      recordedAt: initIso,
      deletedAt: null,
    },
    {
      id: 'pe-putra-mi-1',
      businessId: PUTRA_BUSINESS_ID,
      ingredientId: 'ing-putra-mi',
      purchaseId: null,
      kind: 'opening',
      quantity: 10,
      purchaseUnit: 'kg',
      totalPriceRp: 150000,
      unitPricePerBaseRp: 15000,
      actualDate: fourDaysAgo,
      supplier: 'Pabrik Mi Lokal (Demo)',
      note: 'Harga beli awal demo',
      recordedAt: initIso,
      deletedAt: null,
    },
    {
      id: 'pe-putra-racikan-1',
      businessId: PUTRA_BUSINESS_ID,
      ingredientId: 'ing-putra-racikan',
      purchaseId: null,
      kind: 'opening',
      quantity: 2,
      purchaseUnit: 'l',
      totalPriceRp: 80000,
      unitPricePerBaseRp: 40000,
      actualDate: fourDaysAgo,
      supplier: 'Toko Sembako (Demo)',
      note: 'Campuran minyak & kecap (manual, tidak dipetakan otomatis ke minyak murni)',
      recordedAt: initIso,
      deletedAt: null,
    },
    {
      id: 'pe-putra-sawi-1',
      businessId: PUTRA_BUSINESS_ID,
      ingredientId: 'ing-putra-sawi',
      purchaseId: null,
      kind: 'opening',
      quantity: 5,
      purchaseUnit: 'kg',
      totalPriceRp: 50000,
      unitPricePerBaseRp: 10000,
      actualDate: fourDaysAgo,
      supplier: 'Pasar Pagi (Demo)',
      note: 'Harga beli awal demo',
      recordedAt: initIso,
      deletedAt: null,
    },
    {
      id: 'pe-putra-kemasan-1',
      businessId: PUTRA_BUSINESS_ID,
      ingredientId: 'ing-putra-kemasan',
      purchaseId: null,
      kind: 'opening',
      quantity: 100,
      purchaseUnit: 'pcs',
      totalPriceRp: 100000,
      unitPricePerBaseRp: 1000,
      actualDate: fourDaysAgo,
      supplier: 'Toko Kemasan (Demo)',
      note: 'Harga beli awal demo',
      recordedAt: initIso,
      deletedAt: null,
    },
  ];

  const products: Product[] = [
    {
      id: 'prod-putra-mi-ayam',
      businessId: PUTRA_BUSINESS_ID,
      name: 'Mi Ayam Komplit',
      sellingPriceRp: 12000,
      pricingMode: 'portion',
      batchYield: 1,
      extraProductionCostRp: 500,
      targetMarginPct: 45,
      assumedDailyVolume: 60,
      recipeVersion: 1,
      archivedAt: null,
      createdAt: initIso,
      updatedAt: initIso,
    },
  ];

  // Exact PRD 7.1 recipe in base units: 0.05 kg ayam (2000) + 0.12 kg mi (1800) + 0.02 l racikan (800) + 0.04 kg sawi (400) + 1 pcs kemasan (1000) + 500 extra = Rp6.500
  const recipeItems: RecipeItem[] = [
    { id: 'ri-putra-1', businessId: PUTRA_BUSINESS_ID, productId: 'prod-putra-mi-ayam', ingredientId: 'ing-putra-ayam', quantity: 0.05, unit: 'kg' },
    { id: 'ri-putra-2', businessId: PUTRA_BUSINESS_ID, productId: 'prod-putra-mi-ayam', ingredientId: 'ing-putra-mi', quantity: 0.12, unit: 'kg' },
    { id: 'ri-putra-3', businessId: PUTRA_BUSINESS_ID, productId: 'prod-putra-mi-ayam', ingredientId: 'ing-putra-racikan', quantity: 0.02, unit: 'l' },
    { id: 'ri-putra-4', businessId: PUTRA_BUSINESS_ID, productId: 'prod-putra-mi-ayam', ingredientId: 'ing-putra-sawi', quantity: 0.04, unit: 'kg' },
    { id: 'ri-putra-5', businessId: PUTRA_BUSINESS_ID, productId: 'prod-putra-mi-ayam', ingredientId: 'ing-putra-kemasan', quantity: 1, unit: 'pcs' },
  ];

  // Historical sale yesterday at initial HPP Rp6.500 (proves snapshot immutability when chicken price changes today!)
  const sales: Sale[] = [
    {
      id: 'sale-putra-hist-1',
      businessId: PUTRA_BUSINESS_ID,
      date: yesterday,
      productId: 'prod-putra-mi-ayam',
      productNameSnapshot: 'Mi Ayam Komplit',
      quantity: 60,
      sellPriceRpSnapshot: 12000,
      hppRpSnapshot: 6500,
      calculationVersion: CALCULATION_VERSION,
      paymentMethod: 'cash',
      note: 'Rekap penjualan simulasi (sebelum kenaikan harga ayam)',
      createdAt: `${yesterday}T14:00:00.000Z`,
    },
  ];

  const expenses: Expense[] = [
    {
      id: 'exp-putra-hist-1',
      businessId: PUTRA_BUSINESS_ID,
      date: yesterday,
      type: 'operating',
      category: 'Sewa lapak & listrik harian',
      amountRp: 50000,
      note: 'Biaya operasional tambahan di luar HPP',
      createdAt: `${yesterday}T14:05:00.000Z`,
    },
  ];

  // Synthetic baseline market observations for Putra's demo mode (clearly demo_simulation)
  const demoObservations: Observation[] = [
    {
      id: 'obs-demo-putra-ayam-1',
      provider: 'demo_simulator',
      commodityId: 'com_7',
      commodityLabel: 'Daging Ayam Ras Segar',
      regionKey: 'province:Banten',
      regionName: 'Banten',
      regionLevel: 'province',
      marketType: 'pasar_tradisional',
      unit: 'kg',
      priceRp: 39500,
      observedDate: shiftJakartaDate(todayJakarta, -3),
      fetchedAt: nowIso,
      provenance: 'demo_simulation',
      valid: true,
    },
    {
      id: 'obs-demo-putra-ayam-2',
      provider: 'demo_simulator',
      commodityId: 'com_7',
      commodityLabel: 'Daging Ayam Ras Segar',
      regionKey: 'province:Banten',
      regionName: 'Banten',
      regionLevel: 'province',
      marketType: 'pasar_tradisional',
      unit: 'kg',
      priceRp: 40000,
      observedDate: yesterday,
      fetchedAt: nowIso,
      provenance: 'demo_simulation',
      valid: true,
    },
  ];

  return {
    business,
    ingredients,
    priceEntries,
    products,
    recipeItems,
    sales,
    purchases: [],
    expenses,
    cashAdjustments: [],
    demoObservations,
  };
}

/**
 * Deterministic synthetic seed for Bu Rani — Kedai Es Teh (PRD Section 7.3 & T26).
 * Today's figures:
 *   40 gelas x Rp5.000 = Rp200.000 revenue
 *   HPP snapshot Rp2.000 x 40 = Rp80.000 COGS -> gross profit Rp120.000
 *   Operating expense Rp30.000 -> Operating profit = +Rp90.000
 *   Stock purchases paid today Rp250.000 -> Net cashflow = 200.000 - 250.000 - 30.000 = -Rp80.000
 */
export function createRaniDemoSeed(todayJakarta = getJakartaToday()): DemoBundle {
  const fourDaysAgo = shiftJakartaDate(todayJakarta, -4);
  const nowIso = `${todayJakarta}T02:00:00.000Z`;
  const initIso = `${fourDaysAgo}T02:00:00.000Z`;

  const business: Business = {
    id: RANI_BUSINESS_ID,
    name: 'Kedai Es Teh Bu Rani (Demo)',
    type: 'Kedai Minuman',
    locationText: 'Semarang',
    referenceRegion: {
      key: 'province:Jawa Tengah',
      level: 'province',
      name: 'Jawa Tengah',
      parentProvince: null,
    },
    mode: 'demo',
    demoKey: 'rani',
    targetMarginPct: 55,
    targetMarginIsExample: true,
    priceAlertThresholdPct: 5,
    manualPriceStaleDays: 14,
    timezone: 'Asia/Jakarta',
    createdAt: initIso,
    updatedAt: nowIso,
  };

  const ingredients: Ingredient[] = [
    {
      id: 'ing-rani-gula',
      businessId: RANI_BUSINESS_ID,
      name: 'Gula pasir lokal',
      baseUnit: 'kg',
      mappingType: 'direct',
      commodityId: 'com_21',
      commodityLabel: 'Gula Pasir Lokal',
      commodityUnit: 'kg',
      confirmedAt: initIso,
      archivedAt: null,
      createdAt: initIso,
      updatedAt: initIso,
    },
    {
      id: 'ing-rani-teh',
      businessId: RANI_BUSINESS_ID,
      name: 'Daun teh kering',
      baseUnit: 'kg',
      mappingType: 'manual',
      commodityId: null,
      commodityLabel: null,
      commodityUnit: null,
      confirmedAt: null,
      archivedAt: null,
      createdAt: initIso,
      updatedAt: initIso,
    },
    {
      id: 'ing-rani-es',
      businessId: RANI_BUSINESS_ID,
      name: 'Es batu kristal',
      baseUnit: 'kg',
      mappingType: 'manual',
      commodityId: null,
      commodityLabel: null,
      commodityUnit: null,
      confirmedAt: null,
      archivedAt: null,
      createdAt: initIso,
      updatedAt: initIso,
    },
    {
      id: 'ing-rani-cup',
      businessId: RANI_BUSINESS_ID,
      name: 'Cup, tutup & sedotan',
      baseUnit: 'pcs',
      mappingType: 'manual',
      commodityId: null,
      commodityLabel: null,
      commodityUnit: null,
      confirmedAt: null,
      archivedAt: null,
      createdAt: initIso,
      updatedAt: initIso,
    },
  ];

  // Stock purchases paid today totalling Rp250.000 (160k + 60k + 30k = 250k)
  const purchases: Purchase[] = [
    {
      id: 'pur-rani-gula-1',
      businessId: RANI_BUSINESS_ID,
      date: todayJakarta,
      ingredientId: 'ing-rani-gula',
      ingredientNameSnapshot: 'Gula pasir lokal',
      quantity: 10,
      unit: 'kg',
      totalRp: 160000,
      paymentMethod: 'cash',
      supplier: 'Agen Sembako Semarang (Demo)',
      note: 'Belanja stok gula pasir untuk beberapa hari',
      priceEntryId: 'pe-rani-gula-1',
      createdAt: `${todayJakarta}T01:30:00.000Z`,
    },
    {
      id: 'pur-rani-teh-1',
      businessId: RANI_BUSINESS_ID,
      date: todayJakarta,
      ingredientId: 'ing-rani-teh',
      ingredientNameSnapshot: 'Daun teh kering',
      quantity: 1,
      unit: 'kg',
      totalRp: 60000,
      paymentMethod: 'cash',
      supplier: 'Pemasok Teh Solo (Demo)',
      note: 'Belanja stok daun teh',
      priceEntryId: 'pe-rani-teh-1',
      createdAt: `${todayJakarta}T01:35:00.000Z`,
    },
    {
      id: 'pur-rani-cup-1',
      businessId: RANI_BUSINESS_ID,
      date: todayJakarta,
      ingredientId: 'ing-rani-cup',
      ingredientNameSnapshot: 'Cup, tutup & sedotan',
      quantity: 60,
      unit: 'pcs',
      totalRp: 30000,
      paymentMethod: 'cash',
      supplier: 'Toko Kemasan (Demo)',
      note: 'Restok cup minuman',
      priceEntryId: 'pe-rani-cup-1',
      createdAt: `${todayJakarta}T01:40:00.000Z`,
    },
  ];

  const priceEntries: IngredientPriceEntry[] = [
    {
      id: 'pe-rani-gula-1',
      businessId: RANI_BUSINESS_ID,
      ingredientId: 'ing-rani-gula',
      purchaseId: 'pur-rani-gula-1',
      kind: 'purchase',
      quantity: 10,
      purchaseUnit: 'kg',
      totalPriceRp: 160000,
      unitPricePerBaseRp: 16000,
      actualDate: todayJakarta,
      supplier: 'Agen Sembako Semarang (Demo)',
      note: 'Dari belanja stok hari ini',
      recordedAt: `${todayJakarta}T01:30:00.000Z`,
      deletedAt: null,
    },
    {
      id: 'pe-rani-teh-1',
      businessId: RANI_BUSINESS_ID,
      ingredientId: 'ing-rani-teh',
      purchaseId: 'pur-rani-teh-1',
      kind: 'purchase',
      quantity: 1,
      purchaseUnit: 'kg',
      totalPriceRp: 60000,
      unitPricePerBaseRp: 60000,
      actualDate: todayJakarta,
      supplier: 'Pemasok Teh Solo (Demo)',
      note: 'Dari belanja stok hari ini',
      recordedAt: `${todayJakarta}T01:35:00.000Z`,
      deletedAt: null,
    },
    {
      id: 'pe-rani-es-1',
      businessId: RANI_BUSINESS_ID,
      ingredientId: 'ing-rani-es',
      purchaseId: null,
      kind: 'opening',
      quantity: 10,
      purchaseUnit: 'kg',
      totalPriceRp: 30000,
      unitPricePerBaseRp: 3000,
      actualDate: fourDaysAgo,
      supplier: 'Pabrik Es Lokal (Demo)',
      note: 'Harga beli es batu referensi awal',
      recordedAt: initIso,
      deletedAt: null,
    },
    {
      id: 'pe-rani-cup-1',
      businessId: RANI_BUSINESS_ID,
      ingredientId: 'ing-rani-cup',
      purchaseId: 'pur-rani-cup-1',
      kind: 'purchase',
      quantity: 60,
      purchaseUnit: 'pcs',
      totalPriceRp: 30000,
      unitPricePerBaseRp: 500,
      actualDate: todayJakarta,
      supplier: 'Toko Kemasan (Demo)',
      note: 'Dari belanja stok hari ini',
      recordedAt: `${todayJakarta}T01:40:00.000Z`,
      deletedAt: null,
    },
  ];

  // HPP per gelas in base units: 0.05 kg gula (800) + 0.005 kg teh (300) + 0.1 kg es (300) + 1 pcs cup (500) + 100 extra = Rp2.000
  const products: Product[] = [
    {
      id: 'prod-rani-es-teh',
      businessId: RANI_BUSINESS_ID,
      name: 'Es Teh Jumbo',
      sellingPriceRp: 5000,
      pricingMode: 'portion',
      batchYield: 1,
      extraProductionCostRp: 100,
      targetMarginPct: 55,
      assumedDailyVolume: 40,
      recipeVersion: 1,
      archivedAt: null,
      createdAt: initIso,
      updatedAt: initIso,
    },
  ];

  const recipeItems: RecipeItem[] = [
    { id: 'ri-rani-1', businessId: RANI_BUSINESS_ID, productId: 'prod-rani-es-teh', ingredientId: 'ing-rani-gula', quantity: 0.05, unit: 'kg' },
    { id: 'ri-rani-2', businessId: RANI_BUSINESS_ID, productId: 'prod-rani-es-teh', ingredientId: 'ing-rani-teh', quantity: 0.005, unit: 'kg' },
    { id: 'ri-rani-3', businessId: RANI_BUSINESS_ID, productId: 'prod-rani-es-teh', ingredientId: 'ing-rani-es', quantity: 0.1, unit: 'kg' },
    { id: 'ri-rani-4', businessId: RANI_BUSINESS_ID, productId: 'prod-rani-es-teh', ingredientId: 'ing-rani-cup', quantity: 1, unit: 'pcs' },
  ];

  const sales: Sale[] = [
    {
      id: 'sale-rani-1',
      businessId: RANI_BUSINESS_ID,
      date: todayJakarta,
      productId: 'prod-rani-es-teh',
      productNameSnapshot: 'Es Teh Jumbo',
      quantity: 40,
      sellPriceRpSnapshot: 5000,
      hppRpSnapshot: 2000,
      calculationVersion: CALCULATION_VERSION,
      paymentMethod: 'cash',
      note: 'Penjualan harian Es Teh Jumbo (Demo)',
      createdAt: `${todayJakarta}T10:00:00.000Z`,
    },
  ];

  const expenses: Expense[] = [
    {
      id: 'exp-rani-1',
      businessId: RANI_BUSINESS_ID,
      date: todayJakarta,
      type: 'operating',
      category: 'Listrik, air & lapak',
      amountRp: 30000,
      note: 'Biaya operasional harian kedai',
      createdAt: `${todayJakarta}T10:15:00.000Z`,
    },
  ];

  const demoObservations: Observation[] = [
    {
      id: 'obs-demo-rani-gula-1',
      provider: 'demo_simulator',
      commodityId: 'com_21',
      commodityLabel: 'Gula Pasir Lokal',
      regionKey: 'province:Jawa Tengah',
      regionName: 'Jawa Tengah',
      regionLevel: 'province',
      marketType: 'pasar_tradisional',
      unit: 'kg',
      priceRp: 17000,
      observedDate: shiftJakartaDate(todayJakarta, -2),
      fetchedAt: nowIso,
      provenance: 'demo_simulation',
      valid: true,
    },
    {
      id: 'obs-demo-rani-gula-2',
      provider: 'demo_simulator',
      commodityId: 'com_21',
      commodityLabel: 'Gula Pasir Lokal',
      regionKey: 'province:Jawa Tengah',
      regionName: 'Jawa Tengah',
      regionLevel: 'province',
      marketType: 'pasar_tradisional',
      unit: 'kg',
      priceRp: 17200,
      observedDate: shiftJakartaDate(todayJakarta, -1),
      fetchedAt: nowIso,
      provenance: 'demo_simulation',
      valid: true,
    },
  ];

  return {
    business,
    ingredients,
    priceEntries,
    products,
    recipeItems,
    sales,
    purchases,
    expenses,
    cashAdjustments: [],
    demoObservations,
  };
}

export function createDemoSeedByKey(demoKey: DemoKey, todayJakarta = getJakartaToday()): DemoBundle {
  return demoKey === 'putra' ? createPutraDemoSeed(todayJakarta) : createRaniDemoSeed(todayJakarta);
}

export function createInitialAppState(todayJakarta = getJakartaToday()): PersistedAppState {
  const putra = createPutraDemoSeed(todayJakarta);
  const rani = createRaniDemoSeed(todayJakarta);

  return {
    schemaVersion: STATE_SCHEMA_VERSION,
    activeBusinessId: null, // Visitor chooses demo or creates local profile from Landing/Onboarding
    businesses: [putra.business, rani.business],
    ingredients: [...putra.ingredients, ...rani.ingredients],
    priceEntries: [...putra.priceEntries, ...rani.priceEntries],
    products: [...putra.products, ...rani.products],
    recipeItems: [...putra.recipeItems, ...rani.recipeItems],
    sales: [...putra.sales, ...rani.sales],
    purchases: [...putra.purchases, ...rani.purchases],
    expenses: [...putra.expenses, ...rani.expenses],
    cashAdjustments: [...putra.cashAdjustments, ...rani.cashAdjustments],
    alerts: [],
    scenarios: [],
    catalogCache: DEFAULT_CATALOG_METADATA,
    catalogCachedAt: null,
    demoObservations: [...putra.demoObservations, ...rani.demoObservations],
    liveObservations: [],
  };
}
