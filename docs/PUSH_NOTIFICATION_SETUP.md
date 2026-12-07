# MarginGuard — Smart Web Push Notification & Cron Setup (Phase 3.1)

Dokumen ini menjelaskan arsitektur, konfigurasi VAPID, keamanan anti-SSRF, privasi layar kunci, pengujian perangkat, dan eksekusi worker cron pemantau harga pangan MarginGuard.

---

## 1. Ringkasan Arsitektur

1. **Opt-In Eksplisit di Pengaturan (`/app/pengaturan`):**
   - Izin notifikasi browser (`Notification.requestPermission()`) **TIDAK PERNAH** diminta otomatis saat halaman dimuat; hanya diminta ketika pengguna akun **Usaha Saya** menekan tombol **Aktifkan Notifikasi Perangkat**.
   - Pengguna dapat mengatur 3 kategori secara granular: **Peringatan Harga Bahan**, **Peringatan Risiko HPP**, dan **Peringatan Margin**, serta mengirim **Notifikasi Percobaan**.
   - **Mode Demo** tidak pernah mendaftarkan push perangkat atau menyentuh database notifikasi; tersedia tombol **Simulasi Notifikasi dalam Aplikasi (Simulasi)** yang hanya muncul di Notification Bell Center lokal dengan label **`Simulasi`**.
2. **Backend API (`/api/notifications/*`):**
   - `GET /api/notifications/config` — mengembalikan status `pushConfigured` dan **hanya** `vapidPublicKey` (tidak pernah membocorkan `VAPID_PRIVATE_KEY`).
   - `GET /api/notifications?businessId=<uuid>` — daftar notifikasi terbaru, jumlah `unreadCount`, preferensi, dan jumlah perangkat aktif (wajib JWT + verifikasi kepemilikan usaha).
   - `PUT /api/notifications/preferences` — ubah preferensi kategori & cooldown (`1–168` jam).
   - `POST /api/notifications/subscriptions` — simpan langganan push setelah lolos validasi anti-SSRF; secara otomatis menonaktifkan langganan akun lain pada endpoint browser yang sama (*shared-device isolation*).
   - `DELETE /api/notifications/subscriptions` — nonaktifkan langganan (juga dipanggil otomatis saat logout).
   - `POST /api/notifications/read` & `POST /api/notifications/read-all` — tandai notifikasi sudah dibaca.
   - `POST /api/notifications/test` — simpan notifikasi percobaan di feed & kirim push layar kunci ramah privasi ke perangkat aktif.
3. **Scheduled Price Alert Worker (`POST /api/cron/price-alerts`):**
   - Dilindungi secara *fail-closed* oleh `CRON_SECRET` (`≥ 16` karakter, perbandingan `crypto.timingSafeEqual`; mengembalikan HTTP `503` jika belum dikonfigurasi, `401` jika token salah, `409` jika job masih berjalan).
   - **Shared Market Price Cache:** Mengumpulkan pasangan unik `(regionKey, commodityId)` lintas seluruh usaha terpantau dan mengambil data PIHPS **1 kali saja per pasangan unik**, lalu menghitung dampak kenaikan harga, proyeksi HPP, dan proyeksi margin secara **100% deterministik (0 panggilan AI, tidak menimpa harga/HPP aktual)**.
   - **Anti-Spam & Pembersihan Otomatis:** Menolak data pasar basi (`> 14 hari`), menggabungkan peringatan terkait, menegakkan deduplikasi (`dedup_key`) + jeda cooldown per kategori (`cooldown_hours`, default `12 jam`), mencegah duplikasi kirim ke perangkat yang sama (`notification_delivery_logs`), dan otomatis menonaktifkan langganan yang mengembalikan HTTP `404` / `410` dari layanan push.

---

## 2. Keamanan Anti-SSRF & Privasi Layar Kunci

- **Anti-SSRF Endpoint Allowlist (`backend/src/services/pushService.ts`):** Hanya menerima endpoint `https://` port standar `443`, tanpa kredensial URL, bukan IP/localhost/domain internal, dan host berada pada layanan push browser tepercaya:
  - `fcm.googleapis.com`, `android.googleapis.com`
  - `updates.push.services.mozilla.com`, `*.push.services.mozilla.com`
  - `web.push.apple.com`, `*.push.apple.com`
  - `*.notify.windows.com`, `*.push.samsungosp.com`
- **Privacy-Safe Lock Screen (`sanitizeLockScreenPushPayload`):** Pesan push ke perangkat tidak pernah mencantumkan omzet, laba bersih, angka `Rp`, nama usaha sensitif, email, atau token — hanya peringatan netral yang mengarahkan ke `/app/risiko` saat diketuk. Pola `Rp`, email, dan JWT disaring ulang secara otomatis sebagai lapisan pertahanan kedua.

---

## 3. Cara Generate VAPID Keys & Konfigurasi Environment

1. Jalankan perintah berikut dari root repository:
   ```powershell
   npm run generate:vapid --workspace backend
   ```
2. Salin output ke `backend/.env` (dan ke Environment Variables platform hosting backend saat deploy — **JANGAN pernah commit ke Git atau taruh di `frontend/.env.local`**):
   ```env
   VAPID_PUBLIC_KEY=<public_key_hasil_generate>
   VAPID_PRIVATE_KEY=<private_key_hasil_generate>
   VAPID_SUBJECT=mailto:admin@domain-anda.com
   CRON_SECRET=<string_acak_minimal_32_karakter>
   DEMO_SESSION_SECRET=<string_acak_minimal_32_karakter>
   ```
3. Pastikan migrasi [`supabase/migrations/0005_notifications_push_and_demo_quota.sql`](file:///c:/Users/Hype%20AMD/MARGINGUARD/supabase/migrations/0005_notifications_push_and_demo_quota.sql) sudah dijalankan pada Supabase SQL Editor.

---

## 4. Cara Menguji Push Notification pada Perangkat Nyata

> **Catatan Status Saat Ini:** Seluruh alur backend, SSRF guard, cron dedup, cleanup 410, dan UI telah lulus uji otomatis (`backend/src/tests/phase31-push-cron-demo-ai.test.ts` + `frontend/src/tests/phase31-pwa-push-ai-ui.test.tsx`). Pengiriman push fisik ke perangkat nyata berstatus **`BLOCKED`** hingga langkah konfigurasi VAPID + migrasi `0005` di atas selesai dilakukan oleh pengguna.

### A. Desktop (Chrome / Edge di Windows/macOS — `localhost` atau HTTPS)
1. Pastikan `VAPID_*` terisi di `backend/.env` dan migrasi `0005` sudah diterapkan di Supabase.
2. Jalankan `npm run dev`, masuk dengan akun Google di `/masuk`, buka `/app/pengaturan`.
3. Pada kartu **Notifikasi Peringatan Harga & Margin**, klik **Aktifkan Notifikasi Perangkat**, lalu pilih **Allow / Izinkan** pada dialog browser.
4. Klik **Kirim Notifikasi Percobaan** — notifikasi sistem desktop akan muncul dan badge lonceng di header bertambah.
5. Klik notifikasi sistem — tab MarginGuard akan fokus dan terbuka ke `/app/risiko`.

### B. Android (Chrome / Edge — Wajib HTTPS)
1. Buka URL HTTPS deployment MarginGuard di Chrome Android.
2. Opsional (disarankan): pasang aplikasi lewat **Instal MarginGuard** atau menu `⋮ → Instal aplikasi`.
3. Masuk dengan Google, buka `/app/pengaturan` → **Aktifkan Notifikasi Perangkat** → **Izinkan**.
4. Klik **Kirim Notifikasi Percobaan** dan kunci layar untuk memverifikasi notifikasi layar kunci bebas angka sensitif `Rp`/omzet.

### C. iOS (iPhone / iPad — Wajib iOS 16.4+ & Installed Home Screen PWA)
1. Buka URL HTTPS MarginGuard menggunakan **Safari** (bukan Chrome/in-app browser).
2. Ketuk **Bagikan (Share)** → **Tambah ke Layar Utama (Add to Home Screen)**.
3. **Buka MarginGuard dari ikon Layar Utama** (Web Push tidak tersedia di tab Safari biasa; UI MarginGuard menampilkan peringatan panduan otomatis jika belum dibuka dari Home Screen).
4. Masuk dengan Google → `/app/pengaturan` → **Aktifkan Notifikasi Perangkat** → **Izinkan** → uji dengan **Kirim Notifikasi Percobaan**.

### D. Menguji Trigger Cron Pemantau Harga Secara Manual
```powershell
Invoke-RestMethod -Method Post -Uri "http://localhost:3001/api/cron/price-alerts" -Headers @{ "X-Cron-Secret" = "<CRON_SECRET_ANDA>" }
```
Respons JSON menampilkan ringkasan transparan: `businessesEvaluated`, `uniqueMarketPairsFetched`, `notificationsCreated`, `notificationsCooldownSkipped`, `pushSent`, `pushExpiredCleaned`, dan `pushFailed`.
