# MarginGuard 2.0 — Design System (Phase 2)

**Proyek:** MarginGuard 2.0 — Tim MUDAY (TECHCOMFEST 2027)  
**Branch:** `phase-2/ui-redesign-and-theming`  
**Status:** Implementasi Aktif — Terverifikasi WCAG AA pada 20 Kombinasi Tema

---

## 1. Design Direction & Prinsip Anti AI-Slop

MarginGuard 2.0 menggunakan arah desain **Editorial Minimalist Data-Driven SaaS** yang dibangun khusus untuk pemilik UMKM kuliner:

- **Hierarki visual presisi:** Angka keuangan utama (Omzet, HPP, Laba Operasional Estimasi, Kas Bersih, Dampak Risiko Harian) selalu menjadi titik fokus pertama tanpa tertutup dekorasi.
- **Anti AI-Slop:** Tidak menggunakan emerald sebagai warna brand utama, tidak memakai gradien ungu-biru generik, glassmorphism berat, neon glow, blob latar belakang, shadow berlebihan, splash screen palsu, atau data grafik fiktif.
- **Kejujuran finansial:** Status dan label memisahkan secara visual antara *Mode Demo*, *Harga pasar (referensi)* vs *Harga beli aktual*, *Laba operasional (estimasi)* vs *Arus kas bersih*, serta *Skenario* vs *Transaksi*.

---

## 2. Semantic Design Tokens

Seluruh komponen dan halaman merujuk pada CSS custom properties di [tokens.css](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/styles/tokens.css) (0 warna statis/hardcoded di komponen).

| Kategori | Token CSS | Fungsi | Default (`Ink & Cobalt` Light) | Default (`Ink & Cobalt` Dark) |
|---|---|---|---|---|
| Canvas & Shell | `--background`, `--wallpaper`, `--sidebar-bg` | Latar halaman, gradien tipis CSS, dan permukaan sidebar editorial | `#F5F5F3` / `#F8F8F6` | `#0E1117` / `#12161E` |
| Surface | `--surface`, `--surface-muted`, `--surface-elevated` | Kartu bento `16px`, panel inset, modal, toast | `#FFFFFF` / `#F4F4F1` | `#161A22` / `#1E232E` |
| Ink / Teks | `--foreground`, `--foreground-secondary`, `--foreground-muted` | Teks utama, subjudul, label sekunder | `#18181B` / `#52525B` | `#F4F4F5` / `#A1A7B5` |
| Border | `--border`, `--border-subtle`, `--border-strong` | Pemisah kartu, tabel, input | `#E4E4E7` / `#D4D4D8` | `#2A303E` / `#394154` |
| Nav Active Pill | `--nav-active-bg`, `--nav-active-fg` | Pil navigasi aktif solid & segmented control aktif (Master Reference) | `#18181B` / `#FFFFFF` | `#F4F4F5` / `#0E1117` |
| Spotlight Hero | `--spotlight-bg`, `--spotlight-fg`, `--spotlight-muted`, `--spotlight-border`, `--spotlight-pill-bg`, `--spotlight-pill-fg` | Permukaan hero atmosferik Profit Risk Radar, baseline terkunci Simulator, & panel 3 pertanyaan Landing (khusus per palet di 20 tema) | Deep Ink-Cobalt Gradient / `#FFFFFF` / Pill `#FFFFFF` | Deep Atmospheric Slate-Cobalt / `#FFFFFF` / Pill `#F4F4F5` |
| Aksen Utama | `--primary`, `--primary-hover`, `--primary-foreground`, `--primary-text`, `--primary-soft` | Primary CTA, focus ring, selected state | `#2453D4` / `#FFFFFF` / `#1E46B8` | `#3B68EA` / `#FFFFFF` / `#85ABFF` |
| Semantik Positif | `--success`, `--success-bg`, `--success-border`, `--success-text` | Laba/kas positif, status aktif/selesai | `#15803D` / `#ECFDF3` / `#166534` | `#22C55E` / `#0F261A` / `#86EFAC` |
| Semantik Peringatan | `--warning`, `--warning-bg`, `--warning-border`, `--warning-text` | Sinyal pasar, data perlu diperbarui, fallback | `#B45309` / `#FFFBEB` / `#92400E` | `#F59E0B` / `#2A1E0B` / `#FCD34D` |
| Semantik Risiko | `--danger`, `--danger-bg`, `--danger-border`, `--danger-text`, `--danger-bar` | Risiko tinggi, rugi, aksi hapus, bar erosi margin *hatched* | `#BE123C` / `#FFF1F2` / `#9F1239` / `#D95384` | `#E11D48` / `#2B1117` / `#FDA4AF` / `#FB7185` |
| Semantik Info & Demo | `--info-*`, `--demo-*` | Informasi edukatif & penanda Mode Demo | `#1D4ED8` / `#6D28D9` | `#60A5FA` / `#A78BFA` |
| Chart | `--chart-primary`, `--chart-primary-muted`, `--chart-secondary`, `--chart-tertiary`, `--chart-neutral`, `--chart-grid` | Seri grafik Recharts adaptif tema & pola diagonal *hatched* | `#2453D4` / `#93B0F5` / `#15803D` / `#D97706` | `#638FFF` / `#476AC4` / `#34D399` / `#FBBF24` |

> **Aturan Invarian Semantik:** Mengganti palet warna tidak pernah mengubah arti warna semantik (hijau = positif/aman, merah = risiko/negatif, amber = peringatan).

---

## 3. Sistem 10 Palet Warna & Wallpaper (Light & Dark Mode)

Seluruh 10 palet didefinisikan di [appearance.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/theme/appearance.ts) dan [tokens.css](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/styles/tokens.css), dengan penyesuaian luminansi foreground/hover agar seluruh 20 kombinasi memenuhi rasio kontras WCAG AA (`>= 7.0:1` body text, `>= 4.5:1` teks sekunder & tombol aksi utama).

| # | Palet | ID | Light (Teks \| Aksen Utama \| Canvas) | Dark (Teks \| Aksen Utama \| Canvas) |
|---|---|---|---|---|
| 1 | **Ink & Cobalt** *(Default)* | `ink-cobalt` | `#18181B` \| `#2453D4` \| `#F5F5F3` | `#F4F4F5` \| `#3B68EA` \| `#0E1117` |
| 2 | **Graphite** | `graphite` | `#27272A` \| `#3F3F46` *(swatch `#52525B`)* \| `#F4F4F5` | `#F4F4F5` \| `#52525B` \| `#111113` |
| 3 | **Midnight** | `midnight` | `#172033` \| `#375582` *(swatch `#42618F`)* \| `#E9EDF3` | `#EEF2F8` \| `#46699E` \| `#0B111E` |
| 4 | **Sandstone** | `sandstone` | `#39332B` \| `#7D5E41` *(swatch `#9B7959`)* \| `#F4F0E8` | `#F4EFE9` \| `#8A6849` \| `#161310` |
| 5 | **Burgundy** | `burgundy` | `#302327` \| `#8B3A50` \| `#F3E9EC` | `#F5EDF0` \| `#9E435C` \| `#150F11` |
| 6 | **Terracotta** | `terracotta` | `#3A2925` \| `#964E36` *(swatch `#AE644B`)* \| `#F5EDE8` | `#F6EFEA` \| `#A6573D` \| `#17110F` |
| 7 | **Slate** | `slate` | `#293540` \| `#48657D` *(swatch `#607D96`)* \| `#E8EDF0` | `#EDF2F5` \| `#4E6F8A` \| `#0F1419` |
| 8 | **Plum** | `plum` | `#30283B` \| `#6B5482` *(swatch `#78628D`)* \| `#F0EBF4` | `#F2EEF7` \| `#785F94` \| `#141019` |
| 9 | **Copper** | `copper` | `#352C25` \| `#8A5830` *(swatch `#A26C40`)* \| `#F3EDE5` | `#F5EFE8` \| `#996236` \| `#16120F` |
| 10 | **Monochrome** | `monochrome` | `#171717` \| `#262626` *(swatch `#737373`)* \| `#F5F5F5` | `#F5F5F5` \| `#E5E5E5` *(fg `#121212`)* \| `#0E0E0E` |

Wallpaper menggunakan CSS linear gradient sangat tipis (`var(--wallpaper)`) — **0 aset gambar raster besar**, **0 animated background**, **0 panggilan API** saat mengganti tema.

---

## 4. Mode Tampilan (Light / Dark / System) & Anti-Flash

- **3 Mode:** `Terang` (`light`), `Gelap` (`dark`), dan `Ikuti Perangkat` (`system` — mendengarkan `matchMedia('(prefers-color-scheme: dark)')` secara real-time melalui `subscribeAppearanceSync()` di [App.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/App.tsx)).
- **Persistensi Terpisah:** Disimpan di `localStorage['marginguard:v2:appearance']`, terisolasi penuh dari data usaha `marginguard:v2:state`.
- **Zero-FOUC / Anti-Flash:** Inline synchronous script di `<head>` [index.html](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/index.html) menerapkan `data-theme`, `data-palette`, dan `colorScheme` pada `<html>` sebelum CSS/React dirender pertama kali.
- **Zero Global Re-render:** Penggantian tema hanya mengubah dua atribut DOM pada `<html>` dan dibaca langsung oleh CSS variables (termasuk warna seri dan tooltip grafik Recharts).

---

## 5. Tipografi, Spacing & Border Radius

- **Font Family:** System UI sans-serif modern (`-apple-system, BlinkMacSystemFont, 'Segoe UI Variable', 'Segoe UI', system-ui, Roboto, 'Helvetica Neue', Arial, sans-serif`) — **0 kB beban unduhan font**, **0 FOUT/CLS**, keterbacaan optimal desktop & mobile.
- **Angka Keuangan:** Seluruh nominal Rupiah, persentase margin, kuantitas, dan tabel memakai `font-variant-numeric: tabular-nums` (`.tabular-nums`) dan tidak dipotong (`break-words` pada KPI card, `whitespace-nowrap` di kolom tabel bertabulasi).
- **Ukuran Teks:** Body dasar `14px` (`line-height: 1.5`), judul halaman `22–28px` (`font-semibold`, `tracking-[-0.02em]`), angka hero margin Dashboard `44–50px` (`font-medium`, `tracking-[-0.03em]`), KPI headline halaman `24px` (`text-2xl font-semibold`), label minimum `11–12px` dengan kontras tinggi.
- **Spacing Scale & Layout Canvas:** Ritme konsisten `4, 8, 12, 16, 20, 24, 32, 40 px` (`--space-1` s.d. `--space-10`) dengan lebar kerja desktop optimal `max-w-[1680px]` (memanfaatkan layar `1440×900` dan `1920×1080` secara proporsional).
- **Border Radius Proporsional:** Badge `6px` (`--radius-sm`), tombol/input/tab `9–10px` (`--radius-md`), alert/inner tile `11px` (`--radius-lg`), modal `14px` (`--radius-xl`), kartu bento utama `16px` (`--radius-card`), mobile bottom sheet `16px` top corners.
- **Shadow Fungsional:** Hanya `--shadow-xs` / `--shadow-sm` tipis pada kartu bento, `--shadow-md` pada toast/tooltip, dan `--shadow-modal` pada dialog modal.

---

## 6. Komponen Reusable

| Komponen | Lokasi | Peran & Kontrak |
|---|---|---|
| `Button`, `Card`, `KpiCard`, `StatusBadge`, `InlineAlert`, `EmptyState`, `Skeleton`, `Modal`, `PageHeader` | [ui.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/components/ui.tsx) | Primitif UI 100% semantic tokens, keyboard Escape & focus restore pada `Modal`, indikator ikon+teks pada `KpiCard` & `InlineAlert`. |
| `.mg-input`, `.mg-select`, `.mg-hatch-*`, `.mg-spotlight-card` | [index.css](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/styles/index.css) | Field input/select konsisten di 20 tema, bar visualisasi bergaris diagonal pure-CSS (`0 kB` aset), serta kartu spotlight hero adaptif palet. |
| `AppShell` | [AppShell.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/AppShell.tsx) | Desktop collapsible sidebar (`232px` ↔ `68px`, `--sidebar-bg`, pil aktif solid `--nav-active-bg`), avatar inisial profil bawah, workspace `max-w-[1680px]`, compact mobile header, safe-area 5-item bottom nav, `Lainnya` bottom sheet, toast stack kanan-bawah / atas-nav-bawah. |
| `AppearanceSettingsPanel` | [AppearanceSettingsPanel.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/components/AppearanceSettingsPanel.tsx) | Selector Terang/Gelap/Ikuti Perangkat, 10 kartu preview palet dengan miniatur pil aktif solid + aksen palet, tombol *Kembali ke Tampilan Bawaan*. |
| `AiAnalysisResultView` | [AiExplainDrawer.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/components/AiExplainDrawer.tsx) | Presentasi analisis `MarginGuard AI` / `Analisis Otomatis Sederhana` dengan bukti metrik mesin & tombol tindakan. |
| `DashboardTrendChart`, `MarketHistoryChart`, `SimulatorSensitivityChart` | [charts/](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/components/charts) | Grafik Recharts lazy-loaded (dengan pola SVG diagonal *hatched* pada `DashboardTrendChart` & *viewport lazy-mount* `IntersectionObserver` untuk mobile), warna CSS variables, `isAnimationActive={false}`, dan fallback `Skeleton` berdimensi tetap (0 CLS). |

---

## 7. Aturan Responsif, Animasi & Aksesibilitas

- **Responsif:** Diverifikasi 0 horizontal overflow di 6 viewport (`1920×1080`, `1440×900`, `1280×720`, `768×1024`, `390×844`, `360×800`). Bottom nav mobile maksimal 5 item (`Dashboard`, `Produk`, `Risiko`, `Keuangan`, `Lainnya`) dengan touch target `>= 44px` dan `env(safe-area-inset-bottom)`.
- **Entrance Animation (Section 11):** Pure CSS `@keyframes mgFadeUp` (`opacity: 0.01 → 1` agar ramah FCP/LCP, `translateY(5px → 0)`, durasi `195ms`, `cubic-bezier(0.22, 1, 0.36, 1)`). Stagger ringan `0/35/70/105 ms` hanya pada 4 kelompok utama Dashboard. Tidak berulang saat filter berubah, tidak memblokir input, dan dinonaktifkan penuh pada `@media (prefers-reduced-motion: reduce)`.
- **Aksesibilitas (WCAG AA):** Kontras diverifikasi otomatis pada seluruh 20 kombinasi tema, status tidak bergantung warna semata (selalu ada ikon + teks), seluruh grafik memiliki toggle tabel data aksesibel, seluruh modal mendukung `Escape`, fokus dialog, dan pemulihan fokus saat ditutup.
