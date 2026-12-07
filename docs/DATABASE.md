# MarginGuard — Database Specification & Data Dictionary (Phase 3)

**Engine:** Supabase PostgreSQL (15+)  
**Migrations Location:** [`supabase/migrations/`](file:///c:/Users/Hype%20AMD/MARGINGUARD/supabase/migrations/0001_initial_schema.sql)  
**Normalization:** 3NF with immutable transaction snapshots (BR20)  
**Monetary & Quantity Precision:** PostgreSQL `NUMERIC(14,2)`, `NUMERIC(14,4)`, `NUMERIC(16,4)`, `NUMERIC(5,2)`

---

## 1. Migration Sequence

| Order | File | Purpose |
|---|---|---|
| 1 | [`0001_initial_schema.sql`](file:///c:/Users/Hype%20AMD/MARGINGUARD/supabase/migrations/0001_initial_schema.sql) | 21 normalized tables, UUID PKs, composite ownership FKs, CHECK constraints, partial unique idempotency indexes, hot-path query indexes, `set_updated_at()` triggers. |
| 2 | [`0002_rls_policies.sql`](file:///c:/Users/Hype%20AMD/MARGINGUARD/supabase/migrations/0002_rls_policies.sql) | Revoke `anon` privileges, enable & `FORCE ROW LEVEL SECURITY` on all 21 tables, deny-by-default least-privilege policies via `(SELECT auth.uid())`. |
| 3 | [`0003_atomic_rpc_functions.sql`](file:///c:/Users/Hype%20AMD/MARGINGUARD/supabase/migrations/0003_atomic_rpc_functions.sql) | Atomic transactional RPCs (`SECURITY INVOKER` for user business ops, hardened `SECURITY DEFINER` restricted strictly to `service_role` for AI quota & global rate-limit counters). |

---

## 2. Domain Model → PostgreSQL Table Mapping (Data Dictionary)

| # | PostgreSQL Table | Frontend Domain Model | Key Columns & Constraints | Business Rules Enforced |
|---|---|---|---|---|
| 1 | `public.profiles` | `AuthUser` | `id UUID PK -> auth.users(id) CASCADE`, `full_name`, `email` | 1:1 user account metadata |
| 2 | `public.businesses` | `Business` | `id UUID PK`, `owner_user_id UUID UNIQUE`, `UNIQUE(owner_user_id, id)`, `name (1..80)`, `timezone = 'Asia/Jakarta'` | 1 active cloud business per account; composite ownership anchor |
| 3 | `public.business_settings` | `Business` thresholds | `business_id PK`, `target_margin_pct (0..99.99)`, `price_alert_threshold_pct (0.1..100)`, `manual_price_stale_days (1..365)` | Separated operational settings (3NF) |
| 4 | `public.ingredients` | `Ingredient` | `id UUID PK`, `UNIQUE(business_id, id)`, `base_unit IN ('kg','l','pcs')`, `mapping_type IN ('direct','proxy','manual')`, `archived_at` | BR02, BR21 (archive instead of destructive delete) |
| 5 | `public.ingredient_purchases` | `Purchase` | `quantity > 0`, `total_rp >= 0`, `total_rp > 0 OR is_explicit_free`, `payment_method IN ('cash','transfer','qris')`, composite FK `(business_id, ingredient_id) ON DELETE RESTRICT`, `idempotency_key` | Single source of truth for **Riwayat Pembelian** & **Keuangan** (BR01, BR09, BR11, BR25) |
| 6 | `public.ingredient_price_history` | `IngredientPriceEntry` | `kind IN ('quote','opening','purchase')`, `kind <> 'quote' OR purchase_id IS NULL`, `unit_price_per_base_rp NUMERIC(16,4)`, index `(business_id, ingredient_id, actual_date DESC, recorded_at DESC, id DESC)` | BR01, BR11 (quotes never record cash-out), BR12 (latest price tie-break) |
| 7 | `public.products` | `Product` | `selling_price_rp > 0`, `pricing_mode IN ('portion','batch')`, `batch_yield >= 1`, `recipe_version >= 1`, `UNIQUE(business_id, id)` | BR03, BR05, BR21 |
| 8 | `public.recipes` | Versioned recipe header | `product_id`, `version >= 1`, `is_active`, partial unique index 1 active recipe per product | BR03, BR20 |
| 9 | `public.recipe_items` | `RecipeItem` | Composite FKs to `(business_id, recipe_id)`, `(business_id, product_id)`, `(business_id, ingredient_id) ON DELETE RESTRICT`, `quantity > 0` | BR02, BR03, prevents cross-account ingredient linking |
| 10 | `public.sales` | `Sale` | `quantity > 0`, `sell_price_rp_snapshot > 0`, `hpp_rp_snapshot >= 0`, `payment_method IN ('cash','transfer','qris')`, `edit_history JSONB`, composite FK `(business_id, product_id) ON DELETE RESTRICT` | BR07, BR20 (immutable HPP snapshot), BR25 |
| 11 | `public.operating_expenses` | `Expense` | `expense_type IN ('operating','productionCashPayment')`, `amount_rp >= 0`, `idempotency_key` | BR08, BR09 |
| 12 | `public.capital_transactions` | `CashAdjustment` | `direction IN ('in','out')`, `amount_rp > 0`, `reason IN ('capital','draw','other')`, `idempotency_key` | BR09 (capital != revenue, draw != opex) |
| 13 | `public.risk_alerts` | `Alert` | `dedup_key` unique per business, `alert_type`, `severity`, `source_snapshot JSONB`, `product_impacts JSONB`, `status`, `resolution_action`, composite FK `(business_id, ingredient_id)` | BR14–BR16, BR22 |
| 14 | `public.saved_scenarios` | `Scenario` | `objective`, `baseline_snapshot JSONB`, `candidates JSONB`, `results JSONB`, composite FK `(business_id, product_id) ON DELETE RESTRICT` | BR18, BR19 (simulations never alter actual data) |
| 15 | `public.ai_conversations` | `AiChatSession` | `id UUID PK`, `UNIQUE(business_id, id)`, `title` | Opt-in cloud AI chat sessions |
| 16 | `public.ai_messages` | `AiChatEntry` | Composite FK `(business_id, conversation_id) CASCADE`, `pair_id`, `role`, `content (<=4000)`, `response_payload JSONB`, index `(conversation_id, created_at ASC)` | Paginated isolated AI chat history |
| 17 | `public.privacy_consents` | `ConsentRecord` | `UNIQUE(user_id, consent_type)`, `consent_type IN ('privacy_policy','ai_external_processing','ai_chat_history')`, `granted`, `granted_at`, `revoked_at` | Granular opt-in consent ledger (AI OFF by default) |
| 18 | `public.migration_records` | Legacy import audit | `UNIQUE(user_id, idempotency_key)`, `status`, `summary JSONB`, `id_map JSONB` | Idempotent LocalStorage -> Supabase migration |
| 19 | `public.ai_daily_usage` | `UserDailyQuotaDto` | `PK(user_id, day_key)`, `used_count >= 0`, `daily_limit > 0` | Read-only for own user; server-enforced 20/day WIB quota |
| 20 | `public.ai_request_reservations` | Atomic quota lock | `user_id`, `day_key`, `status IN ('reserved','committed','released','expired')`, `expires_at` | Backend-only race-condition prevention (`FOR UPDATE`) |
| 21 | `public.ai_global_usage` | Global / demo rate bucket | `PK(bucket_scope, bucket_key)`, `used_count`, `window_reset_at` | Backend-only persistent RPM/RPD & demo abuse cap |

---

## 3. Atomic Database Transactions (RPC Functions)

1. `public.ensure_user_profile_and_business(...)` (`SECURITY INVOKER`): Creates profile, single business, settings, and default privacy consents (`ai_external_processing = false`, `ai_chat_history = false`) idempotently.
2. `public.record_ingredient_purchase_atomic(...)` (`SECURITY INVOKER`): Validates ownership + unit compatibility (`is_unit_compatible`), deduplicates by `idempotency_key`, inserts `ingredient_purchases` + linked `ingredient_price_history` atomically.
3. `public.save_product_with_recipe_atomic(...)` (`SECURITY INVOKER`): Upserts `products` (incrementing `recipe_version`), rotates active `recipes`, verifies every ingredient belongs to caller's business & unit dimension, and replaces `recipe_items` atomically.
4. `public.record_sale_atomic(...)` (`SECURITY INVOKER`): Deduplicates by `idempotency_key`, verifies product ownership, persists immutable `sales` snapshot atomically.
5. `public.import_local_business_atomic(...)` (`SECURITY INVOKER`): Atomically imports validated legacy LocalStorage business data with `migration_records` idempotency guard and deterministic legacy-ID → UUID mapping.
6. `public.reserve_ai_user_quota(...)` & `public.finalize_ai_user_quota(...)` (`SECURITY DEFINER`, `service_role` only): Row-locked atomic daily quota reservation, expiration of stale locks, and commit/release.
7. `public.check_and_increment_global_ai_bucket(...)` (`SECURITY DEFINER`, `service_role` only): Persistent atomic RPM/RPD/demo counter.
