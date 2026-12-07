# MarginGuard — Development Roadmap

Dokumen ini merangkum perjalanan pengembangan MarginGuard dari Phase 1 hingga Phase 3.1 serta rencana terarah untuk Closed Beta dan pasca-beta (Phase 4+).

---

## Ringkasan Lini Masa Pengembangan

```mermaid
flowchart LR
  P1["Phase 1\nCore Domain, PIHPS,\nHPP, Risk Radar, AI\n(DONE)"] --> P2["Phase 2 & 2.4\nMaster Design System,\n10 Palettes, Privacy UX\n(DONE)"]
  P2 --> P3["Phase 3\nSupabase 3NF, Google Auth,\nFORCE RLS, AI Fail-Closed\n(DONE)"]
  P3 --> P31["Phase 3.1\nPWA, Smart Web Push,\nDemo AI Guard, Perf & Deploy Prep\n(DONE — Awaiting Secrets/Approval)"]
  P31 --> P4["Phase 4\nClosed Beta Deploy, Live Push QA,\nMobile Perf >=90, Paid AI Eval\n(NEXT)"]
```

---

## Fase yang Telah Selesai

### Phase 1 — Core Business Engine & Competition MVP (Selesai)
- 100% deterministic TypeScript financial engines (`BR01`–`BR25`): konversi satuan, Smart HPP, Laba vs Arus Kas, Profit Risk Radar, dan Decision Simulator berbasis baseline terkunci.
- Integrasi live data harga pangan PIHPS Bank Indonesia (`harga-pangan.fly.dev`) dengan stale-cache fallback.
- Integrasi Asisten AI tervalidasi fakta + Mode Demo (*Mi Ayam Putra* & *Kedai Es Teh Bu Rani*).

### Phase 2 & Phase 2.4 — Design System, Theming & UX Privacy Refinement (Selesai)
- Redesign struktural berbasis Master Design Reference, 10 palet warna × Light/Dark/System Mode dengan anti-flash pre-paint, dan responsivitas penuh `360px–1920px`.
- Modal Kebijakan Privasi & Ketentuan AI, penyederhanaan resep 1 porsi, Riwayat Pembelian dengan filter periode & metode bayar QRIS, serta chatbot modern dengan drawer Riwayat Chat.

### Phase 3 — Database, Google Authentication, RLS & AI Privacy (Selesai & Merged ke `main`)
- 21 tabel PostgreSQL 3NF pada Supabase (`0001`–`0004`), `FORCE ROW LEVEL SECURITY`, composite ownership FKs, 8 RPC atomik, Google Sign-In Only, halaman **Profil Usaha** terdedikasi (`/app/profil-usaha`), isolasi ketat Cloud vs Mode Demo, dan kebijakan AI fail-closed `AI_DATA_POLICY=demo_only`.

### Phase 3.1 — PWA, Smart Push Notification, AI Protection, Performance & Deployment Prep (Selesai Lokal di `phase4`)
- Installable PWA (`manifest.webmanifest`, ikon lengkap, `/offline.html`, security-isolated Service Worker, panduan instalasi Android & iOS).
- Smart Web Push Notifications (migrasi `0005`, `web-push` VAPID, anti-SSRF endpoint allowlist, privacy-safe lock screen payload, cron worker `POST /api/cron/price-alerts` dengan shared PIHPS cache, dedup & cooldown, Notification Bell Center).
- Proteksi AI Mode Demo berlapis (`5/hari` per sesi HMAC, `2 RPM`, `50 RPD` global, reservasi atomik, blokir PII pengunjung).
- Optimasi performa (`compression` gzip Express, lazy `AppShell` & `LegalModals`, pemisahan `catalogMetadata.ts`, optimasi logo −71,9%, penghapusan re-parse Zod saat cold first paint) + profiling Lighthouse nyata.
- Persiapan deployment (`frontend/vercel.json`, `backend/Dockerfile`, `render.yaml`, `scripts/smoke-deploy.mjs`, `.env.example` lengkap).

---

## Fase Berikutnya — Phase 4 (Closed Beta & Production Hardening)

### 4.1 Prasyarat Peluncuran Closed Beta (Immediate Next Actions)
1. **Rotasi Kredensial & Migrasi `0005`:** Rotasi `SUPABASE_SECRET_KEY`, jalankan migrasi `0005` di Supabase SQL Editor, verifikasi 26 tabel `FORCE RLS`.
2. **Aktivasi VAPID & Cron Secret:** Generate kunci VAPID via `npm run generate:vapid --workspace backend`, isi `VAPID_*`, `CRON_SECRET`, dan `DEMO_SESSION_SECRET`.
3. **Deployment Produksi (Setelah Persetujuan Pengguna):** Deploy Frontend ke Vercel + Backend ke Render + jadwal cron eksternal (GitHub Actions / cron-job.org) setiap 6 jam + update Google OAuth & Supabase Site URL produksi.
4. **Live QA Fisik:** Uji end-to-end 2 akun Google nyata (verifikasi RLS lintas akun), uji Web Push nyata pada Android Chrome, Desktop Chrome/Edge, dan iOS Safari Home Screen (iOS 16.4+), serta jalankan `scripts/smoke-deploy.mjs` terhadap URL produksi.

### 4.2 Optimasi Performa Mobile Lanjutan (Target Mobile Lighthouse ≥ 90)
- Memindahkan inisialisasi `@supabase/supabase-js` (`232 kB` raw / `60,6 kB` gzip) dan `AppProvider` menjadi lazy-loaded khusus rute aplikasi (`/app/*`, `/masuk`, `/onboarding`, `/auth/callback`) sehingga halaman publik `/` hanya memuat shell ringan (`< 120 kB` gzip total) dan mencapai **Mobile Performance ≥ 90** serta **LCP ≤ 2,5 s** bahkan pada simulasi slow-4G / 4× CPU throttling.
- Menambahkan Real User Monitoring (RUM) ringan (Web Vitals field collection) untuk membedakan metrik laboratorium vs pengalaman nyata pengguna UMKM di jaringan seluler Indonesia.

### 4.3 Skala & Kepatuhan Pasca-Beta
- Evaluasi migrasi AI dari Gemini Free Tier ke Paid Tier / Vertex AI (dengan perjanjian data non-training) sebelum mempertimbangkan aktivasi `AI_DATA_POLICY=production` untuk data UMKM nyata.
- Tinjauan kepatuhan UU PDP Indonesia (UU No. 27 Tahun 2022) & prosedur backup PostgreSQL otomatis harian.
- Observability produksi terstruktur (error tracking non-PII, alerting cron failure, dan pemantauan penggunaan kuota AI).
