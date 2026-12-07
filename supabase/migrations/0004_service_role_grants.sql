-- ============================================================================
-- MarginGuard — Phase 3 Migration 0004: Explicit service_role Table Grants
-- ============================================================================
-- Ensures backend server-side verification checks (verifyBusinessOwnership,
-- getAiExternalConsent, getUserDailyUsage) using SUPABASE_SECRET_KEY /
-- service_role have explicit table privileges on newer Supabase projects where
-- default privileges on newly created tables are restricted.
--
-- Security invariants preserved:
-- - `anon` still has ZERO access on all 21 tables.
-- - `authenticated` remains strictly bounded by FORCE ROW LEVEL SECURITY.
-- - `service_role` is NEVER exposed to frontend; backend uses it exclusively
--   for server-verified ownership/consent checks, atomic quota RPCs, and
--   authorized account deletion.
-- ============================================================================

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

-- Clean up temporary connectivity smoke probe row if present
DELETE FROM public.ai_global_usage WHERE bucket_key = 'smoke-verify-probe';
