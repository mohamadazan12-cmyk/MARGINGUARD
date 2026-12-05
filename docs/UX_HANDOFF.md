# MarginGuard 2.0 — UI/UX Designer Handoff (Siap PHASE 2)

Dokumen ini menjadi panduan integrasi desain visual final (PHASE 2) tanpa merusak logika domain, integrasi AI live, persistensi, keamanan, maupun 12 skenario Playwright E2E yang sudah hijau.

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
| `/app/bahan` | Bahan & Pembelian | `btn-add-ingredient`, `#new-ing-name`, `#new-ing-unit`, `#new-ing-qty`, `#new-ing-price`, `catalog-suggestions`, `submit-new-ingredient`, `btn-quote-<id>`, `btn-purchase-<id>`, `submit-price-action` |
| `/app/produk` | Produk & Resep (HPP) | `btn-add-product`, `product-hpp-<id>`, `product-coverage-<id>`, `submit-product-recipe` |
| `/app/pasar` | Harga Pangan | `market-simulate-shock-btn`, `btn-sync-market` |
| `/app/risiko` | Profit Risk Radar | `radar-simulate-shock-btn`, `risk-impact-<productId>`, `btn-confirm-supplier-<alertId>`, `submit-confirm-supplier` |
| `/app/keuangan` | Keuangan | `btn-record-sale`, `sale-row-<id>`, `submit-sale`, `btn-record-expense`, `submit-expense` |
| `/app/simulasi` | Decision Simulator | `btn-lock-baseline`, `confirm-relock-baseline-btn`, `baseline-operating-profit`, `scenario-result-0`, `btn-save-scenario`, `btn-ai-compare-scenario` |
| `/app/asisten` | AI Business Analyst | `ai-suggested-questions`, `ai-question-input`, `ai-input-error`, `ai-submit-btn`, `ai-loading-state`, `ai-cancel-btn`, `ai-chat-thread`, `ai-result-card`, `ai-retry-btn`, `ai-clear-chat-btn`, `confirm-clear-chat-btn`, `ai-privacy-consent-checkbox` |
| `/app/pengaturan` | Pengaturan & Status | `btn-reset-demo-putra`, `btn-reset-demo-rani`, `confirm-reset-demo-btn` |

## 3. Microcopy & State Wajib (PRD Section 13.3)

Pastikan seluruh frasa transparansi berikut tetap terlihat jelas pada desain final:
- `Mode Demo — Data Simulasi`
- `Harga pasar (referensi)` vs `Harga beli kamu`
- `Estimasi biaya produksi (harga beli terakhir)` vs `HPP belum lengkap`
- `Skenario, bukan transaksi`
- `Laba operasional (estimasi)` vs `Kas bersih periode`
- `Analisis AI (<model>)` (hanya saat `mode === 'ai_live'`) vs `Analisis Berbasis Aturan (Fallback)` (saat fallback deterministik aktif)
- `Konfigurasi AI Tersedia (Belum Diverifikasi)` vs `Koneksi AI Terakhir Berhasil Diverifikasi`
- Pemberitahuan privasi & persetujuan eksplisit profil lokal (`ai-privacy-consent-checkbox`) sebelum mengirim konteks ke penyedia AI eksternal

## 4. Checklist Sebelum Merge Desain Final (PHASE 2)

1. Tidak ada overflow horizontal pada **360, 390, 768, 1024, dan 1440 px**.
2. Mobile bottom nav tetap maksimum **5 item** dengan touch target minimal `44px`.
3. Grafik tetap memiliki alternatif tabel data & status risiko tidak hanya mengandalkan warna (wajib teks + ikon).
4. Seluruh perintah root (`npm run lint`, `npm run typecheck`, `npm run test`, `npm run test:e2e`, `npm run build`) lulus hijau pasca-integrasi visual.
