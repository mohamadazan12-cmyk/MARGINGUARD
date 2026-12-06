# MarginGuard 2.0 — Phase 2 Implementation Report

**Proyek:** MarginGuard 2.0 — Tim MUDAY (TECHCOMFEST 2027)  
**Baseline Freeze:** `v2.0.0-phase1-freeze` (`cde0cb4`)  
**Branch:** `phase-2/ui-redesign-and-theming`

---

## 1. Ringkasan Implementasi

Phase 2 mengubah antarmuka fungsional sementara Phase 1 menjadi web application kompetisi bertaraf produk SaaS profesional dengan identitas visual original **Ink & Cobalt**, dukungan penuh **Light / Dark / System Mode**, **10 palet warna personalisasi**, app shell desktop dengan sidebar collapsible, adaptasi mobile yang ringkas dan nyaman disentuh, animasi masuk CSS ringan, serta optimasi performa nyata melalui lazy-loading komponen grafik — **tanpa menyentuh atau merusak satu pun business logic Phase 1 Feature Freeze**.

---

## 2. Appearance System & Semantic Tokenization

- Membuat [appearance.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/theme/appearance.ts) untuk konfigurasi 10 palet, persistensi lokal terisolasi (`marginguard:v2:appearance`), reset ke default (`Light + Ink & Cobalt`), serta sinkronisasi real-time preferensi perangkat (`matchMedia`) dan lintas tab.
- Menambahkan inline pre-paint anti-flash script di [index.html](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/index.html) sehingga first paint langsung memakai mode dan palet tersimpan tanpa flash.
- Menulis ulang [tokens.css](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/styles/tokens.css) dengan matriks lengkap 20 kombinasi (`10 palet × Light/Dark`) serta token semantik status yang konsisten.
- Menulis ulang [index.css](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/styles/index.css) dengan aturan tipografi, `.mg-input`/`.mg-select`, safe-area mobile, dan keyframe entrance animation ringan yang menghormati `prefers-reduced-motion`.
- Audit menyeluruh seluruh `frontend/src/` memastikan **0 sisa kelas hardcoded Light-only atau emerald brand** (`bg-white`, `bg-slate-*`, `bg-emerald-*`, dll.).

---

## 3. Perubahan App Shell & Navigasi

Di [AppShell.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/AppShell.tsx):
- **Desktop Sidebar Collapsible/Expandable:** Dapat diciutkan (`252px` → `72px`) dengan tombol `btn-toggle-sidebar`, persistensi lokal (`marginguard:v2:sidebar_collapsed`), indikator aktif tegas (`--primary-soft` + `--primary-text`), badge counter risiko belum dibaca, dan tooltip label saat diciutkan.
- **Relokasi Toast Notifikasi:** Memindahkan toast dari kanan-atas (yang sebelumnya menutupi tombol aksi header pada UAT Phase 1) ke **kanan-bawah di desktop (`bottom-5 right-5`)** dan **di atas bottom nav pada mobile (`bottom-20`)** sehingga tidak pernah menghalangi tombol utama.
- **Compact Mobile Header & Safe-Area Bottom Nav:** Menghapus duplikasi nama profil di header mobile (menampilkan monogram `MG` + selector profil bersih + tombol Pengaturan), serta mempertahankan maks 5 tab bawah (`Dashboard`, `Produk`, `Risiko`, `Keuangan`, `Lainnya`) dengan `env(safe-area-inset-bottom)` dan menu `Lainnya` bottom sheet berdukungan `Escape`.
- **Workspace Lebar Efisien:** Kontainer utama diperluas ke `max-w-[1380px]` dengan padding responsif agar data finansial dan grafik memanfaatkan ruang layar secara seimbang.

---

## 4. Ringkasan Redesign Seluruh 12 Halaman

| Halaman | File | Penyempurnaan Utama Phase 2 |
|---|---|---|
| **Landing** | [LandingPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/LandingPage.tsx) | Hero editorial ringkas (bukan hero berlebihan) + panel terstruktur *"Tiga Pertanyaan yang Dijawab"*, 4 kartu alur keputusan, CTA Demo Putra / Bu Rani / Profil Kosong dalam tema Ink & Cobalt. |
| **Onboarding** | [OnboardingPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/OnboardingPage.tsx) | Form profil usaha bersih berbasis `.mg-input`/`.mg-select`, progressive disclosure wilayah PIHPS & target margin, 100% adaptif Light/Dark. |
| **Dashboard** | [DashboardPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/DashboardPage.tsx) | Hierarki kompetisi jelas: Konteks & segmented period filter → 6 KPI keuangan (`tabular-nums`, badge status non-warna) → spotlight **Profit Risk Radar** ber-accent bar → grafik tren lazy-loaded (`DashboardTrendChart`) + kontribusi produk dengan progress bar → sinyal kesehatan & kartu on-demand **MarginGuard AI**. |
| **Bahan & Pembelian** | [IngredientsPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/IngredientsPage.tsx) | Kartu bahan mudah dipindai, pencarian cepat + penghitung bahan aktif, badge `Pantau Otomatis` vs `Catat Harga Sendiri`, label *"Harga terakhir belum diperbarui"*, preview harga satuan otomatis dalam aksen tema, seluruh modal adaptif 20 tema. |
| **Produk & Resep** | [ProductsPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/ProductsPage.tsx) | Subjudul penjelasan HPP awam, 4 metrik utama dalam tile bersih, tabel rincian resep dengan badge cara pantau, disclosure cakupan pasar BR17, kalkulator target margin & modal konfirmasi hapus. |
| **Harga Pangan** | [MarketPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/MarketPage.tsx) | Penambahan input **pencarian komoditas** cepat di daftar 21 komoditas PIHPS, filter Terkait/Semua, status kesegaran jujur, grafik riwayat lazy-loaded (`MarketHistoryChart`), dan tabel data aksesibel. |
| **Profit Risk Radar** | [RiskRadarPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/RiskRadarPage.tsx) | Halaman inovasi utama: evidence strip cakupan bahan & kejujuran non-24 jam, segmented filter, kartu risiko ber-border severity kiri (`4px`), 4 kotak dampak (HPP aktual→proyeksi, margin, laba/porsi, dampak harian), 4 tombol penyelesaian + integrasi Decision Simulator & AI. |
| **Keuangan** | [FinancialsPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/FinancialsPage.tsx) | Filter periode & pencarian terpadu, 4 KPI pemisah Laba vs Kas, 4 tab kategori transaksi, tabel dengan scroll terkontrol & tombol `Edit`/`Hapus` yang jelas, serta 5 modal pencatatan/koreksi/hapus adaptif tema. |
| **Decision Simulator** | [SimulatorPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/SimulatorPage.tsx) | Panel **Kondisi Awal Terkunci** menonjol (`--primary-soft`), hingga 3 kartu skenario dengan ranking `#1/#2/#3`, slider stres bahan adaptif aksen tema, kotak **Minimal Penjualan agar Keuntungan Tetap Sama**, grafik sensitivitas lazy-loaded (`SimulatorSensitivityChart`), dan arsip skenario tersimpan. |
| **MarginGuard AI** | [AiAnalystPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/AiAnalystPage.tsx) | Identitas editorial MarginGuard (bukan kloning chatbot generik): strip konteks angka mesin aktif, privasi & toggle riwayat opsional, 4 kategori pertanyaan rekomendasi, composer responsif 360px, thread percakapan dengan timestamp, peringatan data berubah, dan konfirmasi hapus. |
| **Pengaturan & Tampilan** | [SettingsPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/SettingsPage.tsx) | Menu baru **Tampilan** ([AppearanceSettingsPanel.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/components/AppearanceSettingsPanel.tsx)) dengan Light/Dark/System + 10 kartu preview palet + reset bawaan, profil aktif, reset demo terisolasi, status layanan backend bersih (tanpa nama model/kredensial), dan privasi AI. |
| **NotFound** | [NotFoundPage.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/NotFoundPage.tsx) | Halaman 404 konsisten dengan token tema aktif. |

---

## 5. UX Writing & Bahasa UMKM

Seluruh penyederhanaan bahasa UMKM Phase 1 dipertahankan dan diperkuat tanpa jargon teknis yang membingungkan:
- `Cara Memantau Harga` (`Catat Harga Sendiri` / `Pantau Harga Otomatis`), `Kondisi Awal (Baseline)`, `Perkiraan Margin Keuntungan`, `Minimal Penjualan agar Keuntungan Tetap Sama`, `Analisis MarginGuard AI` vs `Analisis Otomatis Sederhana`, *"Harga terakhir belum diperbarui"*, serta penjelasan HPP (*"HPP adalah biaya untuk menghasilkan satu porsi produk"*).
- Tidak ada istilah teknis mentah (`HTTP 429`, nama model Gemini, endpoint API, stack trace) pada antarmuka pengguna biasa.

---

## 6. Entrance Animation

- Mengimplementasikan animasi CSS ringan (`.mg-page-enter`, `.mg-stagger-1..4`) berbasis GPU (`opacity` + `translateY(5px)` selama `200ms`, jeda stagger `35ms` pada 4 grup teratas Dashboard).
- Tidak menambahkan library animasi eksternal, tidak mengulang saat filter periode diubah, 0 CLS, dan otomatis mati pada `prefers-reduced-motion: reduce`.
- Animasi internal Recharts dinonaktifkan (`isAnimationActive={false}`) agar grafik langsung tampil penuh dan responsif tanpa jeda gambar garis.

---

## 7. Daftar File yang Dibuat & Diubah

### File Baru
- `frontend/src/theme/appearance.ts`
- `frontend/src/components/AppearanceSettingsPanel.tsx`
- `frontend/src/components/charts/DashboardTrendChart.tsx`
- `frontend/src/components/charts/MarketHistoryChart.tsx`
- `frontend/src/components/charts/SimulatorSensitivityChart.tsx`
- `frontend/src/tests/appearance.test.ts`
- `e2e/phase2-ui-and-theming.spec.ts`
- `docs/DESIGN_SYSTEM.md`, `docs/PHASE_2_IMPLEMENTATION_REPORT.md`, `docs/PHASE_2_TESTING_REPORT.md`, `docs/PHASE_2_PERFORMANCE_REPORT.md`, serta bukti visual di `docs/phase-2-screenshots/`

### File Dimodifikasi (Visual Layer Only)
- `frontend/index.html`
- `frontend/src/styles/tokens.css`, `frontend/src/styles/index.css`
- `frontend/src/app/App.tsx`, `frontend/src/app/AppShell.tsx`
- `frontend/src/components/ui.tsx`, `frontend/src/components/AiExplainDrawer.tsx`
- Seluruh 12 file di `frontend/src/pages/*`
- `docs/DEVELOPMENT_PROGRESS.md`, `docs/UX_HANDOFF.md`

### Business Logic & Kontrak Phase 1 yang Dipertahankan 100% Utuh (Tidak Dimodifikasi)
- `frontend/src/domain/*` (Smart HPP, konversi satuan, Financial Engine, Profit Risk Radar, Decision Simulator, AI Context Builder)
- `frontend/src/repositories/*` (LocalStorage repository, demo seeds Putra & Bu Rani, isolasi profil)
- `frontend/src/services/apiClient.ts` & `frontend/src/app/AppProvider.tsx`
- Seluruh `backend/src/*` (Gemini adapter, factual validator, cache, rate limiter, deduplication, fallback, PIHPS market proxy)
- `docs/PRD.md` (SHA-256 diverifikasi identik: `24EAF5CFDEE718D5BFD032191452A70788008095978AF052A344A49372BEF328`)
