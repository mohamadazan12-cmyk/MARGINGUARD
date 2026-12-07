# MarginGuard — Phase 3 Final Report
## Database, Authentication, Security & AI Privacy

**Tanggal Laporan:** 7 Desember 2026  
**Tim:** MUDAY  
**Branch Aktif:** `phase-3/database-auth-security` *(basis commit `689ee19`, belum di-commit/push/deploy sesuai instruksi)*  
**Status Keseluruhan:** **IMPLEMENTASI LOKAL SELESAI & TERVERIFIKASI (`PASS`) — LIVE SUPABASE CLOUD VERIFICATION `BLOCKED` MENUNGGU KONFIGURASI PROJECT SUPABASE OLEH PENGGUNA**

> **Prinsip Kejujuran Verifikasi:** Laporan ini memisahkan secara tegas antara pengujian lokal/mock/statis/Playwright yang benar-benar dijalankan (`PASS`) dengan pengujian yang membutuhkan kredensial project Supabase PostgreSQL cloud nyata (`BLOCKED`). MarginGuard **tidak diklaim** telah lulus uji RLS live terhadap database cloud maupun production-ready publik sebelum langkah verifikasi live pada Bagian 15 selesai dijalankan.

---

## 1. Ringkasan Implementasi & Status per Subfase (Phase 3.0 – 3.14)

| Subfase | Nama | Status | Bukti & Catatan Aktual |
|---|---|---|---|
| **3.0** | Baseline Audit & Preparation | **PASS** | Git bersih di `phase-3/database-auth-security`, baseline `lint`/`typecheck`/77 tests/`build`/`audit` lulus; inventarisasi 5 kategori LocalStorage & rencana dibuat di [`docs/PHASE_3_IMPLEMENTATION_PLAN.md`](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/PHASE_3_IMPLEMENTATION_PLAN.md). |
| **3.1** | Supabase Setup & Environment | **PARTIAL** *(Local PASS / Cloud BLOCKED)* | `@supabase/supabase-js` terpasang di `frontend` & `backend` (`0 vulns`), `.env.example` & `.gitignore` siap, `supabaseClient.ts` fail-closed memblokir `sb_secret_`. **Blocker eksternal:** belum ada kredensial project Supabase cloud di `.env` dan tidak ada `supabase` CLI/Docker lokal. |
| **3.2** | Database Architecture & Schema | **PASS** *(SQL + Static Audit)* | 21 tabel 3NF, UUID PK, presisi `NUMERIC`, `UNIQUE(owner_user_id)`, composite ownership FKs, `ON DELETE RESTRICT` untuk proteksi histori, `CHECK` constraints BR01–BR25 & QRIS, indexes, dan trigger `updated_at` di [`0001_initial_schema.sql`](file:///c:/Users/Hype%20AMD/MARGINGUARD/supabase/migrations/0001_initial_schema.sql). |
| **3.3** | Authentication & Account Flow | **PASS** *(UI + Unit + E2E / Live Email BLOCKED)* | `AuthProvider.tsx`, `AuthLayout.tsx`, `/masuk`, `/daftar`, `/lupa-password`, `/reset-password`, `/auth/callback`, `ProtectedAppRoute`, anti-open-redirect, non-leaking forgot password, ubah sandi, serta hapus akun permanen terotorisasi (`POST /api/account/delete`). |
| **3.4** | Dual Mode & Account Separation | **PASS** | Landing dual-pathway (*Usaha Saya* vs *Mode Demo* tanpa login), isolasi cloud-ke-LocalStorage (`stripBusinessFromState`), banner Demo dengan *"Kembali ke Usaha Saya"* bagi akun login, zero demo leakage ke cloud. |
| **3.5** | Row Level Security (RLS) & Access Control | **PARTIAL** *(SQL + Static Audit PASS / Live DB Pen-Test BLOCKED)* | `REVOKE ALL` dari `anon`, `ENABLE` + `FORCE ROW LEVEL SECURITY` di seluruh 21 tabel, zero `USING (true)`, `(SELECT auth.uid())`, `ai_daily_usage` read-only user, `ai_request_reservations` & `ai_global_usage` deny-all Data API, dan 8 RPC ter-hardening. Live User A vs User B pen-test menunggu project Supabase. |
| **3.6** | Cloud Repository & Legacy Data Migration | **PARTIAL** *(Client + Unit + RPC SQL PASS / Live DB Sync BLOCKED)* | `SupabaseBusinessRepository` (batched load, atomic RPCs, rollback otomatis pada error — nol false toast), `legacyMigration.ts` (deteksi non-demo, konfirmasi kepemilikan, `import_local_business_atomic` idempoten, hapus lokal hanya pasca sukses). |
| **3.7** | AI Authentication & Account-Based Quota | **PASS** *(Mock + Supertest + SQL RPC PASS / Live DB Quota BLOCKED)* | Verifikasi Supabase JWT di backend, cek kepemilikan usaha & consent di DB, kuota akun 20/hari WIB via RPC atomik, kuota Demo terpisah (`10/hari`), global bucket RPC, 0 jargon teknis di UI. |
| **3.8** | AI Privacy & Data Protection | **PASS** | Kebijakan fail-closed **`AI_DATA_POLICY=demo_only`** default selama Gemini Free Tier, allowlist data minimization (buang `businessName`/`businessId`), redaksi PII/token/NIK/HP/email/API key, deteksi prompt injection, dan cache AI terpartisi per akun. |
| **3.9** | AI Chat History & Privacy Consent | **PASS** *(Local/Mock PASS / Live Cloud Chat BLOCKED)* | Cloud pagination (`ai_conversations`/`ai_messages`) ketika preferensi aktif, in-memory murni ketika nonaktif, 3 jenis persetujuan terpisah (`privacy_policy`, `ai_external_processing`, `ai_chat_history`) dengan default nonaktif untuk AI & riwayat. |
| **3.10** | Privacy Policy & Terms | **PASS** | [`LegalModals.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/components/LegalModals.tsx) diperbarui sesuai implementasi aktual Phase 3 (Supabase, RLS, AI, Harga Pangan, Mode Demo, catatan UU PDP) tanpa satu pun klaim absolut terlarang. |
| **3.11** | Backend Security & Hardening | **PASS** | Helmet, CORS allowlist non-wildcard, validasi Zod, payload cap (16 KB akun / 32 KB AI), rate limiter, concurrency cap, sanitasi log, 0 npm vulns, uji 401/403/IDOR/prompt-injection/re-auth lulus. |
| **3.12** | UI/UX Integration & Performance | **PASS** | Desain FigCraft, 10 palet warna, Light/Dark/System, Riwayat Pembelian, QRIS, RiskRadar compact cards + interactive coverage strip, serta pemisahan chunk `supabase` (`index-*.js` tetap ramping `215,97 kB` / `56,62 kB` gzip). |
| **3.13** | Comprehensive Testing & UAT | **PARTIAL** *(Automated PASS / Live Supabase Cloud BLOCKED)* | `lint` 0/0, `typecheck` 0, **89/89 Vitest** (27 backend + 62 frontend), **43/43 active Playwright E2E** desktop + mobile + 5 viewport, `REAL_SECRET_HITS=0`, `npm audit` 0 vulns. Live Supabase Scenarios A/B/C/H ditandai `BLOCKED`. |
| **3.14** | Documentation, Backup & Handoff | **PASS** | Seluruh 18 dokumen Phase 3 dibuat/diperbarui lengkap (tanpa menyentuh `docs/PRD.md`). |

---

## 2. Daftar Lengkap 21 Tabel PostgreSQL (3NF)

Sumber: [`supabase/migrations/0001_initial_schema.sql`](file:///c:/Users/Hype%20AMD/MARGINGUARD/supabase/migrations/0001_initial_schema.sql) & [`docs/DATABASE.md`](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/DATABASE.md).

1. `profiles` — Profil akun pengguna (`id -> auth.users.id`).
2. `businesses` — Usaha aktif milik pengguna (`UNIQUE(owner_user_id)` menegakkan 1 usaha aktif/akun).
3. `business_settings` — Pengaturan usaha (`alert_threshold_pct`, preferensi wilayah, dsb.).
4. `ingredients` — Master bahan baku (satuan dasar, mapping PIHPS, harga beli terbaru).
5. `ingredient_purchases` — Sumber kebenaran tunggal transaksi pembelian bahan baku (`payment_method IN ('cash','transfer','qris')`, sumber bersama untuk *Riwayat Pembelian* & *Keuangan*).
6. `ingredient_price_history` — Riwayat perubahan harga beli aktual & catatan harga saja (quote).
7. `products` — Master produk menu & harga jual.
8. `recipes` — Header resep per produk (`yield_qty = 1` default pasca FigCraft).
9. `recipe_items` — Baris takaran bahan pada resep (`UNIQUE(recipe_id, ingredient_id)`).
10. `sales` — Catatan penjualan dengan **snapshot HPP historis immutable** (`hpp_rp_snapshot`, `sell_price_rp_snapshot`, `edit_history`, `payment_method IN ('cash','transfer','qris')`).
11. `operating_expenses` — Biaya operasional non-bahan (`payment_method IN ('cash','transfer','qris')`).
12. `capital_transactions` — Tambah Modal Usaha (`capital`) & Ambil Uang Pribadi (`draw`) yang terpisah dari laba operasional (BR09).
13. `risk_alerts` — Peringatan Profit Risk Radar (proyeksi pasar vs aktual, dampak per produk, status penyelesaian).
14. `saved_scenarios` — Skenario Decision Simulator (baseline terkunci + kandidat + hasil tanpa mutasi transaksi nyata).
15. `ai_conversations` — Header sesi percakapan Asisten AI per akun.
16. `ai_messages` — Pesan percakapan Asisten AI (`user` / `assistant`, terpaginasi).
17. `privacy_consents` — Jejak persetujuan granular (`privacy_policy`, `ai_external_processing`, `ai_chat_history`, versi kebijakan, timestamp pemberian/pencabutan).
18. `migration_records` — Jejak idempotensi migrasi LocalStorage lama (`UNIQUE(user_id, idempotency_key)`).
19. `ai_daily_usage` — Kuota penggunaan AI live harian per akun berbasis hari `Asia/Jakarta` (`day_key`, `used_count`, `daily_limit`).
20. `ai_request_reservations` — Reservasi atomik prapengiriman AI untuk mencegah race condition kuota.
21. `ai_global_usage` — Pelacakan batas global RPM & RPD backend agar tahan restart / multi-instance.

---

## 3. ERD Final

Diagram relasi lengkap (Mermaid `erDiagram`) mencakup seluruh 21 tabel, kunci primer UUID, dan composite ownership Foreign Keys `(owner_user_id, business_id)` serta `(business_id, ingredient_id / product_id / conversation_id)` terdokumentasi penuh di [`docs/ERD.md`](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/ERD.md).

---

## 4. Daftar SQL Migrations (Urutan Eksekusi Wajib)

| Urutan | File Migrasi | Ringkasan Isi |
|---|---|---|
| 1 | [`supabase/migrations/0001_initial_schema.sql`](file:///c:/Users/Hype%20AMD/MARGINGUARD/supabase/migrations/0001_initial_schema.sql) | 21 tabel 3NF, `NUMERIC` precision, composite ownership FKs, `ON DELETE RESTRICT`, `CHECK` constraints BR01–BR25 & QRIS, indexes, dan trigger `set_updated_at()`. |
| 2 | [`supabase/migrations/0002_rls_policies.sql`](file:///c:/Users/Hype%20AMD/MARGINGUARD/supabase/migrations/0002_rls_policies.sql) | `REVOKE ALL` dari `anon`, `ENABLE` + `FORCE ROW LEVEL SECURITY` di seluruh 21 tabel, policy `(SELECT auth.uid())` least-privilege, zero `USING (true)`. |
| 3 | [`supabase/migrations/0003_atomic_rpc_functions.sql`](file:///c:/Users/Hype%20AMD/MARGINGUARD/supabase/migrations/0003_atomic_rpc_functions.sql) | `is_unit_compatible`, 5 RPC bisnis `SECURITY INVOKER` (`ensure_user_profile_and_business`, `record_ingredient_purchase_atomic`, `save_product_with_recipe_atomic`, `record_sale_atomic`, `import_local_business_atomic`) + 3 RPC kuota AI `SECURITY DEFINER` (`reserve_ai_user_quota`, `finalize_ai_user_quota`, `check_and_increment_global_ai_bucket`) dengan `SET search_path = public, pg_temp` dan `GRANT EXECUTE TO service_role` saja. |

---

## 5. Ringkasan RLS Policies

- **Role `anon`:** Ditolak penuh (`REVOKE ALL`) pada seluruh **21/21 tabel**.
- **Tabel bisnis milik akun (`businesses`, `business_settings`, `ingredients`, `ingredient_purchases`, `ingredient_price_history`, `products`, `recipes`, `recipe_items`, `sales`, `operating_expenses`, `capital_transactions`, `risk_alerts`, `saved_scenarios`, `ai_conversations`, `ai_messages`):** Hanya pemilik (`owner_user_id = (SELECT auth.uid())`) dengan integritas relasi lintas tabel dijaga composite FK.
- **`profiles`, `privacy_consents`, `migration_records`:** Akses baca/tulis terbatas pada `id/user_id = (SELECT auth.uid())` tanpa izin `DELETE` klien langsung (penghapusan akun hanya lewat server admin API).
- **`ai_daily_usage`:** `authenticated` hanya boleh `SELECT` baris miliknya; `INSERT`/`UPDATE`/`DELETE` ditolak (hanya melalui backend RPC `service_role`).
- **`ai_request_reservations` & `ai_global_usage`:** Deny-all dari Data API (`anon` & `authenticated` tidak punya akses sama sekali).
- Matriks lengkap 21 tabel tersedia di [`docs/RLS_SECURITY_REPORT.md`](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/RLS_SECURITY_REPORT.md).

---

## 6. Daftar Endpoint API Baru & Diperbarui

Dokumentasi kontrak lengkap tersedia di [`docs/API_CONTRACT.md`](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/API_CONTRACT.md).

| Method & Path | Status | Ringkasan Perubahan Phase 3 |
|---|---|---|
| `GET /api/account/me` | **BARU** | Memverifikasi `Authorization: Bearer <jwt>`, mengembalikan identitas akun terverifikasi & ringkasan status profil. |
| `POST /api/account/delete` | **BARU** | Rate-limited, 16 KB cap, mewajibkan JWT valid + re-autentikasi kata sandi segar + frasa konfirmasi `"HAPUS AKUN SAYA"`, membersihkan cache AI akun, lalu menghapus permanen user melalui `auth.admin.deleteUser` (cascade DB). |
| `GET /api/ai/health` | **DIPERBARUI** | Mendukung `?mode=local\|demo`, melaporkan `aiDataPolicy`, status autentikasi, dan kuota sesuai mode (`authenticated_account` 20/hari WIB vs `demo_session` 10/hari). |
| `POST /api/ai/analyze` | **DIPERBARUI** | Wajib JWT + cek kepemilikan `businessId` + cek consent DB untuk `mode: 'local'`; menegakkan fail-closed `AI_DATA_POLICY`, allowlist data minimization, redaksi PII, proteksi prompt injection, reservasi kuota atomik, dan cache terpartisi per akun. |
| `POST /api/ai/cache/clear` | **DIPERBARUI** | Hanya menginvalidasi cache milik `subjectKey` pemanggil (`clearForSubject`), tidak menyentuh cache pengguna lain. |
| `GET /api/health` | **DIPERBARUI** | Menambahkan diagnostik non-secret `supabase: { configured, adminConfigured }` & `ai.dataPolicy`. |

---

## 7. Daftar File yang Dibuat & Diubah

### File Baru
- **SQL Migrations:** `supabase/migrations/0001_initial_schema.sql`, `supabase/migrations/0002_rls_policies.sql`, `supabase/migrations/0003_atomic_rpc_functions.sql`
- **Backend:** `backend/src/routes/account.ts`, `backend/src/services/supabaseAuth.ts`, `backend/src/services/aiPrivacyFilter.ts`, `backend/src/tests/phase3-security-privacy.test.ts`
- **Frontend:** `frontend/.env.example`, `frontend/src/vite-env.d.ts`, `frontend/src/lib/supabaseClient.ts`, `frontend/src/auth/AuthProvider.tsx`, `frontend/src/pages/auth/AuthLayout.tsx`, `frontend/src/pages/auth/LoginPage.tsx`, `frontend/src/pages/auth/RegisterPage.tsx`, `frontend/src/pages/auth/ForgotPasswordPage.tsx`, `frontend/src/pages/auth/ResetPasswordPage.tsx`, `frontend/src/pages/auth/AuthCallbackPage.tsx`, `frontend/src/repositories/supabaseRepository.ts`, `frontend/src/repositories/legacyMigration.ts`, `frontend/src/tests/phase3-auth-migration-isolation.test.tsx`
- **E2E & Screenshots:** `e2e/phase3-auth-and-security.spec.ts`, `docs/phase-3-screenshots/01..06*.png`
- **Dokumentasi:** `docs/PHASE_3_IMPLEMENTATION_PLAN.md`, `docs/DATABASE.md`, `docs/ERD.md`, `docs/SUPABASE_SETUP_GUIDE.md`, `docs/RLS_SECURITY_REPORT.md`, `docs/AI_PRIVACY_REPORT.md`, `docs/DATA_MIGRATION_REPORT.md`, `docs/BACKUP_AND_RECOVERY.md`, `docs/CLOSED_BETA_CHECKLIST.md`, `docs/PHASE_3_FINAL_REPORT.md`

### File Diperbarui
- `.gitignore`, `README.md`, `package-lock.json`
- `backend/.env.example`, `backend/package.json`, `backend/src/app.ts`, `backend/src/config/env.ts`, `backend/src/routes/ai.ts`, `backend/src/routes/health.ts`, `backend/src/schemas/ai.ts`, `backend/src/services/aiCache.ts`
- `frontend/package.json`, `frontend/vite.config.ts`, `frontend/src/app/App.tsx`, `frontend/src/app/AppProvider.tsx`, `frontend/src/app/AppShell.tsx`, `frontend/src/components/LegalModals.tsx`, `frontend/src/components/ui.tsx`, `frontend/src/pages/AiAnalystPage.tsx`, `frontend/src/pages/LandingPage.tsx`, `frontend/src/pages/OnboardingPage.tsx`, `frontend/src/pages/SettingsPage.tsx`, `frontend/src/services/apiClient.ts`, `frontend/src/tests/phase24-ux-privacy.test.tsx`
- `docs/ARCHITECTURE.md`, `docs/API_CONTRACT.md`, `docs/BUSINESS_RULES.md`, `docs/DEVELOPMENT_PROGRESS.md`, `docs/TESTING_REPORT.md`, `docs/BUG_FIX_REPORT.md`, `docs/AI_INTEGRATION_REPORT.md`
- **Tidak Diubah:** `docs/PRD.md` tetap utuh 100%.

---

## 8. Hasil Pengujian Aktual (Otomatis vs Live Cloud)

| Pengujian | Jenis | Hasil | Detail Aktual |
|---|---|---|---|
| `npm run lint` | Static Lint | **PASS** | `0 errors, 0 warnings` (backend & frontend) |
| `npm run typecheck` | TypeScript Strict | **PASS** | `0 errors` (backend & frontend) |
| `npm run test --workspace backend` | Vitest + Supertest + SQL Audit | **PASS** | **27/27 passed** (`phase3-security-privacy`: 6, `ai`: 14, `market`: 7) |
| `npm run test --workspace frontend` | Vitest + RTL | **PASS** | **62/62 passed** across 9 test files (termasuk `phase3-auth-migration-isolation`: 6) |
| `npm run build` | Production Build | **PASS** | Backend `tsc` & Frontend `vite build` (`17,01s`) lulus |
| Bundle Secret Scan | Static Scan | **PASS** | `REAL_SECRET_HITS=0` di `frontend/dist/assets/*.js` |
| `npm audit --omit=dev` | Security Audit | **PASS** | `found 0 vulnerabilities` |
| `npm run test:e2e` | Playwright Browser (Desktop + Mobile) | **PASS** | **43/43 active tests passed** (`0 failed`, 3 desktop-only sweeps dilewati di mobile; `9,9m`), 0 horizontal overflow di `1440/1280/768/390/360px` |
| Live Supabase PostgreSQL (Scenarios A/B/C/H live) | Live Cloud DB | **BLOCKED** | Membutuhkan project Supabase cloud aktif & `.env` terisi oleh pengguna |

---

## 9. Screenshot Bukti Pengujian Phase 3

Seluruh 6 screenshot dihasilkan langsung oleh eksekusi Playwright (`e2e/phase3-auth-and-security.spec.ts`) dan telah diinspeksi visual:
1. [`01-landing-dual-mode-desktop.png`](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-3-screenshots/01-landing-dual-mode-desktop.png) — Landing Page dual-pathway (*Usaha Saya: Masuk / Daftar* vs *Mode Demo*).
2. [`02-login-page-desktop.png`](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-3-screenshots/02-login-page-desktop.png) — Halaman `/masuk` dengan notice konfigurasi jujur, validasi email inline, & toggle kata sandi.
3. [`03-register-page-desktop.png`](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-3-screenshots/03-register-page-desktop.png) — Halaman `/daftar` dengan persetujuan Kebijakan Privasi wajib & indikator kekuatan sandi.
4. [`04-riwayat-pembelian-desktop.png`](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-3-screenshots/04-riwayat-pembelian-desktop.png) — Regresi *Riwayat Pembelian* + metode pembayaran *Tunai • Transfer • QRIS* + toggle tabel.
5. [`05-risk-radar-compact-coverage-desktop.png`](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-3-screenshots/05-risk-radar-compact-coverage-desktop.png) — Regresi *Profit Risk Radar* kartu ringkas (`Detail` + `Jelaskan Risiko Ini`) & strip cakupan interaktif.
6. [`06-settings-account-card-desktop.png`](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-3-screenshots/06-settings-account-card-desktop.png) — Kartu *Akun & Keamanan* baru di atas *Tampilan* (10 palet & Light/Dark/System utuh).

---

## 10. Dampak Performa & Ukuran Bundle

| Metrik | Baseline (`689ee19` Pra-Phase 3) | Pasca Phase 3 (`vite.config.ts` manualChunks) | Delta / Evaluasi |
|---|---|---|---|
| Main Chunk `index-*.js` | `166,81 kB` (`47,52 kB` gzip) | **`215,97 kB`** (`56,62 kB` gzip) | `+9,10 kB` gzip untuk AuthProvider, Cloud Repository & Legacy Migration |
| Vendor Chunk `supabase-*.js` | — | **`232,04 kB`** (`60,57 kB` gzip) | Dipisah ke chunk vendor cacheable (sebelumnya menggembungkan `index` ke `448,36 kB`) |
| Auth Route Chunks (lazy) | — | `1,56 – 5,79 kB` per halaman | Dimuat hanya saat rute `/masuk`, `/daftar`, `/lupa-password`, `/reset-password` dibuka |
| CSS `index-*.css` | `68,80 kB` | `69,74 kB` (`13,64 kB` gzip) | Stabil (`+0,94 kB`) |
| Latensi Query Cloud & Transaksi Live | — | **BLOCKED** | Akan diukur setelah project Supabase cloud (`ap-southeast-1`) dihubungkan |

---

## 11. Status Keamanan

- **Terverifikasi Lokal/Otomatis:** Helmet, CORS allowlist non-wildcard, Zod strict schemas, Bearer JWT verification, ownership check `403`, payload size limits (`16 KB`/`32 KB`), rate limiter, concurrency cap, re-auth account deletion, `REAL_SECRET_HITS=0`, `npm audit --omit=dev` = `0 vulnerabilities`, dan audit statis 21 tabel `FORCE RLS` + zero `USING (true)`.
- **Belum Terverifikasi (Wajib Sebelum Beta):** Pen-test RLS langsung pada PostgreSQL Supabase cloud (User A vs User B direct REST API + role `anon` + expired JWT) dan aktivasi HTTPS produksi (Phase 4).

---

## 12. Status Privasi AI & 13. Keterbatasan Gemini Free Tier

- Backend menegakkan **`AI_DATA_POLICY=demo_only`** secara fail-closed. Selama menggunakan **Gemini Free Tier**, data usaha nyata (`mode: 'local'`) **tidak pernah dikirim** ke Google Gemini (`0` request keluar, `0` kuota terpotong); pengguna tetap dilayani oleh mesin deterministik internal MarginGuard.
- Pada Gemini Free Tier, prompt/respons dapat digunakan oleh penyedia untuk peningkatan produk sesuai Terms of Service gratis. Oleh karena itu, AI kontekstual penuh untuk data UMKM nyata (`AI_DATA_POLICY=production`) **sengaja dikunci** hingga tim beralih ke paket AI berbayar/enterprise yang sesuai, meninjau ketentuan data, dan memberikan persetujuan eksplisit.
- Detail lengkap di [`docs/AI_PRIVACY_REPORT.md`](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/AI_PRIVACY_REPORT.md).

---

## 14. Risiko yang Masih Tersisa

1. **Live Supabase RLS & Multi-Device Sync Belum Diuji pada DB Nyata** (terblokir ketiadaan kredensial project cloud).
2. **Batas Backup Supabase Free Plan:** Tidak ada PITR / backup harian otomatis di Free Plan — bergantung pada disiplin backup `pg_dump` terjadwal ([`docs/BACKUP_AND_RECOVERY.md`](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/BACKUP_AND_RECOVERY.md)).
3. **Batas Email Bawaan Supabase Auth Free Plan:** Pengiriman email konfirmasi/reset password terbatas per jam pada SMTP bawaan; perlu SMTP kustom sebelum Closed Beta meluas.
4. **Kepatuhan Legal UU PDP (UU No. 27/2022):** Kebijakan Privasi sudah jujur dan faktual, tetapi tetap memerlukan tinjauan hukum dan konfirmasi kontak pengelola resmi sebelum rilis publik luas.

---

## 15. Instruksi Konfigurasi untuk Pengguna (Step-by-Step)

Ikuti panduan lengkap 14 langkah pada [`docs/SUPABASE_SETUP_GUIDE.md`](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/SUPABASE_SETUP_GUIDE.md):
1. Buat project Supabase baru (Free Plan, region **Southeast Asia — Singapore `ap-southeast-1`**).
2. Salin **Project URL**, **Publishable key**, dan **Secret key** (jangan masukkan ke chat atau Git).
3. Isi `frontend/.env.local` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` — **tanpa** secret key) dan `backend/.env` (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `CORS_ALLOWED_ORIGINS`, `AI_DATA_POLICY=demo_only`).
4. Jalankan 3 file SQL di Supabase SQL Editor secara berurutan: `0001_initial_schema.sql` → `0002_rls_policies.sql` → `0003_atomic_rpc_functions.sql`.
5. Verifikasi seluruh 21 tabel memiliki `rowsecurity = true`.
6. Atur Email Auth, Site URL (`http://localhost:5173`), dan Redirect URLs (`/auth/callback`, `/reset-password`).
7. Jalankan `npm run dev`, buat User A & User B, lalu verifikasi isolasi RLS, sinkronisasi 2 browser, kuota AI, dan hapus akun sesuai [`docs/CLOSED_BETA_CHECKLIST.md`](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/CLOSED_BETA_CHECKLIST.md).

---

## 16. Traceability Acceptance Criteria (`AC-01` – `AC-30`) & Rekomendasi Closed Beta

| ID | Status | Ringkasan Bukti |
|---|---|---|
| **AC-01** | **PARTIAL** *(UI/Unit PASS, Live Cloud BLOCKED)* | `/daftar` & `/masuk` terintegrasi Supabase Auth (`AuthProvider.tsx`), menunggu project Supabase live. |
| **AC-02** | **PARTIAL** *(UI/Unit PASS, Live Email BLOCKED)* | Logout, `/lupa-password`, `/reset-password`, ubah sandi, hapus akun terimplementasi & lulus unit/E2E. |
| **AC-03** | **PASS** | Onboarding akun baru selalu memulai dari usaha kosong (zero data sintetis otomatis). |
| **AC-04** | **PARTIAL** *(Repo/RPC PASS, Live Cloud BLOCKED)* | `SupabaseBusinessRepository` + 5 RPC bisnis atomik siap, menunggu verifikasi pada DB live. |
| **AC-05** | **BLOCKED** *(Live Cloud)* | Arsitektur stateless cloud siap; verifikasi 2-browser menunggu project Supabase cloud. |
| **AC-06** | **PARTIAL** *(SQL/Static PASS, Live Pen-Test BLOCKED)* | 21 tabel `FORCE RLS` + zero `USING (true)` lulus audit statis; uji User A vs B live menunggu cloud. |
| **AC-07** | **PASS** *(SQL + Static Audit)* | Composite FKs `(owner_user_id, business_id)` & `(business_id, child_id)` pada seluruh tabel relasi. |
| **AC-08** | **PASS** | Mode Demo Putra & Bu Rani terverifikasi E2E bekerja penuh tanpa login. |
| **AC-09** | **PASS** | `stripBusinessFromState`, filter `legacyMigration`, dan `isValidSyntheticDemoBusinessId` teruji. |
| **AC-10** | **PASS** | Seluruh fitur Phase 1–2 lulus 43/43 Playwright E2E desktop + mobile. |
| **AC-11** | **PASS** | 62/62 frontend tests (termasuk domain HPP/margin/finance/simulator/risk) lulus 100%. |
| **AC-12** | **PASS** | Snapshot HPP historis immutable pada `sales` & dipertahankan pada `import_local_business_atomic`. |
| **AC-13** | **PASS** | `ingredient_purchases` menjadi sumber tunggal *Riwayat Pembelian* & *Keuangan* (E2E terverifikasi). |
| **AC-14** | **PASS** | `cash`, `transfer`, `qris` terverifikasi di UI, E2E, dan `CHECK` constraints PostgreSQL. |
| **AC-15** | **PASS** | Chatbot & seluruh 4 titik integrasi AI dipertahankan dan lulus E2E + backend tests. |
| **AC-16** | **PARTIAL** *(Backend/RPC PASS, Live DB BLOCKED)* | 20/hari WIB + reservasi atomik RPC + pemisahan Demo lulus Supertest & static audit. |
| **AC-17** | **PARTIAL** *(RLS/Repo PASS, Live DB BLOCKED)* | `ai_conversations`/`ai_messages` dengan RLS + pagination + mode in-memory saat nonaktif. |
| **AC-18** | **PASS** | Manipulasi header frontend `X-MG-Consent-Ai` ditolak backend jika consent DB `false`. |
| **AC-19** | **PASS** | `AI_DATA_POLICY=demo_only` memblokir `mode: 'local'` (`0` outbound calls, `0` kuota terpotong). |
| **AC-20** | **PASS** | `LegalModals.tsx` jujur, faktual, zero klaim absolut menyesatkan, lulus unit & E2E. |
| **AC-21** | **PASS** | `REAL_SECRET_HITS=0`, `supabaseClient.ts` memblokir `sb_secret_`, `.env` di `.gitignore`. |
| **AC-22** | **PASS** | Desain FigCraft, 10 palet, Light/Dark/System lulus `phase2-ui-and-theming.spec.ts`. |
| **AC-23** | **PASS** | Popup *Panduan MarginGuard* lulus `phase24-ux-privacy.spec.ts`. |
| **AC-24** | **PASS** | Seluruh grafik & empty state jujur lulus `phase24-ux-privacy.spec.ts` & `phase3-auth-and-security.spec.ts`. |
| **AC-25** | **PASS** | 0 overflow di 5 viewport (`1440/1280/768/390/360px`), 0 console error, 6 screenshot terverifikasi. |
| **AC-26** | **PASS** | 3 file SQL migrations + seluruh 18 dokumen Phase 3 lengkap. |
| **AC-27** | **PARTIAL** *(Static/Mock PASS, Live DB BLOCKED)* | Audit statis RLS & Supertest IDOR lulus; uji pen-test DB live menunggu Supabase cloud. |
| **AC-28** | **PASS** | Seluruh uji lokal/E2E lulus 100%; seluruh uji yang terblokir cloud terdokumentasi jujur. |
| **AC-29** | **PASS** | Prosedur `pg_dump`, staging restore, recovery, & keterbatasan Free Plan di `BACKUP_AND_RECOVERY.md`. |
| **AC-30** | **CONDITIONAL (READY AFTER CLOUD SETUP)** | **Rekomendasi Closed Beta:** Kode & arsitektur **SIAP**, tetapi **HOLD invite UMKM nyata** sampai Bagian A & B pada [`CLOSED_BETA_CHECKLIST.md`](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/CLOSED_BETA_CHECKLIST.md) (setup Supabase + live RLS User A vs B) lulus 100%. |

---

## 17. Persiapan Menuju Phase 4

1. Hubungkan project Supabase cloud (`ap-southeast-1`), jalankan 3 migrasi, dan selesaikan uji live User A vs User B + sinkronisasi 2 browser.
2. Siapkan deployment beta ber-HTTPS (frontend + backend terkelola), CORS production origin, dan SMTP kustom untuk email autentikasi.
3. Jadwalkan backup `pg_dump` rutin dan pantau Supabase Logs + backend metrics (tanpa dashboard admin).
4. Lakukan tinjauan UU PDP Indonesia & evaluasi penyedia AI berbayar sebelum mempertimbangkan `AI_DATA_POLICY=production` atas persetujuan eksplisit pengelola.
