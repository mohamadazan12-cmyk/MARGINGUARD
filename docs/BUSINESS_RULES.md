# MarginGuard — Business Rules & Financial Engine (BR01–BR25)

Seluruh angka finansial pada MarginGuard dihitung secara deterministik oleh modul murni di [frontend/src/domain/](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/types.ts), bukan oleh komponen UI maupun AI.

## 1. Kebijakan Presisi, Pembulatan & Waktu

- **Nominal transaksi**: Disimpan dan dilaporkan sebagai bilangan bulat Rupiah (`roundRp`).
- **Rate per satuan & alokasi**: Menggunakan aritmetika fixed-point berbasis `BigInt` ([math.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/math.ts)) agar `5 kg Rp200.000` dan `5.000 g Rp200.000` menghasilkan tepat `Rp40.000/kg` dan `50 g` menghasilkan tepat `Rp2.000` tanpa floating-point drift.
- **Tanggal & zona waktu**: Format tanggal bisnis `YYYY-MM-DD` pada zona `Asia/Jakarta` (WIB) secara inklusif, terpisah dari timestamp event UTC.

## 2. Matriks Rumus & Implementasi BR01–BR25

| ID | Rumus & Aturan Resmi (PRD) | Implementasi Utama |
|---|---|---|
| BR01 | $\text{Harga per unit basis} = \text{Total harga aktual} / \text{Jumlah terkonversi ke satuan basis}$; kuantitas finite $> 0$, harga finite $\ge 0$; input kosong $\ne 0$ (Rp0 hanya valid bila gratis eksplisit). | [units.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/units.ts) (`computeUnitPricePerBase`) |
| BR02 | Satuan basis `kg` (`kg`/`g`), `l` (`l`/`ml`), `pcs` (`pcs`/`unit`). Konversi lintas dimensi (massa ↔ volume ↔ hitungan, termasuk kg ↔ liter minyak atau kg ↔ butir telur) **dilarang** tanpa faktor konversi eksplisit. | [units.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/units.ts) (`convertUnit`, `areUnitsCompatible`) |
| BR03 | $\text{Biaya item} = \text{Takaran basis} \times \text{Harga per unit basis}$; $\text{HPP batch} = \sum \text{Biaya item} + \text{Tambahan produksi batch}$; $\text{HPP porsi} = \text{HPP batch} / \text{Yield porsi}$ (`yield` integer $> 0$). | [hpp.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/hpp.ts) (`calculateProductHpp`) |
| BR04 | Jika bahan hilang, harga belum tercatat, konversi gagal, resep kosong, atau yield tidak valid → `status: 'incomplete'`, `hppPerPortionRp = null`; item rusak tidak pernah dihitung Rp0. | [hpp.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/hpp.ts), [useCases.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/repositories/useCases.ts) |
| BR05 | $\text{Laba kotor/porsi} = \text{Harga jual} - \text{HPP}$; $\text{Margin kotor} = \frac{\text{Harga jual} - \text{HPP}}{\text{Harga jual}} \times 100\%$. Bila $\text{Harga jual} \le 0 \rightarrow \text{N/A}$ (`null`). *(Catatan: Markup = $(\text{Harga jual} - \text{HPP}) / \text{HPP} \times 100\%$ berbeda dari Margin).* | [hpp.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/hpp.ts) |
| BR06 | Harga jual minimum untuk target margin $m$ ($0 \le m < 1$, yaitu $0\% \le \text{target} < 100\%$): $\text{Harga min} = \frac{\text{HPP}}{1 - m}$. Pembulatan ke atas opsional ke kelipatan Rp100 atau Rp500 dengan margin aktual setelah pembulatan tetap ditampilkan. | [hpp.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/hpp.ts) (`calculateTargetPrice`) |
| BR07 | $\text{Omzet} = \sum (\text{Qty terjual} \times \text{Harga jual snapshot})$; $\text{Estimasi HPP penjualan} = \sum (\text{Qty terjual} \times \text{HPP snapshot})$; $\text{Laba kotor} = \text{Omzet} - \text{Estimasi HPP penjualan}$. | [finance.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/finance.ts) (`calculateFinancialSummary`) |
| BR08 | $\text{Estimasi laba operasional} = \text{Laba kotor} - \sum \text{Biaya operasional tambahan}$ (hanya `type: 'operating'`; tidak mencakup pajak, depresiasi, utang/piutang, maupun valuasi FIFO). | [finance.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/finance.ts) |
| BR09 | $\text{Arus kas bersih} = (\text{Penjualan dibayar} + \text{Arus kas masuk pemilik/lain}) - (\text{Pembelian dibayar} + \text{Biaya operasional} + \text{Pembayaran kas produksi} + \text{Arus kas keluar pemilik/prive})$. HPP **tidak** dikurangkan lagi pada kas. | [finance.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/finance.ts) |
| BR10 | $\text{Margin kotor agregat tertimbang} = \frac{\sum \text{Laba kotor}}{\sum \text{Omzet}} \times 100\%$; bila $\sum \text{Omzet} = 0 \rightarrow \text{N/A}$ (`null`). **Bukan** rata-rata sederhana margin per menu. | [finance.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/finance.ts) |
| BR11 | Harga pasar = referensi, bukan harga pemasok. Penawaran (`quote`) tidak mencatat kas keluar; hanya transaksi pembelian (`purchase`) eksplisit mencatat 1 kas keluar. | [useCases.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/repositories/useCases.ts) |
| BR12 | Harga beli terbaru ditentukan oleh `actualDate DESC`, tie-break `recordedAt DESC` lalu `id DESC`. Input pembelian bertanggal lampau tidak menimpa harga terbaru. | [pricing.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/pricing.ts) (`getLatestPriceEntry`) |
| BR13 | Data periode adalah transaksi tanggal `Asia/Jakarta` dalam rentang inklusif (`startDate <= date <= endDate`). | [finance.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/finance.ts) |
| BR14 | $\text{Perubahan harga (\%)} = \frac{\text{Harga baru} - \text{Harga lama}}{\text{Harga lama}} \times 100\%$ dengan $\text{Harga lama} > 0$, $\text{Harga baru} > 0$, pada 2 tanggal observasi berbeda dalam 1 seri sepadan. | [riskRadar.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/riskRadar.ts) |
| BR15 | Proyeksi direct-match: $\text{Harga proyeksi} = \text{Harga aktual} \times \left(1 + \frac{\text{Harga pasar baru} - \text{Harga pasar lama}}{\text{Harga pasar lama}}\right)$ (yaitu $1 + \Delta\% / 100$, sebagai pecahan). Tidak mengganti harga pemasok. Proxy hanya menampilkan indikasi tren tanpa delta harga pasti. | [riskRadar.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/riskRadar.ts) |
| BR16 | Perubahan margin dinyatakan dalam percentage points (`pp`): $\text{Margin proyeksi} - \text{Margin baseline}$. $\text{Dampak laba/porsi} = \text{Laba proyeksi/porsi} - \text{Laba baseline/porsi}$. $\text{Dampak harian} = \text{Dampak/porsi} \times \text{Volume eksplisit}$. $\text{Asumsi 30 hari} = \text{Dampak harian} \times 30$ (bukan prediksi). | [riskRadar.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/riskRadar.ts) |
| BR17 | $\text{Cakupan referensi biaya} = \frac{\sum \text{Biaya bahan direct-mapped valid}}{\sum \text{Seluruh biaya bahan}} \times 100\%$ (biaya tambahan produksi dikecualikan). Bila penyebut $= 0$ atau HPP `incomplete` $\rightarrow \text{N/A}$ (`null`). | [hpp.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/hpp.ts) |
| BR18 | $\text{Volume minimum} = \max\left(0, \left\lceil \frac{\text{Target laba operasional} + \text{Biaya operasional tetap}}{\text{Harga jual} - \text{HPP}} \right\rceil \right)$ **hanya bila kontribusi per unit** $(\text{Harga jual} - \text{HPP}) > 0$. Bila kontribusi $\le 0 \rightarrow \text{N/A}$ (`null`) dengan peringatan. | [simulator.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/simulator.ts) |
| BR19 | Skenario tidak mengubah produk, resep, harga jual, kas, maupun transaksi aktual. Semua kandidat dibandingkan pada baseline terkunci dan horizon identik. | [simulator.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/simulator.ts), [useCases.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/repositories/useCases.ts) |
| BR20 | Perubahan harga bahan/resep hanya berlaku pada kalkulasi produksi berikutnya. Snapshot penjualan historis immutable kecuali koreksi eksplisit dengan catatan riwayat (`editHistory`). | [useCases.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/repositories/useCases.ts) |
| BR21 | Validasi foreign key & kepemilikan `businessId` pada setiap mutasi (tolak ID lintas profil). Bahan/produk yang direferensikan diarsipkan, tidak di-hard-delete. | [useCases.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/repositories/useCases.ts) |
| BR22 | Pemisahan provenance `live`, `cached`, `stale`, dan `demo_simulation`. Data stale atau sintetis demo tidak pernah membuat alert live. | [riskRadar.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/riskRadar.ts) |
| BR23 | Label eksplisit pada seluruh tampilan: *Estimasi biaya produksi (harga beli terakhir)*, *Laba operasional (estimasi)*, dan *Kas bersih periode (bukan saldo rekening)*. | Seluruh halaman UI |
| BR24 | Sinyal kesehatan berbasis aturan transparan dengan nominal aktual dan CTA — tidak menggunakan skor kesehatan 0–100 tanpa dasar. | [finance.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/finance.ts) (`generateHealthSignals`) |
| BR25 | Simpan state atomik (hitung → validasi Zod ketat → persist → update UI), idempotency key transaksi, dan error storage tampil jujur tanpa false success toast. | [localStorageRepository.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/repositories/localStorageRepository.ts), [AppProvider.tsx](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/app/AppProvider.tsx) |

## 3. Verifikasi Independen Fixture Utama

### A. Fixture Putra — Mi Ayam Komplit
1. **HPP Awal**:
   - Daging ayam ras: $0{,}05\text{ kg} \times \text{Rp}40.000 = \text{Rp}2.000$ (direct mapped `com_7`)
   - Mi basah: $0{,}12\text{ kg} \times \text{Rp}15.000 = \text{Rp}1.800$ (manual)
   - Racikan minyak & kecap: $0{,}02\text{ l} \times \text{Rp}40.000 = \text{Rp}800$ (manual)
   - Sawi & daun bawang: $0{,}04\text{ kg} \times \text{Rp}10.000 = \text{Rp}400$ (manual)
   - Kemasan: $1\text{ pcs} \times \text{Rp}1.000 = \text{Rp}1.000$ (manual)
   - Subtotal bahan = **Rp6.000**; Tambahan produksi = **Rp500** → **HPP = Rp6.500/porsi**
   - Laba kotor = $\text{Rp}12.000 - \text{Rp}6.500 = \text{Rp}5.500$; Margin = $5.500 / 12.000 \times 100\% = \mathbf{45{,}83\%}$
   - Cakupan referensi biaya (BR17) = $2.000 / 6.000 \times 100\% = \mathbf{33{,}33\%}$
2. **Sinyal Pasar +20% (Demo)**:
   - Referensi ayam Rp40.000 → Rp48.000 (+20%, pecahan $+0{,}20$).
   - Proyeksi harga ayam = $\text{Rp}40.000 \times (1 + 0{,}20) = \text{Rp}48.000/\text{kg}$ → biaya ayam $0{,}05 \times 48.000 = \text{Rp}2.400$ → **Proyeksi HPP = Rp6.900** (aktual tetap **Rp6.500**).
   - Margin proyeksi = $(12.000 - 6.900) / 12.000 = \mathbf{42{,}50\%}$ (**−3,33 pp**); dampak per porsi = **−Rp400**; dampak harian (60 porsi) = **−Rp24.000/hari**; asumsi 30 hari jual = **−Rp720.000**.
3. **Konfirmasi Pembelian Aktual Rp44.000/kg (5 kg = Rp220.000)**:
   - Biaya ayam aktual = $0{,}05 \times 44.000 = \text{Rp}2.200$ → **HPP Aktual Baru = Rp6.700**; Margin = $5.300 / 12.000 = \mathbf{44{,}17\%}$.
   - Penjualan 60 porsi @ Rp12.000: Omzet = **Rp720.000**, HPP Penjualan = $60 \times 6.700 = \mathbf{Rp402.000}$, Laba Kotor = **Rp318.000**, Biaya Ops = **Rp50.000** → **Laba Operasional = Rp268.000**.
   - Penjualan historis sebelumnya tetap terkunci pada snapshot **HPP Rp6.500**.
4. **Decision Simulator Putra**:
   - Baseline terkunci: harga Rp12.000, HPP Rp6.700, 60 porsi, biaya ops Rp50.000 → Laba Ops = **Rp268.000** (margin 44,17%).
   - Opsi naik harga Rp13.000 (55 porsi): Omzet $55 \times 13.000 = \text{Rp}715.000$, HPP $55 \times 6.700 = \text{Rp}368.500$, Laba Kotor = Rp346.500, Laba Ops = $346.500 - 50.000 = \mathbf{Rp296.500}$ (**+Rp28.500** vs baseline), Margin = $6.300 / 13.000 = \mathbf{48{,}46\%}$.
   - Volume minimum menyamai laba baseline (BR18): $\lceil (268.000 + 50.000) / (13.000 - 6.700) \rceil = \lceil 318.000 / 6.300 \rceil = \lceil 50{,}476 \rceil = \mathbf{51\text{ porsi}}$.
   - Opsi biaya ayam makin naik (HPP Rp6.900, 60 porsi, Rp12.000): Laba Ops = $60 \times 5.100 - 50.000 = \mathbf{Rp256.000}$ (**−Rp12.000** vs baseline, margin 42,50%).
   - Harga target margin 50% pada HPP Rp6.700 (BR06): $6.700 / (1 - 0{,}50) = \mathbf{Rp13.400}$.

### B. Fixture Bu Rani — Kedai Es Teh Jumbo
- 40 gelas × harga jual Rp5.000 = **Omzet Rp200.000**.
- Snapshot HPP Rp2.000/gelas (50 g gula Rp800 + 5 g teh Rp300 + 100 g es Rp300 + 1 pcs cup Rp500 + Rp100 tambahan) × 40 = **Estimasi HPP Penjualan Rp80.000**.
- Laba Kotor = **Rp120.000** (margin **60,00%**); Biaya Operasional = **Rp30.000** → **Laba Operasional (Estimasi) = +Rp90.000**.
- Pembelian stok bahan dibayar tunai = **Rp250.000** → **Kas Bersih Periode** = $\text{Rp}200.000 - \text{Rp}250.000 - \text{Rp}30.000 = \mathbf{-\text{Rp}80.000}$.

---

## 4. Addendum Phase 1 Final Refinement (Tanpa Mengubah Aturan Asli BR01–BR25)

1. **Pencarian Katalog Bahan Baku ([catalogSearch.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/catalogSearch.ts))**: Pencarian hanya menggunakan pencocokan batas kata (*word-boundary*), sinonim terverifikasi, typo terverifikasi (`aym` → `ayam`), serta guard *head-noun* bahan non-API (sehingga `sawi`, `sawi hijau`, `mi telur`, `kecap`, `kemasan` tidak pernah memunculkan komoditas tidak relevan seperti `Minyak Goreng`/`Minyak Sawit`, `Daging Sapi`, atau `Telur Ayam`).
2. **Prioritas & Tren 7 Hari Profit Risk Radar ([riskRadar.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/frontend/src/domain/riskRadar.ts))**: Alert baru diurutkan berdasarkan **potensi penurunan laba terbesar** (bukan sekadar `%` perubahan harga). Perubahan kumulatif 7 hari (`sevenDayChangePct`) hanya dihitung dari data historis valid yang benar-benar tersedia (`>= 2` hari dalam jendela 7 hari, tanpa mengarang histori). Konfirmasi *"Harga beli saya belum berubah"* (`resolutionAction: 'supplier_unchanged'`) menyelesaikan notifikasi sebagai histori tanpa mengubah HPP aktual.
3. **Kontrak Validasi Faktual AI ([aiFactValidator.ts](file:///c:/Users/Hype%20AMD/MARGINGUARD/backend/src/services/aiFactValidator.ts))**: Validator menolak klaim nominal tanpa dasar maupun selisih acak antar metrik, memverifikasi selisih terstruktur skenario (`sellingPriceDeltaRp`, `hppDeltaRp`, `deltaVsBaselineRp`), menolak pasangan label metrik-nilai yang salah (`METRIC_LABEL_MISMATCH`), menolak kebocoran profil/periode (`CONTEXT_MISMATCH`), dan menolak proyeksi pasar yang diklaim sebagai kerugian/HPP aktual (`PROJECTION_AS_ACTUAL`).

---

## 5. Addendum Phase 3 — Penegakan Aturan Bisnis di PostgreSQL & Supabase

Seluruh rumus `BR01–BR25` pada `frontend/src/domain/` dipertahankan 100% tanpa perubahan logika dan diperkuat langsung oleh constraint database (`0001_initial_schema.sql`) serta RPC atomik (`0003_atomic_rpc_functions.sql`):
- **BR01 & BR02 (Validasi kuantitas, nominal & dimensi satuan):** `CHECK (quantity > 0)`, `CHECK (total_rp > 0 OR is_explicit_free = true)`, `CHECK (selling_price_rp > 0)`, dan fungsi `is_unit_compatible(unit, base_unit)` di dalam RPC pembelian & resep.
- **BR09 & BR11 (Pemisahan laba vs kas & sumber tunggal pembelian):** `ingredient_purchases` menjadi satu sumber tunggal untuk **Riwayat Pembelian** dan arus kas **Keuangan**; `ingredient_price_history` menegakkan `CHECK (kind <> 'quote' OR purchase_id IS NULL)`; `capital_transactions` terpisah dari `sales` dan `operating_expenses`.
- **Metode Pembayaran (Tunai, Transfer, QRIS):** `CHECK (payment_method IN ('cash', 'transfer', 'qris'))` di `sales` dan `ingredient_purchases` (QRIS hanya pencatatan metode pembayaran, bukan payment gateway).
- **BR20 & BR21 (Snapshot historis & isolasi lintas akun):** `sales` menyimpan `hpp_rp_snapshot` & `sell_price_rp_snapshot` immutable; relasi `ON DELETE RESTRICT` mencegah hard delete bahan/produk yang direferensikan; composite foreign key `(business_id, ingredient_id / product_id)` mencegah referensi lintas akun.

