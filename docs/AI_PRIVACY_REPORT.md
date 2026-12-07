# MarginGuard — AI Privacy & Data Protection Report (Phase 3.8)

**Branch:** `phase-3/database-auth-security`  
**Date:** 2026-12-07  
**Core Enforcement Modules:**
- [`backend/src/services/aiPrivacyFilter.ts`](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/services/aiPrivacyFilter.ts)
- [`backend/src/routes/ai.ts`](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/routes/ai.ts)
- [`backend/src/services/aiCache.ts`](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/services/aiCache.ts)
- [`backend/src/config/env.ts`](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/config/env.ts)

---

## 1. Audit Provider AI & Keterbatasan Gemini Free Tier
- **Provider aktif:** Google Gemini API (`AI_PROVIDER_MODE=gemini`, kunci tunggal backend-only di `backend/.env`).
- **Perbedaan Free Tier vs Paid Tier (berdasarkan Gemini API Terms of Service):**
  - Pada layanan **Gemini API Free Tier**, prompt dan respons dapat ditinjau/digunakan oleh penyedia layanan untuk peningkatan produk/model sesuai ketentuan layanan gratis Google AI Studio.
  - Pada layanan **Paid Tier / Cloud Vertex AI**, data tidak digunakan untuk melatih model dasar secara default, tetapi penyedia tetap dapat menyimpan log sementara untuk pencegahan penyalahgunaan (*abuse monitoring*).
- **Keputusan Keamanan (Fail-Closed):**
  - Selama MarginGuard masih memakai **Gemini Free Tier**, backend memaksakan kebijakan bawaan **`AI_DATA_POLICY=demo_only`**.
  - Data usaha nyata UMKM (`mode: 'local'`) **TIDAK dikirim** ke provider eksternal; seluruh perhitungan HPP, margin, laba vs arus kas, risiko, dan simulasi tetap dijalankan 100% deterministik oleh mesin internal MarginGuard (`rule_fallback` lokal tanpa memotong kuota AI pengguna).

---

## 2. Kebijakan Privasi Backend (`AI_DATA_POLICY` — Fail-Closed)

| Kebijakan (`AI_DATA_POLICY`) | Mode Demo (`mode: 'demo'`) | Mode Usaha Saya (`mode: 'local'`) | Syarat Aktivasi |
|---|---|---|---|
| **`demo_only`** *(default)* | Diizinkan hanya untuk ID profil sintetis (`demo-putra`, `demo-rani`; UUID usaha nyata ditolak). | **DIBLOKIR di backend** (`localPrivacyRestricted=true`, 0 request keluar, 0 kuota terpotong). | Bawaan aman untuk Gemini Free Tier & kompetisi. |
| **`restricted`** | Diizinkan (data sintetis). | Diblokir untuk Gemini Free Tier dan pertanyaan free-text keuangan rahasia. | Opsional bila memakai gateway terkontrol non-rahasia. |
| **`production`** | Diizinkan (data sintetis). | Diizinkan **HANYA** jika: (1) JWT terverifikasi, (2) kepemilikan `businessId` terverifikasi di DB, (3) `privacy_consents.ai_external_processing = true` di DB, dan (4) lolos allowlist minimisasi data & filter injeksi. | Hanya setelah provider berbayar/enterprise + review legal + persetujuan eksplisit pengelola. |
| *(Nilai tidak valid/asing)* | **Fail-closed ke `demo_only`** + `AI_ENABLED=false`. | **DIBLOKIR**. | Otomatis oleh `loadEnv()`. |

---

## 3. Data Minimization (Allowlist) & Perlindungan PII
Sebelum payload dikirim ke adapter AI, `minimizeAiRequestPayload()` membangun ulang objek dari daftar field terizin (*allowlist*):
- **Field yang TIDAK PERNAH dikirim keluar:** email akun, kata sandi, JWT/access token, refresh token, API key, nama pemasok, catatan transaksi mentah, tabel database lengkap, dan data akun lain.
- **Penghapusan identitas usaha nyata:** pada `mode: 'local'`, field `businessName`, `businessId`, dan `entityId` dihapus dari payload prompt eksternal agar identitas warung tidak ikut dikirim.
- **Redaksi PII & rahasia tidak sengaja:** `redactSensitiveText()` menyamarkan pola JWT (`eyJ...`), Google API key (`AIza...`), secret key (`sk-...`, `sb_secret_...`), Bearer token, email, nomor HP Indonesia (`08...`/`+628...`), NIK 16 digit, nomor rekening, dan pola `password:...`.
- **Pertahanan Prompt Injection:** `detectPromptInjection()` menahan pola pengambilalihan instruksi (`ignore previous instructions`, `reveal system prompt`, `DROP TABLE`, `UNION SELECT`) sebelum request keluar ke provider.

---

## 4. Isolasi Cache, Logging & Kuota Terpisah
- **Cache terpartisi (`computeAiCacheKey`):** Mencakup `subjectKey` (identitas akun/sesi), `aiDataPolicy`, `businessId`, `mode`, `kind`, `question`, `period`, `dataFingerprint`, dan `metrics`. User B tidak pernah bisa menerima cache jawaban User A; `POST /api/ai/cache/clear` hanya membersihkan cache milik akun pemanggil.
- **Invalidasi otomatis:** Cache dibersihkan saat logout, pencabutan persetujuan AI (`setAiExternalConsent(false)`), penghapusan akun, atau perubahan `dataFingerprint`.
- **Logging aman:** Log produksi hanya mencatat metadata non-sensitif (`reqId`, `kind`, `mode`, `policy`, `status`, `cacheHit`, `redactedCount`, `durationMs`, `tokens`) — tidak pernah mencetak prompt mentah, angka keuangan, header `Authorization`, atau API key.
- **Isolasi kuota:** Akun Usaha Saya memakai kuota `20/hari` WIB (`authenticated_account`, reservasi atomik RPC), terpisah penuh dari kuota Mode Demo (`10/hari` berbasis IP server, `demo_session`).

---

## 5. Bukti Pengujian Privasi AI (Terverifikasi)
Diperiksa melalui intersepsi `fetch` pada [`backend/src/tests/phase3-security-privacy.test.ts`](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/tests/phase3-security-privacy.test.ts):
- `mode: 'local'` di `demo_only` → **0 outbound calls**, `0` kuota terpakai.
- Manipulasi header `X-MG-Consent-Ai: true` saat `privacy_consents.granted = false` di DB → **tetap ditolak server** (0 outbound calls).
- Percobaan menyelundupkan UUID usaha nyata di bawah `mode: 'demo'` → **ditolak** (`BLOCKED_INVALID_DEMO_CONTEXT`, 0 outbound calls).
- Percobaan IDOR User A mengakses `businessId` User B → **HTTP 403** (`FORBIDDEN_BUSINESS_ACCESS`, 0 outbound calls).
- Inspeksi body JSON keluar ke Gemini pada `production` terizin → **bebas `businessName`, bebas email, bebas nomor HP, bebas NIK**.
- Prompt injection → **ditahan sebelum keluar** (0 outbound calls).
