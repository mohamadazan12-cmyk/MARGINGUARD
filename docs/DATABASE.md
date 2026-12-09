# MarginGuard â€” Database Specification & Data Dictionary (Phase 3 â†’ 3.1)

**Engine:** Supabase PostgreSQL (15+)  
**Migrations Location:** [`supabase/migrations/`](../supabase/migrations/0001_initial_schema.sql)  
**Total Tables:** **26** normalized tables (21 core Phase 3 tables + 5 Phase 3.1 notification & demo-quota tables)  
**Normalization:** 3NF with immutable transaction snapshots (BR20)  
**Monetary & Quantity Precision:** PostgreSQL `NUMERIC(14,2)`, `NUMERIC(14,4)`, `NUMERIC(16,4)`, `NUMERIC(5,2)`

---

## 1. Migration Sequence

| Order | File | Status Live Supabase | Purpose |
|---|---|---|---|
| 1 | [`0001_initial_schema.sql`](../supabase/migrations/0001_initial_schema.sql) | Applied | 21 core normalized tables, UUID PKs, composite ownership FKs, CHECK constraints, partial unique idempotency indexes, hot-path query indexes, `set_updated_at()` triggers. |
| 2 | [`0002_rls_policies.sql`](../supabase/migrations/0002_rls_policies.sql) | Applied | Revoke `anon` privileges, enable & `FORCE ROW LEVEL SECURITY` on all 21 core tables, deny-by-default least-privilege policies via `(SELECT auth.uid())`. |
| 3 | [`0003_atomic_rpc_functions.sql`](../supabase/migrations/0003_atomic_rpc_functions.sql) | Applied | Atomic transactional RPCs (`SECURITY INVOKER` for user business ops, hardened `SECURITY DEFINER` restricted strictly to `service_role` for AI quota & global rate-limit counters). |
| 4 | [`0004_service_role_grants.sql`](../supabase/migrations/0004_service_role_grants.sql) | Applied | Explicit `service_role` table/schema grants required for backend privileged operations (account delete, consent & ownership checks, atomic quota RPCs). |
| 5 | [`0005_notifications_push_and_demo_quota.sql`](../supabase/migrations/0005_notifications_push_and_demo_quota.sql) | **Pending Manual Run** | Adds 5 Phase 3.1 tables (`notification_preferences`, `push_subscriptions`, `notifications`, `notification_delivery_logs`, `ai_demo_session_usage`), extends `ai_global_usage` bucket scopes non-destructively, adds 2 partial cron query indexes, enforces `FORCE RLS` + `REVOKE ALL FROM anon`, and adds atomic `reserve_ai_demo_quota` + `finalize_ai_demo_quota` RPCs. |

> **Keselamatan Migrasi:** Migrasi `0005` bersifat **100% additive & idempoten** (`CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `DROP POLICY IF EXISTS`, `CREATE OR REPLACE FUNCTION`). Tidak ada `DROP TABLE`, `TRUNCATE`, atau perubahan destruktif terhadap data usaha pengguna yang sudah ada.

---

## 2. Core Phase 3 Tables (1â€“21)

| # | PostgreSQL Table | Frontend Domain Model | Key Columns & Constraints | Business Rules Enforced |
|---|---|---|---|---|
| 1 | `public.profiles` | `AuthUser` | `id UUID PK -> auth.users(id) CASCADE`, `full_name`, `email` | 1:1 user account metadata |
| 2 | `public.businesses` | `Business` | `id UUID PK`, `owner_user_id UUID UNIQUE`, `UNIQUE(owner_user_id, id)`, `name (1..80)`, `timezone = 'Asia/Jakarta'` | 1 active cloud business per account; composite ownership anchor |
| 3 | `public.business_settings` | `Business` thresholds | `business_id PK`, `target_margin_pct (0..99.99)`, `price_alert_threshold_pct (0.1..100)`, `manual_price_stale_days (1..365)` | Separated operational settings (3NF) |
| 4 | `public.ingredients` | `Ingredient` | `id UUID PK`, `UNIQUE(business_id, id)`, `base_unit IN ('kg','l','pcs')`, `mapping_type IN ('direct','proxy','manual')`, `archived_at` | BR02, BR21 |
| 5 | `public.ingredient_purchases` | `Purchase` | `quantity > 0`, `total_rp >= 0`, `total_rp > 0 OR is_explicit_free`, `payment_method IN ('cash','transfer','qris')`, composite FK `(business_id, ingredient_id) ON DELETE RESTRICT`, `idempotency_key` | Single source of truth for **Riwayat Pembelian** & **Keuangan** (BR01, BR09, BR11, BR25) |
| 6 | `public.ingredient_price_history` | `IngredientPriceEntry` | `kind IN ('quote','opening','purchase')`, `kind <> 'quote' OR purchase_id IS NULL`, `unit_price_per_base_rp NUMERIC(16,4)`, index `(business_id, ingredient_id, actual_date DESC, recorded_at DESC, id DESC)` | BR01, BR11, BR12 |
| 7 | `public.products` | `Product` | `selling_price_rp > 0`, `pricing_mode IN ('portion','batch')`, `batch_yield >= 1`, `recipe_version >= 1`, `UNIQUE(business_id, id)` | BR03, BR05, BR21 |
| 8 | `public.recipes` | Versioned recipe header | `product_id`, `version >= 1`, `is_active`, partial unique index 1 active recipe per product | BR03, BR20 |
| 9 | `public.recipe_items` | `RecipeItem` | Composite FKs to `(business_id, recipe_id)`, `(business_id, product_id)`, `(business_id, ingredient_id) ON DELETE RESTRICT`, `quantity > 0` | BR02, BR03, prevents cross-account ingredient linking |
| 10 | `public.sales` | `Sale` | `quantity > 0`, `sell_price_rp_snapshot > 0`, `hpp_rp_snapshot >= 0`, `payment_method IN ('cash','transfer','qris')`, `edit_history JSONB`, composite FK `(business_id, product_id) ON DELETE RESTRICT` | BR07, BR20, BR25 |
| 11 | `public.operating_expenses` | `Expense` | `expense_type IN ('operating','productionCashPayment')`, `amount_rp >= 0`, `idempotency_key` | BR08, BR09 |
| 12 | `public.capital_transactions` | `CashAdjustment` | `direction IN ('in','out')`, `amount_rp > 0`, `reason IN ('capital','draw','other')`, `idempotency_key` | BR09 |
| 13 | `public.risk_alerts` | `Alert` | `dedup_key` unique per business, `alert_type`, `severity`, `source_snapshot JSONB`, `product_impacts JSONB`, `status`, `resolution_action`, composite FK `(business_id, ingredient_id)` | BR14â€“BR16, BR22 |
| 14 | `public.saved_scenarios` | `Scenario` | `objective`, `baseline_snapshot JSONB`, `candidates JSONB`, `results JSONB`, composite FK `(business_id, product_id) ON DELETE RESTRICT` | BR18, BR19 |
| 15 | `public.ai_conversations` | `AiChatSession` | `id UUID PK`, `UNIQUE(business_id, id)`, `title` | Opt-in cloud AI chat sessions |
| 16 | `public.ai_messages` | `AiChatEntry` | Composite FK `(business_id, conversation_id) CASCADE`, `pair_id`, `role`, `content (<=4000)`, `response_payload JSONB`, index `(conversation_id, created_at ASC)` | Paginated isolated AI chat history |
| 17 | `public.privacy_consents` | `ConsentRecord` | `UNIQUE(user_id, consent_type)`, `consent_type IN ('privacy_policy','ai_external_processing','ai_chat_history')`, `granted`, `granted_at`, `revoked_at` | Granular opt-in consent ledger (AI OFF by default) |
| 18 | `public.migration_records` | Legacy import audit | `UNIQUE(user_id, idempotency_key)`, `status`, `summary JSONB`, `id_map JSONB` | Idempotent LocalStorage â†’ Supabase migration |
| 19 | `public.ai_daily_usage` | `UserDailyQuotaDto` | `PK(user_id, day_key)`, `used_count >= 0`, `daily_limit > 0` | Read-only for own user; server-enforced 20/day WIB quota |
| 20 | `public.ai_request_reservations` | Atomic quota lock | `user_id`, `day_key`, `status IN ('reserved','committed','released','expired')`, `expires_at` | Backend-only race-condition prevention (`FOR UPDATE`) |
| 21 | `public.ai_global_usage` | Global / demo rate bucket | `PK(bucket_scope, bucket_key)`, `used_count`, `window_reset_at`, extended in `0005` for `demo_session_rpm`, `demo_global_rpd` | Backend-only persistent RPM/RPD & demo abuse cap |

---

## 3. Phase 3.1 Tables (22â€“26, Migration `0005`)

| # | PostgreSQL Table | Purpose | Key Columns, Constraints & Indexes | RLS Policy |
|---|---|---|---|---|
| 22 | `public.notification_preferences` | Per-business user notification toggles & cooldown | `business_id PK`, composite FK `(user_id, business_id) -> businesses(owner_user_id, id) CASCADE`, `push_enabled DEFAULT false`, `price_alert_enabled DEFAULT true`, `hpp_risk_enabled DEFAULT true`, `margin_risk_enabled DEFAULT true`, `cooldown_hours CHECK (1..168) DEFAULT 12` | `FORCE RLS`; `authenticated` SELECT/INSERT/UPDATE own rows only (`user_id = auth.uid()`). |
| 23 | `public.push_subscriptions` | Device Web Push subscriptions bound to user & business | `id UUID PK`, composite FK `(user_id, business_id) CASCADE`, `endpoint`, `endpoint_hash`, `UNIQUE(user_id, endpoint_hash)`, `p256dh`, `auth_secret`, `platform IN ('android','ios','desktop','unknown')`, `is_active`, `failure_count`, `last_delivered_at`, `last_error`, partial index `idx_push_subscriptions_active_user` | `FORCE RLS`; `authenticated` SELECT/INSERT/UPDATE/DELETE own rows only; backend `service_role` deactivates cross-account endpoint reuse. |
| 24 | `public.notifications` | In-app notification center feed + cron dedup & cooldown tracking | `id UUID PK`, composite FK `(user_id, business_id) CASCADE`, `category IN ('ingredient_price','hpp_risk','margin_risk','test','system')`, `severity IN ('critical','warning','info')`, `title`, `body`, `target_url`, `dedup_key`, `UNIQUE(business_id, dedup_key)`, `cooldown_until`, `is_read`, `read_at`, indexes `idx_notifications_user_feed` & `idx_notifications_cooldown` | `FORCE RLS`; `authenticated` SELECT & UPDATE (`is_read`/`read_at`) own rows only; INSERT strictly via backend `service_role`. |
| 25 | `public.notification_delivery_logs` | Per-device delivery audit & anti-duplicate push guard | `id UUID PK`, `notification_id -> notifications(id) CASCADE`, `subscription_id -> push_subscriptions(id) CASCADE`, `status IN ('sent','failed','expired','skipped')`, `http_status`, `error_code`, `UNIQUE(notification_id, subscription_id)` | `FORCE RLS`; `authenticated` SELECT own rows only; INSERT strictly via backend `service_role`. |
| 26 | `public.ai_demo_session_usage` | Server-enforced atomic daily Mode Demo AI quota (`5/day` WIB) | `PK(session_hash, day_key)`, `ip_hash`, `used_count >= 0`, `pending_count >= 0`, `daily_limit CHECK (1..50) DEFAULT 5`, index `idx_ai_demo_session_usage_day_ip` | `FORCE RLS`; **0 client policies** (strictly backend `service_role` only via atomic RPCs). |

### Partial Cron Performance Indexes Added in Migration `0005`
1. `idx_businesses_reference_region_active` on `public.businesses (reference_region_key, owner_user_id, id) WHERE reference_region_key IS NOT NULL` â€” speeds up `loadMonitoredBusinesses()` for the scheduled price-alert worker.
2. `idx_ingredients_monitored_commodity` on `public.ingredients (business_id, market_commodity_id) WHERE archived_at IS NULL AND market_commodity_id IS NOT NULL` â€” avoids full-table scans on manual/archived ingredients during cron monitoring.

---

## 4. Atomic Database Transactions (RPC Functions)

1. `public.ensure_user_profile_and_business(...)` (`SECURITY INVOKER`): Creates profile, single business, settings, and default privacy consents (`ai_external_processing = false`, `ai_chat_history = false`) idempotently.
2. `public.record_ingredient_purchase_atomic(...)` (`SECURITY INVOKER`): Validates ownership + unit compatibility, deduplicates by `idempotency_key`, inserts `ingredient_purchases` + linked `ingredient_price_history` atomically.
3. `public.save_product_with_recipe_atomic(...)` (`SECURITY INVOKER`): Upserts `products`, rotates active `recipes`, verifies every ingredient belongs to caller's business & unit dimension, and replaces `recipe_items` atomically.
4. `public.record_sale_atomic(...)` (`SECURITY INVOKER`): Deduplicates by `idempotency_key`, verifies product ownership, persists immutable `sales` snapshot atomically.
5. `public.import_local_business_atomic(...)` (`SECURITY INVOKER`): Atomically imports validated legacy LocalStorage business data with `migration_records` idempotency guard.
6. `public.reserve_ai_user_quota(...)` & `public.finalize_ai_user_quota(...)` (`SECURITY DEFINER`, `service_role` only): Row-locked atomic daily user quota reservation (`20/day` WIB), expiration of stale locks, and commit/release.
7. `public.check_and_increment_global_ai_bucket(...)` (`SECURITY DEFINER`, `service_role` only): Persistent atomic RPM/RPD/demo counter.
8. `public.reserve_ai_demo_quota(...)` & `public.finalize_ai_demo_quota(...)` *(Migration `0005`, `SECURITY DEFINER`, `service_role` only)*: Row-locked atomic `used_count + pending_count < daily_limit` reservation & commit/release for Mode Demo sessions (`5/day` WIB).

---

## Backup, Recovery & Data Migration (Consolidated)

- **Supabase Free Plan Limitation**: Supabase Free Tier does not provide automated daily downloadable backups or Point-in-Time Recovery (PITR). Maintainers should run periodic logical backups with `pg_dump --schema=public` before schema migrations and store dumps securely outside Git.
- **Safe Migration & Rollback**: All migrations (`0001`â€“`0005`) are additive and wrapped transactionally (`BEGIN; ... COMMIT;`). `DROP SCHEMA` or `supabase db reset` must never be run on live MSME data.
- **Optional LocalStorage Migration**: Authenticated users with pre-existing browser `LocalStorage` MSME data can optionally import it once into Supabase via `import_local_business_atomic` (recorded in `migration_records` for idempotency). Local data is cleared only after server confirmation.
