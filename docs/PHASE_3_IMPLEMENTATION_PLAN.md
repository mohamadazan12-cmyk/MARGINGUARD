# MarginGuard — Phase 3 Implementation Plan & Baseline Audit

**Project:** MarginGuard (Tim MUDAY)  
**Branch:** `phase-3/database-auth-security`  
**Audit Date:** 2026-12-07  
**Baseline Commit:** `689ee19` (berisi `6e1963b feat: complete Phase 2 final feature refinement`)  
**Status Phase 3.0:** PASS

---

## 1. Kondisi Baseline & Verifikasi Awal

### 1.1 Git & Environment Audit
- **Branch aktif:** `phase-3/database-auth-security` (working tree bersih sebelum mulai Phase 3).
- **Runtime:** Node.js `v24.18.0`, npm `12.2.0`.
- **Tooling lokal:** `supabase` CLI dan `docker` tidak terpasang di mesin lokal; belum ada kredensial Supabase (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`) pada `.env`.
- **Blocker eksternal teridentifikasi:** Kredensial/project Supabase cloud dan konfigurasi email provider belum tersedia. Seluruh implementasi kode, skema SQL, RLS policy, RPC atomik, pengujian mock/terkendali, dan panduan setup diselesaikan secara penuh; pengujian yang membutuhkan koneksi database Supabase cloud nyata akan ditandai secara jujur sebagai `BLOCKED` sampai user mengisi kredensial project Supabase dan menjalankan migrasi SQL.

### 1.2 Baseline Quality Gates (Sebelum Perubahan Phase 3)
| Check | Perintah | Hasil Aktual |
|---|---|---|
| Lint (backend + frontend) | `npm run lint` | **PASS** (0 error, 0 warning) |
| Typecheck (backend + frontend) | `npm run typecheck` | **PASS** (0 error) |
| Backend unit/integration tests | `npm run test --workspace backend` | **PASS** (2 berkas, 21/21 tes lulus) |
| Frontend unit/component tests | `npm run test --workspace frontend` | **PASS** (8 berkas, 56/56 tes lulus) |
| Production build | `npm run build` | **PASS** (frontend `dist/assets/index-*.js` 166.81 kB / gzip 44.31 kB, `charts-*.js` 418.22 kB lazy-split, selesai 10.88s) |
| Dependency security audit | `npm audit --omit=dev` | **PASS** (0 vulnerabilities) |
| Baseline E2E (sebelum Phase 3) | Playwright (`marginguard.spec.ts`, `phase2-ui-and-theming.spec.ts`) | **PASS** (27/27 aktif lulus, 1 skipped viewport mobile) |

### 1.3 Audit Fitur Baseline (REV-01 s.d. REV-25)
Seluruh fitur terverifikasi hadir dan harus tetap dipertahankan tanpa regresi:
- Dashboard (`DashboardPage.tsx`) + tombol AI langsung ke `/app/asisten` + tombol Panduan Penggunaan (`QuickGuideModal.tsx`) khusus di Dashboard.
- Bahan & Pembelian (`IngredientsPage.tsx`) + tab **Riwayat Pembelian** (Hari ini, 7 Hari, 30 Hari, Kustom + grafik lazy + tabel tersembunyi default).
- Produk & Resep (`ProductsPage.tsx`) + Smart HPP Engine (`domain/hpp.ts`, `domain/units.ts`, `domain/math.ts`).
- Keuangan (`FinancialsPage.tsx`) — Laba Operasional vs Arus Kas Bersih + Tambah Modal Usaha & Ambil Uang Pribadi + metode bayar **Tunai, Transfer, dan QRIS**.
- Harga Pangan (`MarketPage.tsx`) — PIHPS Bank Indonesia 7/30/90 hari tanpa fabrikasi data + tanpa toggle demo per komoditas.
- Profit Risk Radar (`RiskRadarPage.tsx`) — card ringkas + expand `Detail`, penjelasan AI inline di dalam card + toast + badge `Sudah dijelaskan AI`, card hasil AI collapsible, dan strip cakupan bahan interaktif (`Pantau Harga Pasar`, `Pantau Tren Saja`, `Catat Manual`).
- Decision Simulator (`SimulatorPage.tsx`) — baseline terkunci, grafik sensitivitas, dan perbandingan AI.
- Asisten AI (`AiAnalystPage.tsx`) — multi-sesi chat, pertanyaan rekomendasi per profil, kuota harian WIB.
- Pengaturan (`SettingsPage.tsx`) — 10 palet warna + Light/Dark/System, privasi AI, Kebijakan Privasi & Ketentuan AI (`LegalModals.tsx`).
- Mode Demo (*Mi Ayam Putra* & *Kedai Es Teh Bu Rani*) terisolasi penuh.

---

## 2. Audit & Klasifikasi Seluruh Penggunaan `localStorage`

| Key / Mekanisme Saat Ini | Lokasi Sumber | Klasifikasi Phase 3 | Keputusan Arsitektur |
|---|---|---|---|
| `marginguard:v2:state` (profil `mode: 'local'`) | `LocalStorageAppRepository` (`localStorageRepository.ts`, `AppProvider.tsx`) | **1. Data Bisnis -> Migrasi ke Supabase** | Mode **Usaha Saya** dipindahkan sepenuhnya ke Supabase PostgreSQL (`SupabaseBusinessRepository`) dengan RLS. Data lokal lama terdeteksi otomatis & ditawarkan migrasi opsional yang idempoten. |
| `marginguard:v2:state` (profil `mode: 'demo'`) | `LocalStorageAppRepository`, `demoSeeds.ts` | **3. Data Demo -> Tetap Lokal** | Tetap disimpan pada `LocalDemoRepository` terisolasi (`marginguard:v2:demo-state` + kompatibilitas baca key lama) agar Demo berjalan cepat tanpa login dan tidak pernah menyentuh Supabase. |
| `marginguard:v2:quarantine:*` | `localStorageRepository.ts` | **3. Data Demo / Recovery Lokal** | Tetap digunakan khusus untuk karantina JSON demo/legacy yang korup. |
| `marginguard:v2:ai-sessions:<bizId>`, `marginguard:v2:ai-history:<bizId>` | `AppProvider.tsx` | **1 (Usaha Saya) & 3 (Demo)** | Untuk **Usaha Saya**: dimigrasikan ke tabel `ai_conversations` & `ai_messages` (opt-in, RLS, pagination). Untuk **Mode Demo**: tetap lokal terpisah per profil demo. |
| `marginguard:v2:ai-consent`, `marginguard:v2:ai-history-optin` | `AppProvider.tsx` | **1. Persetujuan -> Migrasi ke Supabase (`privacy_consents`)** | Untuk pengguna terautentikasi disimpan di tabel `privacy_consents` dengan versi kebijakan & timestamp pemberian/pencabutan. Default tetap `false` (nonaktif). |
| `marginguard:v2:ai-client-id` | `apiClient.ts` | **4. Data Sementara / Identitas Sesi Demo** | Tidak lagi dipercaya sebagai identitas kuota akun nyata; akun nyata menggunakan JWT Supabase terverifikasi server-side. Untuk Demo, backend menggabungkan IP + sesi demo + rate limit ketat. |
| `marginguard:v2:appearance` | `theme/appearance.ts` | **2. Preferensi Tampilan -> Tetap Lokal** | Tetap di `localStorage` agar tema Light/Dark/System + 10 palet anti-flash saat page load. |
| `marginguard:v2:sidebar_collapsed` | `AppShell.tsx` | **2. Preferensi Tampilan -> Tetap Lokal** | Tetap di `localStorage` (preferensi layout perangkat). |
| Session Auth (`sb-*-auth-token`) | `@supabase/supabase-js` | **5. Session Autentikasi -> Supabase SDK** | Dikelola penuh oleh Supabase JS SDK (auto-refresh, `onAuthStateChange`, signOut cleanup). Tidak membuat token/session buatan sendiri. |

---

## 3. Rencana Eksekusi Berurutan (Phase 3.1 – 3.14)

1. **Phase 3.1 — Supabase Setup & Environment:** Instalasi `@supabase/supabase-js` (frontend & backend), `.env.example` frontend & backend, validasi env startup non-crashing dengan pesan informatif, dan proteksi secret key strictly backend-only.
2. **Phase 3.2 & 3.5 — Database Schema, Migrations & RLS:** Pembuatan `supabase/migrations/0001_initial_schema.sql`, `0002_rls_policies.sql`, dan `0003_atomic_rpc_functions.sql` (20 tabel 3NF, UUID PK, composite ownership FK pencegah relasi lintas akun, NUMERIC presisi uang/kuantitas, indeks, trigger `updated_at`, RLS `FORCE ROW LEVEL SECURITY` deny-by-default, dan RPC atomik).
3. **Phase 3.3 — Authentication & Account Management:** `AuthProvider` terintegrasi Supabase Auth, halaman `/masuk`, `/daftar`, `/lupa-password`, `/reset-password`, `/auth/callback`, proteksi route + validasi redirect (anti open-redirect), onboarding idempoten usaha kosong, ubah password, dan hapus akun terotorisasi server-side (`POST /api/account/delete` dengan verifikasi ulang password).
4. **Phase 3.4 — Mode Usaha Saya & Mode Demo:** Dual jalur Landing Page (*Usaha Saya: Masuk / Daftar* vs *Mode Demo: Coba Demo*), isolasi total state/cache/in-flight abort antar mode dan antar akun, serta kemampuan pengguna login mencoba demo dan kembali ke Usaha Saya tanpa pencampuran data.
5. **Phase 3.6 — Cloud Repository & Legacy Migration:** `SupabaseBusinessRepository` terhubung penuh ke seluruh tabel bisnis & RPC atomik + `LocalDemoRepository` terisolasi + alur deteksi & impor data LocalStorage lama secara opsional, tervalidasi, dan idempoten (`migration_records`).
6. **Phase 3.7, 3.8 & 3.11 — Backend Auth, Account Quota, AI Privacy & Hardening:** Middleware verifikasi JWT Supabase (`authMiddleware`), kuota AI harian per akun (20/hari WIB, reservasi atomik via DB RPC + fallback in-memory untuk mode uji), pembatasan khusus Demo AI (IP + kuota demo terpisah), `AI_DATA_POLICY` fail-closed (`demo_only` | `restricted` | `production`), allowlist privacy filter (`aiPrivacyFilter.ts`), cache terpartisi per `userId + mode + policy + businessId + fingerprint`, sanitasi log, CORS allowlist, dan audit keamanan OWASP.
7. **Phase 3.9 & 3.10 — Cloud Chat History, Consent Management & Legal Docs:** Migrasi riwayat percakapan & 3 persetujuan terpisah (`privacy_policy`, `ai_external_processing`, `ai_chat_history`) ke Supabase + pembaruan jujur `PrivacyPolicyModal` & `AiTermsModal` (bebas klaim absolut palsu).
8. **Phase 3.12, 3.13 & 3.14 — UI/UX Polish, Comprehensive Testing & Full Documentation:** Verifikasi seluruh skenario A–I (unit, integrasi, simulasi RLS & keamanan backend, privasi payload AI, E2E desktop/mobile), pembaruan seluruh dokumen teknis & panduan setup Supabase, backup/recovery, checklist Closed Beta, dan `PHASE_3_FINAL_REPORT.md`.
