import Fuse from 'fuse.js';
import type { Commodity } from './types';

/**
 * Verified 21-commodity PIHPS metadata snapshot (verified live on 2026-12-05 against
 * https://harga-pangan.fly.dev/komoditas). Used for offline local autocomplete only;
 * NEVER carries live prices.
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

export const COMMODITY_SYNONYMS: Record<string, string[]> = {
  com_7: ['ayam', 'ayam potong', 'ayam broiler', 'daging ayam', 'ayam negeri', 'fillet ayam', 'dada ayam', 'paha ayam'],
  com_8: ['sapi', 'daging sapi', 'has dalam', 'beef'],
  com_9: ['sapi', 'daging sapi', 'tetelan'],
  com_10: ['telur', 'telor', 'telur ayam', 'telor ayam'],
  com_11: ['bawang merah', 'brambang', 'bamer'],
  com_12: ['bawang putih', 'baput'],
  com_13: ['cabai merah', 'cabe merah', 'cabe besar', 'lombok merah'],
  com_14: ['cabai keriting', 'cabe keriting', 'cabe merah keriting'],
  com_15: ['cabai rawit hijau', 'cabe rawit hijau', 'rawit ijo', 'cengek'],
  com_16: ['cabai rawit merah', 'cabe rawit merah', 'cabe setan', 'rawit merah', 'lombok rawit'],
  com_17: ['minyak goreng', 'minyak curah', 'migor'],
  com_18: ['minyak goreng', 'minyak kemasan', 'minyak sawit', 'migor'],
  com_19: ['minyak goreng', 'minyak kemasan', 'minyak sawit'],
  com_20: ['gula', 'gula pasir', 'gula putih', 'gula premium'],
  com_21: ['gula', 'gula pasir', 'gula lokal', 'gula curah'],
  com_1: ['beras', 'nasi'],
  com_3: ['beras', 'beras medium', 'nasi'],
  com_5: ['beras', 'beras super', 'beras premium'],
};

export interface CatalogSearchResult {
  commodity: Commodity;
  matchType: 'exact' | 'prefix' | 'synonym' | 'fuzzy';
  score: number;
}

/**
 * F02.1: Deterministic local autocomplete ranking:
 * 1) exact match -> 2) prefix/word match -> 3) explicit synonyms -> 4) Fuse.js fuzzy (handles typos like "aym").
 * Zero network calls per keystroke.
 */
export function searchCommodityCatalog(
  query: string,
  catalog: Commodity[] = DEFAULT_CATALOG_METADATA,
  limit = 6
): CatalogSearchResult[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const results = new Map<string, CatalogSearchResult>();

  // 1. Exact & Prefix / substring on label or category
  for (const c of catalog) {
    const label = c.label.toLowerCase();
    const category = c.category.toLowerCase();
    if (label === q || category === q || c.externalId.toLowerCase() === q) {
      results.set(c.externalId, { commodity: c, matchType: 'exact', score: 0 });
    } else if (label.startsWith(q) || category.startsWith(q)) {
      results.set(c.externalId, { commodity: c, matchType: 'prefix', score: 0.1 });
    }
  }

  // 2. Explicit synonym matches
  for (const c of catalog) {
    if (results.has(c.externalId)) continue;
    const syns = COMMODITY_SYNONYMS[c.externalId] ?? [];
    const exactSyn = syns.some((s) => s === q);
    const partialSyn = syns.some((s) => s.includes(q) || q.includes(s));
    if (exactSyn) {
      results.set(c.externalId, { commodity: c, matchType: 'synonym', score: 0.15 });
    } else if (partialSyn) {
      results.set(c.externalId, { commodity: c, matchType: 'synonym', score: 0.25 });
    }
  }

  // 3. Fuse.js fuzzy search across label, category, and synonyms (catches typos like "aym", "telr", "cabi")
  const searchable = catalog.map((c) => ({
    commodity: c,
    label: c.label,
    category: c.category,
    synonyms: (COMMODITY_SYNONYMS[c.externalId] ?? []).join(' '),
  }));

  const fuse = new Fuse(searchable, {
    keys: [
      { name: 'label', weight: 0.5 },
      { name: 'category', weight: 0.3 },
      { name: 'synonyms', weight: 0.2 },
    ],
    threshold: 0.45,
    ignoreLocation: true,
    includeScore: true,
  });

  for (const hit of fuse.search(q)) {
    const id = hit.item.commodity.externalId;
    if (!results.has(id)) {
      results.set(id, {
        commodity: hit.item.commodity,
        matchType: 'fuzzy',
        score: 0.3 + (hit.score ?? 0.5),
      });
    }
  }

  return Array.from(results.values())
    .sort((a, b) => a.score - b.score || a.commodity.externalId.localeCompare(b.commodity.externalId))
    .slice(0, limit);
}
