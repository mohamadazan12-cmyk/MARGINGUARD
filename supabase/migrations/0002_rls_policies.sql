-- ============================================================================
-- MarginGuard — Phase 3 Migration 0002: Strict Row Level Security (RLS)
-- ============================================================================
-- Principle: Deny by Default + Least Privilege
-- - Anonymous role (`anon`) has ZERO access to any private application table.
-- - Authenticated users (`authenticated`) can ONLY access rows owned by auth.uid().
-- - Zero permissive USING (true) policies on private tables.
-- - ai_daily_usage is read-only for own user; mutations are strictly server-side.
-- - ai_request_reservations and ai_global_usage deny ALL anon/authenticated access.
-- ============================================================================

-- 1. Revoke all direct privileges from anon role on public business & internal tables
REVOKE ALL ON TABLE
  public.profiles,
  public.businesses,
  public.business_settings,
  public.ingredients,
  public.ingredient_purchases,
  public.ingredient_price_history,
  public.products,
  public.recipes,
  public.recipe_items,
  public.sales,
  public.operating_expenses,
  public.capital_transactions,
  public.risk_alerts,
  public.saved_scenarios,
  public.ai_conversations,
  public.ai_messages,
  public.privacy_consents,
  public.migration_records,
  public.ai_daily_usage,
  public.ai_request_reservations,
  public.ai_global_usage
FROM anon;

-- Grant only required minimum privileges to authenticated role (still bounded by RLS!)
REVOKE ALL ON TABLE
  public.ai_daily_usage,
  public.ai_request_reservations,
  public.ai_global_usage
FROM authenticated;

GRANT SELECT ON TABLE public.ai_daily_usage TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.profiles,
  public.businesses,
  public.business_settings,
  public.ingredients,
  public.ingredient_purchases,
  public.ingredient_price_history,
  public.products,
  public.recipes,
  public.recipe_items,
  public.sales,
  public.operating_expenses,
  public.capital_transactions,
  public.risk_alerts,
  public.saved_scenarios,
  public.ai_conversations,
  public.ai_messages,
  public.privacy_consents,
  public.migration_records
TO authenticated;

-- Explicit server-side service_role privileges (never exposed to frontend)
GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.profiles,
  public.businesses,
  public.business_settings,
  public.ingredients,
  public.ingredient_purchases,
  public.ingredient_price_history,
  public.products,
  public.recipes,
  public.recipe_items,
  public.sales,
  public.operating_expenses,
  public.capital_transactions,
  public.risk_alerts,
  public.saved_scenarios,
  public.ai_conversations,
  public.ai_messages,
  public.privacy_consents,
  public.migration_records,
  public.ai_daily_usage,
  public.ai_request_reservations,
  public.ai_global_usage
TO service_role;

-- 2. Enable & Force RLS across EVERY single table
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles FORCE ROW LEVEL SECURITY;

ALTER TABLE public.businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.businesses FORCE ROW LEVEL SECURITY;

ALTER TABLE public.business_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_settings FORCE ROW LEVEL SECURITY;

ALTER TABLE public.ingredients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ingredients FORCE ROW LEVEL SECURITY;

ALTER TABLE public.ingredient_purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ingredient_purchases FORCE ROW LEVEL SECURITY;

ALTER TABLE public.ingredient_price_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ingredient_price_history FORCE ROW LEVEL SECURITY;

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products FORCE ROW LEVEL SECURITY;

ALTER TABLE public.recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipes FORCE ROW LEVEL SECURITY;

ALTER TABLE public.recipe_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipe_items FORCE ROW LEVEL SECURITY;

ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales FORCE ROW LEVEL SECURITY;

ALTER TABLE public.operating_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operating_expenses FORCE ROW LEVEL SECURITY;

ALTER TABLE public.capital_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.capital_transactions FORCE ROW LEVEL SECURITY;

ALTER TABLE public.risk_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.risk_alerts FORCE ROW LEVEL SECURITY;

ALTER TABLE public.saved_scenarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_scenarios FORCE ROW LEVEL SECURITY;

ALTER TABLE public.ai_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_conversations FORCE ROW LEVEL SECURITY;

ALTER TABLE public.ai_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_messages FORCE ROW LEVEL SECURITY;

ALTER TABLE public.privacy_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.privacy_consents FORCE ROW LEVEL SECURITY;

ALTER TABLE public.migration_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.migration_records FORCE ROW LEVEL SECURITY;

ALTER TABLE public.ai_daily_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_daily_usage FORCE ROW LEVEL SECURITY;

ALTER TABLE public.ai_request_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_request_reservations FORCE ROW LEVEL SECURITY;

ALTER TABLE public.ai_global_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_global_usage FORCE ROW LEVEL SECURITY;

-- 3. Policies: profiles (owner id = auth.uid())
CREATE POLICY profiles_select_own ON public.profiles
  FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()));

CREATE POLICY profiles_insert_own ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (id = (SELECT auth.uid()));

CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));

-- 4. Policies: businesses
CREATE POLICY businesses_select_own ON public.businesses
  FOR SELECT TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

CREATE POLICY businesses_insert_own ON public.businesses
  FOR INSERT TO authenticated
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

CREATE POLICY businesses_update_own ON public.businesses
  FOR UPDATE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()))
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

CREATE POLICY businesses_delete_own ON public.businesses
  FOR DELETE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

-- 5. Policies: business_settings
CREATE POLICY business_settings_select_own ON public.business_settings
  FOR SELECT TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

CREATE POLICY business_settings_insert_own ON public.business_settings
  FOR INSERT TO authenticated
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

CREATE POLICY business_settings_update_own ON public.business_settings
  FOR UPDATE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()))
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

CREATE POLICY business_settings_delete_own ON public.business_settings
  FOR DELETE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

-- 6. Policies: ingredients
CREATE POLICY ingredients_select_own ON public.ingredients
  FOR SELECT TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

CREATE POLICY ingredients_insert_own ON public.ingredients
  FOR INSERT TO authenticated
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

CREATE POLICY ingredients_update_own ON public.ingredients
  FOR UPDATE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()))
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

CREATE POLICY ingredients_delete_own ON public.ingredients
  FOR DELETE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

-- 7. Policies: ingredient_purchases
CREATE POLICY ingredient_purchases_select_own ON public.ingredient_purchases
  FOR SELECT TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

CREATE POLICY ingredient_purchases_insert_own ON public.ingredient_purchases
  FOR INSERT TO authenticated
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

CREATE POLICY ingredient_purchases_update_own ON public.ingredient_purchases
  FOR UPDATE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()))
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

CREATE POLICY ingredient_purchases_delete_own ON public.ingredient_purchases
  FOR DELETE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

-- 8. Policies: ingredient_price_history
CREATE POLICY ingredient_price_history_select_own ON public.ingredient_price_history
  FOR SELECT TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

CREATE POLICY ingredient_price_history_insert_own ON public.ingredient_price_history
  FOR INSERT TO authenticated
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

CREATE POLICY ingredient_price_history_update_own ON public.ingredient_price_history
  FOR UPDATE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()))
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

CREATE POLICY ingredient_price_history_delete_own ON public.ingredient_price_history
  FOR DELETE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

-- 9. Policies: products
CREATE POLICY products_select_own ON public.products
  FOR SELECT TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

CREATE POLICY products_insert_own ON public.products
  FOR INSERT TO authenticated
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

CREATE POLICY products_update_own ON public.products
  FOR UPDATE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()))
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

CREATE POLICY products_delete_own ON public.products
  FOR DELETE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

-- 10. Policies: recipes
CREATE POLICY recipes_select_own ON public.recipes
  FOR SELECT TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

CREATE POLICY recipes_insert_own ON public.recipes
  FOR INSERT TO authenticated
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

CREATE POLICY recipes_update_own ON public.recipes
  FOR UPDATE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()))
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

CREATE POLICY recipes_delete_own ON public.recipes
  FOR DELETE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

-- 11. Policies: recipe_items
CREATE POLICY recipe_items_select_own ON public.recipe_items
  FOR SELECT TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

CREATE POLICY recipe_items_insert_own ON public.recipe_items
  FOR INSERT TO authenticated
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

CREATE POLICY recipe_items_update_own ON public.recipe_items
  FOR UPDATE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()))
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

CREATE POLICY recipe_items_delete_own ON public.recipe_items
  FOR DELETE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

-- 12. Policies: sales
CREATE POLICY sales_select_own ON public.sales
  FOR SELECT TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

CREATE POLICY sales_insert_own ON public.sales
  FOR INSERT TO authenticated
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

CREATE POLICY sales_update_own ON public.sales
  FOR UPDATE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()))
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

CREATE POLICY sales_delete_own ON public.sales
  FOR DELETE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

-- 13. Policies: operating_expenses
CREATE POLICY operating_expenses_select_own ON public.operating_expenses
  FOR SELECT TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

CREATE POLICY operating_expenses_insert_own ON public.operating_expenses
  FOR INSERT TO authenticated
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

CREATE POLICY operating_expenses_update_own ON public.operating_expenses
  FOR UPDATE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()))
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

CREATE POLICY operating_expenses_delete_own ON public.operating_expenses
  FOR DELETE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

-- 14. Policies: capital_transactions
CREATE POLICY capital_transactions_select_own ON public.capital_transactions
  FOR SELECT TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

CREATE POLICY capital_transactions_insert_own ON public.capital_transactions
  FOR INSERT TO authenticated
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

CREATE POLICY capital_transactions_update_own ON public.capital_transactions
  FOR UPDATE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()))
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

CREATE POLICY capital_transactions_delete_own ON public.capital_transactions
  FOR DELETE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

-- 15. Policies: risk_alerts
CREATE POLICY risk_alerts_select_own ON public.risk_alerts
  FOR SELECT TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

CREATE POLICY risk_alerts_insert_own ON public.risk_alerts
  FOR INSERT TO authenticated
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

CREATE POLICY risk_alerts_update_own ON public.risk_alerts
  FOR UPDATE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()))
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

CREATE POLICY risk_alerts_delete_own ON public.risk_alerts
  FOR DELETE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

-- 16. Policies: saved_scenarios
CREATE POLICY saved_scenarios_select_own ON public.saved_scenarios
  FOR SELECT TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

CREATE POLICY saved_scenarios_insert_own ON public.saved_scenarios
  FOR INSERT TO authenticated
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

CREATE POLICY saved_scenarios_update_own ON public.saved_scenarios
  FOR UPDATE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()))
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

CREATE POLICY saved_scenarios_delete_own ON public.saved_scenarios
  FOR DELETE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

-- 17. Policies: ai_conversations & ai_messages
CREATE POLICY ai_conversations_select_own ON public.ai_conversations
  FOR SELECT TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

CREATE POLICY ai_conversations_insert_own ON public.ai_conversations
  FOR INSERT TO authenticated
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

CREATE POLICY ai_conversations_update_own ON public.ai_conversations
  FOR UPDATE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()))
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

CREATE POLICY ai_conversations_delete_own ON public.ai_conversations
  FOR DELETE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

CREATE POLICY ai_messages_select_own ON public.ai_messages
  FOR SELECT TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

CREATE POLICY ai_messages_insert_own ON public.ai_messages
  FOR INSERT TO authenticated
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

CREATE POLICY ai_messages_delete_own ON public.ai_messages
  FOR DELETE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

-- 18. Policies: privacy_consents & migration_records
CREATE POLICY privacy_consents_select_own ON public.privacy_consents
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY privacy_consents_insert_own ON public.privacy_consents
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY privacy_consents_update_own ON public.privacy_consents
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY migration_records_select_own ON public.migration_records
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY migration_records_insert_own ON public.migration_records
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY migration_records_update_own ON public.migration_records
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

-- 19. Policies: ai_daily_usage (READ-ONLY for own user; NO client writes!)
CREATE POLICY ai_daily_usage_select_own ON public.ai_daily_usage
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- 20 & 21. ai_request_reservations & ai_global_usage:
-- Intentionally ZERO policies for anon/authenticated (deny-by-default).
-- Managed exclusively by backend service_role via hardened RPC functions.
