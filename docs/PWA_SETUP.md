# MarginGuard — PWA Setup & Security Specification (Phase 3.1)

Dokumen ini menjelaskan implementasi Progressive Web App (PWA) MarginGuard yang dapat dipasang (*installable*) pada Android, Desktop, dan iOS tanpa mengorbankan isolasi data antar-akun.

---

## 1. Komponen PWA yang Diimplementasikan

| File | Peran | Header / Perilaku Cache |
|---|---|---|
| [`frontend/public/manifest.webmanifest`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/public/manifest.webmanifest) | Metadata aplikasi (`name: "MarginGuard"`, `short_name: "MarginGuard"`, `display: "standalone"`, `start_url: "/?source=pwa"`, `scope: "/"`, `theme_color: "#2453D4"`, `background_color: "#0B162C"`). | `public, max-age=0` |
| [`frontend/public/sw.js`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/public/sw.js) | Service Worker keamanan ketat (public-shell cache only + Web Push receiver + safe notification click). | `no-cache, no-store, must-revalidate` (di `vercel.json`) |
| [`frontend/public/offline.html`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/public/offline.html) | Halaman offline informatif berbahasa Indonesia yang ditampilkan saat navigasi tanpa koneksi internet. | Diprecache saat SW `install` |
| [`frontend/index.html`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/index.html) | Menghubungkan `<link rel="manifest">`, `theme-color` (Light/Dark), `apple-mobile-web-app-capable`, `apple-touch-icon`, serta font preload non-blocking. | `no-cache` |
| [`frontend/src/lib/pwa.ts`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/lib/pwa.ts) | Mengelola registrasi SW (ditunda via `requestIdleCallback` agar tidak mengganggu LCP), event `beforeinstallprompt`, deteksi `standalone`/iOS/Android, pembaruan aman (`SKIP_WAITING`), dan pembersihan cache saat logout (`CLEAR_RUNTIME_CACHES`). | Runtime klien |
| [`frontend/src/components/PwaInstallCard.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/components/PwaInstallCard.tsx) | Kartu instalasi di `/app/pengaturan`: tombol **Instal MarginGuard** hanya tampil jika `beforeinstallprompt` benar-benar tersedia & belum terinstal, dilengkapi panduan jujur Android & iOS. | UI Pengaturan |
| [`frontend/src/app/AppShell.tsx`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/AppShell.tsx) | Banner pembaruan versi aman (**Perbarui Sekarang**) saat Service Worker baru siap di background. | UI AppShell |

---

## 2. Daftar Aset Ikon PWA (dan Panduan Penggantian Opsional)

Seluruh ikon saat ini telah digenerate bersih dari perisai logo MarginGuard berlatar transparan:

| File | Dimensi | Ukuran Aktual | Purpose | Keterangan |
|---|---:|---:|---|---|
| [`frontend/public/icons/icon-192.png`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/public/icons/icon-192.png) | `192 × 192 px` | `35 KB` | `any` | Ikon launcher Android / shortcut PWA |
| [`frontend/public/icons/icon-512.png`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/public/icons/icon-512.png) | `512 × 512 px` | `181 KB` | `any` | Splash screen & instalasi Chrome/Edge |
| [`frontend/public/icons/icon-maskable-512.png`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/public/icons/icon-maskable-512.png) | `512 × 512 px` | `111 KB` | `maskable` | Ikon adaptif Android dengan safe-zone padding `#0B162C` |
| [`frontend/public/icons/apple-touch-icon-180.png`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/public/icons/apple-touch-icon-180.png) | `180 × 180 px` | `21 KB` | Apple iOS | Ikon Home Screen iPhone/iPad (Safari) |
| [`frontend/public/marginguard-logo.png`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/public/marginguard-logo.png) | `128 × 128 px` | `17 KB` | Navbar / BrandMark | Dioptimalkan dari `60,78 KB` (`256×256`) → `17,10 KB` (`−71,9%`) |
| [`frontend/public/favicon.png`](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/public/favicon.png) | `64 × 64 px` | `6 KB` | Favicon | Tab browser |

> **Ingin mengganti ikon dengan ekspor vektor desain baru?** Cukup timpa file dengan **nama dan dimensi persis sama** pada daftar di atas tanpa perlu mengubah `manifest.webmanifest` atau `index.html`. Untuk `icon-maskable-512.png`, sisakan margin aman minimal 10–15% di sekeliling perisai agar tidak terpotong oleh bentuk ikon lingkaran/squircle Android.

---

## 3. Kebijakan Keamanan & Isolasi Cache Service Worker

`frontend/public/sw.js` menerapkan prinsip **fail-closed cache isolation**:

1. **Yang BOLEH di-cache (Public Static Only):**
   - Precache minimal saat `install`: `/offline.html`, `/manifest.webmanifest`, `/favicon.png`, `/marginguard-logo.png`.
   - Runtime cache (`stale-while-revalidate`): hanya permintaan `GET` same-origin pada `/assets/*`, `/icons/*`, dan file statis publik di atas yang mengembalikan `response.ok`, `response.type === 'basic'`, tanpa `Set-Cookie`, dan tanpa `Cache-Control: no-store` / `private`.
2. **Yang TIDAK PERNAH di-cache (Bypass langsung ke jaringan):**
   - Semua request non-`GET` (`POST`, `PUT`, `PATCH`, `DELETE`).
   - Semua request cross-origin (Supabase REST/Auth, Google OAuth, PIHPS, fonts eksternal).
   - Semua path `/api/*` dan `/auth/*`.
   - Semua URL dengan parameter OAuth (`?code=`, `?access_token=`).
   - Semua request yang membawa header `Authorization` atau `X-MG-Client-Id`.
3. **Navigasi Halaman (Network-First):**
   - Permintaan navigasi HTML tidak pernah disajikan dari cache lama untuk menghindari kebocoran tampilan sesi lama; bila perangkat benar-benar offline, SW menyajikan `/offline.html`.
4. **Pembersihan Saat Logout (`AuthProvider.signOut()`):**
   - Mengirim pesan `{ type: 'CLEAR_RUNTIME_CACHES' }` ke Service Worker untuk menghapus `RUNTIME_ASSET_CACHE` dan menutup semua notifikasi aktif di perangkat.
5. **Anti-Open-Redirect pada Klik Notifikasi:**
   - Handler `notificationclick` memvalidasi `targetUrl` agar hanya mengizinkan path relatif internal yang diawali `/app` (fallback aman ke `/app/risiko`).

---

## 4. Alur Instalasi & Update Aman

- **Android (Chrome / Edge):** Jika memenuhi kriteria installability HTTPS + manifest + SW, event `beforeinstallprompt` ditangkap dan tombol **Instal MarginGuard** tampil di `/app/pengaturan`. Jika tidak, pengguna melihat panduan menu browser `⋮` → *Instal aplikasi / Tambahkan ke layar utama*.
- **iOS (Safari iPhone/iPad):** iOS tidak memancarkan `beforeinstallprompt`, sehingga tombol instalasi disembunyikan dan panduan langkah Safari (*Bagikan → Tambah ke Layar Utama*) ditampilkan dengan jelas.
- **Alur Pembaruan:** Ketika versi SW baru selesai terinstal (`state === 'installed'` dengan controller lama masih aktif), `AppShell` menampilkan banner non-intrusif; pembaruan baru diterapkan (`SKIP_WAITING` + reload) **hanya** saat pengguna menekan tombol **Perbarui Sekarang** agar pekerjaan/form pengguna tidak hilang mendadak.
