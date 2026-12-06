# MarginGuard 2.0 — Phase 2 Testing Report

**Proyek:** MarginGuard 2.0 — Tim MUDAY (TECHCOMFEST 2027)  
**Branch:** `phase-2/ui-redesign-and-theming`  
**Tanggal Pengujian:** 6 Desember 2026

---

## 1. Ringkasan Eksekusi Otomatis & Kualitas

| Suite / Verifikasi | Perintah | Hasil | Detail |
|---|---|---|---|
| **ESLint (Backend + Frontend)** | `npm run lint` | **PASS** | 0 errors, 0 warnings |
| **TypeScript Typecheck** | `npm run typecheck` | **PASS** | 0 errors pada `backend` dan `frontend` |
| **Backend Unit & Integration** | `npm run test --workspace backend` | **PASS (18/18)** | AI adapter, factual validator, cache, rate limiter, market PIHPS fallback |
| **Frontend Unit & Integration** | `npm run test --workspace frontend` | **PASS (44/44)** | 38 test Phase 1 + **6 test baru Appearance System** ([appearance.test.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/tests/appearance.test.ts)) |
| **Playwright E2E — Phase 1 Regression** | `npm run test:e2e` (`e2e/marginguard.spec.ts`) | **PASS (16/16)** | 8 desktop (`1440×900`) + 8 mobile (`390×844`) — 100% fitur Phase 1 utuh pasca Master Reference Visual Refinement |
| **Playwright E2E — Phase 2 Suite** | `npm run test:e2e` (`e2e/phase2-ui-and-theming.spec.ts`) | **PASS (11/11 executed, 1 desktop-only skip)** | Anti-flash, 20 kombinasi tema + WCAG AA, System Mode, 6 viewport, sidebar, toast, animasi + reduced motion, alur kompetisi Mi Ayam Putra 11 langkah (`5,6m` total) |
| **Production Build** | `npm run build` | **PASS** | `backend/dist` & `frontend/dist` sukses bersih (`15,30s`) |
| **Visual QA Real-Browser (Master Reference)** | 43 screenshot (`before/`, `before-refinement/`, `after/`, `themes/`) + inspeksi visual langsung | **PASS** | 12 halaman desktop (`1440×900` & `1920×1080`), mobile (`390×844`), Dark Mode, dan seluruh 10 palet warna |
| **Security & Integrity Audit** | `npm audit --omit=dev` + secret scan + SHA-256 PRD | **PASS** | **0 vulnerabilities**, **0 secret/API key leak**, `docs/PRD.md` SHA-256 identik (`24EAF5CF...`), 0 diff pada direktori Phase 1 beku |
| **Hardcoded Color Audit** | Regex scan seluruh `frontend/src/` non-test | **PASS (0 temuan)** | 0 sisa kelas `bg-white`, `bg-slate-*`, `text-slate-*`, `bg-emerald-*`, dll. *(warna putih semi-transparan di dalam `.mg-spotlight-card` sengaja berpasangan dengan permukaan gelap `--spotlight-bg`)* |

> **Catatan Kuota AI:** Seluruh pengujian visual, tema, responsif, dan regresi otomatis menggunakan mock API deterministik (`page.route`) sesuai batasan Phase 2 Section 20 — **0 kuota live Gemini terpakai** selama QA visual.

---

## 2. Pengujian Tema (20 Kombinasi Palet × Mode + System Mode)

Diverifikasi otomatis melalui `P2-01`, `P2-02`, `P2-03` di [phase2-ui-and-theming.spec.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/e2e/phase2-ui-and-theming.spec.ts) dan 6 unit test di [appearance.test.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/tests/appearance.test.ts):

| Kasus Uji | Status | Bukti / Verifikasi |
|---|---|---|
| Default `Light Mode + Ink & Cobalt` (`#F5F5F3`, `#2453D4`) | **PASS** | Terverifikasi pada load awal tanpa `localStorage` |
| Anti-Flash / Zero FOUC saat reload (`dark:burgundy`) | **PASS** | Inline script `index.html` menerapkan `data-theme="dark"` & `data-palette="burgundy"` sebelum `DOMContentLoaded` |
| Seluruh **20 kombinasi** (`10 palet × Light & Dark`) | **PASS** | Seluruh 20 kombinasi lolos rasio kontras WCAG AA otomatis: body text `>= 7,0:1`, muted text `>= 4,5:1`, tombol utama `>= 4,5:1` |
| Nol panggilan API saat ganti mode/palet | **PASS** | `apiCallsDuringThemeSwitch === 0` sepanjang 20 pergantian tema |
| Nol mutasi data usaha saat ganti tema | **PASS** | `localStorage['marginguard:v2:state']` identik byte-for-byte sebelum & sesudah 20 pergantian tema |
| Tombol *Kembali ke Tampilan Bawaan* | **PASS** | Mengembalikan ke `light` + `ink-cobalt` seketika |
| `System Mode` (`matchMedia` Light ↔ Dark + reload) | **PASS** | Bereaksi dinamis terhadap `emulateMedia({ colorScheme: 'dark' | 'light' })` dan bertahan pasca-reload |

---

## 3. Pengujian Responsif (6 Viewport Utama)

Diverifikasi melalui `P2-04` (6 viewport × 7 rute = 42 kombinasi layar) serta `Responsive layout across 360, 390, 768, 1024, 1440px`:

| Viewport | Kategori | Rute Diuji | Overflow Horizontal | Console Error | Status |
|---|---|---|---|---|---|
| `1920 × 1080` | Wide Desktop | `/app`, `/bahan`, `/produk`, `/risiko`, `/simulasi`, `/asisten`, `/pengaturan` | `0 px` | `0` | **PASS** |
| `1440 × 900` | Standard Desktop | Seluruh rute utama + Sidebar Collapse/Expand + Toast kanan-bawah | `0 px` | `0` | **PASS** |
| `1280 × 720` | Laptop Compact | Seluruh rute utama | `0 px` | `0` | **PASS** |
| `768 × 1024` | Tablet Portrait | Seluruh rute utama | `0 px` | `0` | **PASS** |
| `390 × 844` | Mobile Standard | Seluruh rute utama + Bottom Nav 5 item + Bottom Sheet `Lainnya` | `0 px` | `0` | **PASS** |
| `360 × 800` | Mobile Compact | Seluruh rute utama + Modal + tombol pertanyaan panjang AI | `0 px` | `0` | **PASS** |

- **Relokasi Toast:** Diverifikasi pada desktop (`1440×900`) `toastBox.y > 500` (kanan-bawah, tidak menutupi tombol aksi header kanan-atas) dan pada screenshot [risiko-desktop.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/after/risiko-desktop.png).
- **Desktop Collapsible Sidebar:** Diverifikasi toggle `data-collapsed="false" ↔ "true"` via `btn-toggle-sidebar` dan screenshot [dashboard-desktop-collapsed.png](file:///c:/Users/Hype%20AMD/MARGINGUARD/docs/phase-2-screenshots/after/dashboard-desktop-collapsed.png).

---

## 4. Pengujian Aksesibilitas & Entrance Animation

| Aspek | Status | Hasil |
|---|---|---|
| Kontras WCAG AA (20 tema) | **PASS** | Seluruh 20 kombinasi lolos pemeriksaan luminansi otomatis (`>= 7,0:1` body, `>= 4,5:1` sekunder & tombol) |
| Non-color status indicators | **PASS** | `KpiCard` (`↗ Positif`, `↘ Perhatian`, `⚠ Pantau`), `StatusBadge`, dan `InlineAlert` selalu memakai ikon + label teks |
| Keyboard & Modal focus | **PASS** | Seluruh modal mendukung `Escape`, fokus container dialog, dan pemulihan fokus saat ditutup |
| Grafik aksesibel | **PASS** | Seluruh 3 grafik memiliki `aria-label` dan tombol toggle tabel data alternatif |
| `prefers-reduced-motion: reduce` | **PASS** | Diverifikasi `getComputedStyle('.mg-stagger-1').animationName === 'none'` (`P2-05`) |
| Stabilitas filter & CLS animasi | **PASS** | Pergantian filter `7 Hari → 30 Hari → Bulan ini → 7 Hari` menghasilkan `CLS = 0,000` tanpa replay animasi |

---

## 5. Pengujian Alur Demonstrasi Kompetisi — Mi Ayam Putra (11 Langkah)

Diverifikasi end-to-end pada desktop **dan** mobile (`P2-06`):
1. Putra membuka Dashboard → melihat KPI keuangan (`Omzet Rp720.000`, `Laba Ops Rp280.000`, `Kas Bersih Rp670.000`). **PASS**
2. Putra memeriksa Bahan Baku (`Daging ayam ras` terpantau otomatis) dan membuka Harga Pangan. **PASS**
3. Putra memicu simulasi kenaikan harga ayam +20% → otomatis diarahkan ke Profit Risk Radar. **PASS**
4. Profit Risk Radar menampilkan dampak ke `Mi Ayam Komplit` (HPP aktual `Rp6.500 → Rp6.900`, margin `45,83% → 42,50%`, estimasi `-Rp24.000/hari`). **PASS**
5. Putra klik *Simulasikan Solusi* → Decision Simulator terbuka membawa `productId` & `alertId` otomatis. **PASS**
6. Putra mengunci Kondisi Awal, membandingkan Opsi A (+Rp1.000) vs Opsi B (tahan harga +20% ayam) lengkap dengan kurva sensitivitas dan *Minimal Penjualan*. **PASS**
7. Putra meminta perbandingan MarginGuard AI → hasil tervalidasi tampil dengan badge `Analisis MarginGuard AI` (0 nama model mentah). **PASS**

---

## 6. Bug yang Ditemukan & Diperbaiki Selama QA Phase 2

| ID | Temuan | Akar Masalah | Perbaikan & Status |
|---|---|---|---|
| **P2-BUG-01** | TypeScript error di `AppShell.tsx` & `SimulatorSensitivityChart.tsx` | `AppProvider` mengekspor array `toasts` + `dismissToast(id)`, dan nama tipe domain adalah `ScenarioResultSnapshot` & `ProfitVolumeChartPoint`. | Menyelaraskan stack `toasts` + mengembalikan banner `quarantinedNotice`/`storageConflictNotice` di `AppShell.tsx` dan memperbaiki impor tipe chart. **FIXED** |
| **P2-BUG-02** | Overflow horizontal `+43 px` pada `/app/asisten` di layar `360 px` | `Button` base class di `ui.tsx` menambahkan `whitespace-nowrap`, membuat tombol pertanyaan rekomendasi panjang melampaui lebar 360px. | Menghapus `whitespace-nowrap` pada `Button` dan menambahkan `max-w-full whitespace-normal text-left` pada tombol saran pertanyaan. Diverifikasi `0 px` overflow di 360px. **FIXED** |
| **P2-BUG-03** | Regresi selektor heading Dashboard & ARIA role tab Keuangan | `DashboardPage` sempat menyingkat judul dari `Ringkasan — <nama>` dan `FinancialsPage` mengubah role tombol kategori menjadi `role="tab"`. | Mengembalikan format judul `Ringkasan — <nama>` dan memakai `role="group"` + `aria-pressed` pada tombol kategori Keuangan. **FIXED** |
| **P2-BUG-04** | Regresi `aria-label` dropdown profil mobile (`Ganti profil usaha`) | Label `<select>` mobile berubah menjadi `"Pilih profil usaha aktif"`. | Mengembalikan `aria-label="Ganti profil usaha"` di `AppShell.tsx`. **FIXED** |
| **P2-BUG-05** | Duplikasi label `Mi Ayam Putra (Demo) (Demo)` di dropdown profil & typo `"ber kontras"` | Nama profil demo sudah mengandung `(Demo)` tetapi dropdown menambahkan `(Demo)` lagi; deskripsi palet Monochrome memiliki spasi ekstra. | Menambahkan cek `.includes('(demo)')` di dropdown profil desktop & mobile, serta memperbaiki typo menjadi `"berkontras"`. **FIXED** |
| **P2-BUG-06** | Garis grafik Decision Simulator masih setengah tergambar saat mount awal | Animasi internal default Recharts (`isAnimationActive={true}`) menggambar garis secara bertahap. | Menonaktifkan `isAnimationActive={false}` pada ketiga chart agar grafik langsung tampil utuh dan responsif. **FIXED** |
| **P2-BUG-07** | Error TypeScript `TS18048` (`targetMargin` bertipe `number \| undefined`) pada header hero Dashboard baru | `activeBusiness.targetMarginPct` bersifat opsional pada tipe domain `BusinessProfile`. | Normalisasi `activeBusiness.targetMarginPct ?? null` di `DashboardPage.tsx`. **FIXED** |
| **P2-BUG-08** | Kartu Dashboard terpotong tipis di tepi kanan pada mobile `390×844` saat inspeksi screenshot nyata | `body { overflow-x: hidden }` menyembunyikan overflow grid item `<section>` dan `Card` tanpa `min-w-0`. | Menambahkan `min-w-0` pada `Card`, wrapper grid, dan ketiga `<section>` kolom Dashboard. Diverifikasi bersih di `after/dashboard-mobile.png`. **FIXED** |
| **P2-BUG-09** | Tombol `Simulasi` di header Dashboard `1440×900` turun sendirian ke baris kedua | Skala font heading dan padding tombol terlalu lebar untuk 1 baris pada viewport `1440px`. | Menyelaraskan heading responsif (`text-[1.35rem] sm:text-[1.45rem] 2xl:text-[1.8rem]`) & padding tombol (`px-2.5`). Diverifikasi 1 baris rapi di `after/dashboard-desktop.png`. **FIXED** |
| **P2-BUG-10** | Teks sinyal di *"Perlu Perhatian Anda"* memanjang 6 baris pada kondisi risiko aktif | Kelas `block` sesudah `line-clamp-2` menimpa `display: -webkit-box`. | Menghapus `block` berlebih dan menghapus `backdrop-blur-[2px]` pada kartu spotlight. Diverifikasi rapi di `after/dashboard-desktop-risk-active.png`. **FIXED** |
| **P2-BUG-11** | Chunk `charts` (`407 kB`) masih ikut terunduh saat initial load mobile Dashboard | `DashboardTrendChart` ter-mount langsung (dan sempat memakai `rootMargin: '120px'`). | Menerapkan `IntersectionObserver` (`rootMargin: '0px'`) dengan `Skeleton` `h-56`: desktop tetap tampil langsung, mobile hemat `−409 kB` JS & `−43,1%` TBT saat initial load (`beforeScroll: 0 → afterScroll: 1`). **FIXED** |

---

## 7. Status PASS / FAIL / BLOCKED

- **PASS:** Seluruh verifikasi lint, typecheck, 62 unit/integration tests, 27/27 executed Playwright E2E tests (16 Phase 1 + 11 Phase 2), 20 kombinasi tema WCAG AA, 6 viewport responsif, animasi & reduced motion, produksi build, keamanan, dan alur kompetisi 11 langkah.
- **FAIL:** `0`
- **BLOCKED:** `0` *(Catatan: 1 item manusia — visual review final oleh anggota tim di browser langsung sebelum merge ke `main` — menunggu persetujuan tim sesuai instruksi Phase 2.)*
