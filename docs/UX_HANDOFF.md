# MarginGuard 2.0 — UI/UX Designer Handoff (Terimplementasi di PHASE 2)

Dokumen ini menjadi panduan integrasi desain visual final (PHASE 2 — Master Design Reference Visual Refinement di atas **`PHASE 1 FEATURE FREEZE`** `v2.0.0-phase1-freeze`) yang kini telah selesai diimplementasikan pada branch `phase-2/ui-redesign-and-theming` dengan tetap mempertahankan 100% logika domain, integrasi MarginGuard AI, persistensi, keamanan, serta seluruh skenario E2E & kontras WCAG AA. Lihat juga [docs/PHASE_2_VISUAL_REFINEMENT_REPORT.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/PHASE_2_VISUAL_REFINEMENT_REPORT.md), [docs/DESIGN_SYSTEM.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/DESIGN_SYSTEM.md), [docs/PHASE_2_IMPLEMENTATION_REPORT.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/PHASE_2_IMPLEMENTATION_REPORT.md), dan [docs/PHASE_2_TESTING_REPORT.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/PHASE_2_TESTING_REPORT.md).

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
| `/app/pengaturan` | Pengaturan & Tampilan | `appearance-settings`, `theme-mode-light`, `theme-mode-dark`, `theme-mode-system`, `palette-card-<id>`, `btn-reset-appearance`, `btn-reset-demo-putra`, `btn-reset-demo-rani`, `confirm-reset-demo-btn` |
| Shell (Global) | App Shell & Toast | `btn-toggle-sidebar`, `app-toast-stack`, `app-toast`, `demo-mode-banner` |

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

## 4. Status Checklist Phase 2 (Terpenuhi — Menunggu Visual Review Tim)

1. **Light Mode, Dark Mode, System Mode & 10 Palet Warna:** ✅ Terimplementasi penuh via [tokens.css](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/styles/tokens.css), [appearance.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/theme/appearance.ts), inline anti-flash script di `index.html`, dan menu **Tampilan** di `/app/pengaturan`. Default `Light Mode + Ink & Cobalt`, 20 kombinasi lolos kontras WCAG AA tanpa menyentuh `marginguard:v2:state`.
2. **Posisi Toast Notifikasi:** ✅ Dipindahkan ke kanan-bawah desktop (`bottom-5 right-5`) dan di atas bottom nav mobile (`bottom-20`), diverifikasi tidak menutupi tombol aksi header.
3. **Zero Overflow 6 Viewport:** ✅ Diverifikasi 0 overflow horizontal pada **360, 390, 768, 1280, 1440, dan 1920 px** (plus 1024 px pada suite Phase 1).
4. **Mobile Bottom Nav & Safe Area:** ✅ Maksimum **5 item** (`Dashboard`, `Produk`, `Risiko`, `Keuangan`, `Lainnya`) dengan touch target `>= 44px` dan `env(safe-area-inset-bottom)`.
5. **Aksesibilitas Grafik & Status:** ✅ Seluruh grafik memiliki toggle tabel data aksesibel dan seluruh status menggunakan kombinasi teks + ikon (bukan warna semata).
6. **Verifikasi Otomatis Penuh:** ✅ Seluruh `npm run lint`, `npm run typecheck`, `npm run test` (62/62), `npm run test:e2e`, dan `npm run build` lulus hijau.
