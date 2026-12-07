import { z } from 'zod';
import { STATE_SCHEMA_VERSION } from './types';

const DateStrSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const UnitSchema = z.enum(['kg', 'g', 'l', 'ml', 'pcs', 'unit']);
const BaseUnitSchema = z.enum(['kg', 'l', 'pcs']);

export const ReferenceRegionSchema = z.object({
  key: z.string().min(1),
  level: z.enum(['province', 'city']),
  name: z.string().min(1),
  parentProvince: z.string().nullable(),
});

export const BusinessSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(80),
  type: z.string().trim().min(1).max(60),
  locationText: z.string().max(120).nullable().optional(),
  referenceRegion: ReferenceRegionSchema.nullable().optional(),
  mode: z.enum(['demo', 'local']),
  demoKey: z.enum(['putra', 'rani']).optional(),
  targetMarginPct: z.number().min(0).max(99.99).nullable().optional(),
  targetMarginIsExample: z.boolean().optional(),
  priceAlertThresholdPct: z.number().min(0.1).max(100),
  manualPriceStaleDays: z.number().int().min(1).max(365),
  timezone: z.literal('Asia/Jakarta'),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const CommoditySchema = z.object({
  provider: z.literal('pihps_aggregator'),
  externalId: z.string().min(1),
  label: z.string().min(1),
  category: z.string().min(1),
  referenceUnit: z.string().min(1),
  marketType: z.literal('pasar_tradisional'),
  source: z.string().min(1),
});

export const ObservationSchema = z.object({
  id: z.string().min(1),
  provider: z.string().min(1),
  commodityId: z.string().min(1),
  commodityLabel: z.string().min(1),
  regionKey: z.string().min(1),
  regionName: z.string().min(1),
  regionLevel: z.enum(['province', 'city']),
  marketType: z.string().min(1),
  unit: z.string().min(1),
  priceRp: z.number().finite().positive(),
  observedDate: DateStrSchema,
  fetchedAt: z.string(),
  provenance: z.enum(['live', 'cached', 'stale', 'demo_simulation']),
  valid: z.boolean(),
});

export const IngredientSchema = z.object({
  id: z.string().min(1),
  businessId: z.string().min(1),
  name: z.string().trim().min(1).max(100),
  baseUnit: BaseUnitSchema,
  mappingType: z.enum(['direct', 'proxy', 'manual']),
  commodityId: z.string().nullable().optional(),
  commodityLabel: z.string().nullable().optional(),
  commodityUnit: z.string().nullable().optional(),
  confirmedAt: z.string().nullable().optional(),
  archivedAt: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const IngredientPriceEntrySchema = z.object({
  id: z.string().min(1),
  businessId: z.string().min(1),
  ingredientId: z.string().min(1),
  purchaseId: z.string().nullable().optional(),
  kind: z.enum(['quote', 'opening', 'purchase']),
  quantity: z.number().finite().positive(),
  purchaseUnit: UnitSchema,
  totalPriceRp: z.number().finite().nonnegative(),
  isExplicitFree: z.boolean().optional(),
  unitPricePerBaseRp: z.number().finite().nonnegative(),
  actualDate: DateStrSchema,
  supplier: z.string().max(120).nullable().optional(),
  note: z.string().max(300).nullable().optional(),
  recordedAt: z.string(),
  deletedAt: z.string().nullable().optional(),
});

export const ProductSchema = z.object({
  id: z.string().min(1),
  businessId: z.string().min(1),
  name: z.string().trim().min(1).max(100),
  sellingPriceRp: z.number().finite().nonnegative(),
  pricingMode: z.enum(['portion', 'batch']),
  batchYield: z.number().int().positive(),
  extraProductionCostRp: z.number().finite().nonnegative(),
  targetMarginPct: z.number().min(0).max(99.99).nullable().optional(),
  assumedDailyVolume: z.number().int().nonnegative().nullable().optional(),
  recipeVersion: z.number().int().positive(),
  archivedAt: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const RecipeItemSchema = z.object({
  id: z.string().min(1),
  businessId: z.string().min(1),
  productId: z.string().min(1),
  ingredientId: z.string().min(1),
  quantity: z.number().finite().positive(),
  unit: UnitSchema,
});

export const SaleSchema = z.object({
  id: z.string().min(1),
  businessId: z.string().min(1),
  date: DateStrSchema,
  productId: z.string().min(1),
  productNameSnapshot: z.string().min(1),
  quantity: z.number().int().positive(),
  sellPriceRpSnapshot: z.number().finite().nonnegative(),
  hppRpSnapshot: z.number().finite().nonnegative(),
  calculationVersion: z.string().min(1),
  hppManualOverride: z.boolean().optional(),
  paymentMethod: z.enum(['cash', 'transfer', 'qris']),
  note: z.string().max(300).nullable().optional(),
  idempotencyKey: z.string().optional(),
  editedAt: z.string().nullable().optional(),
  editHistory: z
    .array(
      z.object({
        editedAt: z.string(),
        prevQuantity: z.number(),
        prevSellPriceRp: z.number(),
        prevHppRp: z.number(),
        reason: z.string(),
      })
    )
    .optional(),
  createdAt: z.string(),
});

export const PurchaseSchema = z.object({
  id: z.string().min(1),
  businessId: z.string().min(1),
  date: DateStrSchema,
  ingredientId: z.string().min(1),
  ingredientNameSnapshot: z.string().min(1),
  quantity: z.number().finite().positive(),
  unit: UnitSchema,
  totalRp: z.number().finite().nonnegative(),
  isExplicitFree: z.boolean().optional(),
  paymentMethod: z.enum(['cash', 'transfer', 'qris']),
  supplier: z.string().max(120).nullable().optional(),
  note: z.string().max(300).nullable().optional(),
  priceEntryId: z.string().min(1),
  idempotencyKey: z.string().optional(),
  createdAt: z.string(),
});

export const ExpenseSchema = z.object({
  id: z.string().min(1),
  businessId: z.string().min(1),
  date: DateStrSchema,
  type: z.enum(['operating', 'productionCashPayment']),
  category: z.string().trim().min(1).max(80),
  amountRp: z.number().finite().nonnegative(),
  note: z.string().max(300).nullable().optional(),
  idempotencyKey: z.string().optional(),
  createdAt: z.string(),
});

export const CashAdjustmentSchema = z.object({
  id: z.string().min(1),
  businessId: z.string().min(1),
  date: DateStrSchema,
  direction: z.enum(['in', 'out']),
  amountRp: z.number().finite().positive(),
  reason: z.enum(['capital', 'draw', 'other']),
  note: z.string().max(300).nullable().optional(),
  idempotencyKey: z.string().optional(),
  createdAt: z.string(),
});

export const AlertSourceSnapshotSchema = z.object({
  source: z.string().min(1),
  marketType: z.string().min(1),
  regionKey: z.string().min(1),
  regionLabel: z.string().min(1),
  previousDate: DateStrSchema,
  currentDate: DateStrSchema,
  previousPriceRp: z.number().finite().positive(),
  currentPriceRp: z.number().finite().positive(),
  changePct: z.number().finite(),
  sevenDayChangePct: z.number().finite().nullable().optional(),
  provenance: z.enum(['live', 'cached', 'stale', 'demo_simulation', 'actual_purchase']),
  unit: z.string().min(1),
});

export const ProductImpactSnapshotSchema = z.object({
  productId: z.string().min(1),
  productName: z.string().min(1),
  recipeVersion: z.number().int().positive(),
  incomplete: z.boolean(),
  incompleteReason: z.string().optional(),
  trendOnly: z.boolean().optional(),
  trendOnlyReason: z.string().optional(),
  sellingPriceRp: z.number().finite().nonnegative(),
  oldHppRp: z.number().finite().nonnegative().nullable(),
  projectedHppRp: z.number().finite().nonnegative().nullable(),
  deltaHppRp: z.number().finite().nullable(),
  oldGrossProfitPerPortionRp: z.number().finite().nullable(),
  projectedGrossProfitPerPortionRp: z.number().finite().nullable(),
  deltaProfitPerPortionRp: z.number().finite().nullable(),
  oldMarginPct: z.number().finite().nullable(),
  projectedMarginPct: z.number().finite().nullable(),
  deltaMarginPp: z.number().finite().nullable(),
  assumedDailyVolume: z.number().int().nonnegative().nullable(),
  dailyProfitDeltaRp: z.number().finite().nullable(),
  assumedMonthlyDays: z.number().int().positive(),
  monthlyProfitDeltaRp: z.number().finite().nullable(),
  severity: z.enum(['critical', 'warning', 'info']),
  assumptions: z.array(z.string()),
});

export const AlertSchema = z.object({
  id: z.string().min(1),
  businessId: z.string().min(1),
  mode: z.enum(['demo', 'local']),
  dedupKey: z.string().min(1),
  type: z.enum(['market_reference', 'actual_cost_update']),
  severity: z.enum(['critical', 'warning', 'info']),
  commodityId: z.string().nullable().optional(),
  ingredientId: z.string().min(1),
  ingredientName: z.string().min(1),
  mappingType: z.enum(['direct', 'proxy', 'manual']),
  sourceSnapshot: AlertSourceSnapshotSchema,
  productImpacts: z.array(ProductImpactSnapshotSchema),
  status: z.enum(['unread', 'read', 'resolved']),
  resolutionAction: z
    .enum(['supplier_unchanged', 'supplier_updated', 'unknown_yet', 'manual_resolved'])
    .nullable()
    .optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const ScenarioBaselineSnapshotSchema = z.object({
  lockedAt: z.string(),
  productId: z.string().min(1),
  productName: z.string().min(1),
  recipeVersion: z.number().int().positive(),
  horizonDays: z.number().int().positive(),
  sellingPriceRp: z.number().finite().nonnegative(),
  hppPerPortionRp: z.number().finite().nonnegative(),
  dailyVolume: z.number().finite().nonnegative(),
  dailyOperatingExpenseRp: z.number().finite().nonnegative(),
  targetMarginPct: z.number().finite().nullable(),
  grossProfitPerPortionRp: z.number().finite(),
  grossMarginPct: z.number().finite().nullable(),
  revenueRp: z.number().finite(),
  totalHppRp: z.number().finite(),
  grossProfitRp: z.number().finite(),
  operatingProfitRp: z.number().finite(),
  ingredientUnitPrices: z.record(z.string(), z.number().finite().nonnegative()),
});

export const ScenarioCandidateInputSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  sellingPriceRp: z.number().finite().nonnegative(),
  dailyVolume: z.number().finite().nonnegative(),
  dailyOperatingExpenseRp: z.number().finite().nonnegative(),
  ingredientPriceAdjustmentsPct: z.record(z.string(), z.number().finite()),
  ingredientPriceOverridesRp: z.record(z.string(), z.number().finite().nonnegative()).optional(),
  recipeQuantityOverrides: z.record(z.string(), z.number().finite().positive()).optional(),
  manualHppOverrideRp: z.number().finite().nonnegative().nullable().optional(),
});

export const ScenarioResultSnapshotSchema = z.object({
  candidateId: z.string().min(1),
  label: z.string().min(1),
  sellingPriceRp: z.number().finite().nonnegative(),
  hppPerPortionRp: z.number().finite().nonnegative(),
  hppSource: z.enum(['recipe_recalculated', 'manual_override']),
  dailyVolume: z.number().finite().nonnegative(),
  dailyOperatingExpenseRp: z.number().finite().nonnegative(),
  unitContributionRp: z.number().finite(),
  isSellingBelowOrEqualHpp: z.boolean(),
  revenueRp: z.number().finite(),
  totalHppRp: z.number().finite(),
  grossProfitRp: z.number().finite(),
  grossMarginPct: z.number().finite().nullable(),
  marginDeltaPp: z.number().finite().nullable(),
  operatingProfitRp: z.number().finite(),
  operatingProfitDeltaRp: z.number().finite(),
  minVolumeToMatchBaseline: z.number().int().nonnegative().nullable(),
  breakEvenVolume: z.number().int().nonnegative().nullable(),
  volumeBufferVsBaseline: z.number().int().nullable(),
  meetsTargetMargin: z.boolean().nullable(),
  warnings: z.array(z.string()),
  assumptions: z.array(z.string()),
  rank: z.number().int().nonnegative(),
});

export const ScenarioSchema = z.object({
  id: z.string().min(1),
  businessId: z.string().min(1),
  productId: z.string().min(1),
  productNameSnapshot: z.string().min(1),
  title: z.string().min(1),
  objective: z.enum(['max_operating_profit', 'maintain_price', 'target_margin']),
  baselineSnapshot: ScenarioBaselineSnapshotSchema,
  candidates: z.array(ScenarioCandidateInputSchema),
  results: z.array(ScenarioResultSnapshotSchema),
  calculationVersion: z.string().min(1),
  createdAt: z.string(),
});

export const PersistedAppStateSchema = z.object({
  schemaVersion: z.literal(STATE_SCHEMA_VERSION),
  activeBusinessId: z.string().nullable(),
  businesses: z.array(BusinessSchema),
  ingredients: z.array(IngredientSchema),
  priceEntries: z.array(IngredientPriceEntrySchema),
  products: z.array(ProductSchema),
  recipeItems: z.array(RecipeItemSchema),
  sales: z.array(SaleSchema),
  purchases: z.array(PurchaseSchema),
  expenses: z.array(ExpenseSchema),
  cashAdjustments: z.array(CashAdjustmentSchema),
  alerts: z.array(AlertSchema),
  scenarios: z.array(ScenarioSchema),
  catalogCache: z.array(CommoditySchema),
  catalogCachedAt: z.string().nullable(),
  demoObservations: z.array(ObservationSchema),
  liveObservations: z.array(ObservationSchema),
});
