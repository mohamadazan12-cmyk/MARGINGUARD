import type { Commodity } from './types';

/**
 * Verified 21-commodity PIHPS metadata snapshot (verified live on 2026-12-05 against
 * https://harga-pangan.fly.dev/komoditas). Used for offline local autocomplete only;
 * NEVER carries live prices.
 * Separated from catalogSearch.ts so Fuse.js stays strictly lazy-loaded on IngredientsPage.
 */
export const DEFAULT_CATALOG_METADATA: Commodity[] = [
  { provider: 'pihps_aggregator', externalId: 'com_1', label: 'Beras Kualitas Bawah I', category: 'Beras', referenceUnit: 'kg', marketType: 'pasar_tradisional', source: 'PIHPS Bank Indonesia' },
  { provider: 'pihps_aggregator', externalId: 'com_2', label: 'Beras Kualitas Bawah II', category: 'Beras', referenceUnit: 'kg', marketType: 'pasar_tradisional', source: 'PIHPS Bank Indonesia' },
  { provider: 'pihps_aggregator', externalId: 'com_3', label: 'Beras Kualitas Medium I', category: 'Beras', referenceUnit: 'kg', marketType: 'pasar_tradisional', source: 'PIHPS Bank Indonesia' },
  { provider: 'pihps_aggregator', externalId: 'com_4', label: 'Beras Kualitas Medium II', category: 'Beras', referenceUnit: 'kg', marketType: 'pasar_tradisional', source: 'PIHPS Bank Indonesia' },
  { provider: 'pihps_aggregator', externalId: 'com_5', label: 'Beras Kualitas Super I', category: 'Beras', referenceUnit: 'kg', marketType: 'pasar_tradisional', source: 'PIHPS Bank Indonesia' },
  { provider: 'pihps_aggregator', externalId: 'com_6', label: 'Beras Kualitas Super II', category: 'Beras', referenceUnit: 'kg', marketType: 'pasar_tradisional', source: 'PIHPS Bank Indonesia' },
  { provider: 'pihps_aggregator', externalId: 'com_7', label: 'Daging Ayam Ras Segar', category: 'Daging Ayam', referenceUnit: 'kg', marketType: 'pasar_tradisional', source: 'PIHPS Bank Indonesia' },
  { provider: 'pihps_aggregator', externalId: 'com_8', label: 'Daging Sapi Kualitas 1', category: 'Daging Sapi', referenceUnit: 'kg', marketType: 'pasar_tradisional', source: 'PIHPS Bank Indonesia' },
  { provider: 'pihps_aggregator', externalId: 'com_9', label: 'Daging Sapi Kualitas 2', category: 'Daging Sapi', referenceUnit: 'kg', marketType: 'pasar_tradisional', source: 'PIHPS Bank Indonesia' },
  { provider: 'pihps_aggregator', externalId: 'com_10', label: 'Telur Ayam Ras Segar', category: 'Telur Ayam', referenceUnit: 'kg', marketType: 'pasar_tradisional', source: 'PIHPS Bank Indonesia' },
  { provider: 'pihps_aggregator', externalId: 'com_11', label: 'Bawang Merah Ukuran Sedang', category: 'Bawang Merah', referenceUnit: 'kg', marketType: 'pasar_tradisional', source: 'PIHPS Bank Indonesia' },
  { provider: 'pihps_aggregator', externalId: 'com_12', label: 'Bawang Putih Ukuran Sedang', category: 'Bawang Putih', referenceUnit: 'kg', marketType: 'pasar_tradisional', source: 'PIHPS Bank Indonesia' },
  { provider: 'pihps_aggregator', externalId: 'com_13', label: 'Cabai Merah Besar', category: 'Cabai Merah', referenceUnit: 'kg', marketType: 'pasar_tradisional', source: 'PIHPS Bank Indonesia' },
  { provider: 'pihps_aggregator', externalId: 'com_14', label: 'Cabai Merah Keriting', category: 'Cabai Merah', referenceUnit: 'kg', marketType: 'pasar_tradisional', source: 'PIHPS Bank Indonesia' },
  { provider: 'pihps_aggregator', externalId: 'com_15', label: 'Cabai Rawit Hijau', category: 'Cabai Rawit', referenceUnit: 'kg', marketType: 'pasar_tradisional', source: 'PIHPS Bank Indonesia' },
  { provider: 'pihps_aggregator', externalId: 'com_16', label: 'Cabai Rawit Merah', category: 'Cabai Rawit', referenceUnit: 'kg', marketType: 'pasar_tradisional', source: 'PIHPS Bank Indonesia' },
  { provider: 'pihps_aggregator', externalId: 'com_17', label: 'Minyak Goreng Curah', category: 'Minyak Goreng', referenceUnit: 'kg', marketType: 'pasar_tradisional', source: 'PIHPS Bank Indonesia' },
  { provider: 'pihps_aggregator', externalId: 'com_18', label: 'Minyak Goreng Kemasan Bermerk 1', category: 'Minyak Goreng', referenceUnit: 'kg', marketType: 'pasar_tradisional', source: 'PIHPS Bank Indonesia' },
  { provider: 'pihps_aggregator', externalId: 'com_19', label: 'Minyak Goreng Kemasan Bermerk 2', category: 'Minyak Goreng', referenceUnit: 'kg', marketType: 'pasar_tradisional', source: 'PIHPS Bank Indonesia' },
  { provider: 'pihps_aggregator', externalId: 'com_20', label: 'Gula Pasir Kualitas Premium', category: 'Gula Pasir', referenceUnit: 'kg', marketType: 'pasar_tradisional', source: 'PIHPS Bank Indonesia' },
  { provider: 'pihps_aggregator', externalId: 'com_21', label: 'Gula Pasir Lokal', category: 'Gula Pasir', referenceUnit: 'kg', marketType: 'pasar_tradisional', source: 'PIHPS Bank Indonesia' },
];
