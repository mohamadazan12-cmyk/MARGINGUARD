# MarginGuard 2.0 — Phase 2.4 UX, Functional & Privacy Refinement Report

**Tanggal:** 7 Desember 2026  
**Tim:** MUDAY — TECHCOMFEST 2027  
**Branch:** `fixfitur` *(berbasis checkpoint `dd06d60` — tanpa commit/push/merge/deploy otomatis)*  
**Status Target:** **MARGINGUARD 2.0 — PHASE 2.4 UX & PRIVACY REFINEMENT COMPLETE, READY FOR PHASE 3: DATABASE, AUTHENTICATION & SECURITY.** *(Belum berstatus production-ready publik sebelum prasyarat Phase 3 dipenuhi.)*

---

## 1. Ringkasan Setiap Revisi (`REV-15` s.d. `REV-22`)

| ID | Fokus Revisi | Status | Ringkasan Implementasi Aktual |
|---|---|---|---|
| **REV-15** | Human-Centered UX, Feedback & Closure | **PASS** | Penguatan Gulf of Execution (subjudul ringkas 1–2 kalimat pada Dashboard & halaman utama, contoh nominal & catatan input pada Keuangan, empty state dengan tombol langkah berikutnya) serta Gulf of Evaluation & Closure (toast konsisten saat tambah/ubah/hapus data, catat penjualan/pembelian/modal/dana pribadi, simpan pengaturan, hapus chat AI, dan ubah tema/palet/reset tampilan). |
| **REV-16** | Quick Guide Popup (*Panduan MarginGuard*) | **PASS** | Ikon buku ringkas (`BookOpen`, tooltip `"Panduan Penggunaan"`) pada header sidebar desktop, floating rail collapsed, dan header mobile tanpa menambah menu sidebar/halaman baru. Modal terpusat di desktop & bottom sheet responsif di mobile, backdrop 100% viewport (via portal), tutup via X/Escape/backdrop, tidak muncul otomatis, memuat seluruh 9 fitur + subfitur + navigasi langsung 1-klik. |
| **REV-17** | Privacy Policy, Ketentuan AI & Proteksi Data | **PASS** | Modal **Kebijakan Privasi** & **Ketentuan Penggunaan Asisten AI** dapat diakses dari halaman **Pengaturan**, **footer Landing Page**, dan kotak privasi **Asisten AI** (0 menu sidebar tambahan). Tanpa klaim keamanan tak terbukti. Persetujuan profil lokal nonaktif secara bawaan (*opt-in*). Guard backend `AI_ALLOW_LOCAL_LIVE=false` memblokir pengiriman data usaha lokal nyata ke Gemini Free Tier (**0 outbound call**, **0 kuota terpotong**). Sanitasi token rahasia tidak disengaja (`AIza...`, `sk-...`, `Bearer ...`) pada klien sebelum kirim. |
| **REV-18** | AI Usage & Account-Based Quota | **PASS** | Istilah teknis (`Fallback`, `provider`, `API request`, `rate limit`, `device-based quota`, `pihps_aggregator`, `unchecked`) dibersihkan dari tampilan pengguna; pesan ketidaksediaan transparan: *"Asisten AI sedang tidak tersedia. Anda masih dapat menggunakan analisis otomatis MarginGuard."* Kuota aktual `20` pesan/hari (reset `00.00 WIB` Asia/Jakarta) disinkronkan di seluruh 4 titik integrasi AI lewat `AppProvider`, bertahan saat reload/hapus chat/ganti tema, tidak berkurang saat gagal/otomatis. Abstraksi `resolveQuotaSubject(req, resolveAuthenticatedUserId?)` siap dipakai autentikasi Phase 3 tanpa klaim palsu lintas perangkat hari ini. |
| **REV-19** | Remove Global Search | **PASS** | Input/tombol `"Cari fitur atau bahan..."`, shortcut `Ctrl/Cmd+K`, dialog quick-jump, state, dan import terkait dihapus penuh dari `AppShell.tsx`. Pencarian lokal pada **Bahan & Pembelian**, **Keuangan**, dan **Harga Pangan** dipertahankan dan diverifikasi tetap berfungsi. |
| **REV-20** | AI Chatbot Experience | **PASS** | Container percakapan bergulir khusus (`max-h-[540px] overflow-y-auto overscroll-contain`) dengan urutan natural (pesan lama di atas, pesan baru di bawah), smart auto-scroll khusus dalam container (tidak menggulir seluruh halaman & berhenti memaksa scroll saat pengguna membaca pesan lama), tombol mengambang **"Lihat Pesan Terbaru"**, serta drawer/modal **"Riwayat Chat"** (lihat sesi terdahulu, buka ulang sesi, mulai **Percakapan Baru**, hapus sesi satuan, hapus semua dengan konfirmasi, hormati toggle penyimpanan OFF = in-memory saja, terisolasi per profil). |
| **REV-21** | Penyederhanaan Istilah Keuangan | **PASS** | Istilah `"Modal / Prive"` diganti menjadi **Modal & Dana Pribadi** dengan dua pilihan eksplisit: **Tambah Modal Usaha** (penjelasan + contoh Rp500.000) dan **Ambil Uang untuk Keperluan Pribadi** (penjelasan + contoh Rp100.000). Aturan akuntansi BR09 tetap 100% utuh: modal ≠ pendapatan penjualan, pengambilan pribadi ≠ biaya operasional, keduanya hanya memengaruhi arus kas bersih tanpa mengubah laba operasional maupun transaksi historis. |
| **REV-22** | Chart & Visualization Audit | **PASS** | Root cause grafik Harga Pangan yang macet ditemukan dan diperbaiki penuh. Seluruh grafik (`MarketHistoryChart`, `DashboardTrendChart`, `SimulatorSensitivityChart`) diperkeras dengan `min-w-0`, numeric `height` pada `ResponsiveContainer`, sanitasi null/NaN/sorting, domain sumbu-Y berpading adaptif, format sumbu `<1000`/ribuan/jutaan/negatif, empty state jujur (0 data palsu), dan diverifikasi pada Light/Dark + 10 palet + 5 viewport. |

---

## 2. Root Cause Setiap Masalah

1. **REV-15 (Gap Evaluasi & Penutupan Aksi):** Beberapa aksi seperti penggantian mode tema/palet pada `AppearanceSettingsPanel.tsx` dan penghapusan riwayat percakapan AI belum memberi toast penutupan (*closure*); empty state pada tab Keuangan belum menyediakan tombol langkah selanjutnya; halaman Dashboard belum menampilkan kalimat ringkas peran halaman bagi pengguna baru.
2. **REV-16 (Panduan Fitur Terintegrasi):** Pengguna UMKM baru belum memiliki ringkasan cepat seluruh 9 fitur dan titik masuknya tanpa menambah beban menu sidebar.
3. **REV-17 (Transparansi Privasi & Risiko Gemini Free Tier):** Belum ada dokumen Kebijakan Privasi & Ketentuan Penggunaan AI yang mudah diakses di aplikasi; selain itu `POST /api/ai/analyze` sebelumnya tetap mengirim konteks `mode: 'local'` ke `GeminiAdapter` saat `AI_ENABLED=true`, berisiko meneruskan data usaha nyata lokal ke Gemini Free Tier.
4. **REV-18 (Jargon Teknis & Kesiapan Kuota Akun):** `AiAnalystPage.tsx` masih memuat kata `"per perangkat • Fallback"`, `SettingsPage.tsx` menampilkan `"pihps_aggregator"` & `"unchecked"`, `openAiCompatibleAdapter.ts` menampilkan `"AI_ENABLED=false"` & `"fallback"`, dan `routes/ai.ts` belum memiliki abstraksi resolver identitas akun terverifikasi untuk migrasi Phase 3.
5. **REV-19 (Pencarian Global Redundan):** Tombol `"Cari fitur atau bahan..."` + shortcut `Ctrl+K` di `AppShell.tsx` menambah kompleksitas navigasi header yang tidak dibutuhkan karena setiap katalog sudah memiliki pencarian lokal.
6. **REV-20 (Pengalaman Percakapan Chatbot):** Thread chat sebelumnya menumpuk langsung di aliran dokumen halaman tanpa viewport chat khusus, tanpa auto-scroll terisolasi, tanpa tombol *"Lihat Pesan Terbaru"*, dan hanya menyimpan satu daftar linear tanpa switcher sesi **"Riwayat Chat"**.
7. **REV-21 (Istilah Akuntansi "Modal / Prive"):** Istilah *"Prive"* dan *"Setoran Modal Pemilik"* di `FinancialsPage.tsx` kurang intuitif bagi pelaku UMKM non-akuntansi dan tidak disertai contoh praktis nominal.
8. **REV-22 (Root Cause Grafik Harga Pangan Tidak Berjalan):**
   - **Penyebab Utama (`MarketPage.tsx:123-124`):** Kondisi `isShowingDemoSeries = activeBusiness.mode === 'demo' && demoSeriesForSelected.length > 0` selalu menimpa `liveHistory` pada profil demo Putra (`com_7`) dan Bu Rani (`com_21`) meskipun API PIHPS mengembalikan 20–63 titik data nyata. Akibatnya grafik terkunci pada 2 titik demo statis dan tombol `7 Hari / 30 Hari / 90 Hari` serta `Sinkronkan Referensi` terlihat tidak mengubah grafik sama sekali.
   - **Penyebab Ukuran Container (`MarketPage.tsx`, `MarketHistoryChart.tsx`, `DashboardTrendChart.tsx`, `SimulatorSensitivityChart.tsx`):** Grid child `lg:col-span-2` tidak memiliki `min-w-0` dan `<ResponsiveContainer height="100%">` di dalam `<Suspense>` berisiko mengukur lebar/tinggi awal tidak stabil.
   - **Penyebab Skala & Data (`MarketHistoryChart.tsx`):** Tidak adanya domain Y berpading membuat variasi harga sempit (mis. Rp37.350–Rp39.900) tampak datar; ketiadaan sanitasi null/NaN/sorting & penanganan 1 titik; serta formatter `<1.000` kurang akurat.
   - **Penyebab Test Mock (`e2e/phase2-ui-and-theming.spec.ts`):** Mock `/api/market/history` memakai `provenance: 'live_fresh'` dan field tidak lengkap sehingga gagal validasi `ObservationDtoSchema`.

---

## 3. Solusi yang Diimplementasikan

- **Quick Guide (`REV-16`) & Penghapusan Global Search (`REV-19`):**
  - Membuat [QuickGuideModal.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/components/QuickGuideModal.tsx) berisi seluruh 9 fitur utama & ringkasan subfitur dengan navigasi 1-klik yang langsung menutup modal.
  - Menghapus input global search, shortcut `Ctrl/Cmd+K`, dan state terkait di [AppShell.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/AppShell.tsx), menggantinya dengan ikon buku `BookOpen` (`title="Panduan Penggunaan"`) pada header sidebar desktop, rail collapsed, dan header mobile.
- **Privasi, Ketentuan AI & Guard Gemini Free Tier (`REV-17`):**
  - Membuat [LegalModals.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/components/LegalModals.tsx) (`PrivacyPolicyModal` & `AiTermsModal`) yang jujur, transparan, dan bebas klaim tak terbukti.
  - Menempatkan akses modal di [SettingsPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/SettingsPage.tsx), footer [LandingPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/LandingPage.tsx), dan kotak privasi [AiAnalystPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/AiAnalystPage.tsx).
  - Menambahkan env `AI_ALLOW_LOCAL_LIVE` (default `false`) di [backend/src/config/env.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/config/env.ts) & [backend/.env.example](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/.env.example), menegakkan blokir server-side di [backend/src/routes/ai.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/routes/ai.ts) untuk `mode === 'local'` pada Gemini Free Tier (`0` panggilan upstream, `0` kuota terpotong), serta redaksi kunci rahasia tak disengaja di [frontend/src/services/apiClient.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/services/apiClient.ts).
- **Penyederhanaan Jargon AI & Abstraksi Kuota Akun (`REV-18`):**
  - Menambahkan `resolveQuotaSubject(req, resolveAuthenticatedUserId?)` dan `scope: 'per_device' | 'authenticated_account'` di [backend/src/routes/ai.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/routes/ai.ts), [backend/src/services/aiCache.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/services/aiCache.ts), dan [backend/src/schemas/ai.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/schemas/ai.ts).
  - Membersihkan jargon di [geminiAdapter.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/adapters/geminiAdapter.ts), [openAiCompatibleAdapter.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/adapters/openAiCompatibleAdapter.ts), [SettingsPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/SettingsPage.tsx), dan [AiAnalystPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/AiAnalystPage.tsx).
  - Menyinkronkan `aiUserQuota` secara terpusat di [AppProvider.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/AppProvider.tsx) untuk keempat integrasi AI.
- **Chatbot Modern & Riwayat Sesi (`REV-20`):**
  - Menambahkan manajemen multi-sesi terisolasi per profil (`AiChatSession[]`, kunci `marginguard:v2:ai_sessions:${businessId}` dengan migrasi kompatibel dari kunci lama) di [AppProvider.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/AppProvider.tsx) yang tetap 100% in-memory saat `aiHistoryPersistEnabled` nonaktif.
  - Membangun viewport chat bergulir dengan auto-scroll pintar khusus container, tombol *"Lihat Pesan Terbaru"*, serta modal **"Riwayat Chat"** di [AiAnalystPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/AiAnalystPage.tsx).
- **Penyederhanaan Istilah Keuangan & Feedback HCI (`REV-21` & `REV-15`):**
  - Memperbarui [FinancialsPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/FinancialsPage.tsx) dengan pilihan **Tambah Modal Usaha** & **Ambil Uang untuk Keperluan Pribadi** lengkap penjelasan, contoh Rp500.000/Rp100.000, pencarian label bahasa Indonesia, dan empty state ber-CTA.
  - Menambahkan feedback toast penutupan pada perubahan tema/palet/reset di [AppearanceSettingsPanel.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/components/AppearanceSettingsPanel.tsx), simpan pengaturan, catatan modal/dana pribadi, serta hapus riwayat AI.
- **Perbaikan Grafik Harga Pangan & Audit Visualisasi (`REV-22`):**
  - Memprioritaskan data PIHPS aktual di [MarketPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/MarketPage.tsx) dengan switcher eksplisit *Data PIHPS Aktual* vs *Simulasi Demo*, tombol *Muat Ulang Grafik*, badge bahasa Indonesia, serta `historyReloadTick`.
  - Mengekstrak helper sanitasi murni di [chartUtils.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/components/charts/chartUtils.ts) dan memperkeras [MarketHistoryChart.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/components/charts/MarketHistoryChart.tsx), [DashboardTrendChart.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/components/charts/DashboardTrendChart.tsx), dan [SimulatorSensitivityChart.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/components/charts/SimulatorSensitivityChart.tsx).

---

## 4. Daftar File yang Diubah & Ditambahkan

### File Baru
- [frontend/src/components/QuickGuideModal.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/components/QuickGuideModal.tsx)
- [frontend/src/components/LegalModals.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/components/LegalModals.tsx)
- [frontend/src/components/charts/chartUtils.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/components/charts/chartUtils.ts)
- [frontend/src/tests/phase24-ux-privacy.test.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/tests/phase24-ux-privacy.test.tsx)
- [e2e/phase24-ux-privacy.spec.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/e2e/phase24-ux-privacy.spec.ts)
- [docs/UX_PRIVACY_REFINEMENT_REPORT.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/UX_PRIVACY_REFINEMENT_REPORT.md)
- `docs/phase-2.4-screenshots/` (9 bukti screenshot PNG)

### File Dimodifikasi
- **Backend:** [backend/.env.example](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/.env.example), [backend/src/config/env.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/config/env.ts), [backend/src/schemas/ai.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/schemas/ai.ts), [backend/src/services/aiCache.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/services/aiCache.ts), [backend/src/routes/ai.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/routes/ai.ts), [backend/src/app.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/app.ts), [backend/src/adapters/geminiAdapter.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/adapters/geminiAdapter.ts), [backend/src/adapters/openAiCompatibleAdapter.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/adapters/openAiCompatibleAdapter.ts), [backend/src/tests/ai.test.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/tests/ai.test.ts)
- **Frontend:** [frontend/src/app/AppShell.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/AppShell.tsx), [frontend/src/app/AppProvider.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/AppProvider.tsx), [frontend/src/components/ui.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/components/ui.tsx), [frontend/src/components/AppearanceSettingsPanel.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/components/AppearanceSettingsPanel.tsx), [frontend/src/components/charts/MarketHistoryChart.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/components/charts/MarketHistoryChart.tsx), [frontend/src/components/charts/DashboardTrendChart.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/components/charts/DashboardTrendChart.tsx), [frontend/src/components/charts/SimulatorSensitivityChart.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/components/charts/SimulatorSensitivityChart.tsx), [frontend/src/pages/AiAnalystPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/AiAnalystPage.tsx), [frontend/src/pages/DashboardPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/DashboardPage.tsx), [frontend/src/pages/FinancialsPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/FinancialsPage.tsx), [frontend/src/pages/LandingPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/LandingPage.tsx), [frontend/src/pages/MarketPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/MarketPage.tsx), [frontend/src/pages/SettingsPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/SettingsPage.tsx), [frontend/src/pages/SimulatorPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/SimulatorPage.tsx), [frontend/src/services/apiClient.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/services/apiClient.ts)
- **E2E & Dokumentasi:** [e2e/phase2-ui-and-theming.spec.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/e2e/phase2-ui-and-theming.spec.ts), [README.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/README.md), [docs/DEVELOPMENT_PROGRESS.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/DEVELOPMENT_PROGRESS.md), [docs/TESTING_REPORT.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/TESTING_REPORT.md), [docs/BUG_FIX_REPORT.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/BUG_FIX_REPORT.md), [docs/AI_INTEGRATION_REPORT.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/AI_INTEGRATION_REPORT.md)

---

## 5. Hasil Pengujian Aktual

Seluruh perintah verifikasi dari `package.json` telah dieksekusi langsung pada branch `fixfitur`:

| Perintah / Pengujian | Status | Hasil Aktual |
|---|---|---|
| `npm run typecheck` | **PASS** | `0 errors` (`backend` & `frontend`, TypeScript strict + `noUncheckedIndexedAccess`) |
| `npm run lint` | **PASS** | `0 errors, 0 warnings` (`backend` & `frontend` ESLint) |
| `npm run test` (Backend Vitest) | **PASS** | **20/20 passed** (`ai.test.ts`: 14 termasuk REV-17 Gemini Free Tier guard & REV-18 account-based quota resolver; `market.test.ts`: 6) |
| `npm run test` (Frontend Vitest) | **PASS** | **54/54 passed** across 8 files termasuk `phase24-ux-privacy.test.tsx` (5 tests: REV-16, REV-17, REV-19, REV-21, REV-22) |
| `npm run build` | **PASS** | `backend/dist/` & `frontend/dist/` terkompilasi penuh (`index` 172,19 kB / 45,30 kB gzip; chart & halaman tetap lazy-split) |
| `npm run test:e2e` (Playwright) | **PASS** | **39/39 active tests passed, 0 failed** (3 multi-viewport matrix intentionally skipped on `mobile-chromium` karena sudah berjalan di `desktop-chromium`), meliputi `desktop-chromium` (1440×900), `mobile-chromium` (390×844), matriks 5 viewport (`1440×900`, `1280×720`, `768×1024`, `390×844`, `360×800`), 20 kombinasi tema (10 palet × Light/Dark) + System Mode, `0` horizontal overflow, `0` page errors |
| `npm audit` & `npm audit --omit=dev` | **PASS** | **`found 0 vulnerabilities`** |
| Live Compiled Backend Smoke (`localhost:3124`) | **PASS** | `GET /api/market/history` (`com_7`, `province:Banten`, `30d`) → **20 titik PIHPS nyata** (`status=live_fresh`, terbaru `2026-12-04: Rp39.900/kg`); `POST /api/ai/analyze` dengan `mode: 'local'` pada Gemini Free Tier → `mode=rule_fallback`, `localPrivacyRestricted=True`, **`upstreamAttempts=0`**, **`userQuota.used=0`** |
| Bundle Secret Scan (`frontend/dist/assets/*.js`) | **PASS** | **`DIST_SECRET_HITS=0`** |

---

## 6. Bukti Screenshot Aktual (`docs/phase-2.4-screenshots/`)

Seluruh 9 screenshot berikut diambil langsung dari Playwright Chromium dan diverifikasi secara visual:

1. [01-quick-guide-desktop.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2.4-screenshots/01-quick-guide-desktop.png) — Quick Guide **Panduan MarginGuard** desktop (1440×900) dengan backdrop 100% viewport dan ikon `BookOpen` tanpa global search.
2. [02-quick-guide-mobile.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2.4-screenshots/02-quick-guide-mobile.png) — Quick Guide bottom sheet responsif pada viewport mobile (390×844).
3. [03-privacy-policy-modal.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2.4-screenshots/03-privacy-policy-modal.png) — Modal **Kebijakan Privasi MarginGuard** terbuka dari footer Landing Page.
4. [04-ai-terms-modal.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2.4-screenshots/04-ai-terms-modal.png) — Modal **Ketentuan Penggunaan Asisten AI** transparan tanpa klaim tak terbukti.
5. [05-ai-chatbot-and-quota.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2.4-screenshots/05-ai-chatbot-and-quota.png) — Viewport chat bergulir urutan natural (lama di atas, baru di bawah) dengan composer & pertanyaan rekomendasi mudah diakses.
6. [06-ai-history-drawer.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2.4-screenshots/06-ai-history-drawer.png) — Kartu kuota bebas jargon (`2/20 pesan`, `Aktif`) + modal **Riwayat Chat Asisten AI** (*Percakapan Baru*, daftar sesi, hapus satuan & semua).
7. [07-financials-modal-dana-pribadi.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2.4-screenshots/07-financials-modal-dana-pribadi.png) — Modal **Tambah Modal Usaha / Ambil Uang Pribadi** dengan penjelasan BR09 dan contoh Rp500.000 / Rp100.000.
8. [08-market-chart-light.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2.4-screenshots/08-market-chart-light.png) — Grafik Harga Pangan (Light Mode) menampilkan seri PIHPS aktual dengan domain Y adaptif, switcher `7/30/90 Hari` & *Data PIHPS Aktual / Simulasi Demo*.
9. [09-market-chart-dark.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2.4-screenshots/09-market-chart-dark.png) — Grafik Harga Pangan (Dark Mode) kontras tinggi dan responsif.

---

## 7. Dampak Terhadap Performa

- **Code Splitting Tetap Efisien:** `MarketHistoryChart` (`2,69 kB` / `1,27 kB` gzip), `DashboardTrendChart` (`3,21 kB` / `1,48 kB` gzip), `SimulatorSensitivityChart` (`2,42 kB` / `1,16 kB` gzip), dan `chartUtils` (`1,19 kB` / `0,60 kB` gzip) tetap dimuat secara lazy hanya saat rute terkait dibuka.
- **Pengurangan Overhead Shell:** Penghapusan fitur pencarian global (`REV-19`) meniadakan listener keyboard global `Ctrl/Cmd+K` dan komputasi `useMemo` daftar pencarian lintas bahan/produk di `AppShell.tsx`.
- **Nol Panggilan API Tambahan Saat Ubah Tema:** Pengujian Playwright `P2-02` memastikan pergantian seluruh 20 kombinasi tema (10 palet × Light/Dark) memicu **0 request jaringan** dan tidak mereset kuota AI maupun data usaha.
- **Nol Gangguan Scroll Halaman:** Auto-scroll chatbot (`REV-20`) hanya memanipulasi `scrollTop` milik container chat internal (`overscroll-contain`), menjaga `CLS = 0` dan responsivitas tetap halus.

---

## 8. Status Keamanan & Privasi

- **Perlindungan Data Usaha Nyata pada Gemini Free Tier (`REV-17`):** `AI_ALLOW_LOCAL_LIVE` bernilai `false` secara bawaan. Konteks profil lokal (`mode: 'local'`) ditahan di backend sebelum menyentuh Gemini API (**0 request keluar**, **0 kuota terpotong**) dan tetap memperoleh analisis otomatis deterministik.
- **Consent & Penyimpanan Riwayat Opt-In:** Kedua pengaturan (*persetujuan kirim data profil lokal ke AI* dan *simpan riwayat chat lokal*) **nonaktif secara bawaan**.
- **Audit 4 Integrasi AI:** Seluruh 4 payload (`health_analysis`, `risk_explanation`, `scenario_comparison`, `general_qa`) tidak mengirimkan kunci API, nama pemasok, data pelanggan, catatan pribadi, ataupun dump `LocalStorage`. Redaksi sisi klien juga menyaring accidental secret (`AIza...`, `sk-...`, `Bearer ...`) sebelum request keluar.
- **Kejujuran Klaim:** Tidak ada klaim *"100% aman"*, *"terenkripsi sepenuhnya"*, *"data tidak pernah dikirim"*, maupun klaim palsu kuota terverifikasi lintas perangkat sebelum login Phase 3 tersedia.
- **Dependensi & Bundle:** `npm audit` = **0 vulnerabilities**; `frontend/dist/assets/*.js` = **0 secret hits**.

---

## 9. Keterbatasan yang Masih Ada (Jujur & Terdokumentasi)

1. **Belum Ada Autentikasi & Database Cloud:** Data usaha masih tersimpan di `LocalStorage` browser perangkat lokal, sehingga belum tersinkron antar perangkat dan dapat hilang jika storage browser dibersihkan.
2. **Kuota Harian In-Memory Single-Instance:** `AiDailyUserQuotaTracker` dan `AiQuotaLimiter` masih tersimpan di memori proses backend tunggal; restart server mereset counter, dan kuota belum berlaku lintas perangkat secara terverifikasi sebelum login di Phase 3.
3. **Pembatasan AI Eksternal pada Profil Lokal:** Selama masih memakai Gemini Free Tier (`AI_ALLOW_LOCAL_LIVE=false`), profil usaha lokal hanya menggunakan analisis otomatis deterministik (live AI eksternal dibatasi untuk data demo sintetis).
4. **Sumber Harga Pangan Pihak Ketiga Tidak Resmi:** Data PIHPS diambil melalui agregator publik `harga-pangan.fly.dev` yang tidak selalu menyediakan seluruh kota/kabupaten (contoh: Kota Tangerang Selatan diarahkan ke Provinsi Banten).

---

## 10. Persyaratan Sebelum Rilis Publik

Aplikasi tahap ini **belum dinyatakan production-ready untuk rilis publik luas** sampai seluruh prasyarat berikut terpenuhi pada Phase 3:
1. Autentikasi pengguna penuh dan verifikasi sesi di backend.
2. Migrasi penyimpanan bisnis & riwayat percakapan ke database persisten (mis. Supabase PostgreSQL) dengan **Row-Level Security (RLS)** ketat per akun.
3. Koneksi resolver `resolveAuthenticatedUserId` ke middleware auth backend + penyimpanan kuota AI persisten di database/Redis agar kuota per akun berlaku lintas perangkat & tahan restart server.
4. Evaluasi dan pengaktifan layanan AI berbayar / enterprise dengan ketentuan pemrosesan data yang jelas sebelum mengubah `AI_ALLOW_LOCAL_LIVE=true` untuk data usaha nyata.
5. Pengujian keamanan & penetrasi dasar (auth bypass, IDOR/RLS isolation, HTTPS/CSP ketat) serta deployment produksi (`T39`).

---

## 11. Persiapan Menuju Phase 3 (`Database, Authentication & Security`)

Arsitektur yang sudah disiapkan pada Phase 2.4 agar transisi ke Phase 3 berjalan mulus tanpa rombak ulang:
- **Repository Abstraction:** `AppStateRepository` di frontend sudah memisahkan penyimpanan `LocalStorageAppRepository` sehingga adapter Supabase/API dapat ditambahkan tanpa mengubah domain engine (`hpp.ts`, `finance.ts`, `riskRadar.ts`, `simulator.ts`).
- **Account-Based Quota Plug-In:** `createApp({ resolveAuthenticatedUserId })` dan `resolveQuotaSubject()` di `backend/src/routes/ai.ts` sudah mendukung `scope: 'authenticated_account'` dan bucket `account:<verifiedUserId>` begitu middleware auth Phase 3 dipasang.
- **Struktur Multi-Sesi Chat:** `AiChatSession` (`id`, `businessId`, `title`, `entries`, `createdAt`, `updatedAt`) sudah siap dipetakan langsung ke tabel `ai_chat_sessions` / `ai_chat_messages` per `user_id` & `business_id` pada Phase 3.
- **Konfigurasi Lingkungan Terpisah:** `AI_ALLOW_LOCAL_LIVE` dan `AI_DAILY_USER_QUOTA` sudah terdokumentasi di `backend/.env.example` dan tervalidasi ketat lewat Zod di `backend/src/config/env.ts`.
