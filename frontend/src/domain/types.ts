export const CALCULATION_VERSION = '2.0.0';
export const STATE_SCHEMA_VERSION = 2;

export type Unit = 'kg' | 'g' | 'l' | 'ml' | 'pcs' | 'unit';
export type BaseUnit = 'kg' | 'l' | 'pcs';
export type UnitDimension = 'mass' | 'volume' | 'count';

export type ProfileMode = 'demo' | 'local';
export type DemoKey = 'putra' | 'rani';
export type MappingType = 'direct' | 'proxy' | 'manual';
export type PaymentMethod = 'cash' | 'transfer' | 'qris';

export interface ReferenceRegion {
  key: string;
  level: 'province' | 'city';
  name: string;
  parentProvince: string | null;
}

export interface Business {
  id: string;
  name: string;
  type: string;
  locationText?: string | null;
  referenceRegion?: ReferenceRegion | null;
  mode: ProfileMode;
  demoKey?: DemoKey;
  targetMarginPct?: number | null;
  targetMarginIsExample?: boolean;
  priceAlertThresholdPct: number;
  manualPriceStaleDays: number;
  timezone: 'Asia/Jakarta';
  createdAt: string;
  updatedAt: string;
}

export interface Commodity {
  provider: 'pihps_aggregator';
  externalId: string;
  label: string;
  category: string;
  referenceUnit: string;
  marketType: 'pasar_tradisional';
  source: string;
}

export interface Region {
  key: string;
  level: 'province' | 'city';
  name: string;
  parentProvince: string | null;
  provider: 'pihps_aggregator';
}

export type ObservationProvenance = 'live' | 'cached' | 'stale' | 'demo_simulation';

export interface Observation {
  id: string;
  provider: string;
  commodityId: string;
  commodityLabel: string;
  regionKey: string;
  regionName: string;
  regionLevel: 'province' | 'city';
  marketType: string;
  unit: string;
  priceRp: number;
  observedDate: string; // YYYY-MM-DD (Asia/Jakarta)
  fetchedAt: string; // ISO UTC
  provenance: ObservationProvenance;
  valid: boolean;
}

export interface Ingredient {
  id: string;
  businessId: string;
  name: string;
  baseUnit: BaseUnit;
  mappingType: MappingType;
  commodityId?: string | null;
  commodityLabel?: string | null;
  commodityUnit?: string | null;
  confirmedAt?: string | null;
  archivedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type PriceEntryKind = 'quote' | 'opening' | 'purchase';

export interface IngredientPriceEntry {
  id: string;
  businessId: string;
  ingredientId: string;
  purchaseId?: string | null;
  kind: PriceEntryKind;
  quantity: number;
  purchaseUnit: Unit;
  totalPriceRp: number; // integer rupiah
  isExplicitFree?: boolean;
  unitPricePerBaseRp: number; // exact normalized Rp per baseUnit
  actualDate: string; // YYYY-MM-DD (Asia/Jakarta)
  supplier?: string | null;
  note?: string | null;
  recordedAt: string; // ISO UTC
  deletedAt?: string | null;
}

export interface Product {
  id: string;
  businessId: string;
  name: string;
  sellingPriceRp: number; // integer rupiah
  pricingMode: 'portion' | 'batch';
  batchYield: number; // integer >= 1
  extraProductionCostRp: number; // integer rupiah per batch
  targetMarginPct?: number | null;
  assumedDailyVolume?: number | null;
  recipeVersion: number;
  archivedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RecipeItem {
  id: string;
  businessId: string;
  productId: string;
  ingredientId: string;
  quantity: number;
  unit: Unit;
}

export interface SaleEditRecord {
  editedAt: string;
  prevQuantity: number;
  prevSellPriceRp: number;
  prevHppRp: number;
  reason: string;
}

export interface Sale {
  id: string;
  businessId: string;
  date: string; // YYYY-MM-DD (Asia/Jakarta)
  productId: string;
  productNameSnapshot: string;
  quantity: number; // integer > 0
  sellPriceRpSnapshot: number; // integer
  hppRpSnapshot: number; // integer
  calculationVersion: string;
  hppManualOverride?: boolean;
  paymentMethod: PaymentMethod;
  note?: string | null;
  idempotencyKey?: string;
  editedAt?: string | null;
  editHistory?: SaleEditRecord[];
  createdAt: string;
}

export interface Purchase {
  id: string;
  businessId: string;
  date: string; // YYYY-MM-DD (Asia/Jakarta)
  ingredientId: string;
  ingredientNameSnapshot: string;
  quantity: number;
  unit: Unit;
  totalRp: number; // integer >= 0
  isExplicitFree?: boolean;
  paymentMethod: PaymentMethod;
  supplier?: string | null;
  note?: string | null;
  priceEntryId: string;
  idempotencyKey?: string;
  createdAt: string;
}

export type ExpenseType = 'operating' | 'productionCashPayment';

export interface Expense {
  id: string;
  businessId: string;
  date: string; // YYYY-MM-DD (Asia/Jakarta)
  type: ExpenseType;
  category: string;
  amountRp: number; // integer >= 0
  note?: string | null;
  idempotencyKey?: string;
  createdAt: string;
}

export interface CashAdjustment {
  id: string;
  businessId: string;
  date: string; // YYYY-MM-DD (Asia/Jakarta)
  direction: 'in' | 'out';
  amountRp: number; // integer > 0
  reason: 'capital' | 'draw' | 'other';
  note?: string | null;
  idempotencyKey?: string;
  createdAt: string;
}

export type AlertType = 'market_reference' | 'actual_cost_update';
export type AlertSeverity = 'critical' | 'warning' | 'info';
export type AlertStatus = 'unread' | 'read' | 'resolved';
export type AlertResolutionAction =
  | 'supplier_unchanged'
  | 'supplier_updated'
  | 'unknown_yet'
  | 'manual_resolved';

export interface AlertSourceSnapshot {
  source: string;
  marketType: string;
  regionKey: string;
  regionLabel: string;
  previousDate: string;
  currentDate: string;
  previousPriceRp: number;
  currentPriceRp: number;
  changePct: number;
  sevenDayChangePct?: number | null;
  provenance: ObservationProvenance | 'actual_purchase';
  unit: string;
}

export interface ProductImpactSnapshot {
  productId: string;
  productName: string;
  recipeVersion: number;
  incomplete: boolean;
  incompleteReason?: string;
  trendOnly?: boolean;
  trendOnlyReason?: string;
  sellingPriceRp: number;
  oldHppRp: number | null;
  projectedHppRp: number | null;
  deltaHppRp: number | null;
  oldGrossProfitPerPortionRp: number | null;
  projectedGrossProfitPerPortionRp: number | null;
  deltaProfitPerPortionRp: number | null;
  oldMarginPct: number | null;
  projectedMarginPct: number | null;
  deltaMarginPp: number | null;
  assumedDailyVolume: number | null;
  dailyProfitDeltaRp: number | null;
  assumedMonthlyDays: number;
  monthlyProfitDeltaRp: number | null;
  severity: AlertSeverity;
  assumptions: string[];
}

export interface Alert {
  id: string;
  businessId: string;
  mode: ProfileMode;
  dedupKey: string;
  type: AlertType;
  severity: AlertSeverity;
  commodityId?: string | null;
  ingredientId: string;
  ingredientName: string;
  mappingType: MappingType;
  sourceSnapshot: AlertSourceSnapshot;
  productImpacts: ProductImpactSnapshot[];
  status: AlertStatus;
  resolutionAction?: AlertResolutionAction | null;
  createdAt: string;
  updatedAt: string;
}

export type ScenarioObjective = 'max_operating_profit' | 'maintain_price' | 'target_margin';

export interface ScenarioBaselineSnapshot {
  lockedAt: string;
  productId: string;
  productName: string;
  recipeVersion: number;
  horizonDays: number;
  sellingPriceRp: number;
  hppPerPortionRp: number;
  dailyVolume: number;
  dailyOperatingExpenseRp: number;
  targetMarginPct: number | null;
  grossProfitPerPortionRp: number;
  grossMarginPct: number | null;
  revenueRp: number;
  totalHppRp: number;
  grossProfitRp: number;
  operatingProfitRp: number;
  ingredientUnitPrices: Record<string, number>;
}

export interface ScenarioCandidateInput {
  id: string;
  label: string;
  sellingPriceRp: number;
  dailyVolume: number;
  dailyOperatingExpenseRp: number;
  ingredientPriceAdjustmentsPct: Record<string, number>; // e.g. { "ing-putra-ayam": 20 }
  ingredientPriceOverridesRp?: Record<string, number>; // optional explicit Rp/baseUnit override
  recipeQuantityOverrides?: Record<string, number>; // optional user-chosen quantity override
  manualHppOverrideRp?: number | null; // if set, does not stack with ingredient overrides (F08.3)
}

export interface ScenarioResultSnapshot {
  candidateId: string;
  label: string;
  sellingPriceRp: number;
  hppPerPortionRp: number;
  hppSource: 'recipe_recalculated' | 'manual_override';
  dailyVolume: number;
  dailyOperatingExpenseRp: number;
  unitContributionRp: number;
  isSellingBelowOrEqualHpp: boolean;
  revenueRp: number;
  totalHppRp: number;
  grossProfitRp: number;
  grossMarginPct: number | null;
  marginDeltaPp: number | null;
  operatingProfitRp: number;
  operatingProfitDeltaRp: number;
  minVolumeToMatchBaseline: number | null;
  breakEvenVolume: number | null;
  volumeBufferVsBaseline: number | null;
  meetsTargetMargin: boolean | null;
  warnings: string[];
  assumptions: string[];
  rank: number;
}

export interface Scenario {
  id: string;
  businessId: string;
  productId: string;
  productNameSnapshot: string;
  title: string;
  objective: ScenarioObjective;
  baselineSnapshot: ScenarioBaselineSnapshot;
  candidates: ScenarioCandidateInput[];
  results: ScenarioResultSnapshot[];
  calculationVersion: string;
  createdAt: string;
}

export interface PersistedAppState {
  schemaVersion: number;
  activeBusinessId: string | null;
  businesses: Business[];
  ingredients: Ingredient[];
  priceEntries: IngredientPriceEntry[];
  products: Product[];
  recipeItems: RecipeItem[];
  sales: Sale[];
  purchases: Purchase[];
  expenses: Expense[];
  cashAdjustments: CashAdjustment[];
  alerts: Alert[];
  scenarios: Scenario[];
  catalogCache: Commodity[];
  catalogCachedAt: string | null;
  demoObservations: Observation[];
  liveObservations: Observation[];
}
