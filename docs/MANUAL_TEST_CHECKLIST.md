# MarginGuard 2.0 — Manual User Acceptance Test (UAT) Checklist

**Tujuan:** Panduan pengujian manual menyeluruh bagi tester manusia (tanpa perlu membaca kode sumber) sebelum masuk tahap desain UI/UX final (Phase 2).  
**Persiapan Sebelum Mulai:**
1. Jalankan aplikasi lokal: `npm run dev` (Frontend di `http://localhost:5173`, Backend di `http://localhost:3001`).
2. Pastikan `backend/.env` sudah terkonfigurasi jika ingin menguji mode AI live (tunggu ~20–25 detik antar-pertanyaan AI agar tidak terkena batas permintaan gateway).
3. Disarankan membuka jendela **Incognito / Private Browser** agar kondisi `localStorage` benar-benar bersih.
4. Isi kolom **Actual Result**, **PASS/FAIL**, dan **Catatan Bug** setelah setiap langkah dijalankan langsung oleh tester.

---

## A. Alur Pengguna Baru — Profil Lokal & Konsistensi Lintas Halaman (Scenario A)

| Test ID | Nama Fitur | Kondisi Awal | Langkah Pengujian | Expected Result | Actual Result | PASS/FAIL | Catatan Bug |
|---|---|---|---|---|---|---|---|
| UAT-A01 | Landing Page & Mulai Profil Baru | Browser bersih di `http://localhost:5173/` | 1. Periksa tampilan halaman utama.<br>2. Klik tombol **Mulai Usaha Baru** (atau buka `/onboarding`). | Halaman terbuka cepat tanpa error; tombol navigasi mengarah ke halaman **Setup Profil Usaha Baru**. | | | |
| UAT-A02 | Onboarding & Pemilihan Wilayah | Berada di `/onboarding` | 1. Coba klik simpan tanpa mengisi nama usaha.<br>2. Isi Nama Usaha: `Warung Ayam Baru`, Jenis Usaha: `Kuliner`.<br>3. Pilih Wilayah Referensi Provinsi `Banten` (atau coba cari kota).<br>4. Klik **Simpan & Mulai**. | Validasi menolak nama kosong; setelah diisi lengkap, profil baru aktif, masuk ke Dashboard dalam keadaan **kosong** (tidak ada data demo/palsu). | | | |
| UAT-A03 | Tambah Bahan & Commodity Matching | Profil `Warung Ayam Baru` aktif | 1. Buka menu **Bahan & Pembelian**.<br>2. Klik **+ Tambah Bahan**.<br>3. Ketik `aym` pada kolom nama untuk menguji autocomplete.<br>4. Pilih saran **Daging Ayam Ras Segar** (`com_7`), centang konfirmasi pemetaan, isi satuan `kg`, jumlah `1`, harga `40000`, lalu simpan.<br>5. Tambah satu bahan manual (mis. `Bumbu Rahasia`, `1 kg`, `Rp20.000`) tanpa memilih komoditas. | Saran autocomplete muncul meski ada typo (`aym`). Bahan ayam tersimpan dengan status **Terpantau Langsung**, bahan bumbu tersimpan sebagai **Manual** tanpa error. | | | |
| UAT-A04 | Proteksi Satuan Tidak Sepadan (BR02) | Di halaman **Bahan & Pembelian** | 1. Klik **+ Tambah Bahan**.<br>2. Pilih satuan dasar `l` (liter), lalu cari komoditas `Minyak Goreng Curah` (yang satuannya `kg` dari pasar). | Mode **Direct Match** tidak dapat dipilih (nonaktif/terblokir) dengan penjelasan bahwa konversi massa (`kg`) ke volume (`l`) tidak boleh dikarang; hanya boleh **Proxy** atau **Manual**. | | | |
| UAT-A05 | Tambah Produk, Resep & Smart HPP | Bahan `Daging Ayam` (`Rp40.000/kg`) sudah ada | 1. Buka menu **Produk & Resep**.<br>2. Klik **+ Tambah Produk**.<br>3. Isi Nama: `Nasi Ayam Spesial`, Harga Jual: `15000`, Asumsi Volume Harian: `20`.<br>4. Pada baris resep 1, pilih bahan ayam, takaran `100`, satuan `g`.<br>5. Simpan produk. | HPP terhitung otomatis tepat **`Rp4.000`** (`100g × Rp40.000/kg`), margin kotor `73,33%`, dengan label *Estimasi biaya produksi (harga beli terakhir)*. | | | |
| UAT-A06 | Catat Penjualan & Dashboard Keuangan | Produk `Nasi Ayam Spesial` (HPP `Rp4.000`) sudah ada | 1. Buka menu **Keuangan**.<br>2. Klik **+ Catat Penjualan**, pilih `Nasi Ayam Spesial`, jumlah `10` porsi, simpan.<br>3. Buka menu **Dashboard**. | Di Keuangan tercatat penjualan 10 porsi dengan HPP snapshot **`Rp4.000`**. Di Dashboard, Omzet tampil **`Rp150.000`**, HPP `Rp40.000`, Laba Kotor `Rp110.000`. | | | |
| UAT-A07 | Konsistensi Lintas Halaman & Snapshot Historis | Penjualan 10 porsi (HPP `Rp4.000`) sudah tercatat | 1. Buka **Bahan & Pembelian**, klik **Catat Pembelian** pada bahan ayam, masukkan `1 kg` total `50000` (naik ke Rp50.000/kg), simpan.<br>2. Cek **Produk & Resep**.<br>3. Cek **Keuangan** (baris penjualan lama).<br>4. Cek **Profit Risk Radar**. | 1. HPP `Nasi Ayam Spesial` otomatis berubah menjadi **`Rp5.000`**.<br>2. Penjualan historis di Keuangan **tetap `Rp4.000`** (tidak berubah mundur).<br>3. Risk Radar memunculkan notifikasi perubahan biaya aktual. | | | |
| UAT-A08 | Scenario Lab (Baseline Terkunci) | Profil `Warung Ayam Baru` (HPP `Rp5.000`) | 1. Buka **Decision Simulator**.<br>2. Isi volume baseline `20`, biaya operasional `25000`, klik **Kunci Baseline**.<br>3. Ubah harga jual kandidat skenario, lalu klik **Simpan Skenario**.<br>4. Kembali ke **Produk & Resep** dan **Keuangan**. | Laba operasional baseline tampil **`Rp175.000`** (`20 × (15.000 - 5.000) - 25.000`). Menyimpan skenario **tidak mengubah** harga produk maupun transaksi keuangan aktual. | | | |
| UAT-A09 | Privasi Profil Lokal & AI Business Analyst | Profil lokal `Warung Ayam Baru` aktif | 1. Buka menu **AI Analyst** (`/app/asisten`).<br>2. Amati kotak pemberitahuan privasi dan tombol **Tanya Analis** sebelum mencentang persetujuan.<br>3. Centang persetujuan privasi pengiriman konteks.<br>4. Ketik pertanyaan: `Bagaimana kondisi usaha saya?` lalu kirim. | Sebelum disetujui, tombol kirim **nonaktif** (data profil lokal tidak dikirim diam-diam). Setelah disetujui, indikator loading + waktu berjalan tampil, lalu respons AI (atau fallback berlabel jujur) muncul sesuai angka `Warung Ayam Baru`. | | | |

---

## B. Alur Demo Putra — Market Shock, Konfirmasi Aktual & Scenario Lab (Scenario B)

| Test ID | Nama Fitur | Kondisi Awal | Langkah Pengujian | Expected Result | Actual Result | PASS/FAIL | Catatan Bug |
|---|---|---|---|---|---|---|---|
| UAT-B01 | Masuk Profil Demo Putra | Dari `/` atau dropdown profil | 1. Pilih **Mi Ayam Putra (Demo)**.<br>2. Periksa banner atas dan halaman **Produk & Resep**. | Banner ungu **Mode Demo — Data Simulasi** terlihat jelas. HPP awal Mi Ayam **`Rp6.500`** dan cakupan bahan terpantau **`33,33%`**. | | | |
| UAT-B02 | Simulasi Lonjakan Harga Pasar +20% (Proyeksi) | Profil Demo Putra kondisi awal | 1. Buka **Profit Risk Radar**.<br>2. Klik **Simulasikan Harga Ayam +20% (Demo)**.<br>3. Buka kembali **Produk & Resep**. | Risk Radar menampilkan proyeksi harga ayam `Rp48.000/kg`, proyeksi HPP **`Rp6.500 → Rp6.900`**, proyeksi margin **`42,50%`**, dampak **`-Rp24.000/hari`**. Di **Produk & Resep**, HPP aktual **tetap `Rp6.500`** (belum berubah sebelum konfirmasi pemasok). | | | |
| UAT-B03 | Idempotensi Simulasi Demo | Setelah UAT-B02 | 1. Klik lagi tombol **Simulasikan Harga Ayam +20% (Demo)** di hari yang sama. | Tidak muncul notifikasi duplikat dan proyeksi harga tidak melonjak ganda (tetap `Rp48.000/kg` / HPP `Rp6.900`). | | | |
| UAT-B04 | Konfirmasi Harga Beli Aktual Rp44.000/kg | Alert shock ayam aktif di Risk Radar | 1. Klik tombol **Konfirmasi Harga Pemasok** pada kartu alert ayam.<br>2. Masukkan jumlah `5` `kg`, total bayar `220000` (`Rp44.000/kg`), metode tunai, simpan.<br>3. Cek halaman **Produk & Resep** & **Risk Radar**. | HPP aktual baru menjadi **`Rp6.700`**, margin baru **`44,17%`** (dari `45,83%`), penurunan `Rp200/porsi`, dan alert biaya aktual menampilkan dampak **`-Rp12.000/hari`**. | | | |
| UAT-B05 | Scenario Lab Putra (Rp13.000 × 55 porsi) | Setelah HPP Putra menjadi `Rp6.700` | 1. Buka **Decision Simulator**.<br>2. Pastikan baseline volume `60`, biaya operasional `50000`, klik **Kunci Baseline**.<br>3. Periksa hasil skenario `Opsi A: Naik Harga (+Rp1.000)` (harga `Rp13.000`, volume `55`). | Laba operasional baseline **`Rp268.000`**. Hasil skenario **`Rp296.500`**, selisih **`+Rp28.500`**, margin `48,46%`, dan volume minimal menyamai baseline **`51 porsi/hari`**. | | | |
| UAT-B06 | Peringatan Harga Di Bawah HPP & Relock Confirmation | Di **Decision Simulator** dengan baseline terkunci | 1. Ubah harga jual salah satu kandidat menjadi `6000` (di bawah HPP `Rp6.700`).<br>2. Klik **Kunci Ulang Baseline**. | Muncul peringatan eksplisit bahwa harga jual ≤ HPP (BR18) tanpa menyarankan menaikkan volume rugi. Klik kunci ulang memunculkan **modal konfirmasi** terlebih dahulu. | | | |
| UAT-B07 | Penjelasan AI untuk Skenario & Risiko Putra | Di **Decision Simulator** / **Risk Radar** Putra | 1. Klik **Bandingkan dengan AI** di Simulator (atau **Jelaskan Risiko Ini** di Risk Radar).<br>2. Tunggu hasil selesai. | Kartu menampilkan badge jujur **`Analisis AI (deepseek-v4.1-flash-1017)`** (atau `Analisis Berbasis Aturan (Fallback)` bila provider sedang limit), menyebut angka yang cocok dengan mesin bisnis, menjelaskan asumsi volume & tidak menjamin kenaikan laba. | | | |

---

## C. Alur Demo Bu Rani — Laba Positif vs Arus Kas Negatif (Scenario C)

| Test ID | Nama Fitur | Kondisi Awal | Langkah Pengujian | Expected Result | Actual Result | PASS/FAIL | Catatan Bug |
|---|---|---|---|---|---|---|---|
| UAT-C01 | Verifikasi KPI Laba vs Arus Kas Bu Rani | Berada di halaman mana pun | 1. Pindah profil melalui dropdown atas/sidebar ke **Kedai Es Teh Bu Rani (Demo)**.<br>2. Buka **Dashboard**. | KPI menunjukkan Omzet `Rp200.000`, HPP `Rp80.000`, Laba Kotor `Rp120.000`, Biaya Ops `Rp30.000`, **Laba Operasional `Rp90.000`**, dan **Kas Bersih `-Rp80.000`**. Muncul sinyal penjelasan penyebab arus kas negatif akibat pembelian stok tunai `Rp250.000`. | | | |
| UAT-C02 | Penjelasan AI Bu Rani (Profit ≠ Cash Flow) | Profil Demo Bu Rani aktif | 1. Buka **AI Analyst** (`/app/asisten`).<br>2. Klik saran pertanyaan *"Kenapa usaha saya untung tetapi arus kas negatif?"* (atau ketik manual). | AI menjelaskan bahwa laba operasional **`Rp90.000`** positif sementara kas bersih **`-Rp80.000`** negatif karena pembelian persediaan tunai **`Rp250.000`** mengurangi kas langsung dan **tidak** dicampur dengan HPP barang terjual (`Rp80.000`). | | | |

---

## D. AI Business Analyst, Percakapan, Isolasi Profil & Pemulihan Gangguan

| Test ID | Nama Fitur | Kondisi Awal | Langkah Pengujian | Expected Result | Actual Result | PASS/FAIL | Catatan Bug |
|---|---|---|---|---|---|---|---|
| UAT-D01 | Validasi Input, Suggested Questions & Follow-up | Di `/app/asisten` pada profil Demo Putra | 1. Klik **Tanya Analis** dalam keadaan kolom kosong.<br>2. Klik salah satu chip **Pertanyaan yang Disarankan**.<br>3. Setelah jawaban tampil, kirim pertanyaan lanjutan: `Produk mana yang paling terdampak?` | Submit kosong menampilkan error inline merah tanpa mengirim request. Pertanyaan pertama dan kedua tampil berurutan di thread percakapan dengan konteks terjaga. | | | |
| UAT-D02 | Tombol Batalkan & Anti Klik Ganda | Di `/app/asisten` | 1. Ketik pertanyaan lalu klik **Tanya Analis** dua kali dengan cepat.<br>2. Saat indikator loading + waktu berjalan muncul, klik tombol **Batalkan**. | Hanya 1 permintaan terkirim (tombol submit disabled saat memproses). Klik **Batalkan** menghentikan permintaan seketika dengan pesan dibatalkan pengguna dan UI tetap responsif. | | | |
| UAT-D03 | Isolasi Chat Lintas Profil & Bersihkan Percakapan | Putra memiliki riwayat percakapan di `/app/asisten` | 1. Ganti profil ke **Bu Rani** lewat dropdown profil.<br>2. Amati thread chat.<br>3. Kembali ke **Putra**, klik **Bersihkan Percakapan**, konfirmasi di modal. | Saat pindah ke Bu Rani, riwayat chat Putra **tidak tampil sama sekali** (kosong). Saat kembali ke Putra, riwayat masih ada lalu terhapus bersih setelah konfirmasi modal (data usaha tidak berubah). | | | |
| UAT-D04 | Harga Pasar Live & Fallback Kota Tidak Tersedia | Di halaman **Harga Pangan** (`/app/pasar`) | 1. Klik tombol sinkronisasi harga pasar.<br>2. Periksa tampilan grafik 7/30/90 hari dan tombol **Lihat Tabel Data**.<br>3. Uji kondisi backend dimatikan sementara atau internet diputus lalu klik sinkronisasi. | Data harga pasar termuat dengan tanggal observasi & status jelas (`live`/`cached`). Saat koneksi/API gagal, muncul pesan error ramah dan seluruh fitur lokal (HPP, Keuangan, Simulator) tetap berjalan tanpa crash. | | | |
| UAT-D05 | Pengaturan, Status AI & Reset Demo Selektif | Di halaman **Pengaturan** (`/app/pengaturan`) | 1. Periksa panel **Status Layanan Backend (Terpisah)** (API Pasar & AI).<br>2. Klik **Muat Ulang Status**.<br>3. Klik **Reset Demo Putra**, konfirmasi modal.<br>4. Periksa profil **Bu Rani** dan **Warung Ayam Baru**. | Status AI jujur membedakan *Konfigurasi AI Tersedia* vs *Koneksi AI Terakhir Berhasil Diverifikasi* beserta latensi. Reset Demo Putra hanya mengembalikan data Putra; profil Bu Rani dan profil lokal tetap utuh. | | | |

---

## E. Responsivitas, Aksesibilitas & Navigasi Direct URL

| Test ID | Nama Fitur | Kondisi Awal | Langkah Pengujian | Expected Result | Actual Result | PASS/FAIL | Catatan Bug |
|---|---|---|---|---|---|---|---|
| UAT-E01 | Tampilan Mobile (`360px` & `390px`) | Buka DevTools → Device Toolbar `390×844` dan `360×800` | 1. Kunjungi semua halaman: Dashboard, Bahan, Produk, Pasar, Risiko, Keuangan, Simulator, AI Analyst, Pengaturan.<br>2. Buka salah satu modal form (mis. Tambah Bahan) di `360px`.<br>3. Periksa respons AI yang panjang. | Tidak ada scroll horizontal ke samping; bottom navigation mobile maksimal 5 item dan tidak menutupi konten akhir; modal muat di dalam layar; teks respons AI terbungkus rapi tanpa terpotong. | | | |
| UAT-E02 | Navigasi Keyboard & Direct URL / Refresh | Desktop `1440px` | 1. Ketik langsung URL `http://localhost:5173/app/simulasi` lalu tekan `F5` (reload).<br>2. Buka rute tidak dikenal `http://localhost:5173/halaman-ngawur`.<br>3. Gunakan tombol `Tab` dan `Escape` pada modal. | Direct URL & reload memuat halaman lazy-loaded tanpa 404 dengan profil aktif tetap terjaga. Rute tak dikenal menampilkan halaman 404 yang ramah. Modal dapat ditutup dengan `Escape`. | | | |

---

**Ringkasan Penandatanganan Tester Manual:**
- Nama Tester: ___________________________
- Tanggal Uji: ___________________________
- Browser & Perangkat: ___________________
- Total PASS: _____ / 23  |  Total FAIL: _____ / 23
- Keputusan UAT: `[ ] SIAP PHASE 2`  /  `[ ] PERLU PERBAIKAN`
