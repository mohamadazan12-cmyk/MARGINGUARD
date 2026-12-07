# MarginGuard — RLS & Database Security Report (Phase 3.5)

**Branch:** `phase-3/database-auth-security`  
**Date:** 2026-12-07  
**SQL Policy Source:** [`supabase/migrations/0002_rls_policies.sql`](file:///c:/Users/Hype%20AMD/MARGINGUARD/supabase/migrations/0002_rls_policies.sql)

---

## 1. Prinsip Keamanan
- **Deny by Default:** `REVOKE ALL` untuk role `anon` pada seluruh 21 tabel di schema `public`.
- **Force RLS:** Setiap tabel mengaktifkan `ENABLE ROW LEVEL SECURITY` **dan** `FORCE ROW LEVEL SECURITY`.
- **Zero Permissive Policies:** Tidak ada satu pun policy `USING (true)` atau `WITH CHECK (true)` pada tabel privat.
- **Identitas Terverifikasi:** Seluruh policy menggunakan `(SELECT auth.uid())`, tidak pernah mempercayai `user_id` atau `business_id` dari payload frontend tanpa pemeriksaan kepemilikan.
- **Integritas Lintas Tabel:** Composite Foreign Keys `(owner_user_id, business_id)` dan `(business_id, ingredient_id / product_id / conversation_id)` mencegah manipulasi relasi lintas akun di level mesin database.

---

## 2. RLS Policy Matrix (Seluruh 21 Tabel)

| Tabel | `anon` | `authenticated` SELECT | `authenticated` INSERT | `authenticated` UPDATE | `authenticated` DELETE |
|---|---|---|---|---|---|
| `profiles` | DENY | `id = auth.uid()` | `id = auth.uid()` | `id = auth.uid()` | DENY (hapus via server admin API) |
| `businesses` | DENY | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` |
| `business_settings` | DENY | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` |
| `ingredients` | DENY | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` *(RESTRICT jika direferensikan)* |
| `ingredient_purchases` | DENY | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` + FK same business | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` |
| `ingredient_price_history` | DENY | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` + FK same business | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` |
| `products` | DENY | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` *(RESTRICT jika direferensikan)* |
| `recipes` | DENY | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` + FK same business | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` |
| `recipe_items` | DENY | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` + FK same business | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` |
| `sales` | DENY | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` + FK same business | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` |
| `operating_expenses` | DENY | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` |
| `capital_transactions` | DENY | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` |
| `risk_alerts` | DENY | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` + FK same business | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` |
| `saved_scenarios` | DENY | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` + FK same business | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` |
| `ai_conversations` | DENY | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` |
| `ai_messages` | DENY | `owner_user_id = auth.uid()` | `owner_user_id = auth.uid()` + FK same business | DENY | `owner_user_id = auth.uid()` |
| `privacy_consents` | DENY | `user_id = auth.uid()` | `user_id = auth.uid()` | `user_id = auth.uid()` | DENY |
| `migration_records` | DENY | `user_id = auth.uid()` | `user_id = auth.uid()` | `user_id = auth.uid()` | DENY |
| `ai_daily_usage` | DENY | `user_id = auth.uid()` | **DENY** *(backend RPC only)* | **DENY** *(backend RPC only)* | **DENY** |
| `ai_request_reservations` | DENY | **DENY** | **DENY** | **DENY** | **DENY** *(service_role RPC only)* |
| `ai_global_usage` | DENY | **DENY** | **DENY** | **DENY** | **DENY** *(service_role RPC only)* |

---

## 3. Audit Fungsi RPC & Privilege Hardening

| Fungsi | Mode Security | `search_path` | Eksekutor Diizinkan |
|---|---|---|---|
| `ensure_user_profile_and_business` | `SECURITY INVOKER` | `public, pg_temp` | `authenticated` |
| `record_ingredient_purchase_atomic` | `SECURITY INVOKER` | `public, pg_temp` | `authenticated` |
| `save_product_with_recipe_atomic` | `SECURITY INVOKER` | `public, pg_temp` | `authenticated` |
| `record_sale_atomic` | `SECURITY INVOKER` | `public, pg_temp` | `authenticated` |
| `import_local_business_atomic` | `SECURITY INVOKER` | `public, pg_temp` | `authenticated` |
| `reserve_ai_user_quota` | `SECURITY DEFINER` | `public, pg_temp` | `service_role` **ONLY** |
| `finalize_ai_user_quota` | `SECURITY DEFINER` | `public, pg_temp` | `service_role` **ONLY** |
| `check_and_increment_global_ai_bucket` | `SECURITY DEFINER` | `public, pg_temp` | `service_role` **ONLY** |

---

## 4. Status Pengujian Keamanan & Isolasi

| Kategori Pengujian | Jenis | Status | Bukti |
|---|---|---|---|
| Audit statis 21 tabel RLS + `FORCE RLS` + zero `USING (true)` + `REVOKE anon` + RPC hardening | Otomatis (Vitest) | **PASS** | [`phase3-security-privacy.test.ts`](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/tests/phase3-security-privacy.test.ts) |
| Backend auth enforcement (401 unauth, 403 cross-account IDOR, cache partitioning, account deletion re-auth) | Otomatis (Supertest + Mock Supabase) | **PASS** | [`phase3-security-privacy.test.ts`](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/tests/phase3-security-privacy.test.ts) |
| Frontend protected route, open-redirect guard & cloud-to-LocalStorage isolation | Otomatis (Vitest) | **PASS** | [`phase3-auth-migration-isolation.test.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/tests/phase3-auth-migration-isolation.test.tsx) |
| **Live Supabase PostgreSQL RLS Pen-Test (User A vs User B direct REST API + anon + expired JWT)** | Database Cloud Nyata | **BLOCKED** | Kredensial project Supabase (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`) belum dikonfigurasi pada lingkungan lokal. Wajib dijalankan sesuai Langkah 12–14 pada [`SUPABASE_SETUP_GUIDE.md`](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/SUPABASE_SETUP_GUIDE.md) sebelum Closed Beta dibuka. |
