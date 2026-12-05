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
  com_18: ['minyak goreng', 'minyak kemasan', 'minyak goreng kemasan', 'migor'],
  com_19: ['minyak goreng', 'minyak kemasan', 'minyak goreng kemasan', 'migor'],
  com_20: ['gula', 'gula pasir', 'gula putih', 'gula premium'],
  com_21: ['gula', 'gula pasir', 'gula lokal', 'gula curah'],
  com_1: ['beras'],
  com_2: ['beras'],
  com_3: ['beras', 'beras medium'],
  com_4: ['beras', 'beras medium'],
  com_5: ['beras', 'beras super', 'beras premium'],
  com_6: ['beras', 'beras super'],
};

/**
 * Verified typo aliases for common Indonesian culinary ingredients available in PIHPS.
 * Keeps typo support (e.g. "aym" -> "ayam") accurate without allowing false positives like "sawi" -> "sapi"/"sawit".
 */
const VERIFIED_TYPO_ALIASES: Record<string, string> = {
  aym: 'ayam',
  ayma: 'ayam',
  telr: 'telur',
  tlur: 'telur',
  tlor: 'telur',
  cabi: 'cabai',
  cbe: 'cabe',
  cabae: 'cabai',
  bwg: 'bawang',
  bwng: 'bawang',
  brs: 'beras',
  mnyk: 'minyak',
  minyk: 'minyak',
  gla: 'gula',
  spi: 'sapi',
};

/**
 * Distinct Indonesian culinary ingredients known NOT to exist in the 21-commodity PIHPS API.
 * Prevents permissive fuzzy/prefix matching from mapping vegetables/condiments/packaging to unrelated API items.
 */
const NON_API_INGREDIENT_TOKENS = new Set([
  'sawi',
  'caisim',
  'pakcoy',
  'pokcoy',
  'kol',
  'kubis',
  'wortel',
  'kangkung',
  'bayam',
  'tauge',
  'toge',
  'tomat',
  'timun',
  'kentang',
  'tahu',
  'tempe',
  'kecap',
  'saos',
  'saus',
  'garam',
  'micin',
  'msg',
  'kaldu',
  'lada',
  'merica',
  'ketumbar',
  'kemiri',
  'jahe',
  'kunyit',
  'lengkuas',
  'serai',
  'sereh',
  'seledri',
  'mi',
  'mie',
  'bihun',
  'kwetiau',
  'tepung',
  'terigu',
  'tapioka',
  'sagu',
  'teh',
  'kopi',
  'susu',
  'santan',
  'mentega',
  'margarin',
  'keju',
  'bakso',
  'pangsit',
  'kerupuk',
  'es',
  'air',
  'kemasan',
  'cup',
  'gelas',
  'sedotan',
  'plastik',
  'styrofoam',
  'mangkuk',
  'sendok',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 0);
}

function normalizeQueryTokens(tokens: string[]): { normalized: string[]; hadTypoFix: boolean } {
  let hadTypoFix = false;
  const normalized = tokens.map((tok) => {
    const fixed = VERIFIED_TYPO_ALIASES[tok];
    if (fixed) {
      hadTypoFix = true;
      return fixed;
    }
    return tok;
  });
  return { normalized, hadTypoFix };
}

function isTokenSubset(needleTokens: string[], haystackTokens: string[]): boolean {
  if (needleTokens.length === 0) return false;
  const haySet = new Set(haystackTokens);
  return needleTokens.every((t) => haySet.has(t));
}

function isWordBoundaryPrefixMatch(queryTokens: string[], targetTokens: string[]): boolean {
  if (queryTokens.length === 0) return false;
  return queryTokens.every((qt) => {
    if (qt.length < 3) {
      return targetTokens.some((tt) => tt === qt);
    }
    // Never prefix-match a known distinct non-API culinary word (e.g. "sawi" must NOT match "sawit")
    if (NON_API_INGREDIENT_TOKENS.has(qt)) {
      return targetTokens.some((tt) => tt === qt);
    }
    return targetTokens.some((tt) => tt.startsWith(qt));
  });
}

function levenshtein1(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
    } else {
      edits += 1;
      if (edits > 1) return false;
      if (a.length > b.length) i += 1;
      else if (b.length > a.length) j += 1;
      else {
        i += 1;
        j += 1;
      }
    }
  }
  if (i < a.length || j < b.length) edits += 1;
  return edits <= 1;
}

export interface CatalogSearchResult {
  commodity: Commodity;
  matchType: 'exact' | 'prefix' | 'synonym' | 'fuzzy';
  score: number;
}

/**
 * F02.1 + Phase 1 Final Refinement (Section 3):
 * Strict word-boundary local autocomplete ranking:
 * 1) Exact match on label, category, or ID
 * 2) Verified synonym whole-token match (NEVER blind substring match!)
 * 3) Word-boundary prefix match on label/category tokens
 * 4) Strict typo/fuzzy matching (verified culinary typos like "aym" -> "ayam",
 *    rejecting unrelated distinct non-API ingredients like "sawi" -> "minyak sawit"/"sapi").
 */
export function searchCommodityCatalog(
  query: string,
  catalog: Commodity[] = DEFAULT_CATALOG_METADATA,
  limit = 6
): CatalogSearchResult[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const rawTokens = tokenize(q);
  if (rawTokens.length === 0) return [];

  // Guard: in Indonesian culinary naming the head noun comes first (e.g. "sawi hijau", "mi telur",
  // "saus cabai", "bumbu ayam", "kecap manis"). If the head noun (or every token) is a known non-API
  // ingredient, return empty immediately so unrelated API commodities are never suggested.
  const { normalized: qTokens, hadTypoFix } = normalizeQueryTokens(rawTokens);
  if (
    NON_API_INGREDIENT_TOKENS.has(qTokens[0]!) ||
    qTokens.every((t) => NON_API_INGREDIENT_TOKENS.has(t))
  ) {
    return [];
  }

  const normalizedPhrase = qTokens.join(' ');
  const results = new Map<string, CatalogSearchResult>();

  // 1. Exact match (label, category, or externalId)
  for (const c of catalog) {
    const label = c.label.toLowerCase();
    const category = c.category.toLowerCase();
    if (
      label === q ||
      category === q ||
      label === normalizedPhrase ||
      category === normalizedPhrase ||
      c.externalId.toLowerCase() === q
    ) {
      results.set(c.externalId, {
        commodity: c,
        matchType: hadTypoFix ? 'fuzzy' : 'exact',
        score: hadTypoFix ? 0.28 : 0,
      });
    }
  }

  // 2. Verified synonym whole-token matching (word-boundary only, NO substring `.includes(q)`)
  for (const c of catalog) {
    if (results.has(c.externalId)) continue;
    const syns = COMMODITY_SYNONYMS[c.externalId] ?? [];
    let bestSynScore: number | null = null;

    for (const syn of syns) {
      const synTokens = tokenize(syn);
      if (syn === normalizedPhrase) {
        bestSynScore = Math.min(bestSynScore ?? 1, hadTypoFix ? 0.3 : 0.08);
      } else if (isTokenSubset(qTokens, synTokens)) {
        // e.g. query "ayam" matches synonym "ayam potong", query "cabai" matches "cabai merah"
        bestSynScore = Math.min(bestSynScore ?? 1, hadTypoFix ? 0.32 : 0.12);
      } else if (isTokenSubset(synTokens, qTokens)) {
        // e.g. query "daging ayam lokal" contains synonym "daging ayam" or "ayam"
        bestSynScore = Math.min(bestSynScore ?? 1, hadTypoFix ? 0.34 : 0.16);
      }
    }

    if (bestSynScore !== null) {
      results.set(c.externalId, {
        commodity: c,
        matchType: hadTypoFix ? 'fuzzy' : 'synonym',
        score: bestSynScore,
      });
    }
  }

  // 3. Word-boundary prefix match on label or category tokens
  for (const c of catalog) {
    if (results.has(c.externalId)) continue;
    const labelTokens = tokenize(c.label);
    const catTokens = tokenize(c.category);
    if (
      isWordBoundaryPrefixMatch(qTokens, labelTokens) ||
      isWordBoundaryPrefixMatch(qTokens, catTokens)
    ) {
      results.set(c.externalId, {
        commodity: c,
        matchType: hadTypoFix ? 'fuzzy' : 'prefix',
        score: hadTypoFix ? 0.35 : 0.18,
      });
    }
  }

  // 4. Strict fuzzy fallback ONLY when no exact/synonym/prefix hits exist and query has valid length >= 4
  if (results.size === 0 && qTokens.some((t) => t.length >= 4 && !NON_API_INGREDIENT_TOKENS.has(t))) {
    const searchable = catalog.map((c) => ({
      commodity: c,
      tokens: Array.from(
        new Set([
          ...tokenize(c.label),
          ...tokenize(c.category),
          ...(COMMODITY_SYNONYMS[c.externalId] ?? []).flatMap(tokenize),
        ])
      ),
      label: c.label,
      category: c.category,
    }));

    const fuse = new Fuse(searchable, {
      keys: [
        { name: 'label', weight: 0.6 },
        { name: 'category', weight: 0.4 },
      ],
      threshold: 0.24,
      minMatchCharLength: 4,
      ignoreLocation: false,
      includeScore: true,
    });

    for (const hit of fuse.search(normalizedPhrase)) {
      const id = hit.item.commodity.externalId;
      // Extra guard: require at least one query token (>=4 chars) to be within Levenshtein-1
      // of a commodity token with the SAME starting character (prevents false matches like sawi -> sapi)
      const hasStrictTokenMatch = qTokens.some(
        (qt) =>
          qt.length >= 4 &&
          !NON_API_INGREDIENT_TOKENS.has(qt) &&
          hit.item.tokens.some(
            (ct) => ct.length >= 4 && ct[0] === qt[0] && levenshtein1(qt, ct)
          )
      );
      if (hasStrictTokenMatch && !results.has(id)) {
        results.set(id, {
          commodity: hit.item.commodity,
          matchType: 'fuzzy',
          score: 0.4 + (hit.score ?? 0.25),
        });
      }
    }
  }

  return Array.from(results.values())
    .sort((a, b) => a.score - b.score || a.commodity.externalId.localeCompare(b.commodity.externalId))
    .slice(0, limit);
}
