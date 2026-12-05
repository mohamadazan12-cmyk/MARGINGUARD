# MarginGuard 2.0 — UI/UX Designer Handoff (Siap PHASE 2)

Dokumen ini menjadi panduan integrasi desain visual final (PHASE 2 — pasca **`PHASE 1 FEATURE FREEZE`**) tanpa merusak logika domain, integrasi live MarginGuard AI (Gemini), persistensi, keamanan, maupun **16 skenario Playwright E2E** dan **51 skenario Final UAT** yang sudah hijau. Lihat pula [docs/FEATURE_FREEZE.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/FEATURE_FREEZE.md), [docs/PHASE_2_READINESS.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/PHASE_2_READINESS.md), dan [docs/FINAL_UAT_REPORT.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/FINAL_UAT_REPORT.md).

## 1. Batas Aman Modifikasi

- **JANGAN UBAH (Core Logic & Contracts)**:
  - `frontend/src/domain/*` (seluruh rumus BR01–BR25 dan skema Zod v4 ketat).
  - `frontend/src/repositories/*` (LocalStorage repository, demo seeds, use-cases).
  - `frontend/src/services/apiClient.ts` (kontrak HTTP `/api/*` & validasi runtime).
  - `frontend/src/app/AppProvider.tsx` (state, epoch isolation, persistence guard).
- **AMAN UNTUK DESAIN FINAL (Visual Layer)**:
  - `frontend/src/styles/tokens.css` & `frontend/src/styles/index.css` (palette, typography, spacing, border radius, shadow).
  - `frontend/src/components/ui.tsx` (Button, Card, KpiCard, StatusBadge, InlineAlert, Modal, EmptyState, PageHeader).
  - `frontend/src/components/AiExplainDrawer.tsx` (presentasi kartu analisis aturan/AI).
  - `frontend/src/app/AppShell.tsx` (sidebar desktop, header mobile, bottom nav maks 5 item, demo mode banner).
  - Layout presentasional pada `frontend/src/pages/*`.

## 2. Daftar Rute & `data-testid` Wajib Dipertahankan

| Rute | Layar | Selector & `data-testid` Stabil untuk QA |
|---|---|---|
| `/` | Landing / Welcome | `cta-demo-putra`, `cta-demo-rani`, `cta-start-local` |
| `/onboarding` | Setup Profil Lokal | `#biz-name`, `submit-onboarding` |
| `/app` | Dashboard & Kesehatan | `demo-mode-banner`, `dashboard-simulate-shock`, `kpi-revenue`, `kpi-operating-profit`, `kpi-net-cashflow`, `dashboard-ai-health-btn` |
| `/app/bahan` | Bahan & Pembelian | `btn-add-ingredient`, `#new-ing-name`, `#new-ing-unit`, `#new-ing-qty`, `#new-ing-price`, `catalog-suggestions`, `catalog-not-found-notice`, `add-unit-price-preview`, `submit-new-ingredient`, `btn-quote-<id>`, `btn-purchase-<id>`, `btn-delete-ing-<id>`, `confirm-delete-ingredient-btn`, `submit-price-action` |
| `/app/produk` | Produk & Resep (HPP) | `btn-add-product`, `product-hpp-<id>`, `product-coverage-<id>`, `btn-delete-product-<id>`, `confirm-delete-product-btn`, `submit-product-recipe` |
| `/app/pasar` | Harga Pangan | `market-simulate-shock-btn`, `btn-sync-market` |
| `/app/risiko` | Profit Risk Radar | `radar-simulate-shock-btn`, `risk-impact-<productId>`, `btn-confirm-supplier-<alertId>`, `submit-confirm-supplier` |
| `/app/keuangan` | Keuangan | `btn-record-sale`, `sale-row-<id>`, `submit-sale`, `btn-record-expense`, `submit-expense` |
| `/app/simulasi` | Decision Simulator | `btn-lock-baseline`, `confirm-relock-baseline-btn`, `baseline-operating-profit`, `scenario-result-0`, `btn-save-scenario`, `btn-delete-scenario-<id>`, `confirm-delete-scenario-btn`, `btn-ai-compare-scenario` |
| `/app/asisten` | MarginGuard AI | `ai-suggested-questions`, `ai-more-questions-btn`, `ai-categorized-questions`, `ai-question-input`, `ai-input-error`, `ai-submit-btn`, `ai-loading-state`, `ai-cancel-btn`, `ai-chat-thread`, `ai-result-card`, `ai-mode-badge`, `ai-retry-btn`, `ai-history-persist-toggle`, `delete-chat-pair-<id>`, `confirm-delete-single-chat-btn`, `ai-clear-chat-btn`, `confirm-clear-chat-btn`, `ai-privacy-consent-checkbox` |
| `/app/pengaturan` | Pengaturan & Status | `btn-reset-demo-putra`, `btn-reset-demo-rani`, `confirm-reset-demo-btn` |

## 3. Microcopy & State Wajib (PRD Section 13.3)

Pastikan seluruh frasa transparansi berikut tetap terlihat jelas pada desain final:
- `Mode Demo — Data Simulasi`
- `Harga pasar (referensi)` vs `Harga beli kamu`
- `Estimasi biaya produksi (harga beli terakhir)` vs `HPP belum lengkap`
- `Skenario, bukan transaksi`
- `Laba operasional (estimasi)` vs `Kas bersih periode`
- `Analisis MarginGuard AI` (saat `mode === 'ai_live'`, **DILARANG** menampilkan nama model AI mentah, endpoint provider, API key, atau stack trace pada UI pengguna biasa) vs `Analisis Otomatis Sederhana` (saat fallback deterministik aktif)
- `MarginGuard AI Siap Digunakan` / `MarginGuard AI Aktif` vs `Analisis Otomatis Sederhana Aktif`
- Pemberitahuan privasi, persetujuan eksplisit profil lokal (`ai-privacy-consent-checkbox`), serta toggle riwayat percakapan opsional (`ai-history-persist-toggle`)
- Bahasa UMKM sederhana (`Cara Memantau Harga`, `Catat Harga Sendiri`, `Pantau Harga Otomatis`, `Kondisi Awal`, `Perkiraan Margin Keuntungan`, `Minimal Penjualan agar Keuntungan Tetap Sama`) dan **tanpa** fitur arsip yang membingungkan pengguna

## 4. Tambahan Requirement Visual Phase 2 & Checklist Sebelum Merge

1. **Light Mode, Dark Mode, dan System Mode**: Sediakan dukungan penuh tiga mode tema melalui CSS semantic tokens (`tokens.css`) dan opsi pemilihan tema di UI Pengaturan/Shell pada Phase 2, tanpa mengubah struktur data `marginguard:v2:state` dan memastikan kontras grafik, modal, tabel, serta badge tetap terbaca jelas di semua tema.
2. **Posisi Toast Notifikasi**: Pindahkan posisi toast dari kanan-atas agar tidak menutupi tombol aksi header (catatan temuan visual Final UAT).
3. Tidak ada overflow horizontal pada **360, 390, 768, 1024, 1280, dan 1440 px**.
4. Mobile bottom nav tetap maksimum **5 item** dengan touch target minimal `44px`.
5. Grafik tetap memiliki alternatif tabel data & status risiko tidak hanya mengandalkan warna (wajib teks + ikon).
6. Seluruh perintah root (`npm run lint`, `npm run typecheck`, `npm run test`, `npm run test:e2e`, `npm run build`) lulus hijau pasca-integrasi visual.
