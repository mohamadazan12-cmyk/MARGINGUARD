-- ============================================================================
-- MarginGuard — Phase 3 Migration 0003: Atomic Transactions & Hardened RPCs
-- ============================================================================
-- Rules enforced:
-- - Business RPCs run as SECURITY INVOKER so PostgreSQL RLS ALWAYS applies.
-- - Quota/global-limit RPCs run as SECURITY DEFINER strictly restricted to
--   `service_role` (REVOKE ALL FROM PUBLIC, anon, authenticated).
-- - Every function pins `SET search_path = public, pg_temp` to block search_path hijacking.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Helper: validate unit compatibility against base_unit (BR02)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_unit_compatible(p_unit TEXT, p_base_unit TEXT)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE p_base_unit
    WHEN 'kg' THEN p_unit IN ('kg', 'g')
    WHEN 'l' THEN p_unit IN ('l', 'ml')
    WHEN 'pcs' THEN p_unit IN ('pcs', 'unit')
    ELSE false
  END;
$$;

-- ----------------------------------------------------------------------------
-- 1. Idempotent onboarding: create profile, single business, settings & default consents
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ensure_user_profile_and_business(
  p_full_name TEXT,
  p_email TEXT,
  p_business_name TEXT,
  p_business_type TEXT DEFAULT 'Kuliner Lainnya',
  p_location_text TEXT DEFAULT NULL,
  p_region_key TEXT DEFAULT NULL,
  p_region_level TEXT DEFAULT NULL,
  p_region_name TEXT DEFAULT NULL,
  p_region_parent_province TEXT DEFAULT NULL,
  p_target_margin_pct NUMERIC DEFAULT NULL,
  p_target_margin_is_example BOOLEAN DEFAULT false
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_business_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan.' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.profiles (id, full_name, email)
  VALUES (v_uid, COALESCE(trim(p_full_name), ''), trim(p_email))
  ON CONFLICT (id) DO UPDATE
    SET full_name = CASE WHEN length(trim(EXCLUDED.full_name)) > 0 THEN EXCLUDED.full_name ELSE public.profiles.full_name END,
        email = EXCLUDED.email;

  -- Idempotent business lookup/insert (1 active business per user in Phase 3)
  SELECT id INTO v_business_id
  FROM public.businesses
  WHERE owner_user_id = v_uid
  LIMIT 1;

  IF v_business_id IS NULL THEN
    INSERT INTO public.businesses (
      owner_user_id,
      name,
      business_type,
      location_text,
      reference_region_key,
      reference_region_level,
      reference_region_name,
      reference_region_parent_province
    )
    VALUES (
      v_uid,
      trim(p_business_name),
      COALESCE(NULLIF(trim(p_business_type), ''), 'Kuliner Lainnya'),
      NULLIF(trim(COALESCE(p_location_text, '')), ''),
      p_region_key,
      p_region_level,
      p_region_name,
      p_region_parent_province
    )
    ON CONFLICT (owner_user_id) DO UPDATE
      SET name = EXCLUDED.name
    RETURNING id INTO v_business_id;
  END IF;

  INSERT INTO public.business_settings (
    business_id,
    owner_user_id,
    target_margin_pct,
    target_margin_is_example
  )
  VALUES (
    v_business_id,
    v_uid,
    p_target_margin_pct,
    COALESCE(p_target_margin_is_example, false)
  )
  ON CONFLICT (business_id) DO NOTHING;

  -- Default privacy consents: AI external processing & chat history OFF by default
  INSERT INTO public.privacy_consents (user_id, consent_type, policy_version, granted)
  VALUES
    (v_uid, 'privacy_policy', '3.0.0', true),
    (v_uid, 'ai_external_processing', '3.0.0', false),
    (v_uid, 'ai_chat_history', '3.0.0', false)
  ON CONFLICT (user_id, consent_type) DO NOTHING;

  RETURN v_business_id;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Atomic ingredient purchase + linked price history entry (BR01, BR02, BR11, BR25)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_ingredient_purchase_atomic(
  p_business_id UUID,
  p_ingredient_id UUID,
  p_purchase_date DATE,
  p_quantity NUMERIC,
  p_unit TEXT,
  p_total_rp NUMERIC,
  p_is_explicit_free BOOLEAN,
  p_payment_method TEXT,
  p_supplier TEXT DEFAULT NULL,
  p_note TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_ing RECORD;
  v_existing_purchase_id UUID;
  v_existing_price_id UUID;
  v_purchase_id UUID;
  v_price_id UUID;
  v_base_qty NUMERIC;
  v_unit_price NUMERIC;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan.' USING ERRCODE = '42501';
  END IF;

  -- Idempotency check
  IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
    SELECT id INTO v_existing_purchase_id
    FROM public.ingredient_purchases
    WHERE business_id = p_business_id
      AND owner_user_id = v_uid
      AND idempotency_key = p_idempotency_key
    LIMIT 1;

    IF v_existing_purchase_id IS NOT NULL THEN
      SELECT id INTO v_existing_price_id
      FROM public.ingredient_price_history
      WHERE business_id = p_business_id AND purchase_id = v_existing_purchase_id
      LIMIT 1;
      RETURN jsonb_build_object(
        'purchase_id', v_existing_purchase_id,
        'price_entry_id', v_existing_price_id,
        'deduplicated', true
      );
    END IF;
  END IF;

  -- Ownership & unit compatibility check
  SELECT id, name, base_unit INTO v_ing
  FROM public.ingredients
  WHERE id = p_ingredient_id
    AND business_id = p_business_id
    AND owner_user_id = v_uid
    AND archived_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bahan baku tidak ditemukan atau bukan milik usaha Anda.' USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_unit_compatible(p_unit, v_ing.base_unit) THEN
    RAISE EXCEPTION 'Satuan % tidak cocok dengan satuan dasar bahan (%).', p_unit, v_ing.base_unit
      USING ERRCODE = '22023';
  END IF;

  v_base_qty := CASE
    WHEN p_unit IN ('g', 'ml') THEN p_quantity / 1000.0
    ELSE p_quantity
  END;

  IF v_base_qty <= 0 THEN
    RAISE EXCEPTION 'Kuantitas harus lebih besar dari 0.' USING ERRCODE = '22023';
  END IF;

  v_unit_price := round((p_total_rp / v_base_qty)::NUMERIC, 4);

  INSERT INTO public.ingredient_purchases (
    business_id,
    owner_user_id,
    ingredient_id,
    purchase_date,
    ingredient_name_snapshot,
    quantity,
    unit,
    total_rp,
    is_explicit_free,
    payment_method,
    supplier,
    note,
    idempotency_key
  )
  VALUES (
    p_business_id,
    v_uid,
    p_ingredient_id,
    p_purchase_date,
    v_ing.name,
    p_quantity,
    p_unit,
    p_total_rp,
    COALESCE(p_is_explicit_free, false),
    p_payment_method,
    NULLIF(trim(COALESCE(p_supplier, '')), ''),
    NULLIF(trim(COALESCE(p_note, '')), ''),
    NULLIF(trim(COALESCE(p_idempotency_key, '')), '')
  )
  RETURNING id INTO v_purchase_id;

  INSERT INTO public.ingredient_price_history (
    business_id,
    owner_user_id,
    ingredient_id,
    purchase_id,
    kind,
    quantity,
    purchase_unit,
    total_price_rp,
    is_explicit_free,
    unit_price_per_base_rp,
    actual_date,
    supplier,
    note
  )
  VALUES (
    p_business_id,
    v_uid,
    p_ingredient_id,
    v_purchase_id,
    'purchase',
    p_quantity,
    p_unit,
    p_total_rp,
    COALESCE(p_is_explicit_free, false),
    v_unit_price,
    p_purchase_date,
    NULLIF(trim(COALESCE(p_supplier, '')), ''),
    NULLIF(trim(COALESCE(p_note, '')), '')
  )
  RETURNING id INTO v_price_id;

  RETURN jsonb_build_object(
    'purchase_id', v_purchase_id,
    'price_entry_id', v_price_id,
    'unit_price_per_base_rp', v_unit_price,
    'deduplicated', false
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. Atomic save product + versioned recipe + recipe_items
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_product_with_recipe_atomic(
  p_business_id UUID,
  p_product_id UUID,
  p_name TEXT,
  p_selling_price_rp NUMERIC,
  p_pricing_mode TEXT,
  p_batch_yield INTEGER,
  p_extra_production_cost_rp NUMERIC,
  p_target_margin_pct NUMERIC,
  p_assumed_daily_volume INTEGER,
  p_items JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_product_id UUID;
  v_next_version INTEGER := 1;
  v_recipe_id UUID;
  v_item JSONB;
  v_ing_id UUID;
  v_ing_base TEXT;
  v_unit TEXT;
  v_qty NUMERIC;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan.' USING ERRCODE = '42501';
  END IF;

  IF p_selling_price_rp IS NULL OR p_selling_price_rp <= 0 THEN
    RAISE EXCEPTION 'Harga jual harus lebih besar dari Rp0.' USING ERRCODE = '22023';
  END IF;

  IF p_product_id IS NULL THEN
    INSERT INTO public.products (
      business_id, owner_user_id, name, selling_price_rp, pricing_mode,
      batch_yield, extra_production_cost_rp, target_margin_pct,
      assumed_daily_volume, recipe_version
    )
    VALUES (
      p_business_id, v_uid, trim(p_name), p_selling_price_rp, p_pricing_mode,
      COALESCE(p_batch_yield, 1), COALESCE(p_extra_production_cost_rp, 0),
      p_target_margin_pct, p_assumed_daily_volume, 1
    )
    RETURNING id, recipe_version INTO v_product_id, v_next_version;
  ELSE
    SELECT recipe_version + 1 INTO v_next_version
    FROM public.products
    WHERE id = p_product_id AND business_id = p_business_id AND owner_user_id = v_uid
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Produk tidak ditemukan atau bukan milik usaha Anda.' USING ERRCODE = '42501';
    END IF;

    UPDATE public.products
    SET name = trim(p_name),
        selling_price_rp = p_selling_price_rp,
        pricing_mode = p_pricing_mode,
        batch_yield = COALESCE(p_batch_yield, 1),
        extra_production_cost_rp = COALESCE(p_extra_production_cost_rp, 0),
        target_margin_pct = p_target_margin_pct,
        assumed_daily_volume = p_assumed_daily_volume,
        recipe_version = v_next_version
    WHERE id = p_product_id AND business_id = p_business_id AND owner_user_id = v_uid;

    v_product_id := p_product_id;

    UPDATE public.recipes
    SET is_active = false
    WHERE business_id = p_business_id AND product_id = v_product_id AND is_active = true;
  END IF;

  INSERT INTO public.recipes (business_id, owner_user_id, product_id, version, is_active)
  VALUES (p_business_id, v_uid, v_product_id, v_next_version, true)
  RETURNING id INTO v_recipe_id;

  -- Replace active recipe items atomically (only after verifying ownership + unit compatibility)
  DELETE FROM public.recipe_items
  WHERE business_id = p_business_id AND owner_user_id = v_uid AND product_id = v_product_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_items, '[]'::jsonb))
  LOOP
    v_ing_id := (v_item->>'ingredientId')::UUID;
    v_unit := v_item->>'unit';
    v_qty := (v_item->>'quantity')::NUMERIC;

    SELECT base_unit INTO v_ing_base
    FROM public.ingredients
    WHERE id = v_ing_id AND business_id = p_business_id AND owner_user_id = v_uid;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Bahan pada resep bukan milik usaha Anda.' USING ERRCODE = '42501';
    END IF;

    IF NOT public.is_unit_compatible(v_unit, v_ing_base) THEN
      RAISE EXCEPTION 'Satuan resep % tidak cocok dengan satuan dasar bahan (%).', v_unit, v_ing_base
        USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.recipe_items (
      business_id, owner_user_id, recipe_id, product_id, ingredient_id, quantity, unit
    )
    VALUES (
      p_business_id, v_uid, v_recipe_id, v_product_id, v_ing_id, v_qty, v_unit
    );
  END LOOP;

  RETURN jsonb_build_object(
    'product_id', v_product_id,
    'recipe_id', v_recipe_id,
    'recipe_version', v_next_version
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. Atomic record sale with immutable HPP snapshot (BR07, BR20, BR25)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_sale_atomic(
  p_business_id UUID,
  p_product_id UUID,
  p_sale_date DATE,
  p_quantity INTEGER,
  p_sell_price_rp_snapshot NUMERIC,
  p_hpp_rp_snapshot NUMERIC,
  p_hpp_manual_override BOOLEAN,
  p_payment_method TEXT,
  p_note TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_prod_name VARCHAR(100);
  v_sale_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan.' USING ERRCODE = '42501';
  END IF;

  IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
    SELECT id INTO v_sale_id
    FROM public.sales
    WHERE business_id = p_business_id
      AND owner_user_id = v_uid
      AND idempotency_key = p_idempotency_key
    LIMIT 1;
    IF v_sale_id IS NOT NULL THEN
      RETURN jsonb_build_object('sale_id', v_sale_id, 'deduplicated', true);
    END IF;
  END IF;

  SELECT name INTO v_prod_name
  FROM public.products
  WHERE id = p_product_id AND business_id = p_business_id AND owner_user_id = v_uid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Produk tidak ditemukan atau bukan milik usaha Anda.' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.sales (
    business_id, owner_user_id, product_id, sale_date, product_name_snapshot,
    quantity, sell_price_rp_snapshot, hpp_rp_snapshot, hpp_manual_override,
    payment_method, note, idempotency_key
  )
  VALUES (
    p_business_id, v_uid, p_product_id, p_sale_date, v_prod_name,
    p_quantity, p_sell_price_rp_snapshot, p_hpp_rp_snapshot, COALESCE(p_hpp_manual_override, false),
    p_payment_method, NULLIF(trim(COALESCE(p_note, '')), ''),
    NULLIF(trim(COALESCE(p_idempotency_key, '')), '')
  )
  RETURNING id INTO v_sale_id;

  RETURN jsonb_build_object('sale_id', v_sale_id, 'deduplicated', false);
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. Atomic idempotent LocalStorage -> Supabase migration RPC
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.import_local_business_atomic(
  p_business_id UUID,
  p_idempotency_key TEXT,
  p_source_fingerprint TEXT,
  p_payload JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_existing RECORD;
  v_id_map JSONB := '{}'::jsonb;
  v_item JSONB;
  v_new_id UUID;
  v_legacy_id TEXT;
  v_recipe_id UUID;
  v_counts JSONB;
  v_ing_count INT := 0;
  v_purchase_count INT := 0;
  v_price_count INT := 0;
  v_prod_count INT := 0;
  v_recipe_item_count INT := 0;
  v_sale_count INT := 0;
  v_exp_count INT := 0;
  v_cap_count INT := 0;
  v_scenario_count INT := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan.' USING ERRCODE = '42501';
  END IF;

  -- Verify target business belongs to caller
  PERFORM 1 FROM public.businesses WHERE id = p_business_id AND owner_user_id = v_uid;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Usaha tujuan bukan milik akun Anda.' USING ERRCODE = '42501';
  END IF;

  -- Idempotency check
  SELECT status, summary, id_map INTO v_existing
  FROM public.migration_records
  WHERE user_id = v_uid AND idempotency_key = p_idempotency_key;

  IF FOUND AND v_existing.status = 'completed' THEN
    RETURN jsonb_build_object(
      'already_imported', true,
      'summary', v_existing.summary,
      'id_map', v_existing.id_map
    );
  END IF;

  INSERT INTO public.migration_records (
    user_id, business_id, idempotency_key, source_fingerprint, status
  )
  VALUES (v_uid, p_business_id, p_idempotency_key, p_source_fingerprint, 'in_progress')
  ON CONFLICT (user_id, idempotency_key) DO UPDATE
    SET status = 'in_progress', error_message = NULL;

  -- 1) Ingredients
  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_payload->'ingredients', '[]'::jsonb))
  LOOP
    v_legacy_id := v_item->>'id';
    INSERT INTO public.ingredients (
      business_id, owner_user_id, legacy_id, name, base_unit, mapping_type,
      commodity_id, commodity_label, commodity_unit, confirmed_at, archived_at
    )
    VALUES (
      p_business_id, v_uid, v_legacy_id,
      v_item->>'name', v_item->>'baseUnit', COALESCE(v_item->>'mappingType', 'manual'),
      v_item->>'commodityId', v_item->>'commodityLabel', v_item->>'commodityUnit',
      NULLIF(v_item->>'confirmedAt', '')::TIMESTAMPTZ,
      NULLIF(v_item->>'archivedAt', '')::TIMESTAMPTZ
    )
    ON CONFLICT (business_id, legacy_id) WHERE legacy_id IS NOT NULL
    DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO v_new_id;

    v_id_map := jsonb_set(v_id_map, ARRAY['ing:' || v_legacy_id], to_jsonb(v_new_id::TEXT));
    v_ing_count := v_ing_count + 1;
  END LOOP;

  -- 2) Purchases
  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_payload->'purchases', '[]'::jsonb))
  LOOP
    v_legacy_id := v_item->>'id';
    INSERT INTO public.ingredient_purchases (
      business_id, owner_user_id, ingredient_id, legacy_id, purchase_date,
      ingredient_name_snapshot, quantity, unit, total_rp, is_explicit_free,
      payment_method, supplier, note, idempotency_key
    )
    VALUES (
      p_business_id, v_uid,
      (v_id_map->>('ing:' || (v_item->>'ingredientId')))::UUID,
      v_legacy_id,
      (v_item->>'date')::DATE,
      v_item->>'ingredientNameSnapshot',
      (v_item->>'quantity')::NUMERIC,
      v_item->>'unit',
      (v_item->>'totalRp')::NUMERIC,
      COALESCE((v_item->>'isExplicitFree')::BOOLEAN, false),
      v_item->>'paymentMethod',
      NULLIF(v_item->>'supplier', ''),
      NULLIF(v_item->>'note', ''),
      NULLIF(v_item->>'idempotencyKey', '')
    )
    ON CONFLICT (business_id, legacy_id) WHERE legacy_id IS NOT NULL
    DO UPDATE SET note = EXCLUDED.note
    RETURNING id INTO v_new_id;

    v_id_map := jsonb_set(v_id_map, ARRAY['pur:' || v_legacy_id], to_jsonb(v_new_id::TEXT));
    v_purchase_count := v_purchase_count + 1;
  END LOOP;

  -- 3) Price history entries
  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_payload->'priceEntries', '[]'::jsonb))
  LOOP
    v_legacy_id := v_item->>'id';
    INSERT INTO public.ingredient_price_history (
      business_id, owner_user_id, ingredient_id, purchase_id, legacy_id, kind,
      quantity, purchase_unit, total_price_rp, is_explicit_free, unit_price_per_base_rp,
      actual_date, supplier, note, recorded_at, deleted_at
    )
    VALUES (
      p_business_id, v_uid,
      (v_id_map->>('ing:' || (v_item->>'ingredientId')))::UUID,
      CASE
        WHEN NULLIF(v_item->>'purchaseId', '') IS NOT NULL
        THEN (v_id_map->>('pur:' || (v_item->>'purchaseId')))::UUID
        ELSE NULL
      END,
      v_legacy_id,
      v_item->>'kind',
      (v_item->>'quantity')::NUMERIC,
      v_item->>'purchaseUnit',
      (v_item->>'totalPriceRp')::NUMERIC,
      COALESCE((v_item->>'isExplicitFree')::BOOLEAN, false),
      (v_item->>'unitPricePerBaseRp')::NUMERIC,
      (v_item->>'actualDate')::DATE,
      NULLIF(v_item->>'supplier', ''),
      NULLIF(v_item->>'note', ''),
      COALESCE(NULLIF(v_item->>'recordedAt', '')::TIMESTAMPTZ, timezone('utc', now())),
      NULLIF(v_item->>'deletedAt', '')::TIMESTAMPTZ
    )
    ON CONFLICT (business_id, legacy_id) WHERE legacy_id IS NOT NULL
    DO NOTHING;
    v_price_count := v_price_count + 1;
  END LOOP;

  -- 4) Products & active recipes
  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_payload->'products', '[]'::jsonb))
  LOOP
    v_legacy_id := v_item->>'id';
    INSERT INTO public.products (
      business_id, owner_user_id, legacy_id, name, selling_price_rp, pricing_mode,
      batch_yield, extra_production_cost_rp, target_margin_pct, assumed_daily_volume,
      recipe_version, archived_at
    )
    VALUES (
      p_business_id, v_uid, v_legacy_id,
      v_item->>'name',
      GREATEST(1, (v_item->>'sellingPriceRp')::NUMERIC),
      COALESCE(v_item->>'pricingMode', 'portion'),
      COALESCE((v_item->>'batchYield')::INTEGER, 1),
      COALESCE((v_item->>'extraProductionCostRp')::NUMERIC, 0),
      NULLIF(v_item->>'targetMarginPct', '')::NUMERIC,
      NULLIF(v_item->>'assumedDailyVolume', '')::INTEGER,
      COALESCE((v_item->>'recipeVersion')::INTEGER, 1),
      NULLIF(v_item->>'archivedAt', '')::TIMESTAMPTZ
    )
    ON CONFLICT (business_id, legacy_id) WHERE legacy_id IS NOT NULL
    DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO v_new_id;

    INSERT INTO public.recipes (business_id, owner_user_id, product_id, version, is_active)
    VALUES (
      p_business_id, v_uid, v_new_id,
      COALESCE((v_item->>'recipeVersion')::INTEGER, 1), true
    )
    ON CONFLICT (business_id, product_id, version) DO UPDATE SET is_active = true
    RETURNING id INTO v_recipe_id;

    v_id_map := jsonb_set(v_id_map, ARRAY['prod:' || v_legacy_id], to_jsonb(v_new_id::TEXT));
    v_id_map := jsonb_set(v_id_map, ARRAY['rec:' || v_legacy_id], to_jsonb(v_recipe_id::TEXT));
    v_prod_count := v_prod_count + 1;
  END LOOP;

  -- 5) Recipe items
  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_payload->'recipeItems', '[]'::jsonb))
  LOOP
    INSERT INTO public.recipe_items (
      business_id, owner_user_id, recipe_id, product_id, ingredient_id, legacy_id, quantity, unit
    )
    VALUES (
      p_business_id, v_uid,
      (v_id_map->>('rec:' || (v_item->>'productId')))::UUID,
      (v_id_map->>('prod:' || (v_item->>'productId')))::UUID,
      (v_id_map->>('ing:' || (v_item->>'ingredientId')))::UUID,
      v_item->>'id',
      (v_item->>'quantity')::NUMERIC,
      v_item->>'unit'
    );
    v_recipe_item_count := v_recipe_item_count + 1;
  END LOOP;

  -- 6) Sales (preserving exact historical HPP & selling price snapshots — BR20)
  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_payload->'sales', '[]'::jsonb))
  LOOP
    v_legacy_id := v_item->>'id';
    INSERT INTO public.sales (
      business_id, owner_user_id, product_id, legacy_id, sale_date,
      product_name_snapshot, quantity, sell_price_rp_snapshot, hpp_rp_snapshot,
      calculation_version, hpp_manual_override, payment_method, note,
      idempotency_key, edited_at, edit_history
    )
    VALUES (
      p_business_id, v_uid,
      (v_id_map->>('prod:' || (v_item->>'productId')))::UUID,
      v_legacy_id,
      (v_item->>'date')::DATE,
      v_item->>'productNameSnapshot',
      (v_item->>'quantity')::INTEGER,
      GREATEST(1, (v_item->>'sellPriceRpSnapshot')::NUMERIC),
      (v_item->>'hppRpSnapshot')::NUMERIC,
      COALESCE(v_item->>'calculationVersion', '2.0.0'),
      COALESCE((v_item->>'hppManualOverride')::BOOLEAN, false),
      v_item->>'paymentMethod',
      NULLIF(v_item->>'note', ''),
      NULLIF(v_item->>'idempotencyKey', ''),
      NULLIF(v_item->>'editedAt', '')::TIMESTAMPTZ,
      COALESCE(v_item->'editHistory', '[]'::jsonb)
    )
    ON CONFLICT (business_id, legacy_id) WHERE legacy_id IS NOT NULL
    DO NOTHING;
    v_sale_count := v_sale_count + 1;
  END LOOP;

  -- 7) Operating expenses
  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_payload->'expenses', '[]'::jsonb))
  LOOP
    INSERT INTO public.operating_expenses (
      business_id, owner_user_id, legacy_id, expense_date, expense_type, category, amount_rp, note, idempotency_key
    )
    VALUES (
      p_business_id, v_uid, v_item->>'id', (v_item->>'date')::DATE,
      v_item->>'type', v_item->>'category', (v_item->>'amountRp')::NUMERIC,
      NULLIF(v_item->>'note', ''), NULLIF(v_item->>'idempotencyKey', '')
    )
    ON CONFLICT (business_id, legacy_id) WHERE legacy_id IS NOT NULL
    DO NOTHING;
    v_exp_count := v_exp_count + 1;
  END LOOP;

  -- 8) Capital & owner draw transactions
  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_payload->'cashAdjustments', '[]'::jsonb))
  LOOP
    INSERT INTO public.capital_transactions (
      business_id, owner_user_id, legacy_id, transaction_date, direction, amount_rp, reason, note, idempotency_key
    )
    VALUES (
      p_business_id, v_uid, v_item->>'id', (v_item->>'date')::DATE,
      v_item->>'direction', (v_item->>'amountRp')::NUMERIC, v_item->>'reason',
      NULLIF(v_item->>'note', ''), NULLIF(v_item->>'idempotencyKey', '')
    )
    ON CONFLICT (business_id, legacy_id) WHERE legacy_id IS NOT NULL
    DO NOTHING;
    v_cap_count := v_cap_count + 1;
  END LOOP;

  -- 9) Saved scenarios
  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_payload->'scenarios', '[]'::jsonb))
  LOOP
    INSERT INTO public.saved_scenarios (
      business_id, owner_user_id, product_id, legacy_id, product_name_snapshot,
      title, objective, baseline_snapshot, candidates, results, calculation_version
    )
    VALUES (
      p_business_id, v_uid,
      (v_id_map->>('prod:' || (v_item->>'productId')))::UUID,
      v_item->>'id',
      v_item->>'productNameSnapshot',
      v_item->>'title',
      v_item->>'objective',
      v_item->'baselineSnapshot',
      v_item->'candidates',
      v_item->'results',
      COALESCE(v_item->>'calculationVersion', '2.0.0')
    )
    ON CONFLICT (business_id, legacy_id) WHERE legacy_id IS NOT NULL
    DO NOTHING;
    v_scenario_count := v_scenario_count + 1;
  END LOOP;

  v_counts := jsonb_build_object(
    'ingredients', v_ing_count,
    'purchases', v_purchase_count,
    'priceEntries', v_price_count,
    'products', v_prod_count,
    'recipeItems', v_recipe_item_count,
    'sales', v_sale_count,
    'expenses', v_exp_count,
    'cashAdjustments', v_cap_count,
    'scenarios', v_scenario_count
  );

  UPDATE public.migration_records
  SET status = 'completed',
      summary = v_counts,
      id_map = v_id_map,
      completed_at = timezone('utc', now())
  WHERE user_id = v_uid AND idempotency_key = p_idempotency_key;

  RETURN jsonb_build_object(
    'already_imported', false,
    'summary', v_counts,
    'id_map', v_id_map
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. Atomic AI User Daily Quota Reservation (BACKEND SERVICE ROLE ONLY)
--    Prevents race conditions when 2+ concurrent requests arrive near limit 20.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reserve_ai_user_quota(
  p_user_id UUID,
  p_day_key DATE,
  p_daily_limit INTEGER DEFAULT 20,
  p_ttl_seconds INTEGER DEFAULT 90
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_used INTEGER;
  v_pending INTEGER;
  v_res_id UUID;
BEGIN
  -- Ensure row exists and lock it exclusively for atomic reservation
  INSERT INTO public.ai_daily_usage (user_id, day_key, used_count, daily_limit)
  VALUES (p_user_id, p_day_key, 0, p_daily_limit)
  ON CONFLICT (user_id, day_key) DO UPDATE
    SET daily_limit = EXCLUDED.daily_limit;

  SELECT used_count INTO v_used
  FROM public.ai_daily_usage
  WHERE user_id = p_user_id AND day_key = p_day_key
  FOR UPDATE;

  -- Expire timed-out in-flight reservations cleanly
  UPDATE public.ai_request_reservations
  SET status = 'expired', settled_at = timezone('utc', now())
  WHERE user_id = p_user_id
    AND day_key = p_day_key
    AND status = 'reserved'
    AND expires_at < timezone('utc', now());

  SELECT count(*)::INTEGER INTO v_pending
  FROM public.ai_request_reservations
  WHERE user_id = p_user_id
    AND day_key = p_day_key
    AND status = 'reserved';

  IF (v_used + v_pending) >= p_daily_limit THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reservation_id', NULL,
      'used', v_used,
      'limit', p_daily_limit,
      'remaining', GREATEST(0, p_daily_limit - v_used)
    );
  END IF;

  INSERT INTO public.ai_request_reservations (user_id, day_key, status, expires_at)
  VALUES (
    p_user_id,
    p_day_key,
    'reserved',
    timezone('utc', now()) + make_interval(secs => GREATEST(15, p_ttl_seconds))
  )
  RETURNING id INTO v_res_id;

  RETURN jsonb_build_object(
    'allowed', true,
    'reservation_id', v_res_id,
    'used', v_used,
    'limit', p_daily_limit,
    'remaining', GREATEST(0, p_daily_limit - v_used)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.finalize_ai_user_quota(
  p_reservation_id UUID,
  p_commit BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_res RECORD;
  v_usage RECORD;
BEGIN
  SELECT * INTO v_res
  FROM public.ai_request_reservations
  WHERE id = p_reservation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'RESERVATION_NOT_FOUND');
  END IF;

  IF v_res.status = 'reserved' THEN
    UPDATE public.ai_request_reservations
    SET status = CASE WHEN p_commit THEN 'committed' ELSE 'released' END,
        settled_at = timezone('utc', now())
    WHERE id = p_reservation_id;

    IF p_commit THEN
      UPDATE public.ai_daily_usage
      SET used_count = LEAST(daily_limit, used_count + 1),
          updated_at = timezone('utc', now())
      WHERE user_id = v_res.user_id AND day_key = v_res.day_key;
    END IF;
  END IF;

  SELECT used_count, daily_limit INTO v_usage
  FROM public.ai_daily_usage
  WHERE user_id = v_res.user_id AND day_key = v_res.day_key;

  RETURN jsonb_build_object(
    'ok', true,
    'used', COALESCE(v_usage.used_count, 0),
    'limit', COALESCE(v_usage.daily_limit, 20),
    'remaining', GREATEST(0, COALESCE(v_usage.daily_limit, 20) - COALESCE(v_usage.used_count, 0))
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 7. Atomic Persistent Global AI / Demo Rate-Limit Bucket (SERVICE ROLE ONLY)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.check_and_increment_global_ai_bucket(
  p_bucket_scope TEXT,
  p_bucket_key TEXT,
  p_limit INTEGER,
  p_window_seconds INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := timezone('utc', now());
  v_row RECORD;
BEGIN
  INSERT INTO public.ai_global_usage (bucket_scope, bucket_key, used_count, window_reset_at)
  VALUES (
    p_bucket_scope,
    p_bucket_key,
    0,
    v_now + make_interval(secs => GREATEST(10, p_window_seconds))
  )
  ON CONFLICT (bucket_scope, bucket_key) DO NOTHING;

  SELECT * INTO v_row
  FROM public.ai_global_usage
  WHERE bucket_scope = p_bucket_scope AND bucket_key = p_bucket_key
  FOR UPDATE;

  IF v_row.window_reset_at <= v_now THEN
    UPDATE public.ai_global_usage
    SET used_count = 1,
        window_reset_at = v_now + make_interval(secs => GREATEST(10, p_window_seconds)),
        updated_at = v_now
    WHERE bucket_scope = p_bucket_scope AND bucket_key = p_bucket_key;

    RETURN jsonb_build_object('allowed', true, 'used', 1, 'limit', p_limit);
  END IF;

  IF v_row.used_count >= p_limit THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'used', v_row.used_count,
      'limit', p_limit,
      'retry_after_sec', GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_row.window_reset_at - v_now)))::INTEGER)
    );
  END IF;

  UPDATE public.ai_global_usage
  SET used_count = used_count + 1,
      updated_at = v_now
  WHERE bucket_scope = p_bucket_scope AND bucket_key = p_bucket_key;

  RETURN jsonb_build_object('allowed', true, 'used', v_row.used_count + 1, 'limit', p_limit);
END;
$$;

-- ----------------------------------------------------------------------------
-- Explicit EXECUTE privilege hardening
-- ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.ensure_user_profile_and_business(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ensure_user_profile_and_business(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.record_ingredient_purchase_atomic(UUID, UUID, DATE, NUMERIC, TEXT, NUMERIC, BOOLEAN, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_ingredient_purchase_atomic(UUID, UUID, DATE, NUMERIC, TEXT, NUMERIC, BOOLEAN, TEXT, TEXT, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.save_product_with_recipe_atomic(UUID, UUID, TEXT, NUMERIC, TEXT, INTEGER, NUMERIC, NUMERIC, INTEGER, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_product_with_recipe_atomic(UUID, UUID, TEXT, NUMERIC, TEXT, INTEGER, NUMERIC, NUMERIC, INTEGER, JSONB) TO authenticated;

REVOKE ALL ON FUNCTION public.record_sale_atomic(UUID, UUID, DATE, INTEGER, NUMERIC, NUMERIC, BOOLEAN, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_sale_atomic(UUID, UUID, DATE, INTEGER, NUMERIC, NUMERIC, BOOLEAN, TEXT, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.import_local_business_atomic(UUID, TEXT, TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_local_business_atomic(UUID, TEXT, TEXT, JSONB) TO authenticated;

-- Quota & global bucket RPCs strictly restricted to backend service_role
REVOKE ALL ON FUNCTION public.reserve_ai_user_quota(UUID, DATE, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_ai_user_quota(UUID, DATE, INTEGER, INTEGER) TO service_role;

REVOKE ALL ON FUNCTION public.finalize_ai_user_quota(UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_ai_user_quota(UUID, BOOLEAN) TO service_role;

REVOKE ALL ON FUNCTION public.check_and_increment_global_ai_bucket(TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_and_increment_global_ai_bucket(TEXT, TEXT, INTEGER, INTEGER) TO service_role;
