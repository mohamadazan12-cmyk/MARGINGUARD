-- ============================================================================
-- MarginGuard — Phase 3 Migration 0001: Initial 3NF Database Schema
-- ============================================================================
-- Target: Supabase PostgreSQL (15+)
-- Ownership hierarchy: auth.users -> profiles / businesses -> business records
-- Security: Composite ownership foreign keys prevent cross-account references
-- Precision: PostgreSQL NUMERIC for monetary (IDR) and quantity/rate values
-- Business Rules preserved: BR01–BR25 (HPP snapshots, profit vs cashflow,
--   QRIS/Transfer/Cash, non-destructive archiving, idempotency keys)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- Shared trigger helper: maintain updated_at consistently in UTC
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at := timezone('utc', now());
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. profiles (1:1 with auth.users)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name VARCHAR(100) NOT NULL DEFAULT '',
  email VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT profiles_email_nonempty CHECK (length(trim(email)) > 3)
);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. businesses (Phase 3 scope: 1 active cloud business per account)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.businesses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  legacy_id TEXT,
  name VARCHAR(80) NOT NULL,
  business_type VARCHAR(60) NOT NULL DEFAULT 'Kuliner Lainnya',
  location_text VARCHAR(120),
  reference_region_key TEXT,
  reference_region_level TEXT CHECK (reference_region_level IN ('province', 'city')),
  reference_region_name VARCHAR(100),
  reference_region_parent_province VARCHAR(100),
  timezone TEXT NOT NULL DEFAULT 'Asia/Jakarta' CHECK (timezone = 'Asia/Jakarta'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT businesses_name_nonempty CHECK (length(trim(name)) BETWEEN 1 AND 80),
  CONSTRAINT businesses_type_nonempty CHECK (length(trim(business_type)) BETWEEN 1 AND 60),
  CONSTRAINT businesses_region_pair_consistent CHECK (
    (reference_region_key IS NULL AND reference_region_level IS NULL AND reference_region_name IS NULL)
    OR (reference_region_key IS NOT NULL AND reference_region_level IS NOT NULL AND reference_region_name IS NOT NULL)
  ),
  -- Phase 3 single-business-per-account invariant (prevents duplicate business rows on retry)
  CONSTRAINT businesses_one_per_owner UNIQUE (owner_user_id),
  -- Composite key for strict cross-table ownership foreign keys
  CONSTRAINT businesses_owner_id_unique UNIQUE (owner_user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_businesses_owner ON public.businesses(owner_user_id);

CREATE TRIGGER trg_businesses_updated_at
  BEFORE UPDATE ON public.businesses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. business_settings (1:1 normalized operational thresholds per business)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.business_settings (
  business_id UUID PRIMARY KEY,
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  target_margin_pct NUMERIC(5,2) CHECK (target_margin_pct >= 0 AND target_margin_pct < 100),
  target_margin_is_example BOOLEAN NOT NULL DEFAULT false,
  price_alert_threshold_pct NUMERIC(5,2) NOT NULL DEFAULT 5.00
    CHECK (price_alert_threshold_pct >= 0.10 AND price_alert_threshold_pct <= 100.00),
  manual_price_stale_days INTEGER NOT NULL DEFAULT 14
    CHECK (manual_price_stale_days BETWEEN 1 AND 365),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT fk_business_settings_business
    FOREIGN KEY (owner_user_id, business_id)
    REFERENCES public.businesses(owner_user_id, id)
    ON DELETE CASCADE
);

CREATE TRIGGER trg_business_settings_updated_at
  BEFORE UPDATE ON public.business_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. ingredients
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ingredients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL,
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  legacy_id TEXT,
  name VARCHAR(100) NOT NULL,
  base_unit TEXT NOT NULL CHECK (base_unit IN ('kg', 'l', 'pcs')),
  mapping_type TEXT NOT NULL DEFAULT 'manual' CHECK (mapping_type IN ('direct', 'proxy', 'manual')),
  commodity_id VARCHAR(64),
  commodity_label VARCHAR(120),
  commodity_unit VARCHAR(32),
  confirmed_at TIMESTAMPTZ,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT ingredients_name_nonempty CHECK (length(trim(name)) BETWEEN 1 AND 100),
  CONSTRAINT fk_ingredients_business
    FOREIGN KEY (owner_user_id, business_id)
    REFERENCES public.businesses(owner_user_id, id)
    ON DELETE CASCADE,
  CONSTRAINT ingredients_business_id_unique UNIQUE (business_id, id)
);

CREATE INDEX IF NOT EXISTS idx_ingredients_business_active
  ON public.ingredients(business_id, archived_at, name);
CREATE UNIQUE INDEX IF NOT EXISTS idx_ingredients_business_legacy
  ON public.ingredients(business_id, legacy_id)
  WHERE legacy_id IS NOT NULL;

CREATE TRIGGER trg_ingredients_updated_at
  BEFORE UPDATE ON public.ingredients
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. ingredient_purchases (Single source of truth for Riwayat Pembelian & Keuangan cash-out)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ingredient_purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL,
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  ingredient_id UUID NOT NULL,
  legacy_id TEXT,
  purchase_date DATE NOT NULL,
  ingredient_name_snapshot VARCHAR(100) NOT NULL,
  quantity NUMERIC(14,4) NOT NULL CHECK (quantity > 0),
  unit TEXT NOT NULL CHECK (unit IN ('kg', 'g', 'l', 'ml', 'pcs', 'unit')),
  total_rp NUMERIC(14,2) NOT NULL CHECK (total_rp >= 0),
  is_explicit_free BOOLEAN NOT NULL DEFAULT false,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'transfer', 'qris')),
  supplier VARCHAR(120),
  note VARCHAR(300),
  idempotency_key VARCHAR(120),
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT ingredient_purchases_zero_requires_free CHECK (total_rp > 0 OR is_explicit_free = true),
  CONSTRAINT fk_purchases_business
    FOREIGN KEY (owner_user_id, business_id)
    REFERENCES public.businesses(owner_user_id, id)
    ON DELETE CASCADE,
  -- Composite FK guarantees ingredient belongs to the exact same business (blocks cross-account refs)
  CONSTRAINT fk_purchases_ingredient_same_business
    FOREIGN KEY (business_id, ingredient_id)
    REFERENCES public.ingredients(business_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT ingredient_purchases_business_id_unique UNIQUE (business_id, id)
);

CREATE INDEX IF NOT EXISTS idx_purchases_business_date
  ON public.ingredient_purchases(business_id, purchase_date DESC, created_at DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_purchases_ingredient
  ON public.ingredient_purchases(business_id, ingredient_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_purchases_idempotency
  ON public.ingredient_purchases(business_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_purchases_business_legacy
  ON public.ingredient_purchases(business_id, legacy_id)
  WHERE legacy_id IS NOT NULL;

CREATE TRIGGER trg_ingredient_purchases_updated_at
  BEFORE UPDATE ON public.ingredient_purchases
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. ingredient_price_history (Opening, supplier quotes, and purchase-derived rates)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ingredient_price_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL,
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  ingredient_id UUID NOT NULL,
  purchase_id UUID,
  legacy_id TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('quote', 'opening', 'purchase')),
  quantity NUMERIC(14,4) NOT NULL CHECK (quantity > 0),
  purchase_unit TEXT NOT NULL CHECK (purchase_unit IN ('kg', 'g', 'l', 'ml', 'pcs', 'unit')),
  total_price_rp NUMERIC(14,2) NOT NULL CHECK (total_price_rp >= 0),
  is_explicit_free BOOLEAN NOT NULL DEFAULT false,
  unit_price_per_base_rp NUMERIC(16,4) NOT NULL CHECK (unit_price_per_base_rp >= 0),
  actual_date DATE NOT NULL,
  supplier VARCHAR(120),
  note VARCHAR(300),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT price_history_zero_requires_free CHECK (total_price_rp > 0 OR is_explicit_free = true),
  CONSTRAINT price_history_quote_no_purchase CHECK (kind <> 'quote' OR purchase_id IS NULL),
  CONSTRAINT fk_price_history_business
    FOREIGN KEY (owner_user_id, business_id)
    REFERENCES public.businesses(owner_user_id, id)
    ON DELETE CASCADE,
  CONSTRAINT fk_price_history_ingredient_same_business
    FOREIGN KEY (business_id, ingredient_id)
    REFERENCES public.ingredients(business_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_price_history_purchase_same_business
    FOREIGN KEY (business_id, purchase_id)
    REFERENCES public.ingredient_purchases(business_id, id)
    ON DELETE SET NULL
);

-- BR12 lookup index: latest price determined by actual_date DESC, recorded_at DESC, id DESC
CREATE INDEX IF NOT EXISTS idx_price_history_latest_lookup
  ON public.ingredient_price_history(business_id, ingredient_id, actual_date DESC, recorded_at DESC, id DESC)
  WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_price_history_business_legacy
  ON public.ingredient_price_history(business_id, legacy_id)
  WHERE legacy_id IS NOT NULL;

CREATE TRIGGER trg_ingredient_price_history_updated_at
  BEFORE UPDATE ON public.ingredient_price_history
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. products
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL,
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  legacy_id TEXT,
  name VARCHAR(100) NOT NULL,
  selling_price_rp NUMERIC(14,2) NOT NULL CHECK (selling_price_rp > 0),
  pricing_mode TEXT NOT NULL DEFAULT 'portion' CHECK (pricing_mode IN ('portion', 'batch')),
  batch_yield INTEGER NOT NULL DEFAULT 1 CHECK (batch_yield >= 1),
  extra_production_cost_rp NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (extra_production_cost_rp >= 0),
  target_margin_pct NUMERIC(5,2) CHECK (target_margin_pct >= 0 AND target_margin_pct < 100),
  assumed_daily_volume INTEGER CHECK (assumed_daily_volume >= 0),
  recipe_version INTEGER NOT NULL DEFAULT 1 CHECK (recipe_version >= 1),
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT products_name_nonempty CHECK (length(trim(name)) BETWEEN 1 AND 100),
  CONSTRAINT fk_products_business
    FOREIGN KEY (owner_user_id, business_id)
    REFERENCES public.businesses(owner_user_id, id)
    ON DELETE CASCADE,
  CONSTRAINT products_business_id_unique UNIQUE (business_id, id)
);

CREATE INDEX IF NOT EXISTS idx_products_business_active
  ON public.products(business_id, archived_at, name);
CREATE UNIQUE INDEX IF NOT EXISTS idx_products_business_legacy
  ON public.products(business_id, legacy_id)
  WHERE legacy_id IS NOT NULL;

CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 8. recipes (Versioned recipe header per product)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.recipes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL,
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product_id UUID NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  is_active BOOLEAN NOT NULL DEFAULT true,
  notes VARCHAR(300),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT fk_recipes_business
    FOREIGN KEY (owner_user_id, business_id)
    REFERENCES public.businesses(owner_user_id, id)
    ON DELETE CASCADE,
  CONSTRAINT fk_recipes_product_same_business
    FOREIGN KEY (business_id, product_id)
    REFERENCES public.products(business_id, id)
    ON DELETE CASCADE,
  CONSTRAINT recipes_business_id_unique UNIQUE (business_id, id),
  CONSTRAINT recipes_product_version_unique UNIQUE (business_id, product_id, version)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_recipes_one_active_per_product
  ON public.recipes(business_id, product_id)
  WHERE is_active = true;

CREATE TRIGGER trg_recipes_updated_at
  BEFORE UPDATE ON public.recipes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 9. recipe_items (Ingredient lines belonging strictly to same business)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.recipe_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL,
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipe_id UUID NOT NULL,
  product_id UUID NOT NULL,
  ingredient_id UUID NOT NULL,
  legacy_id TEXT,
  quantity NUMERIC(14,4) NOT NULL CHECK (quantity > 0),
  unit TEXT NOT NULL CHECK (unit IN ('kg', 'g', 'l', 'ml', 'pcs', 'unit')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT fk_recipe_items_business
    FOREIGN KEY (owner_user_id, business_id)
    REFERENCES public.businesses(owner_user_id, id)
    ON DELETE CASCADE,
  CONSTRAINT fk_recipe_items_recipe_same_business
    FOREIGN KEY (business_id, recipe_id)
    REFERENCES public.recipes(business_id, id)
    ON DELETE CASCADE,
  CONSTRAINT fk_recipe_items_product_same_business
    FOREIGN KEY (business_id, product_id)
    REFERENCES public.products(business_id, id)
    ON DELETE CASCADE,
  CONSTRAINT fk_recipe_items_ingredient_same_business
    FOREIGN KEY (business_id, ingredient_id)
    REFERENCES public.ingredients(business_id, id)
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_recipe_items_product
  ON public.recipe_items(business_id, product_id);
CREATE INDEX IF NOT EXISTS idx_recipe_items_ingredient
  ON public.recipe_items(business_id, ingredient_id);

CREATE TRIGGER trg_recipe_items_updated_at
  BEFORE UPDATE ON public.recipe_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 10. sales (Immutable historical HPP & selling price snapshots — BR20)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL,
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product_id UUID NOT NULL,
  legacy_id TEXT,
  sale_date DATE NOT NULL,
  product_name_snapshot VARCHAR(100) NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  sell_price_rp_snapshot NUMERIC(14,2) NOT NULL CHECK (sell_price_rp_snapshot > 0),
  hpp_rp_snapshot NUMERIC(14,2) NOT NULL CHECK (hpp_rp_snapshot >= 0),
  calculation_version VARCHAR(20) NOT NULL DEFAULT '2.0.0',
  hpp_manual_override BOOLEAN NOT NULL DEFAULT false,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'transfer', 'qris')),
  note VARCHAR(300),
  idempotency_key VARCHAR(120),
  edited_at TIMESTAMPTZ,
  edit_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT fk_sales_business
    FOREIGN KEY (owner_user_id, business_id)
    REFERENCES public.businesses(owner_user_id, id)
    ON DELETE CASCADE,
  CONSTRAINT fk_sales_product_same_business
    FOREIGN KEY (business_id, product_id)
    REFERENCES public.products(business_id, id)
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_sales_business_date
  ON public.sales(business_id, sale_date DESC, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_idempotency
  ON public.sales(business_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_business_legacy
  ON public.sales(business_id, legacy_id)
  WHERE legacy_id IS NOT NULL;

CREATE TRIGGER trg_sales_updated_at
  BEFORE UPDATE ON public.sales
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 11. operating_expenses (Operating & explicit production cash payments — BR08/BR09)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.operating_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL,
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  legacy_id TEXT,
  expense_date DATE NOT NULL,
  expense_type TEXT NOT NULL CHECK (expense_type IN ('operating', 'productionCashPayment')),
  category VARCHAR(80) NOT NULL,
  amount_rp NUMERIC(14,2) NOT NULL CHECK (amount_rp >= 0),
  note VARCHAR(300),
  idempotency_key VARCHAR(120),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT operating_expenses_category_nonempty CHECK (length(trim(category)) BETWEEN 1 AND 80),
  CONSTRAINT fk_operating_expenses_business
    FOREIGN KEY (owner_user_id, business_id)
    REFERENCES public.businesses(owner_user_id, id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_operating_expenses_business_date
  ON public.operating_expenses(business_id, expense_date DESC, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_operating_expenses_idempotency
  ON public.operating_expenses(business_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_operating_expenses_business_legacy
  ON public.operating_expenses(business_id, legacy_id)
  WHERE legacy_id IS NOT NULL;

CREATE TRIGGER trg_operating_expenses_updated_at
  BEFORE UPDATE ON public.operating_expenses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 12. capital_transactions (Owner capital in / personal draw out — BR09)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.capital_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL,
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  legacy_id TEXT,
  transaction_date DATE NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('in', 'out')),
  amount_rp NUMERIC(14,2) NOT NULL CHECK (amount_rp > 0),
  reason TEXT NOT NULL CHECK (reason IN ('capital', 'draw', 'other')),
  note VARCHAR(300),
  idempotency_key VARCHAR(120),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT fk_capital_transactions_business
    FOREIGN KEY (owner_user_id, business_id)
    REFERENCES public.businesses(owner_user_id, id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_capital_transactions_business_date
  ON public.capital_transactions(business_id, transaction_date DESC, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_capital_transactions_idempotency
  ON public.capital_transactions(business_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_capital_transactions_business_legacy
  ON public.capital_transactions(business_id, legacy_id)
  WHERE legacy_id IS NOT NULL;

CREATE TRIGGER trg_capital_transactions_updated_at
  BEFORE UPDATE ON public.capital_transactions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 13. risk_alerts (Profit Risk Radar alerts per business)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.risk_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL,
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  ingredient_id UUID NOT NULL,
  legacy_id TEXT,
  dedup_key VARCHAR(160) NOT NULL,
  alert_type TEXT NOT NULL CHECK (alert_type IN ('market_reference', 'actual_cost_update')),
  severity TEXT NOT NULL CHECK (severity IN ('critical', 'warning', 'info')),
  commodity_id VARCHAR(64),
  ingredient_name VARCHAR(100) NOT NULL,
  mapping_type TEXT NOT NULL CHECK (mapping_type IN ('direct', 'proxy', 'manual')),
  source_snapshot JSONB NOT NULL,
  product_impacts JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'unread' CHECK (status IN ('unread', 'read', 'resolved')),
  resolution_action TEXT CHECK (
    resolution_action IN ('supplier_unchanged', 'supplier_updated', 'unknown_yet', 'manual_resolved')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT fk_risk_alerts_business
    FOREIGN KEY (owner_user_id, business_id)
    REFERENCES public.businesses(owner_user_id, id)
    ON DELETE CASCADE,
  CONSTRAINT fk_risk_alerts_ingredient_same_business
    FOREIGN KEY (business_id, ingredient_id)
    REFERENCES public.ingredients(business_id, id)
    ON DELETE CASCADE,
  CONSTRAINT risk_alerts_business_dedup_unique UNIQUE (business_id, dedup_key)
);

CREATE INDEX IF NOT EXISTS idx_risk_alerts_business_status
  ON public.risk_alerts(business_id, status, updated_at DESC);

CREATE TRIGGER trg_risk_alerts_updated_at
  BEFORE UPDATE ON public.risk_alerts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 14. saved_scenarios (Decision Simulator saved comparisons — BR19)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.saved_scenarios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL,
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product_id UUID NOT NULL,
  legacy_id TEXT,
  product_name_snapshot VARCHAR(100) NOT NULL,
  title VARCHAR(140) NOT NULL,
  objective TEXT NOT NULL CHECK (objective IN ('max_operating_profit', 'maintain_price', 'target_margin')),
  baseline_snapshot JSONB NOT NULL,
  candidates JSONB NOT NULL,
  results JSONB NOT NULL,
  calculation_version VARCHAR(20) NOT NULL DEFAULT '2.0.0',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT saved_scenarios_title_nonempty CHECK (length(trim(title)) BETWEEN 1 AND 140),
  CONSTRAINT fk_saved_scenarios_business
    FOREIGN KEY (owner_user_id, business_id)
    REFERENCES public.businesses(owner_user_id, id)
    ON DELETE CASCADE,
  CONSTRAINT fk_saved_scenarios_product_same_business
    FOREIGN KEY (business_id, product_id)
    REFERENCES public.products(business_id, id)
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_saved_scenarios_business_created
  ON public.saved_scenarios(business_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_saved_scenarios_business_legacy
  ON public.saved_scenarios(business_id, legacy_id)
  WHERE legacy_id IS NOT NULL;

CREATE TRIGGER trg_saved_scenarios_updated_at
  BEFORE UPDATE ON public.saved_scenarios
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 15. ai_conversations (Opt-in cloud chat sessions per authenticated business)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL,
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title VARCHAR(120) NOT NULL DEFAULT 'Percakapan Baru',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT fk_ai_conversations_business
    FOREIGN KEY (owner_user_id, business_id)
    REFERENCES public.businesses(owner_user_id, id)
    ON DELETE CASCADE,
  CONSTRAINT ai_conversations_business_id_unique UNIQUE (business_id, id)
);

CREATE INDEX IF NOT EXISTS idx_ai_conversations_business_updated
  ON public.ai_conversations(business_id, updated_at DESC);

CREATE TRIGGER trg_ai_conversations_updated_at
  BEFORE UPDATE ON public.ai_conversations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 16. ai_messages (Paginated chat messages strictly bound to conversation + business)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL,
  business_id UUID NOT NULL,
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  pair_id VARCHAR(80) NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  response_payload JSONB,
  data_fingerprint VARCHAR(256),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT ai_messages_content_bounded CHECK (length(content) <= 4000),
  CONSTRAINT fk_ai_messages_business
    FOREIGN KEY (owner_user_id, business_id)
    REFERENCES public.businesses(owner_user_id, id)
    ON DELETE CASCADE,
  CONSTRAINT fk_ai_messages_conversation_same_business
    FOREIGN KEY (business_id, conversation_id)
    REFERENCES public.ai_conversations(business_id, id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_ai_messages_conversation_created
  ON public.ai_messages(conversation_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_ai_messages_pair
  ON public.ai_messages(conversation_id, pair_id);

-- ----------------------------------------------------------------------------
-- 17. privacy_consents (Granular user consent ledger — AI external OFF by default)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.privacy_consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  consent_type TEXT NOT NULL CHECK (
    consent_type IN ('privacy_policy', 'ai_external_processing', 'ai_chat_history')
  ),
  policy_version VARCHAR(32) NOT NULL DEFAULT '3.0.0',
  granted BOOLEAN NOT NULL DEFAULT false,
  granted_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT privacy_consents_user_type_unique UNIQUE (user_id, consent_type)
);

CREATE INDEX IF NOT EXISTS idx_privacy_consents_user
  ON public.privacy_consents(user_id);

CREATE TRIGGER trg_privacy_consents_updated_at
  BEFORE UPDATE ON public.privacy_consents
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 18. migration_records (Idempotent LocalStorage -> Supabase import audit)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.migration_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  business_id UUID NOT NULL,
  idempotency_key VARCHAR(120) NOT NULL,
  source_fingerprint VARCHAR(128) NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('in_progress', 'completed', 'failed')),
  summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  id_map JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_message VARCHAR(400),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  completed_at TIMESTAMPTZ,
  CONSTRAINT fk_migration_records_business
    FOREIGN KEY (user_id, business_id)
    REFERENCES public.businesses(owner_user_id, id)
    ON DELETE CASCADE,
  CONSTRAINT migration_records_user_idempotency_unique UNIQUE (user_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_migration_records_user
  ON public.migration_records(user_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 19. ai_daily_usage (Server-enforced daily AI quota per user — Asia/Jakarta day_key)
--     Clients can READ their own row, NEVER INSERT/UPDATE/DELETE directly.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_daily_usage (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day_key DATE NOT NULL,
  used_count INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  daily_limit INTEGER NOT NULL DEFAULT 20 CHECK (daily_limit > 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (user_id, day_key)
);

-- ----------------------------------------------------------------------------
-- 20. ai_request_reservations (Concurrency-safe quota reservations — backend only)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_request_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day_key DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'reserved'
    CHECK (status IN ('reserved', 'committed', 'released', 'expired')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  settled_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_ai_reservations_active
  ON public.ai_request_reservations(user_id, day_key, status, expires_at);

-- ----------------------------------------------------------------------------
-- 21. ai_global_usage (Persistent global RPM/RPD & demo IP buckets — backend only)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_global_usage (
  bucket_scope TEXT NOT NULL CHECK (bucket_scope IN ('global_rpm', 'global_rpd', 'demo_ip_day')),
  bucket_key VARCHAR(128) NOT NULL,
  used_count INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  window_reset_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (bucket_scope, bucket_key)
);
