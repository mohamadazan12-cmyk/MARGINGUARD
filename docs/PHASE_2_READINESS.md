# MarginGuard 2.0 — Phase 2 Readiness & Handoff Assessment

**Tanggal:** 5 Desember 2026  
**Keputusan Kesiapan:** **`FEATURE FREEZE — READY FOR PHASE 2`**  
**Referensi Feature Freeze & Final UAT:** [docs/FEATURE_FREEZE.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/FEATURE_FREEZE.md) • [docs/FINAL_UAT_REPORT.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/FINAL_UAT_REPORT.md)

---

## 1. Status Kesiapan Fungsional

Seluruh fungsionalitas inti Phase 1 (business logic, akurasi HPP & keuangan, Profit Risk Radar, Decision Simulator, penyederhanaan bahasa UMKM, konfirmasi penghapusan, integrasi live Gemini AI dengan validasi faktual + cache + rate limiter + fallback, keamanan, **72 automated tests** [18 backend + 38 frontend + 16 Playwright E2E], serta **51/51 real-browser Final UAT checks** dengan 0 console error dan 0 failed request) telah ditetapkan sebagai **`PHASE 1 FEATURE FREEZE`** dengan **0 bug Critical/High terbuka**.

---

## 2. Daftar Halaman & Komponen

### Halaman (`frontend/src/pages/`)
1. `LandingPage.tsx` (`/`) — Halaman pembuka & pilihan demo (Putra / Bu Rani) atau profil lokal baru.
2. `OnboardingPage.tsx` (`/onboarding`) — Setup profil lokal baru (termasuk pilihan Provinsi & Kota/Kabupaten referensi).
3. `DashboardPage.tsx` (`/app`) — KPI keuangan, filter periode WIB, grafik + tabel teks alternatif, ringkasan risiko prioritas (*Simulasikan Solusi* membawa `alertId`), sinyal kesehatan spesifik data aktual, dan `MarginGuard AI` kesehatan usaha.
4. `IngredientsPage.tsx` (`/app/bahan`) — Input bahan UMKM-friendly, pencarian komoditas aman (`sawi` tidak false-match), preview harga satuan otomatis, *Cara Memantau Harga* (`Catat Harga Sendiri` / `Pantau Harga Otomatis`), *Opsi Tambahan*, *Catat harga saja* vs *Catat pembelian dan pengeluaran uang*, serta modal konfirmasi hapus dengan cek dependensi resep aktif (tanpa UX arsip membingungkan).
5. `ProductsPage.tsx` (`/app/produk`) — Resep per porsi & per batch, HPP dengan penjelasan awam, cakupan referensi biaya (BR17), kalkulator target margin (BR06), dan modal konfirmasi hapus produk.
6. `MarketPage.tsx` (`/app/pasar`) — Daftar harga pangan PIHPS, status kesegaran, banner kegagalan parsial jujur, dan grafik riwayat.
7. `RiskRadarPage.tsx` (`/app/risiko`) — Status sinkronisasi jujur (non-24 jam), banner kegagalan parsial, tren kumulatif 7 hari (hanya dari histori nyata), urutan berdasarkan dampak laba terbesar, 4 tombol penyelesaian risiko (*Harga Beli Sudah Berubah*, *Harga Beli Belum Berubah*, *Belum Tahu Harga Terbaru*, *Simulasikan Solusi*), dan `MarginGuard AI` penjelas risiko.
8. `FinancialsPage.tsx` (`/app/keuangan`) — Pencatatan penjualan (snapshot HPP immutable + koreksi beralasan), pembelian bahan, biaya operasional vs kas produksi, penyesuaian kas, tombol berlabel `Edit`/`Hapus`, dan modal konfirmasi hapus.
9. `SimulatorPage.tsx` (`/app/simulasi`) — Integrasi otomatis `?productId=&alertId=` dari Risk Radar, *Kondisi Awal (Baseline)* terkunci + konfirmasi kunci ulang, *Perkiraan Margin Keuntungan*, *Minimal Penjualan agar Keuntungan Tetap Sama* (BR18), `MarginGuard AI` pembanding skenario (bug `Rp1.000` teratasi), dan konfirmasi hapus skenario tersimpan.
10. `AiAnalystPage.tsx` (`/app/asisten`) — Chatbot `MarginGuard AI` (pertanyaan bebas + local pre-router 0 kuota untuk di luar scope / harga manual), 4 kategori pertanyaan rekomendasi + *"Lihat Pertanyaan Lain"*, toggle riwayat percakapan opsional terisolasi per profil, timestamp, peringatan data berubah, hapus satuan & hapus semua dengan konfirmasi, serta branding bersih tanpa nama model.
11. `SettingsPage.tsx` (`/app/pengaturan`) — Pengaturan profil, wilayah referensi, reset demo selektif dengan konfirmasi, izin privasi AI lokal, dan status layanan backend bersih.
12. `NotFoundPage.tsx` (`*`) — Fallback 404.

### Komponen Kunci (`frontend/src/components/` & `frontend/src/app/`)
- `AppShell.tsx` — Navigasi desktop sidebar, header mobile, bottom nav (maks 5 item), switcher profil, banner mode demo.
- `ui.tsx` — Primitif UI (`Button`, `Card`, `KpiCard`, `StatusBadge`, `InlineAlert`, `Modal`, `EmptyState`, `PageHeader`).
- `AiExplainDrawer.tsx` — Presentasi kartu `Analisis MarginGuard AI` / `Analisis Otomatis Sederhana` dengan loading progress, tombol `Batalkan`, tombol `Coba Lagi`, bukti metrik, rekomendasi tindakan, dan pertanyaan lanjutan.

---

## 3. Matriks State Penting untuk Desainer Phase 2

Setiap halaman telah mendukung dan **wajib mempertahankan** 5 state visual berikut saat redesign Phase 2:
1. **Loading State**: Indikator sinkronisasi harga, progress analisis AI bertahap (`ai-loading-state`) + tombol `Batalkan` (`ai-cancel-btn`), tombol disabled saat proses berlangsung untuk mencegah double submit.
2. **Success State**: Toast feedback terkonfirmasi, badge status selesai/terverifikasi, konfirmasi penyimpanan skenario & pembaruan harga.
3. **Error / Partial Failure State**: Banner kegagalan sinkronisasi parsial yang menyebut komoditas gagal, pesan validasi form inline tanpa menghapus input pengguna, pesan error jaringan dengan tombol `Coba Lagi` (`ai-retry-btn`), serta fallback `Analisis Otomatis Sederhana` yang jujur.
4. **Empty State**: Profil lokal baru menampilkan panduan langkah pertama dan *"Belum cukup data untuk menilai kondisi usaha Anda"* (tidak pernah mengklaim usaha sehat saat data kosong).
5. **Destructive Confirmation State**: Modal aksesibel keyboard (`Escape`, fokus jelas, tombol `Batal` & `Ya, Hapus`) untuk semua aksi hapus dan reset demo.

---

## 4. Kontrak yang TIDAK BOLEH Rusak di Phase 2

- **Dilarang memodifikasi logika pada**: `frontend/src/domain/*`, `frontend/src/repositories/*`, `frontend/src/services/apiClient.ts`, `frontend/src/app/AppProvider.tsx`, dan seluruh `backend/src/*`.
- **Wajib mempertahankan seluruh `data-testid`** yang tercantum di [docs/UX_HANDOFF.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/UX_HANDOFF.md) (termasuk testid baru Phase 1 Final: `catalog-not-found-notice`, `add-unit-price-preview`, `confirm-delete-ingredient-btn`, `confirm-delete-product-btn`, `confirm-delete-scenario-btn`, `ai-mode-badge`, `ai-more-questions-btn`, `ai-categorized-questions`, `ai-history-persist-toggle`, `delete-chat-pair-*`, `confirm-delete-single-chat-btn`).
- **Wajib mempertahankan aturan branding & transparansi**:
  - Jangan menampilkan nama model AI mentah (`gemini-3.5-flash-lite`, dll.), endpoint provider, atau stack trace pada UI pengguna biasa.
  - Pertahankan pemisahan visual tegas antara **Mode Demo**, **Harga pasar (referensi)** vs **Harga beli aktual**, **Laba operasional (estimasi)** vs **Arus kas bersih**, **Analisis MarginGuard AI** vs **Analisis Otomatis Sederhana**, serta **Skenario (bukan transaksi)**.
  - Pertahankan 0 overflow horizontal pada **360, 390, 768, 1024, dan 1440 px**.

---

## 5. Tambahan Requirement Resmi Phase 2 & Catatan Pasca-UAT

- **Tema Tampilan (Requirement Phase 2)**: Implementasikan **Light Mode, Dark Mode, dan System Mode** melalui design tokens (`tokens.css`) dengan kontras WCAG AA pada seluruh kartu, tabel, grafik, modal, dan badge. *(Belum diimplementasikan pada Phase 1 sesuai batas Feature Freeze.)*
- **Posisi Toast Notifikasi**: Pada screenshot UAT desktop, toast kanan-atas sesaat menutupi tombol aksi header kanan-atas — rekomendasikan relokasi ke *bottom-right* atau *top-center* pada Phase 2.
- **Konfirmasi UAT Manusia**: Agent-Executed Real-Browser UAT lulus 51/51; tim disarankan melakukan walkthrough singkat di browser manusia sebelum memulai styling Phase 2.
- Item yang secara sadar berada di luar scope Phase 1 (deployment publik `T39`, backup JSON/CSV P1 `T43`, usability testing lapangan UMKM `T45`, serta sinkronisasi multi-instance bila suatu saat memakai beberapa server) tetap terdokumentasi jelas.
