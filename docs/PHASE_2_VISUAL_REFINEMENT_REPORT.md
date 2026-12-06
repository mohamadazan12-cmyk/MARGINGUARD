# MarginGuard 2.0 — Phase 2 Visual Refinement Report (Master Design Reference)

**Proyek:** MarginGuard 2.0 — Tim MUDAY (TECHCOMFEST 2027)  
**Branch:** `phase-2/ui-redesign-and-theming` *(dibuat dari checkpoint `v2.0.0-phase1-freeze` / `cde0cb4`)*  
**Tanggal:** 6 Desember 2026  
**Status:** **`COMPLETE — READY FOR TEAM VISUAL REVIEW`** *(belum merge ke `main`, belum push, belum deploy)*

---

## 1. Analisis Masalah Desain Sebelumnya (Phase 1 & Phase 2 v1)

Berdasarkan audit visual langsung terhadap tampilan Phase 1 ([before/dashboard-desktop.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/before/dashboard-desktop.png)) dan iterasi awal Phase 2 v1 ([before-refinement/dashboard-v1-desktop.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/before-refinement/dashboard-v1-desktop.png)), ditemukan beberapa kelemahan komposisi yang membuat aplikasi masih terasa seperti *dashboard AI generik*:

1. **Lebar konten terlalu sempit di layar desktop:** Wrapper `max-w-[1360px]` meninggalkan ruang kosong berlebih di sisi layar `1440×900` dan `1920×1080` pada zoom 100%.
2. **Grid KPI seragam dan datar:** Enam kartu KPI berukuran sama membuat seluruh angka memiliki bobot visual setara — tidak ada hierarki antara metrik utama (*Margin Kotor Tertimbang*), rincian pembentuk laba, dan sinyal risiko prioritas (*Profit Risk Radar*).
3. **Tipografi angka keuangan terlalu kecil:** Nominal Rupiah dan persentase margin sebelumnya berada di rentang `20–22px`, kurang menonjol untuk pemindaian cepat pemilik UMKM.
4. **Sidebar kurang kontras & kurang proporsional:** Lebar `252px` dengan indikator aktif tipis belum memberikan anchor navigasi yang tegas.
5. **Profit Risk Radar belum menjadi pusat perhatian visual:** Sinyal potensi penurunan laba harian belum memiliki kontras atmosferik yang langsung mengarahkan mata pengguna ke *Apa yang sedang terjadi → Apa dampaknya → Apa tindakannya*.

---

## 2. Adaptasi Master Design Reference (Anti AI-Slop)

Gambar referensi utama diadaptasi secara struktural dan orisinal ke konteks, fitur, dan data nyata MarginGuard 2.0 (tanpa menyalin branding/metrik referensi, tanpa angka fiktif, dan tanpa pemanggilan AI otomatis):

### A. Komposisi Bento Asimetris 3 Kolom (Dashboard — `xl:grid-cols-12`, `max-w-[1680px]`)
- **Single-Row Editorial Header:** Judul `Ringkasan — <Nama Usaha>`, segmented period switcher (`Hari ini | 7 Hari | 30 Hari | Bulan ini | Kustom`) berpil aktif solid kontras tinggi, serta tombol aksi cepat (`+ Catat Penjualan`, `Pembelian`, `Simulasi`) sejajar rapi dalam 1 baris pada `1440×900` dan `1920×1080`.
- **Area Kiri (`xl:col-span-4`) — Business Overview & Tren:**
  - Kartu utama **`Margin Kotor Tertimbang`** dengan angka hero `45,83%` (`text-[2.75rem] sm:text-[3.1rem] tabular-nums`), pil selisih terhadap target usaha (`+0,83 pp vs target 45%`), bar progres dengan penanda vertikal target, serta daftar rincian Rupiah berpemisah hairline tipis (`Omzet Periode`, `Estimasi HPP Penjualan`, `Laba Kotor`, `Laba Operasional (Estimasi)`, `Kas Bersih Periode` — seluruh `data-testid` Phase 1 dipertahankan).
  - Kartu bawah **`Tren Harian Usaha`** dengan grafik batang bergaris diagonal (*hatched SVG pattern* `url(#mgPrimaryHatch)`) untuk hari sebelumnya dan solid accent untuk hari transaksi terakhir, plus tombol toggle **`Tabel`** data aksesibel.
- **Area Tengah (`xl:col-span-4`) — Analisis Struktur Biaya & Tekanan Margin:**
  - Kartu tinggi penuh yang berubah kontekstual secara jujur berdasarkan data nyata:
    - Saat **risiko aktif terdeteksi**: menampilkan waterfall tekanan margin (`Margin Aktual` → `Kenaikan Harga Bahan` berpola *hatched rose* → `Proyeksi Margin`) tanpa menimpa harga beli aktual.
    - Saat **kondisi normal**: menampilkan alokasi setiap Rupiah omzet (`Omzet Penjualan` → `Estimasi HPP Bahan & Produksi` → `Biaya Operasional` → `Estimasi Laba Operasional`) dengan bar *hatched* pure-CSS (`0 kB` aset gambar).
  - Dilengkapi rincian **`Porsi Biaya HPP`** per bahan resep aktual, ringkasan **`Kontribusi Laba Kotor`** produk, serta kotak takeaway editorial inset di bagian bawah.
- **Area Kanan (`xl:col-span-4`) — Profit Risk Radar Hero & *"Perlu Perhatian Anda"*:**
  - **Kartu Spotlight Atmosferik (`.mg-spotlight-card`)** di kanan-atas yang mengangkat **Profit Risk Radar** sebagai fitur unggulan: menampilkan estimasi dampak harian (`-Rp24.000 estimasi dampak / hari`) atau pemicu uji demo `+20% Ayam` dengan tombol CTA pil putih kontras tinggi (`Lihat Rincian Risiko >` & `Simulasikan Solusi`).
  - **Kartu *"Perlu Perhatian Anda"*** di kanan-bawah berisi daftar sinyal kesehatan usaha nyata dari domain engine (`line-clamp-2` rapi), pemicu on-demand **`Analisis Kesehatan Usaha dengan AI`** (`dashboard-ai-health-btn`, tidak pernah dipanggil otomatis), tautan cepat ke **Decision Simulator**, dan **Harga Pangan**.

### B. Sidebar Editorial & App Shell
- Sidebar desktop diperbaiki menjadi proporsi kompak **`232px` (expand) ↔ `68px` (collapse)** pada permukaan `--sidebar-bg` dengan pil navigasi aktif solid kontras tinggi (`--nav-active-bg` / `--nav-active-fg`: tinta pekat `#18181B` pada Light Mode dan putih terang `#F4F4F5` pada Dark Mode).
- Pengelompokan navigasi rapi (`Dashboard`, `Profit Risk Radar`, `Decision Simulator`, `MarginGuard AI` + grup `Operasional`: `Bahan & Pembelian`, `Produk & Resep`, `Keuangan`, `Harga Pangan`), dengan `Pengaturan` dan **Profile Switcher** beravatar inisial tertambat di bagian bawah.
- Seluruh 11 rute navigasi dipertahankan; tidak ada fitur yang dihapus atau disembunyikan.

---

## 3. Penurunan Design System ke Seluruh Halaman

Design system hasil ekstraksi Dashboard (`16px` bento card, `--shadow-sm` tipis, solid active pills, hatched bars, angka tabular diperbesar, `.mg-spotlight-card`) diterapkan secara konsisten namun tetap sesuai fungsi setiap halaman:

| Halaman | Rute | Peningkatan Visual & Konsistensi |
|---|---|---|
| **Landing / Welcome** | `/` | Panel kanan 3 pertanyaan kunci UMKM ditingkatkan menjadi `.mg-spotlight-card` yang selaras dengan Dashboard; tipografi hero lebih tegas tanpa dekorasi berlebihan. |
| **Onboarding** | `/onboarding` | Kartu `16px` semantic surface, input `.mg-input`/`.mg-select` konsisten di 20 tema, panduan pilihan provinsi & kota jelas. |
| **Dashboard** | `/app` | Rekonstruksi penuh menjadi 3 kolom asimetris Master Reference + hatched chart + spotlight Profit Risk Radar + *Perlu Perhatian Anda*. |
| **Profit Risk Radar** | `/app/risiko` | Filter `Aktif / Semua / Selesai` memakai pil solid aktif, angka proyeksi HPP & dampak harian diperbesar, serta penambahan bar visualisasi **Tekanan Margin** bergaris *hatched* per produk terdampak. |
| **Decision Simulator** | `/app/simulasi` | Kartu **Kondisi Awal Terkunci (Baseline)** ditingkatkan menjadi strip kontras `.mg-spotlight-card` yang memisahkan patokan awal secara tegas dari skenario simulasi; angka hasil skenario diperbesar. |
| **MarginGuard AI** | `/app/asisten` | Strip konteks data usaha aktif tampil lebih lega dengan angka `15px` tegas; badge branding bersih `MarginGuard AI` vs `Analisis Otomatis Sederhana` terjaga. |
| **Bahan & Pembelian** | `/app/bahan` | Grid adaptif hingga `2xl:grid-cols-3` memanfaatkan layar lebar; angka harga satuan (`Rp40.000/kg`) diperbesar (`text-xl`). |
| **Produk & Resep (HPP)** | `/app/produk` | Tile metrik `Harga Jual`, `HPP`, `Laba Kotor`, dan `Margin` diperbesar (`text-2xl`) dengan keterbacaan instan. |
| **Harga Pangan** | `/app/pasar` | Filter rentang `7 / 30 / 90 Hari` memakai pil solid aktif; angka observasi terbaru diperbesar (`text-2xl`) dengan pemisahan jujur *Harga pasar (referensi)*. |
| **Keuangan** | `/app/keuangan` | Filter periode dan tab buku besar (`Penjualan`, `Pembelian Bahan`, `Biaya`, `Modal / Prive`) menggunakan pil solid aktif (`role="group"` + `aria-pressed`) dengan tabel berjarak lega. |
| **Pengaturan & Tampilan** | `/app/pengaturan` | Kartu preview 10 palet pada `AppearanceSettingsPanel` diperbarui untuk menampilkan miniatur pil aktif solid + aksen palet; seluruh 20 kombinasi tema & tombol reset bekerja seketika. |
| **Not Found** | `*` | Kartu error ramah UMKM berbasis semantic tokens. |

---

## 4. Tipografi, Responsif, Tema & Animasi

- **Tipografi:** System sans-serif modern (`0 kB` unduhan font, `0 FOUT/CLS`), angka keuangan `tabular-nums`, judul editorial `tracking-[-0.02em]`, angka margin utama `44–50px` (`font-medium`), angka KPI halaman `24px`, dan label minimum `11–12px` berkontras tinggi.
- **Responsif (6 Viewport Utama — 0 Overflow):**
  - Diverifikasi pada `1920×1080`, `1440×900`, `1280×720`, `768×1024`, `390×844`, dan `360×800`.
  - Mobile menggunakan adaptasi mandiri (bukan mengecilkan desktop): header ringkas, bottom navigation 5 item (`Dashboard`, `Produk`, `Risiko`, `Keuangan`, `Lainnya`) dengan safe-area padding, kartu bento satu kolom penuh dengan `min-w-0` agar tidak ada teks/angka terpotong di tepi kanan, serta modal/bottom sheet nyaman disentuh (`>= 44px`).
- **10 Palet Warna × Light/Dark + System Mode:**
  - Seluruh 10 palet (`Ink & Cobalt` default, `Graphite`, `Midnight`, `Sandstone`, `Burgundy`, `Terracotta`, `Slate`, `Plum`, `Copper`, `Monochrome`) kini memiliki token lengkap termasuk `--sidebar-bg`, `--nav-active-bg/fg`, dan `--spotlight-*` khusus untuk Light & Dark Mode.
  - Palet **`Monochrome`** (Light & Dark) dirancang khusus dengan spotlight obsidian/charcoal bersih sehingga tetap terasa sangat premium tanpa warna aksen mencolok.
  - Seluruh 20 kombinasi terverifikasi otomatis lolos kontras **WCAG AA**, **0 panggilan API**, **0 mutasi `marginguard:v2:state`**, dan **0 flash (FOUC)** pasca-reload.
- **Simple Entrance Animation:**
  - Pure CSS `@keyframes mgFadeUp` (`opacity: 0.01 → 1`, `translateY(5px → 0)`, durasi `195ms`, `cubic-bezier(0.22, 1, 0.36, 1)`) dengan stagger ringan `0/35/70/105ms` hanya pada kelompok utama Dashboard.
  - Menggunakan `opacity: 0.01` pada frame awal agar tidak menghambat kalkulasi FCP/LCP browser, `CLS = 0,000`, tidak mengulang saat filter berubah, dan otomatis nonaktif pada `prefers-reduced-motion: reduce`.

---

## 5. Ringkasan Performa & Regresi Fungsional

- **Performa Produksi:** Detail lengkap tersedia di [docs/PHASE_2_PERFORMANCE_REPORT.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/PHASE_2_PERFORMANCE_REPORT.md).
  - Seluruh 4 skenario Desktop mencatat **TBT lebih rendah dari baseline Phase 1** (`Landing 26 vs 56 ms`, `Dashboard 61 vs 74 ms`, `Risk Radar 15 vs 31 ms`, `Simulator 12 vs 25 ms`), `CLS = 0,000`, dan `Font = 0 kB`.
  - Optimasi *viewport lazy-mount* (`IntersectionObserver` dengan `rootMargin: '0px'`) pada `DashboardTrendChart` memangkas transfer JavaScript initial load **Mobile Dashboard sebesar −409 kB (−37,8% vs baseline: `977,7 kB → 608,1 kB`)** dan menurunkan TBT mobile sebesar **−43,1%** tanpa mengorbankan tampilan desktop maupun CLS.
  - **Decision Simulator Desktop** menghemat **−389 kB (−39,2%)** JS initial load vs baseline.
- **Functional Regression & Integritas Phase 1 Feature Freeze:**
  - `git diff v2.0.0-phase1-freeze` pada `backend/`, `frontend/src/domain/`, `frontend/src/repositories/`, `frontend/src/services/`, `frontend/src/app/AppProvider.tsx`, dan `docs/PRD.md` adalah **0 baris berubah**.
  - SHA-256 [docs/PRD.md](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/PRD.md) identik (`24EAF5CFDEE718D5BFD032191452A70788008095978AF052A344A49372BEF328`).
  - `npm run lint` (0 error), `npm run typecheck` (0 error), `npm run test` (**62/62 PASS**: 18 backend + 44 frontend), `npm run test:e2e` (**27/27 executed PASS**: 16/16 Phase 1 + 11/11 Phase 2), `npm run build` (PASS), `npm audit --omit=dev` (**0 vulnerabilities**), dan audit warna hardcoded (**0 temuan**).

---

## 6. Bug Visual & Teknis yang Ditemukan & Diperbaiki Selama Refinement

| ID | Temuan Saat Real-Browser Visual QA | Akar Masalah | Perbaikan & Verifikasi |
|---|---|---|---|
| **P2-BUG-07** | Error TypeScript `TS18048` (`targetMargin` bertipe `number \| undefined`) saat membangun header hero Dashboard. | `activeBusiness.targetMarginPct` bersifat opsional pada skema profil usaha. | Normalisasi `activeBusiness.targetMarginPct ?? null` di `DashboardPage.tsx`. **FIXED** |
| **P2-BUG-08** | Kartu Dashboard terpotong tipis di tepi kanan pada mobile `390×844` (meski `scrollWidth === clientWidth`). | `body { overflow-x: hidden }` menyembunyikan overflow grid item `<section>` & `Card` yang belum memiliki `min-w-0`. | Menambahkan `min-w-0` pada `Card` ([ui.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/components/ui.tsx)), wrapper grid, dan ketiga `<section>` Dashboard. Diverifikasi bersih di [after/dashboard-mobile.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/after/dashboard-mobile.png). **FIXED** |
| **P2-BUG-09** | Tombol `Simulasi` di header Dashboard `1440×900` turun sendirian ke baris kedua (*orphan button*). | Ukuran font judul & padding horizontal tombol header terlalu lebar untuk 1 baris pada `1440px`. | Menyelaraskan skala heading responsif (`text-[1.35rem] sm:text-[1.45rem] 2xl:text-[1.8rem]`) dan padding tombol (`px-2.5`). Diverifikasi 1 baris penuh di [after/dashboard-desktop.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/after/dashboard-desktop.png). **FIXED** |
| **P2-BUG-10** | Penjelasan sinyal di kartu *"Perlu Perhatian Anda"* memanjang hingga 6 baris pada kondisi risiko aktif. | Kelas Tailwind `block` ditulis sesudah `line-clamp-2` sehingga menimpa `display: -webkit-box`. | Menghapus `block` berlebih agar `line-clamp-2` bekerja semestinya dan menghapus `backdrop-blur-[2px]` yang tidak diperlukan. Diverifikasi rapi di [after/dashboard-desktop-risk-active.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/after/dashboard-desktop-risk-active.png). **FIXED** |
| **P2-BUG-11** | Chunk `charts` (`407 kB`) masih ikut terunduh pada initial load mobile Dashboard meskipun berada di bawah fold. | `DashboardTrendChart` langsung di-mount saat render awal (dan sempat memakai `rootMargin: '120px'` yang masih menjangkau `y ≈ 920px`). | Menggunakan `IntersectionObserver` dengan `rootMargin: '0px'` + placeholder `Skeleton` `h-56`. Mobile menghemat `−409 kB` JS & `−43,1%` TBT saat initial load; desktop tetap tampil langsung. **FIXED** |

---

## 7. Keterbatasan yang Masih Ada

1. **Perpustakaan Chart (`recharts` `407,43 kB` raw / `111,21 kB` gzip):** Sesuai batasan Phase 2 (tidak mengganti stack/library chart), saat grafik dimuat pada perangkat mobile ber-CPU rendah (simulasi throttle 4×), evaluasi library Recharts tetap menyumbang long task; mitigasi *lazy-mount* viewport memastikan initial load mobile tidak terdampak.
2. **Pengukuran Performa Lab Lokal:** Metrik LCP/TBT/CLS diambil pada mesin host lokal via Playwright Chromium (bukan CrUX / perangkat fisik), sehingga fluktuasi beban CPU host Windows dapat memengaruhi angka absolut simulasi throttle 4×.
3. **Kuota Gemini & Visual Review Manusia:** Pengujian otomatis Phase 2 sengaja menggunakan mock API deterministik agar 0 kuota live Gemini terpakai; persetujuan visual akhir oleh tim pada browser langsung masih diperlukan sebelum merge ke `main`.

---

## 8. Indeks Bukti Screenshot Before–After & Tema (`docs/phase-2-screenshots/`)

### Perbandingan Sebelum vs Sesudah Master Design Reference
- **Dashboard Desktop (1440×900):** [Phase 1 Before](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/before/dashboard-desktop.png) → [Phase 2 v1](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/before-refinement/dashboard-v1-desktop.png) → [Master Reference Final (Normal)](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/after/dashboard-desktop.png) | [Master Reference Final (Risiko Aktif)](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/after/dashboard-desktop-risk-active.png) | [Wide 1920×1080](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/after/dashboard-1920x1080.png) | [Sidebar Collapsed](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/after/dashboard-desktop-collapsed.png)
- **Dashboard Mobile (390×844):** [Phase 1 Before](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/before/dashboard-mobile.png) → [Phase 2 v1](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/before-refinement/dashboard-v1-mobile.png) → [Master Reference Final (Light)](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/after/dashboard-mobile.png) | [Master Reference Final (Dark)](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/themes/dark-ink-cobalt-mobile.png)
- **Halaman Lainnya (After Refinement):** [Landing](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/after/landing-desktop.png) • [Profit Risk Radar Desktop](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/after/risiko-desktop.png) / [Mobile](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/after/risiko-mobile.png) • [Decision Simulator Desktop](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/after/simulasi-desktop.png) / [Mobile](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/after/simulasi-mobile.png) • [Bahan](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/after/bahan-desktop.png) • [Produk](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/after/produk-desktop.png) • [Harga Pangan](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/after/pasar-desktop.png) • [Keuangan](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/after/keuangan-desktop.png) • [MarginGuard AI](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/after/asisten-desktop.png) • [Pengaturan & Tampilan](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/after/pengaturan-appearance-desktop.png)

### Galeri Dark Mode & 10 Palet Warna
- **Dark Mode (`Ink & Cobalt`):** [Dashboard](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/themes/dark-ink-cobalt-dashboard.png) • [Risk Radar](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/themes/dark-ink-cobalt-risiko.png) • [Settings](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/themes/dark-ink-cobalt-settings.png) • [Mobile](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/themes/dark-ink-cobalt-mobile.png)
- **10 Palet Warna:** [1. Ink & Cobalt](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/themes/palette-01-ink-cobalt-light.png) • [2. Graphite](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/themes/palette-02-graphite-light.png) • [3. Midnight Dark](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/themes/palette-03-midnight-dark.png) • [4. Sandstone](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/themes/palette-04-sandstone-light.png) • [5. Burgundy](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/themes/palette-05-burgundy-light.png) • [6. Terracotta](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/themes/palette-06-terracotta-light.png) • [7. Slate Dark](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/themes/palette-07-slate-dark.png) • [8. Plum Dark](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/themes/palette-08-plum-dark.png) • [9. Copper](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/themes/palette-09-copper-light.png) • [10. Monochrome Dark](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/themes/palette-10-monochrome-dark.png)
