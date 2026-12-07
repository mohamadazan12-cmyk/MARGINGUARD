# MarginGuard — Phase 3 Authentication & Functional Bug Fix Report

- **Tanggal:** 2026-12-07
- **Branch:** `phase-3/database-auth-security` (working tree lokal, belum di-commit/push menunggu persetujuan pengguna)
- **Lingkup:** Audit dan perbaikan bug autentikasi Google OAuth, bug kritis isolasi data cloud vs Mode Demo, bug pemilihan provinsi pada Onboarding, pemindahan fitur Profil Usaha ke menu tersendiri, audit menyeluruh fitur aplikasi, serta pengujian terverifikasi (unit, integrasi, live Supabase CRUD & RLS, Playwright E2E, dan production build).
- **Integritas Data Pengguna:** Data akun asli yang sudah ada pada database Supabase (`1` bisnis aktif) tidak disentuh, diubah, ataupun dihapus. Seluruh pengujian live menggunakan akun uji temporer terisolasi yang dibersihkan otomatis setelah pengujian.

---

## 1. Ringkasan Akar Masalah (Root Cause Analysis) & Perbaikan

### 1.1 Bug Kritis Isolasi Data — "Setelah login, bahan yang ditambahkan masuk ke Demo Putra"

#### Akar Masalah
1. **Hijack `activeBusinessId` ke `'demo-putra'` setelah mutasi cloud (`frontend/src/app/AppProvider.tsx`):**
   - Mutasi cloud (`addIngredient`, `recordPriceQuote`, `recordPurchase`, `saveProductWithRecipe`, `recordSale`, `recordExpense`, `recordCashAdjustment`, `saveScenario`) memanggil `executeCloudSync(..., { reloadAfter: true })`.
   - Di dalam `executeCloudSync`, `refreshCloudData()` dipanggil **tanpa `{ preferActivate: true }`**.
   - Di dalam `mergeCloudBundleIntoState(base, bundle, prevCloudId, preferActivate = false)`, baris pertama memanggil `stripBusinessFromState(base, prevCloudId)`.
   - Di dalam `stripBusinessFromState`, ketika `base.activeBusinessId === targetBizId`, nilai `activeBusinessId` diubah ke **`remainingBusinesses[0]?.id` — yaitu `'demo-putra'`**.
   - Akibatnya, setelah bahan pertama tersimpan di Supabase, state aktif **langsung teralihkan ke `'demo-putra'`**, sehingga input berikutnya masuk ke penyimpanan lokal Demo Putra.
2. **Fallback diam-diam ke Mode Demo saat koneksi Supabase gagal:**
   - Saat `loadAccountBundle` gagal (`cloudError !== null`), `activeBusinessId` yang sebelumnya tersimpan di LocalStorage (mis. `'demo-putra'`) tidak dibersihkan, sehingga `ProtectedAppRoute` tetap merender `<AppShell />` pada profil demo.
3. **Unmount halaman saat reload pasca-mutasi cloud:**
   - `refreshCloudData()` selalu mengatur `cloudLoading = true`, menyebabkan `ProtectedAppRoute` meng-unmount `<AppShell />` dan mereset state halaman setiap kali pengguna menyimpan transaksi cloud.
4. **Celah sinkronisasi tambahan:**
   - `syncEditSale` pada `frontend/src/repositories/supabaseRepository.ts` belum menyertakan `hpp_rp_snapshot` saat menyimpan koreksi penjualan.
   - `syncMarketForActiveProfile` pada `AppProvider.tsx` belum menyinkronkan alert risiko pasar baru ke tabel `risk_alerts` Supabase untuk akun cloud.
   - Toggle persetujuan AI cloud sebelumnya masih ikut menulis ke `localStorage` lokal browser.

#### Perbaikan Diterapkan
- **`frontend/src/app/AppProvider.tsx`:**
  - Memperbaiki `stripBusinessFromState` agar selalu mengembalikan `activeBusinessId: null` (tidak pernah jatuh ke `remainingBusinesses[0]` / `'demo-putra'`).
  - Memperbaiki `mergeCloudBundleIntoState` agar menangkap `wasActiveCloud` dan `activeWasDemo` **sebelum** proses strip, menjaga bisnis cloud tetap aktif pada setiap reload, dan mengosongkan `activeBusinessId` (bukan demo) untuk pengguna baru tanpa bisnis.
  - Memperbaiki `executeCloudSync` agar memanggil `refreshCloudData({ preferActivate: true, silent: true })` sehingga data cloud di-reload dengan UUID kanonis tanpa mengalihkan ke Demo Putra dan tanpa meng-unmount halaman aktif.
  - Memperbaiki blok `catch` di `refreshCloudData` agar mengosongkan `activeBusinessId` saat pemuatan cloud gagal (mencegah fallback diam-diam ke Demo Putra).
  - Memperketat pembersihan penuh pada logout dan pergantian akun (menghapus state bisnis cloud lama, sesi chat AI, penjelasan risiko, kuota, dan cache backend AI, serta menyimpan `activeBusinessId: null` ke LocalStorage agar refresh pasca-logout langsung menuju `/masuk`).
  - Memisahkan penyimpanan preferensi izin AI: akun cloud hanya menulis ke `privacy_consents` Supabase; `localStorage` hanya dipakai saat mode tanpa login/Demo.
  - Menyinkronkan alert pasar baru ke `risk_alerts` Supabase melalui `syncUpsertAlerts` saat akun cloud aktif.
- **`frontend/src/app/App.tsx`:**
  - Menambahkan `CloudConnectionErrorScreen` (`data-testid="cloud-connection-error"`) pada `ProtectedAppRoute`: ketika Supabase gagal dimuat, aplikasi menampilkan pesan error eksplisit dengan tombol **Coba Muat Ulang** dan **Keluar**, serta **tidak pernah** jatuh ke Mode Demo.
- **`frontend/src/repositories/supabaseRepository.ts`:**
  - Menambahkan `hpp_rp_snapshot: sale.hppRpSnapshot` pada `syncEditSale`.

---

### 1.2 Perbaikan Autentikasi Google OAuth & Alur Pengguna Baru vs Pengguna Lama

#### Akar Masalah
- Blok auto-provisioning sementara `'Usaha Saya'` di dalam `refreshCloudData` membuat akun Google baru langsung masuk ke `/app` melewati `/onboarding`.
- Pada `AuthCallbackPage.tsx`, `LoginPage.tsx`, dan `LandingPage.tsx`, ketika terjadi gangguan koneksi Supabase (`cloudError && !cloudBusinessId`), sistem berisiko mengira pengguna lama adalah pengguna baru dan mengarahkan ke `/onboarding`.
- Rute `/onboarding` belum memblokir akses langsung tanpa login ketika Supabase Auth aktif.

#### Perbaikan Diterapkan
- **Google Sign-In tetap satu-satunya metode login & pendaftaran** (100% passwordless; rute lama `/daftar`, `/lupa-password`, `/reset-password` redirect ke `/masuk`).
- Menghapus blok auto-create `'Usaha Saya'` di `AppProvider.tsx` sehingga:
  - **Pengguna Google baru** (`cloudBusinessId === null`) diarahkan ke **`/onboarding`**.
  - **Pengguna Google lama** (`cloudBusinessId !== null`) langsung masuk **`/app` Dashboard** dengan data cloud sebelumnya dan tidak pernah diminta mengisi onboarding lagi.
- **`frontend/src/pages/auth/AuthCallbackPage.tsx`**, **`LoginPage.tsx`**, **`LandingPage.tsx`:**
  - Menunggu `cloudResolvedForUserId === user.id` sebelum melakukan navigasi (mencegah redirect loop, flash onboarding, maupun infinite loading).
  - Menangani `cloudError && !cloudBusinessId` dengan menampilkan error + tombol **Coba Muat Ulang Data Usaha** (bukan diarahkan ke onboarding).
- **`frontend/src/pages/OnboardingPage.tsx`:**
  - Menunggu pemeriksaan status cloud selesai sebelum menampilkan form; jika pengguna sudah memiliki bisnis cloud, langsung redirect ke `/app`.
  - Jika Supabase Auth terkonfigurasi namun pengguna belum login, langsung redirect ke `/masuk?next=%2Fonboarding`.
  - Jika terjadi error pengecekan database, menampilkan kartu error + tombol retry agar pengguna lama tidak membuat profil duplikat.
  - Menampilkan pesan kesalahan inline yang jelas (`data-testid="onboarding-error"`) saat penyimpanan gagal, tanpa menghapus isi formulir.

---

### 1.3 Bug Pemilihan Provinsi pada Onboarding (Dropdown Tidak Dapat Digunakan)

#### Akar Masalah
- Pada `frontend/src/services/apiClient.ts`, helper `cachedDeduplicatedGet` menyimpan promise `fetch(..., { signal })` milik pemanggil pertama ke dalam `Map` global `inflightGets`.
- Karena aplikasi berjalan di bawah **React 19 `<StrictMode>`**, proses mount pertama memanggil `fetchMarketRegions({ level: 'province', signal: c1.signal })`, lalu cleanup StrictMode langsung memanggil `c1.abort()`.
- Mount kedua langsung memanggil `fetchMarketRegions({ level: 'province', signal: c2.signal })` pada tick yang sama dan menerima promise `inflightGets` yang **sudah di-abort oleh `c1`**.
- Mount kedua menerima `AbortError` padahal `c2.signal.aborted === false`, sehingga `provinces` tetap kosong (`[]`) dan `<select id="ref-province">` tidak dapat digunakan.
- Selain itu, respons dengan status `unavailable` / array kosong ikut di-cache selama 60 detik.
- Pemeriksaan langsung terhadap upstream `https://harga-pangan.fly.dev/wilayah?level=provinsi` memastikan API mengembalikan HTTP 200 dengan **34 provinsi** valid dan `UpstreamRegionsResponseSchema` pada backend sudah 100% cocok.

#### Perbaikan Diterapkan
- **`frontend/src/services/apiClient.ts`:**
  - Memisahkan `AbortSignal` per-komponen dari `fetch()` bersama melalui helper `withCallerAbortSignal` sehingga cleanup mount #1 StrictMode tidak pernah membatalkan request bersama untuk mount #2.
  - Menambahkan predikat `shouldCache` agar respons `unavailable` atau `data.length === 0` tidak pernah disimpan di cache.
  - Mengekspor `clearApiGetCache` untuk determinisme pengujian unit.
- **`frontend/src/pages/OnboardingPage.tsx` & `frontend/src/pages/BusinessProfilePage.tsx`:**
  - Memastikan seluruh **34 provinsi PIHPS** (dan kabupaten/kota opsional) termuat penuh dan langsung dapat dipilih.
  - Menambahkan tombol **Muat Ulang Provinsi** (`refresh: true`) saat terjadi gangguan jaringan sementara, serta indikator loading untuk daftar provinsi dan kabupaten/kota.

---

### 1.4 Pemindahan Fitur "Profil Usaha" ke Menu Tersendiri

#### Perubahan Arsitektur & Navigasi
- **Konstanta bersama:** Membuat [`frontend/src/domain/constants.ts`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/constants.ts) untuk daftar `BUSINESS_TYPES`.
- **Halaman baru:** Membuat [`frontend/src/pages/BusinessProfilePage.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/BusinessProfilePage.tsx) pada rute **`/app/profil-usaha`** yang memuat ringkasan identitas usaha serta form edit lengkap:
  - Nama Usaha (validasi 1–80 karakter)
  - Jenis Usaha (dropdown `BUSINESS_TYPES`)
  - Lokasi Usaha
  - Provinsi & Kota/Kabupaten Referensi Harga Pangan (PIHPS, 34 provinsi + tombol Muat Ulang)
  - Target Margin Kotor (%)
  - Ambang Sinyal Naik Harga (%) dan Batas Hari Harga Manual
- **Penghapusan duplikasi:** Menghapus seluruh form dan state Profil Usaha dari [`frontend/src/pages/SettingsPage.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/SettingsPage.tsx) (-264 baris). `Pengaturan` kini fokus pada Akun & Keamanan, Impor Data Lokal Lama (bila ada), Tampilan (10 palet & Terang/Gelap/Sistem), Manajemen Demo (khusus Mode Demo), Status Layanan & Privasi AI, serta Kebijakan Privasi & Ketentuan AI.
- **Navigasi konsisten Desktop & Mobile:**
  - Menambahkan menu **`Profil Usaha`** (`/app/profil-usaha`) pada sidebar desktop dan laci mobile **Lainnya** di [`frontend/src/app/AppShell.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/AppShell.tsx).
  - Mengarahkan kartu profil sidebar (expanded/collapsed), pill profil mobile, serta tombol **Ubah Wilayah / Atur Wilayah Referensi** di [`frontend/src/pages/MarketPage.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/MarketPage.tsx) ke `/app/profil-usaha`.
  - Menyembunyikan tombol `+ Buat Profil Usaha Baru` pada menu mobile untuk akun cloud single-business agar konsisten dengan arsitektur 1 akun = 1 usaha.
  - Memperbarui [`frontend/src/components/QuickGuideModal.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/components/QuickGuideModal.tsx) sehingga panduan fitur turut mencantumkan **Profil Usaha** (total 10 fitur).

---

## 2. Audit Fitur Menyeluruh (Mode Demo & Akun Cloud Asli)

| Fitur / Modul | Mode Demo (LocalStorage Terpisah) | Akun Asli (Supabase + RLS) | Status |
|---|---|---|---|
| **Landing & Google Auth (`/`, `/masuk`, `/auth/callback`)** | Tombol Demo Putra & Bu Rani langsung masuk `/app` tanpa login | Google Sign-In passwordless; rute lama redirect ke `/masuk`; proteksi rute aktif | Lulus |
| **Onboarding (`/onboarding`)** | Lokal (saat Supabase tidak dikonfigurasi) | Pengguna baru wajib onboarding; 34 provinsi PIHPS aktif; pengguna lama skip ke `/app`; hasil dashboard kosong | Lulus |
| **Dashboard (`/app`)** | KPI, grafik tren harian, filter periode, Quick Guide | Kosong tanpa data sintetis pasca-onboarding; terupdate real-time dari data cloud | Lulus |
| **Bahan & Pembelian + Riwayat (`/app/bahan`)** | Tambah/edit/hapus bahan, pembelian QRIS/Tunai, tab Riwayat & tabel toggle | Tersimpan di `ingredients`, `ingredient_price_history`, `ingredient_purchases` via RPC atomik; tidak pernah pindah ke Demo | Lulus |
| **Produk, Resep & HPP (`/app/produk`)** | Resep 1 porsi, konversi satuan, kalkulasi HPP & margin | Tersimpan via `save_product_with_recipe_atomic`; kalkulasi HPP diverifikasi (`Rp3.000` untuk 0,2 kg @ Rp15.000/kg) | Lulus |
| **Keuangan (`/app/keuangan`)** | Penjualan, pengeluaran, tambah modal/ambil pribadi (BR09) | RPC `record_sale_atomic`, koreksi penjualan (`hpp_rp_snapshot`), `operating_expenses`, `capital_transactions` terverifikasi | Lulus |
| **Harga Pangan (`/app/pasar`)** | Grafik tren 7/30/90 hari, pencarian komoditas, mode terang/gelap | Mengarah ke `/app/profil-usaha` untuk ubah wilayah; data PIHPS tersinkronisasi | Lulus |
| **Profit Risk Radar (`/app/risiko`)** | Kartu ringkas, pil cakupan interaktif, simulasi shock, konfirmasi pemasok | Alert tersinkronisasi ke `risk_alerts` Supabase dengan isolasi akun | Lulus |
| **Decision Simulator (`/app/simulasi`)** | Perbandingan skenario terhadap baseline terkunci, simpan/hapus | Tersimpan di `saved_scenarios` Supabase dengan validasi kepemilikan | Lulus |
| **MarginGuard AI (`/app/asisten`)** | Kuota harian terpisah, riwayat chat lokal, consent opt-in | Percakapan & consent tersimpan opt-in di `ai_conversations`, `ai_messages`, `privacy_consents`; IDOR diblokir (403) | Lulus |
| **Profil Usaha (`/app/profil-usaha`)** | Edit nama, jenis, lokasi, wilayah PIHPS, target margin & ambang | Sinkron ke `businesses` & `business_settings`; persisten lintas refresh & perangkat | Lulus |
| **Pengaturan (`/app/pengaturan`)** | Tema 10 palet + Terang/Gelap/Sistem, Reset Demo, status layanan, privasi | Akun Google terverifikasi, ubah nama pemilik, logout, hapus akun; nol duplikasi Profil Usaha | Lulus |

---

## 3. Hasil Pengujian Terverifikasi (Benar-Benar Dijalankan)

### 3.1 Pemeriksaan Statis, Build, & Keamanan Bundle

| Pengujian | Perintah | Hasil Aktual |
|---|---|---|
| TypeScript Check (Backend + Frontend) | `npm run typecheck` | **LULUS** (exit code 0, 0 error) |
| ESLint (Backend + Frontend) | `npm run lint` | **LULUS** (exit code 0, 0 error/warning) |
| Production Build (Backend + Frontend) | `npm run build` | **LULUS** (`tsc` + `vite build` 13,16 detik) |
| Pemindaian Rahasia pada Bundle `frontend/dist` | Regex `sb_secret_[A-Za-z0-9_-]{8,}\|AIzaSy...\|service_role` | **LULUS** (`ACTUAL_LEAKED_SECRETS=0`) |

### 3.2 Unit & Integration Tests (`npm run test`)

| Workspace | File Uji | Jumlah & Hasil |
|---|---|---|
| **Backend (Vitest)** | `phase3-security-privacy.test.ts`, `ai.test.ts`, `market.test.ts` | **27/27 LULUS** (3 file) |
| **Frontend (Vitest + RTL)** | `domain-edge-cases`, `finance-risk-simulator`, `ai-context`, `figcraft-refinement`, `repository-and-isolation`, `appearance`, `units-and-hpp`, `phase24-ux-privacy`, `phase3-auth-migration-isolation` | **68/68 LULUS** (9 file) |
| **Total Otomatis** | — | **95/95 LULUS** |

Cakupan regresi baru yang ditambahkan di [`frontend/src/tests/phase3-auth-migration-isolation.test.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/tests/phase3-auth-migration-isolation.test.tsx):
- Pengguna baru (0 bisnis) → `/onboarding` meski LocalStorage sebelumnya aktif di Demo Putra; pengguna lama di `/onboarding` → redirect ke `/app`.
- **Regresi Kritis:** Tambah bahan pada akun cloud memanggil `syncIngredientInsert`, me-reload cloud bundle, menjaga `activeBusinessId` tetap di bisnis cloud (bukan `demo-putra`), dan tidak menulis data cloud ke LocalStorage.
- Kegagalan koneksi Supabase menampilkan `cloud-connection-error` (bukan Mode Demo) dan pulih setelah klik `Coba Muat Ulang`.
- Pergantian akun User A → User B di browser yang sama membersihkan seluruh state User A.
- `fetchMarketRegions` kebal terhadap `AbortError` mount #1 React StrictMode dan tidak men-cache hasil `unavailable`.
- Pemisahan penuh `/app/profil-usaha` vs `/app/pengaturan` (nol duplikasi form).

### 3.3 Pengujian Langsung Database Supabase — CRUD, Lintas Perangkat & Pen-Test RLS (Live)

Dijalankan langsung terhadap proyek Supabase live menggunakan 2 akun uji temporer (`User A` dan `User B`) dengan **JWT `authenticated` asli** (tanpa bypass `service_role`), lalu dibersihkan otomatis di blok `finally`:

- **Hasil: 26/26 LULUS**
  - Sign-in JWT asli User A & User B, pemeriksaan 0 bisnis awal, idempotensi RPC `ensure_user_profile_and_business` (dipanggil 2× mengembalikan 1 UUID yang sama).
  - Pembaruan Profil Usaha (`businesses` + `business_settings`), CRUD penuh + RPC atomik (`ingredients`, `record_ingredient_purchase_atomic`, `save_product_with_recipe_atomic`, `record_sale_atomic`, koreksi `sales` + `hpp_rp_snapshot`, `operating_expenses`, `capital_transactions`, `risk_alerts`, `saved_scenarios`, `ai_conversations`/`ai_messages`, `privacy_consents`, dan operasi delete/soft-delete).
  - Simulasi lintas perangkat (client Supabase baru untuk User A membaca seluruh perubahan secara identik).
  - **Uji Penetrasi RLS Lintas Akun:**
    - `User B` membaca 15 tabel privat milik `User A` → **0 baris bocor (`leaks=0`)**.
    - `User B` mencoba `UPDATE`/`DELETE` baris `User A` → **0 baris berubah** (diverifikasi utuh).
    - `User B` mencoba injeksi lintas-tenant pada RPC & composite FK (`business_id`/`ingredient_id`/`product_id` milik `User A`) → **DITOLAK (`42501`)**.
    - `User B` mencoba menulis langsung ke tabel kuota AI (`ai_daily_usage`, `ai_global_usage`) → **DITOLAK (`42501`/`PGRST204`)**.
    - Client `anon` (tanpa login) membaca tabel privat & memanggil RPC onboarding → **DITOLAK (`42501`)**.
  - Pembersihan akun temporer & verifikasi data akun asli tidak tersentuh (`pre=1, post=1`).

### 3.4 Live Browser End-to-End (Chromium + Dev Server Lokal + Live Supabase + React 19 StrictMode)

Dijalankan dengan Chromium headless terhadap `http://localhost:5173` (dengan `frontend/.env.local` aktif) dan `http://localhost:3001` serta Supabase live menggunakan 2 akun uji temporer yang dibersihkan di akhir:

- **Hasil: 17/17 LULUS**
  1. Akses langsung tanpa login ke `/app/keuangan` → redirect ke `/masuk?next=%2Fapp%2Fkeuangan`.
  2. Akses langsung tanpa login ke `/onboarding` → redirect ke `/masuk?next=%2Fonboarding`.
  3. Akun baru User A → redirect ke `/onboarding` (tanpa banner Demo).
  4. Dropdown provinsi `/onboarding` memuat **35 opsi (34 provinsi PIHPS + placeholder)** di bawah React 19 StrictMode.
  5. Simpan onboarding → masuk `/app` Dashboard kosong tanpa data sintetis.
  6. Pengguna lama mengunjungi `/onboarding` → langsung kembali ke `/app`.
  7. **Regresi Kritis:** Tambah bahan `Sawi E2E Cloud` pada `/app/bahan` → tersimpan di Supabase (`dbIngs=1`), tetap pada akun usaha asli (`demoBanner=0`), dan **0 byte bocor ke LocalStorage**.
  8. Refresh halaman (`page.reload()`) → sesi dan data bahan cloud tetap tampil.
  9. Tambah produk & resep (`Nasi Sawi E2E`, 0,2 kg Sawi) → kalkulasi HPP akurat (`Rp3.000`).
  10. Seluruh rute fitur cloud (`/app/keuangan`, `/app/pasar`, `/app/risiko`, `/app/simulasi`, `/app/asisten`) terbuka dengan `0` page error.
  11. Edit Profil Usaha di `/app/profil-usaha` (nama, jenis usaha, provinsi DKI Jakarta, target margin 50%) + reload → persisten dari Supabase.
  12. `/app/pengaturan` memiliki `0` duplikasi form Profil Usaha.
  13. Viewport mobile (`390×844`): menu **Lainnya** menampilkan `Profil Usaha`, menyembunyikan `+ Buat Profil Usaha Baru` untuk akun cloud, dan `0` horizontal overflow.
  14. Lintas perangkat (Browser Context #2 bersih) login sebagai User A → langsung melihat `Warung E2E Updated` & `Sawi E2E Cloud`.
  15. Logout pada Browser Context #1 → `/app` diblokir ke `/masuk` → login User B di browser yang sama → diarahkan ke `/onboarding` dengan `0` sisa data User A.
  16. Perpindahan dari Mode Demo (buka Demo Putra terlebih dahulu) ke akun asli User A → langsung masuk ke `Warung E2E Updated` (`demoBanner=0`).
  17. Pembersihan akun uji & verifikasi bisnis asli tidak tersentuh (`pre=1, post=1`).

### 3.5 Playwright E2E Suite Repositori (Desktop `1440×900` & Mobile `390×844`)

| Suite Playwright | Hasil Aktual | Catatan |
|---|---|---|
| `e2e/phase2-ui-and-theming.spec.ts` | **11/11 LULUS** (1 skip duplikasi matriks mobile) | Termasuk 10 palet × Light/Dark, System Mode, toast di `/app/profil-usaha`, & matriks 6-viewport (termasuk `/app/profil-usaha`) |
| `e2e/phase24-ux-privacy.spec.ts` | **7/7 LULUS** (1 skip duplikasi matriks mobile) | Quick Guide, Privacy/AI Terms, AI Chatbot & kuota, Keuangan BR09, grafik Harga Pangan |
| `e2e/phase3-auth-and-security.spec.ts` | **4/4 LULUS** (Desktop & Mobile) | Landing Google OAuth card, Mode Demo, Riwayat Pembelian, Risk Radar, menu & halaman `/app/profil-usaha` (34 provinsi PIHPS), & nol duplikasi di `/app/pengaturan` |
| `e2e/figcraft-refinement.spec.ts` | **5/5 LULUS** (1 skip duplikasi matriks mobile) | Fokus modal, resep 1 porsi, validasi Rp0, & matriks 5-viewport (termasuk `/app/profil-usaha`) |
| `e2e/marginguard.spec.ts` (Desktop dengan `frontend/.env.local` aktif) | **5 LULUS, 3 GAGAL (ekspektasi guard auth)** | 5 skenario Mode Demo/AI/Responsive lulus. 3 tes lama Phase 1 (`L259`, `L597`, `L859`) mengakses `/onboarding` **tanpa login** untuk profil lokal offline sehingga **diblokir secara benar** oleh guard auth Phase 3 (`/masuk?next=%2Fonboarding`) karena `frontend/.env.local` aktif. Alur onboarding + dashboard kosong + CRUD + HPP terautentikasi telah terverifikasi 17/17 pada uji browser live (Bagian 3.4). |

---

## 4. Pengujian Manual yang Masih Diperlukan oleh Pengguna

Pengujian berikut belum dapat diotomatisasi sepenuhnya karena memerlukan interaksi OAuth Google langsung dengan akun Gmail asli atau perangkat fisik terpisah:

1. **Alur OAuth Google Interaktif (Akun Gmail Baru Asli):**
   - Buka browser bersih / Incognito → klik **Lanjutkan dengan Google** dengan akun Gmail yang belum pernah masuk MarginGuard → verifikasi redirect ke `/onboarding`, pilih salah satu dari 34 provinsi PIHPS, simpan profil → verifikasi masuk ke Dashboard kosong tanpa data Demo Putra → tambahkan bahan baru → pastikan nama usaha di sidebar tetap usaha Anda (bukan Demo Putra) dan bertahan setelah refresh.
2. **Alur OAuth Google Interaktif (Akun Gmail Lama Asli):**
   - Login dengan akun Gmail utama Anda yang sudah memiliki profil usaha di Supabase → verifikasi langsung masuk `/app` Dashboard tanpa diminta onboarding ulang, lalu buka menu **Profil Usaha** untuk mengedit nama/jenis/provinsi/target margin dan refresh halaman.
3. **Dua Akun Gmail Berbeda di Browser yang Sama:**
   - Dari akun Gmail 1, klik **Keluar (Logout)** di Pengaturan → login kembali menggunakan akun Gmail 2 pada browser yang sama → pastikan tidak ada data akun 1 yang tampil.
4. **Uji Lintas Perangkat Fisik (Laptop + HP):**
   - Login dengan akun Gmail yang sama di laptop dan di ponsel → tambah bahan/penjualan di perangkat pertama → refresh di perangkat kedua dan pastikan data sinkron serta navigasi mobile (menu **Lainnya** → **Profil Usaha**) rapi.
5. **Simulasi Putus Internet di Browser (DevTools Offline):**
   - Saat akun asli login, aktifkan mode **Offline** di DevTools lalu refresh `/app` → pastikan muncul layar error koneksi database (`Gagal Terhubung ke Database Usaha`) dengan tombol **Coba Muat Ulang** dan **tidak** jatuh ke Demo Putra.

---

## 5. Daftar File yang Diubah / Ditambahkan (Fase Bug-Fix Ini)

- [`frontend/src/app/AppProvider.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/AppProvider.tsx) — Perbaikan isolasi `activeBusinessId`, `stripBusinessFromState`, `mergeCloudBundleIntoState`, `executeCloudSync` (`preferActivate + silent`), penghapusan auto-create `'Usaha Saya'`, isolasi consent & logout/account-switch purge, serta sinkronisasi alert pasar cloud.
- [`frontend/src/app/App.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/App.tsx) — Penambahan rute `/app/profil-usaha` dan `CloudConnectionErrorScreen` pada `ProtectedAppRoute` (tanpa fallback demo).
- [`frontend/src/app/AppShell.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/AppShell.tsx) — Penambahan menu **Profil Usaha** pada navigasi desktop & mobile, pengalihan klik kartu profil ke `/app/profil-usaha`, dan penyembunyian `+ Buat Profil Usaha Baru` untuk akun cloud.
- [`frontend/src/pages/BusinessProfilePage.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/BusinessProfilePage.tsx) — Halaman tersendiri **Profil Usaha** (nama, jenis usaha, lokasi, provinsi/kota PIHPS, target margin, ambang peringatan).
- [`frontend/src/domain/constants.ts`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/constants.ts) — Daftar tunggal `BUSINESS_TYPES`.
- [`frontend/src/pages/SettingsPage.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/SettingsPage.tsx) — Penghapusan duplikasi form Profil Usaha.
- [`frontend/src/pages/OnboardingPage.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/OnboardingPage.tsx) — Proteksi auth & returning-user, tombol Muat Ulang Provinsi, loading states, dan pesan error simpan inline.
- [`frontend/src/services/apiClient.ts`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/services/apiClient.ts) — Perbaikan `cachedDeduplicatedGet` (`withCallerAbortSignal` + `shouldCache`) untuk mengatasi abort race React 19 StrictMode.
- [`frontend/src/pages/auth/AuthCallbackPage.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/auth/AuthCallbackPage.tsx), [`LoginPage.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/auth/LoginPage.tsx), [`LandingPage.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/LandingPage.tsx) — Penanganan `cloudError` & routing aman pengguna baru vs lama.
- [`frontend/src/auth/AuthProvider.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/auth/AuthProvider.tsx) — Sinkronisasi `initialAuthOverride.user` untuk pengujian pergantian akun.
- [`frontend/src/repositories/supabaseRepository.ts`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/repositories/supabaseRepository.ts) — Penambahan `hpp_rp_snapshot` pada `syncEditSale`.
- [`frontend/src/pages/MarketPage.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/pages/MarketPage.tsx) & [`frontend/src/components/QuickGuideModal.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/components/QuickGuideModal.tsx) — Pembaruan tautan wilayah & panduan fitur ke `/app/profil-usaha`.
- [`frontend/src/tests/phase3-auth-migration-isolation.test.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/tests/phase3-auth-migration-isolation.test.tsx), [`frontend/src/tests/phase24-ux-privacy.test.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/tests/phase24-ux-privacy.test.tsx), [`e2e/phase3-auth-and-security.spec.ts`](file:///c:/Users/Hype%20AMD/MARGINGUARD/e2e/phase3-auth-and-security.spec.ts), [`e2e/phase2-ui-and-theming.spec.ts`](file:///c:/Users/Hype%20AMD/MARGINGUARD/e2e/phase2-ui-and-theming.spec.ts), [`e2e/figcraft-refinement.spec.ts`](file:///c:/Users/Hype%20AMD/MARGINGUARD/e2e/figcraft-refinement.spec.ts) — Pengujian regresi baru & pembaruan rute `/app/profil-usaha`.
