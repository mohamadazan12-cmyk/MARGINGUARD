import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  Alert,
  AlertResolutionAction,
  AlertStatus,
  BaseUnit,
  Business,
  CashAdjustment,
  Expense,
  ExpenseType,
  Ingredient,
  IngredientPriceEntry,
  MappingType,
  PaymentMethod,
  Product,
  Purchase,
  RecipeItem,
  ReferenceRegion,
  Sale,
  SaleEditRecord,
  Scenario,
  Unit,
} from '../domain/types';
import type { AiAnalyzeResponseDto } from '../services/apiClient';
import { StoragePersistenceError } from './types';

export type ConsentType = 'privacy_policy' | 'ai_external_processing' | 'ai_chat_history';

export interface ConsentRecord {
  consentType: ConsentType;
  policyVersion: string;
  granted: boolean;
  grantedAt: string | null;
  revokedAt: string | null;
}

export interface CloudAiMessageRecord {
  id: string;
  conversationId: string;
  pairId: string;
  role: 'user' | 'assistant';
  content: string;
  response?: AiAnalyzeResponseDto;
  dataFingerprint: string;
  createdAt: string;
}

export interface CloudAiConversationRecord {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  entries: CloudAiMessageRecord[];
}

export interface CloudAccountBundle {
  business: Business | null;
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
  consents: Record<ConsentType, ConsentRecord>;
  conversations: CloudAiConversationRecord[];
}

export const CURRENT_POLICY_VERSION = '3.0.0';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function maybeUuid(id: string): { id?: string } {
  return UUID_RE.test(id) ? { id } : {};
}

function toNum(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function toNullableNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function throwCloudError(contextMsg: string, error: { message?: string } | null): never {
  const raw = error?.message ?? '';
  if (/failed to fetch|network/i.test(raw)) {
    throw new StoragePersistenceError('Koneksi terputus. Data belum berhasil disimpan ke server.');
  }
  throw new StoragePersistenceError(`${contextMsg} ${raw ? `(${raw})` : ''}`.trim());
}

/**
 * Cloud persistence repository backed by Supabase PostgreSQL + strict RLS (Phase 3.6 & 3.9).
 * Uses ONLY the authenticated user's Supabase client — RLS and composite FKs enforce ownership
 * at the database level on every read and write.
 */
export class SupabaseBusinessRepository {
  constructor(private readonly client: SupabaseClient) {}

  async loadAccountBundle(userId: string): Promise<CloudAccountBundle> {
    const defaultConsents: Record<ConsentType, ConsentRecord> = {
      privacy_policy: {
        consentType: 'privacy_policy',
        policyVersion: CURRENT_POLICY_VERSION,
        granted: true,
        grantedAt: null,
        revokedAt: null,
      },
      ai_external_processing: {
        consentType: 'ai_external_processing',
        policyVersion: CURRENT_POLICY_VERSION,
        granted: false,
        grantedAt: null,
        revokedAt: null,
      },
      ai_chat_history: {
        consentType: 'ai_chat_history',
        policyVersion: CURRENT_POLICY_VERSION,
        granted: false,
        grantedAt: null,
        revokedAt: null,
      },
    };

    const [bizRes, consentsRes] = await Promise.all([
      this.client
        .from('businesses')
        .select(
          'id, owner_user_id, name, business_type, location_text, reference_region_key, reference_region_level, reference_region_name, reference_region_parent_province, timezone, created_at, updated_at, business_settings(target_margin_pct, target_margin_is_example, price_alert_threshold_pct, manual_price_stale_days)'
        )
        .eq('owner_user_id', userId)
        .maybeSingle(),
      this.client
        .from('privacy_consents')
        .select('consent_type, policy_version, granted, granted_at, revoked_at')
        .eq('user_id', userId),
    ]);

    if (bizRes.error) {
      throwCloudError('Gagal memuat profil usaha dari cloud.', bizRes.error);
    }

    if (!consentsRes.error && Array.isArray(consentsRes.data)) {
      for (const row of consentsRes.data) {
        const ct = row.consent_type as ConsentType;
        if (ct in defaultConsents) {
          defaultConsents[ct] = {
            consentType: ct,
            policyVersion: String(row.policy_version ?? CURRENT_POLICY_VERSION),
            granted: Boolean(row.granted),
            grantedAt: row.granted_at ? String(row.granted_at) : null,
            revokedAt: row.revoked_at ? String(row.revoked_at) : null,
          };
        }
      }
    }

    if (!bizRes.data) {
      return {
        business: null,
        ingredients: [],
        priceEntries: [],
        products: [],
        recipeItems: [],
        sales: [],
        purchases: [],
        expenses: [],
        cashAdjustments: [],
        alerts: [],
        scenarios: [],
        consents: defaultConsents,
        conversations: [],
      };
    }

    const row = bizRes.data as Record<string, unknown>;
    const settingsRaw = Array.isArray(row.business_settings)
      ? (row.business_settings[0] as Record<string, unknown> | undefined)
      : (row.business_settings as Record<string, unknown> | null | undefined);

    const referenceRegion: ReferenceRegion | null =
      row.reference_region_key && row.reference_region_level && row.reference_region_name
        ? {
            key: String(row.reference_region_key),
            level: row.reference_region_level as 'province' | 'city',
            name: String(row.reference_region_name),
            parentProvince: row.reference_region_parent_province
              ? String(row.reference_region_parent_province)
              : null,
          }
        : null;

    const business: Business = {
      id: String(row.id),
      name: String(row.name),
      type: String(row.business_type ?? 'Kuliner Lainnya'),
      locationText: row.location_text ? String(row.location_text) : null,
      referenceRegion,
      mode: 'local',
      targetMarginPct: toNullableNum(settingsRaw?.target_margin_pct),
      targetMarginIsExample: Boolean(settingsRaw?.target_margin_is_example ?? false),
      priceAlertThresholdPct: toNum(settingsRaw?.price_alert_threshold_pct, 5),
      manualPriceStaleDays: Math.round(toNum(settingsRaw?.manual_price_stale_days, 14)),
      timezone: 'Asia/Jakarta',
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };

    // Parallel batched queries for all business records (prevents N+1 roundtrips)
    const [
      ingRes,
      priceRes,
      prodRes,
      recipeItemsRes,
      salesRes,
      purchasesRes,
      expensesRes,
      capitalRes,
      alertsRes,
      scenariosRes,
      convRes,
    ] = await Promise.all([
      this.client
        .from('ingredients')
        .select('*')
        .eq('business_id', business.id)
        .order('created_at', { ascending: true }),
      this.client
        .from('ingredient_price_history')
        .select('*')
        .eq('business_id', business.id)
        .is('deleted_at', null)
        .order('actual_date', { ascending: false })
        .order('recorded_at', { ascending: false })
        .limit(500),
      this.client
        .from('products')
        .select('*')
        .eq('business_id', business.id)
        .order('created_at', { ascending: true }),
      this.client
        .from('recipe_items')
        .select('*')
        .eq('business_id', business.id),
      this.client
        .from('sales')
        .select('*')
        .eq('business_id', business.id)
        .order('sale_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(500),
      this.client
        .from('ingredient_purchases')
        .select('*')
        .eq('business_id', business.id)
        .is('deleted_at', null)
        .order('purchase_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(500),
      this.client
        .from('operating_expenses')
        .select('*')
        .eq('business_id', business.id)
        .order('expense_date', { ascending: false })
        .limit(500),
      this.client
        .from('capital_transactions')
        .select('*')
        .eq('business_id', business.id)
        .order('transaction_date', { ascending: false })
        .limit(300),
      this.client
        .from('risk_alerts')
        .select('*')
        .eq('business_id', business.id)
        .order('updated_at', { ascending: false })
        .limit(100),
      this.client
        .from('saved_scenarios')
        .select('*')
        .eq('business_id', business.id)
        .order('created_at', { ascending: false })
        .limit(50),
      this.client
        .from('ai_conversations')
        .select('id, title, created_at, updated_at')
        .eq('business_id', business.id)
        .order('updated_at', { ascending: false })
        .limit(20),
    ]);

    for (const r of [ingRes, priceRes, prodRes, recipeItemsRes, salesRes, purchasesRes, expensesRes, capitalRes]) {
      if (r.error) throwCloudError('Gagal memuat data usaha dari server.', r.error);
    }

    const priceEntryByPurchaseId = new Map<string, string>();
    const priceEntries: IngredientPriceEntry[] = (priceRes.data ?? []).map((p) => {
      const id = String(p.id);
      if (p.purchase_id) priceEntryByPurchaseId.set(String(p.purchase_id), id);
      return {
        id,
        businessId: String(p.business_id),
        ingredientId: String(p.ingredient_id),
        purchaseId: p.purchase_id ? String(p.purchase_id) : null,
        kind: p.kind as IngredientPriceEntry['kind'],
        quantity: toNum(p.quantity),
        purchaseUnit: p.purchase_unit as Unit,
        totalPriceRp: toNum(p.total_price_rp),
        isExplicitFree: Boolean(p.is_explicit_free),
        unitPricePerBaseRp: toNum(p.unit_price_per_base_rp),
        actualDate: String(p.actual_date),
        supplier: p.supplier ? String(p.supplier) : null,
        note: p.note ? String(p.note) : null,
        recordedAt: String(p.recorded_at),
        deletedAt: p.deleted_at ? String(p.deleted_at) : null,
      };
    });

    const ingredients: Ingredient[] = (ingRes.data ?? []).map((i) => ({
      id: String(i.id),
      businessId: String(i.business_id),
      name: String(i.name),
      baseUnit: i.base_unit as BaseUnit,
      mappingType: i.mapping_type as MappingType,
      commodityId: i.commodity_id ? String(i.commodity_id) : null,
      commodityLabel: i.commodity_label ? String(i.commodity_label) : null,
      commodityUnit: i.commodity_unit ? String(i.commodity_unit) : null,
      confirmedAt: i.confirmed_at ? String(i.confirmed_at) : null,
      archivedAt: i.archived_at ? String(i.archived_at) : null,
      createdAt: String(i.created_at),
      updatedAt: String(i.updated_at),
    }));

    const products: Product[] = (prodRes.data ?? []).map((p) => ({
      id: String(p.id),
      businessId: String(p.business_id),
      name: String(p.name),
      sellingPriceRp: toNum(p.selling_price_rp),
      pricingMode: p.pricing_mode as 'portion' | 'batch',
      batchYield: Math.max(1, Math.round(toNum(p.batch_yield, 1))),
      extraProductionCostRp: toNum(p.extra_production_cost_rp),
      targetMarginPct: toNullableNum(p.target_margin_pct),
      assumedDailyVolume: toNullableNum(p.assumed_daily_volume),
      recipeVersion: Math.max(1, Math.round(toNum(p.recipe_version, 1))),
      archivedAt: p.archived_at ? String(p.archived_at) : null,
      createdAt: String(p.created_at),
      updatedAt: String(p.updated_at),
    }));

    const recipeItems: RecipeItem[] = (recipeItemsRes.data ?? []).map((ri) => ({
      id: String(ri.id),
      businessId: String(ri.business_id),
      productId: String(ri.product_id),
      ingredientId: String(ri.ingredient_id),
      quantity: toNum(ri.quantity),
      unit: ri.unit as Unit,
    }));

    const sales: Sale[] = (salesRes.data ?? []).map((s) => ({
      id: String(s.id),
      businessId: String(s.business_id),
      date: String(s.sale_date),
      productId: String(s.product_id),
      productNameSnapshot: String(s.product_name_snapshot),
      quantity: Math.round(toNum(s.quantity)),
      sellPriceRpSnapshot: toNum(s.sell_price_rp_snapshot),
      hppRpSnapshot: toNum(s.hpp_rp_snapshot),
      calculationVersion: String(s.calculation_version ?? '2.0.0'),
      hppManualOverride: Boolean(s.hpp_manual_override),
      paymentMethod: s.payment_method as PaymentMethod,
      note: s.note ? String(s.note) : null,
      idempotencyKey: s.idempotency_key ? String(s.idempotency_key) : undefined,
      editedAt: s.edited_at ? String(s.edited_at) : null,
      editHistory: Array.isArray(s.edit_history) ? (s.edit_history as SaleEditRecord[]) : [],
      createdAt: String(s.created_at),
    }));

    const purchases: Purchase[] = (purchasesRes.data ?? []).map((p) => {
      const id = String(p.id);
      return {
        id,
        businessId: String(p.business_id),
        date: String(p.purchase_date),
        ingredientId: String(p.ingredient_id),
        ingredientNameSnapshot: String(p.ingredient_name_snapshot),
        quantity: toNum(p.quantity),
        unit: p.unit as Unit,
        totalRp: toNum(p.total_rp),
        isExplicitFree: Boolean(p.is_explicit_free),
        paymentMethod: p.payment_method as PaymentMethod,
        supplier: p.supplier ? String(p.supplier) : null,
        note: p.note ? String(p.note) : null,
        priceEntryId: priceEntryByPurchaseId.get(id) ?? id,
        idempotencyKey: p.idempotency_key ? String(p.idempotency_key) : undefined,
        createdAt: String(p.created_at),
      };
    });

    const expenses: Expense[] = (expensesRes.data ?? []).map((e) => ({
      id: String(e.id),
      businessId: String(e.business_id),
      date: String(e.expense_date),
      type: e.expense_type as ExpenseType,
      category: String(e.category),
      amountRp: toNum(e.amount_rp),
      note: e.note ? String(e.note) : null,
      idempotencyKey: e.idempotency_key ? String(e.idempotency_key) : undefined,
      createdAt: String(e.created_at),
    }));

    const cashAdjustments: CashAdjustment[] = (capitalRes.data ?? []).map((c) => ({
      id: String(c.id),
      businessId: String(c.business_id),
      date: String(c.transaction_date),
      direction: c.direction as 'in' | 'out',
      amountRp: toNum(c.amount_rp),
      reason: c.reason as 'capital' | 'draw' | 'other',
      note: c.note ? String(c.note) : null,
      idempotencyKey: c.idempotency_key ? String(c.idempotency_key) : undefined,
      createdAt: String(c.created_at),
    }));

    const alerts: Alert[] = (alertsRes.data ?? []).map((a) => ({
      id: String(a.id),
      businessId: String(a.business_id),
      mode: 'local',
      dedupKey: String(a.dedup_key),
      type: a.alert_type as Alert['type'],
      severity: a.severity as Alert['severity'],
      commodityId: a.commodity_id ? String(a.commodity_id) : null,
      ingredientId: String(a.ingredient_id),
      ingredientName: String(a.ingredient_name),
      mappingType: a.mapping_type as MappingType,
      sourceSnapshot: a.source_snapshot as Alert['sourceSnapshot'],
      productImpacts: (a.product_impacts ?? []) as Alert['productImpacts'],
      status: a.status as AlertStatus,
      resolutionAction: (a.resolution_action ?? null) as AlertResolutionAction | null,
      createdAt: String(a.created_at),
      updatedAt: String(a.updated_at),
    }));

    const scenarios: Scenario[] = (scenariosRes.data ?? []).map((sc) => ({
      id: String(sc.id),
      businessId: String(sc.business_id),
      productId: String(sc.product_id),
      productNameSnapshot: String(sc.product_name_snapshot),
      title: String(sc.title),
      objective: sc.objective as Scenario['objective'],
      baselineSnapshot: sc.baseline_snapshot as Scenario['baselineSnapshot'],
      candidates: sc.candidates as Scenario['candidates'],
      results: sc.results as Scenario['results'],
      calculationVersion: String(sc.calculation_version ?? '2.0.0'),
      createdAt: String(sc.created_at),
    }));

    // Load paginated messages for the most recent conversation only (lazy-load older sessions on click)
    const convRows = convRes.data ?? [];
    const conversations: CloudAiConversationRecord[] = convRows.map((c) => ({
      id: String(c.id),
      title: String(c.title),
      createdAt: String(c.created_at),
      updatedAt: String(c.updated_at),
      entries: [],
    }));

    if (conversations[0]) {
      conversations[0].entries = await this.loadConversationMessages(conversations[0].id, 30);
    }

    return {
      business,
      ingredients,
      priceEntries,
      products,
      recipeItems,
      sales,
      purchases,
      expenses,
      cashAdjustments,
      alerts,
      scenarios,
      consents: defaultConsents,
      conversations,
    };
  }

  async ensureBusinessOnboarding(input: {
    fullName: string;
    email: string;
    name: string;
    type: string;
    locationText?: string | null;
    referenceRegion?: ReferenceRegion | null;
    targetMarginPct?: number | null;
    targetMarginIsExample?: boolean;
  }): Promise<string> {
    const { data, error } = await this.client.rpc('ensure_user_profile_and_business', {
      p_full_name: input.fullName,
      p_email: input.email,
      p_business_name: input.name,
      p_business_type: input.type,
      p_location_text: input.locationText ?? null,
      p_region_key: input.referenceRegion?.key ?? null,
      p_region_level: input.referenceRegion?.level ?? null,
      p_region_name: input.referenceRegion?.name ?? null,
      p_region_parent_province: input.referenceRegion?.parentProvince ?? null,
      p_target_margin_pct: input.targetMarginPct ?? null,
      p_target_margin_is_example: Boolean(input.targetMarginIsExample),
    });
    if (error || !data) {
      throwCloudError('Gagal menyimpan profil usaha baru.', error);
    }
    return String(data);
  }

  async updateBusinessAndSettings(
    userId: string,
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
  ): Promise<void> {
    const bizPatch: Record<string, unknown> = {};
    if (patch.name !== undefined) bizPatch.name = patch.name.trim();
    if (patch.type !== undefined) bizPatch.business_type = patch.type.trim();
    if (patch.locationText !== undefined) bizPatch.location_text = patch.locationText;
    if (patch.referenceRegion !== undefined) {
      bizPatch.reference_region_key = patch.referenceRegion?.key ?? null;
      bizPatch.reference_region_level = patch.referenceRegion?.level ?? null;
      bizPatch.reference_region_name = patch.referenceRegion?.name ?? null;
      bizPatch.reference_region_parent_province = patch.referenceRegion?.parentProvince ?? null;
    }

    if (Object.keys(bizPatch).length > 0) {
      const { error } = await this.client
        .from('businesses')
        .update(bizPatch)
        .eq('id', businessId)
        .eq('owner_user_id', userId);
      if (error) throwCloudError('Gagal memperbarui profil usaha.', error);
    }

    const setPatch: Record<string, unknown> = {};
    if (patch.targetMarginPct !== undefined) setPatch.target_margin_pct = patch.targetMarginPct;
    if (patch.targetMarginIsExample !== undefined) {
      setPatch.target_margin_is_example = patch.targetMarginIsExample;
    }
    if (patch.priceAlertThresholdPct !== undefined) {
      setPatch.price_alert_threshold_pct = patch.priceAlertThresholdPct;
    }
    if (patch.manualPriceStaleDays !== undefined) {
      setPatch.manual_price_stale_days = patch.manualPriceStaleDays;
    }

    if (Object.keys(setPatch).length > 0) {
      const { error } = await this.client.from('business_settings').upsert(
        {
          business_id: businessId,
          owner_user_id: userId,
          ...setPatch,
        },
        { onConflict: 'business_id' }
      );
      if (error) throwCloudError('Gagal memperbarui pengaturan usaha.', error);
    }
  }

  async syncIngredientInsert(
    userId: string,
    ingredient: Ingredient,
    openingEntry?: IngredientPriceEntry,
    initialPurchase?: Purchase
  ): Promise<void> {
    const { data: ingRow, error: ingErr } = await this.client
      .from('ingredients')
      .insert({
        ...maybeUuid(ingredient.id),
        business_id: ingredient.businessId,
        owner_user_id: userId,
        name: ingredient.name,
        base_unit: ingredient.baseUnit,
        mapping_type: ingredient.mappingType,
        commodity_id: ingredient.commodityId ?? null,
        commodity_label: ingredient.commodityLabel ?? null,
        commodity_unit: ingredient.commodityUnit ?? null,
        confirmed_at: ingredient.confirmedAt ?? null,
      })
      .select('id')
      .single();
    if (ingErr || !ingRow) throwCloudError('Gagal menyimpan bahan baku.', ingErr);
    const savedIngId = String(ingRow.id);

    if (initialPurchase) {
      const { error: purErr } = await this.client.rpc('record_ingredient_purchase_atomic', {
        p_business_id: initialPurchase.businessId,
        p_ingredient_id: savedIngId,
        p_purchase_date: initialPurchase.date,
        p_quantity: initialPurchase.quantity,
        p_unit: initialPurchase.unit,
        p_total_rp: initialPurchase.totalRp,
        p_is_explicit_free: Boolean(initialPurchase.isExplicitFree),
        p_payment_method: initialPurchase.paymentMethod,
        p_supplier: initialPurchase.supplier ?? null,
        p_note: initialPurchase.note ?? null,
        p_idempotency_key: initialPurchase.idempotencyKey ?? null,
      });
      if (purErr) throwCloudError('Gagal menyimpan pembelian awal bahan.', purErr);
    } else if (openingEntry) {
      const { error: priceErr } = await this.client.from('ingredient_price_history').insert({
        ...maybeUuid(openingEntry.id),
        business_id: openingEntry.businessId,
        owner_user_id: userId,
        ingredient_id: savedIngId,
        kind: openingEntry.kind,
        quantity: openingEntry.quantity,
        purchase_unit: openingEntry.purchaseUnit,
        total_price_rp: openingEntry.totalPriceRp,
        is_explicit_free: Boolean(openingEntry.isExplicitFree),
        unit_price_per_base_rp: openingEntry.unitPricePerBaseRp,
        actual_date: openingEntry.actualDate,
        supplier: openingEntry.supplier ?? null,
        note: openingEntry.note ?? null,
        recorded_at: openingEntry.recordedAt,
      });
      if (priceErr) throwCloudError('Gagal menyimpan harga awal bahan.', priceErr);
    }
  }

  async syncIngredientMapping(userId: string, ingredient: Ingredient): Promise<void> {
    const { error } = await this.client
      .from('ingredients')
      .update({
        mapping_type: ingredient.mappingType,
        commodity_id: ingredient.commodityId ?? null,
        commodity_label: ingredient.commodityLabel ?? null,
        commodity_unit: ingredient.commodityUnit ?? null,
        confirmed_at: ingredient.confirmedAt ?? null,
      })
      .eq('id', ingredient.id)
      .eq('owner_user_id', userId);
    if (error) throwCloudError('Gagal memperbarui pemetaan bahan.', error);
  }

  async syncIngredientArchiveOrDelete(
    userId: string,
    ingredientId: string,
    archivedAt: string | null,
    hardDelete: boolean
  ): Promise<void> {
    if (hardDelete) {
      const { error } = await this.client
        .from('ingredients')
        .delete()
        .eq('id', ingredientId)
        .eq('owner_user_id', userId);
      if (error) throwCloudError('Gagal menghapus bahan baku.', error);
    } else {
      const { error } = await this.client
        .from('ingredients')
        .update({ archived_at: archivedAt ?? new Date().toISOString() })
        .eq('id', ingredientId)
        .eq('owner_user_id', userId);
      if (error) throwCloudError('Gagal mengarsipkan bahan baku.', error);
    }
  }

  async syncPriceQuote(userId: string, entry: IngredientPriceEntry): Promise<void> {
    const { error } = await this.client.from('ingredient_price_history').insert({
      ...maybeUuid(entry.id),
      business_id: entry.businessId,
      owner_user_id: userId,
      ingredient_id: entry.ingredientId,
      kind: entry.kind,
      quantity: entry.quantity,
      purchase_unit: entry.purchaseUnit,
      total_price_rp: entry.totalPriceRp,
      is_explicit_free: Boolean(entry.isExplicitFree),
      unit_price_per_base_rp: entry.unitPricePerBaseRp,
      actual_date: entry.actualDate,
      supplier: entry.supplier ?? null,
      note: entry.note ?? null,
      recorded_at: entry.recordedAt,
    });
    if (error) throwCloudError('Gagal mencatat penawaran harga bahan.', error);
  }

  async syncPurchaseAtomic(purchase: Purchase): Promise<{ purchaseId: string; priceEntryId: string }> {
    const { data, error } = await this.client.rpc('record_ingredient_purchase_atomic', {
      p_business_id: purchase.businessId,
      p_ingredient_id: purchase.ingredientId,
      p_purchase_date: purchase.date,
      p_quantity: purchase.quantity,
      p_unit: purchase.unit,
      p_total_rp: purchase.totalRp,
      p_is_explicit_free: Boolean(purchase.isExplicitFree),
      p_payment_method: purchase.paymentMethod,
      p_supplier: purchase.supplier ?? null,
      p_note: purchase.note ?? null,
      p_idempotency_key: purchase.idempotencyKey ?? null,
    });
    if (error || !data) throwCloudError('Gagal menyimpan transaksi pembelian bahan.', error);
    const out = data as Record<string, unknown>;
    return {
      purchaseId: String(out.purchase_id),
      priceEntryId: String(out.price_entry_id),
    };
  }

  async syncDeletePurchase(userId: string, purchaseId: string): Promise<void> {
    const nowIso = new Date().toISOString();
    const { error: e1 } = await this.client
      .from('ingredient_price_history')
      .update({ deleted_at: nowIso })
      .eq('purchase_id', purchaseId)
      .eq('owner_user_id', userId);
    if (e1) throwCloudError('Gagal menghapus riwayat harga pembelian.', e1);

    const { error: e2 } = await this.client
      .from('ingredient_purchases')
      .update({ deleted_at: nowIso })
      .eq('id', purchaseId)
      .eq('owner_user_id', userId);
    if (e2) throwCloudError('Gagal menghapus transaksi pembelian.', e2);
  }

  async syncProductWithRecipeAtomic(
    product: Product,
    items: Array<{ ingredientId: string; quantity: number; unit: Unit }>,
    isUpdate: boolean
  ): Promise<{ productId: string; recipeVersion: number }> {
    const { data, error } = await this.client.rpc('save_product_with_recipe_atomic', {
      p_business_id: product.businessId,
      p_product_id: isUpdate ? product.id : null,
      p_name: product.name,
      p_selling_price_rp: product.sellingPriceRp,
      p_pricing_mode: product.pricingMode,
      p_batch_yield: product.batchYield,
      p_extra_production_cost_rp: product.extraProductionCostRp,
      p_target_margin_pct: product.targetMarginPct ?? null,
      p_assumed_daily_volume: product.assumedDailyVolume ?? null,
      p_items: items,
    });
    if (error || !data) throwCloudError('Gagal menyimpan produk dan resep.', error);
    const out = data as Record<string, unknown>;
    return {
      productId: String(out.product_id),
      recipeVersion: Math.round(toNum(out.recipe_version, 1)),
    };
  }

  async syncProductPrice(userId: string, productId: string, sellingPriceRp: number): Promise<void> {
    const { error } = await this.client
      .from('products')
      .update({ selling_price_rp: sellingPriceRp })
      .eq('id', productId)
      .eq('owner_user_id', userId);
    if (error) throwCloudError('Gagal memperbarui harga jual produk.', error);
  }

  async syncProductArchiveOrDelete(
    userId: string,
    productId: string,
    hardDelete: boolean
  ): Promise<void> {
    if (hardDelete) {
      const { error } = await this.client
        .from('products')
        .delete()
        .eq('id', productId)
        .eq('owner_user_id', userId);
      if (error) throwCloudError('Gagal menghapus produk.', error);
    } else {
      const { error } = await this.client
        .from('products')
        .update({ archived_at: new Date().toISOString() })
        .eq('id', productId)
        .eq('owner_user_id', userId);
      if (error) throwCloudError('Gagal mengarsipkan produk.', error);
    }
  }

  async syncSaleAtomic(sale: Sale): Promise<string> {
    const { data, error } = await this.client.rpc('record_sale_atomic', {
      p_business_id: sale.businessId,
      p_product_id: sale.productId,
      p_sale_date: sale.date,
      p_quantity: sale.quantity,
      p_sell_price_rp_snapshot: sale.sellPriceRpSnapshot,
      p_hpp_rp_snapshot: sale.hppRpSnapshot,
      p_hpp_manual_override: Boolean(sale.hppManualOverride),
      p_payment_method: sale.paymentMethod,
      p_note: sale.note ?? null,
      p_idempotency_key: sale.idempotencyKey ?? null,
    });
    if (error || !data) throwCloudError('Gagal mencatat transaksi penjualan.', error);
    return String((data as Record<string, unknown>).sale_id);
  }

  async syncEditSale(userId: string, sale: Sale): Promise<void> {
    const { error } = await this.client
      .from('sales')
      .update({
        quantity: sale.quantity,
        sell_price_rp_snapshot: sale.sellPriceRpSnapshot,
        hpp_rp_snapshot: sale.hppRpSnapshot,
        note: sale.note ?? null,
        edited_at: sale.editedAt ?? new Date().toISOString(),
        edit_history: sale.editHistory ?? [],
      })
      .eq('id', sale.id)
      .eq('owner_user_id', userId);
    if (error) throwCloudError('Gagal menyimpan koreksi penjualan.', error);
  }

  async syncDeleteSale(userId: string, saleId: string): Promise<void> {
    const { error } = await this.client
      .from('sales')
      .delete()
      .eq('id', saleId)
      .eq('owner_user_id', userId);
    if (error) throwCloudError('Gagal menghapus transaksi penjualan.', error);
  }

  async syncExpenseInsert(userId: string, expense: Expense): Promise<void> {
    const { error } = await this.client.from('operating_expenses').insert({
      ...maybeUuid(expense.id),
      business_id: expense.businessId,
      owner_user_id: userId,
      expense_date: expense.date,
      expense_type: expense.type,
      category: expense.category,
      amount_rp: expense.amountRp,
      note: expense.note ?? null,
      idempotency_key: expense.idempotencyKey ?? null,
    });
    if (error) throwCloudError('Gagal mencatat pengeluaran.', error);
  }

  async syncDeleteExpense(userId: string, expenseId: string): Promise<void> {
    const { error } = await this.client
      .from('operating_expenses')
      .delete()
      .eq('id', expenseId)
      .eq('owner_user_id', userId);
    if (error) throwCloudError('Gagal menghapus pengeluaran.', error);
  }

  async syncCashAdjustmentInsert(userId: string, adj: CashAdjustment): Promise<void> {
    const { error } = await this.client.from('capital_transactions').insert({
      ...maybeUuid(adj.id),
      business_id: adj.businessId,
      owner_user_id: userId,
      transaction_date: adj.date,
      direction: adj.direction,
      amount_rp: adj.amountRp,
      reason: adj.reason,
      note: adj.note ?? null,
      idempotency_key: adj.idempotencyKey ?? null,
    });
    if (error) throwCloudError('Gagal mencatat transaksi modal/pengambilan pribadi.', error);
  }

  async syncDeleteCashAdjustment(userId: string, adjId: string): Promise<void> {
    const { error } = await this.client
      .from('capital_transactions')
      .delete()
      .eq('id', adjId)
      .eq('owner_user_id', userId);
    if (error) throwCloudError('Gagal menghapus catatan modal/pengambilan pribadi.', error);
  }

  async syncAlertStatus(
    userId: string,
    alertId: string,
    status: AlertStatus,
    resolutionAction?: AlertResolutionAction | null
  ): Promise<void> {
    const { error } = await this.client
      .from('risk_alerts')
      .update({
        status,
        resolution_action: resolutionAction ?? null,
      })
      .eq('id', alertId)
      .eq('owner_user_id', userId);
    if (error) throwCloudError('Gagal memperbarui status risiko.', error);
  }

  async syncUpsertAlerts(userId: string, alerts: Alert[]): Promise<void> {
    if (alerts.length === 0) return;
    const rows = alerts.map((a) => ({
      business_id: a.businessId,
      owner_user_id: userId,
      ingredient_id: a.ingredientId,
      dedup_key: a.dedupKey,
      alert_type: a.type,
      severity: a.severity,
      commodity_id: a.commodityId ?? null,
      ingredient_name: a.ingredientName,
      mapping_type: a.mappingType,
      source_snapshot: a.sourceSnapshot,
      product_impacts: a.productImpacts,
      status: a.status,
      resolution_action: a.resolutionAction ?? null,
    }));
    const { error } = await this.client
      .from('risk_alerts')
      .upsert(rows, { onConflict: 'business_id,dedup_key' });
    if (error) throwCloudError('Gagal menyinkronkan peringatan risiko.', error);
  }

  async syncScenarioInsert(userId: string, scenario: Scenario): Promise<void> {
    const { error } = await this.client.from('saved_scenarios').insert({
      ...maybeUuid(scenario.id),
      business_id: scenario.businessId,
      owner_user_id: userId,
      product_id: scenario.productId,
      product_name_snapshot: scenario.productNameSnapshot,
      title: scenario.title,
      objective: scenario.objective,
      baseline_snapshot: scenario.baselineSnapshot,
      candidates: scenario.candidates,
      results: scenario.results,
      calculation_version: scenario.calculationVersion,
    });
    if (error) throwCloudError('Gagal menyimpan simulasi bisnis.', error);
  }

  async syncDeleteScenario(userId: string, scenarioId: string): Promise<void> {
    const { error } = await this.client
      .from('saved_scenarios')
      .delete()
      .eq('id', scenarioId)
      .eq('owner_user_id', userId);
    if (error) throwCloudError('Gagal menghapus simulasi tersimpan.', error);
  }

  // --- Phase 3.9: Paginated Cloud AI Conversations & Granular Privacy Consents ---

  async loadConversationMessages(
    conversationId: string,
    limit = 30,
    beforeCreatedAt?: string
  ): Promise<CloudAiMessageRecord[]> {
    let query = this.client
      .from('ai_messages')
      .select('id, conversation_id, pair_id, role, content, response_payload, data_fingerprint, created_at')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (beforeCreatedAt) {
      query = query.lt('created_at', beforeCreatedAt);
    }

    const { data, error } = await query;
    if (error || !data) return [];
    return data
      .map((m) => ({
        id: String(m.id),
        conversationId: String(m.conversation_id),
        pairId: String(m.pair_id),
        role: m.role as 'user' | 'assistant',
        content: String(m.content),
        response: (m.response_payload ?? undefined) as AiAnalyzeResponseDto | undefined,
        dataFingerprint: String(m.data_fingerprint ?? ''),
        createdAt: String(m.created_at),
      }))
      .reverse();
  }

  async saveAiChatPair(input: {
    userId: string;
    businessId: string;
    conversationId: string | null;
    title: string;
    pairId: string;
    userContent: string;
    assistantContent: string;
    assistantResponse?: AiAnalyzeResponseDto;
    dataFingerprint: string;
  }): Promise<string> {
    let convId = input.conversationId;
    if (!convId) {
      const { data, error } = await this.client
        .from('ai_conversations')
        .insert({
          business_id: input.businessId,
          owner_user_id: input.userId,
          title: input.title.slice(0, 120),
        })
        .select('id')
        .single();
      if (error || !data) throwCloudError('Gagal membuat sesi percakapan AI.', error);
      convId = String(data.id);
    } else {
      await this.client
        .from('ai_conversations')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', convId)
        .eq('owner_user_id', input.userId);
    }

    const { error: msgErr } = await this.client.from('ai_messages').insert([
      {
        conversation_id: convId,
        business_id: input.businessId,
        owner_user_id: input.userId,
        pair_id: input.pairId,
        role: 'user',
        content: input.userContent.slice(0, 4000),
        data_fingerprint: input.dataFingerprint,
      },
      {
        conversation_id: convId,
        business_id: input.businessId,
        owner_user_id: input.userId,
        pair_id: input.pairId,
        role: 'assistant',
        content: input.assistantContent.slice(0, 4000),
        response_payload: input.assistantResponse ?? null,
        data_fingerprint: input.dataFingerprint,
      },
    ]);
    if (msgErr) throwCloudError('Gagal menyimpan riwayat pesan AI.', msgErr);
    return convId;
  }

  async deleteAiConversation(userId: string, conversationId: string): Promise<void> {
    const { error } = await this.client
      .from('ai_conversations')
      .delete()
      .eq('id', conversationId)
      .eq('owner_user_id', userId);
    if (error) throwCloudError('Gagal menghapus percakapan AI.', error);
  }

  async deleteAiMessagePair(userId: string, conversationId: string, pairId: string): Promise<void> {
    const { error } = await this.client
      .from('ai_messages')
      .delete()
      .eq('conversation_id', conversationId)
      .eq('pair_id', pairId)
      .eq('owner_user_id', userId);
    if (error) throwCloudError('Gagal menghapus pesan percakapan AI.', error);
  }

  async clearAllAiConversations(userId: string, businessId: string): Promise<void> {
    const { error } = await this.client
      .from('ai_conversations')
      .delete()
      .eq('business_id', businessId)
      .eq('owner_user_id', userId);
    if (error) throwCloudError('Gagal menghapus seluruh riwayat percakapan AI.', error);
  }

  async upsertPrivacyConsent(
    userId: string,
    consentType: ConsentType,
    granted: boolean,
    policyVersion = CURRENT_POLICY_VERSION
  ): Promise<ConsentRecord> {
    const nowIso = new Date().toISOString();
    const { error } = await this.client.from('privacy_consents').upsert(
      {
        user_id: userId,
        consent_type: consentType,
        policy_version: policyVersion,
        granted,
        granted_at: granted ? nowIso : null,
        revoked_at: granted ? null : nowIso,
      },
      { onConflict: 'user_id,consent_type' }
    );
    if (error) throwCloudError('Gagal memperbarui persetujuan privasi.', error);
    return {
      consentType,
      policyVersion,
      granted,
      grantedAt: granted ? nowIso : null,
      revokedAt: granted ? null : nowIso,
    };
  }

  async importLegacyBusinessAtomic(input: {
    businessId: string;
    idempotencyKey: string;
    sourceFingerprint: string;
    payload: Record<string, unknown>;
  }): Promise<{ alreadyImported: boolean; summary: Record<string, number> }> {
    const { data, error } = await this.client.rpc('import_local_business_atomic', {
      p_business_id: input.businessId,
      p_idempotency_key: input.idempotencyKey,
      p_source_fingerprint: input.sourceFingerprint,
      p_payload: input.payload,
    });
    if (error || !data) {
      throwCloudError('Gagal mengimpor data lokal ke akun cloud.', error);
    }
    const row = data as Record<string, unknown>;
    return {
      alreadyImported: Boolean(row.already_imported),
      summary: (row.summary ?? {}) as Record<string, number>,
    };
  }
}
