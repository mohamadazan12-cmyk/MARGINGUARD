import {
  AiModelRawOutputSchema,
  type AiAnalyzeRequest,
  type AiModelRawOutput,
} from '../schemas/ai.js';

export type FactValidationFailureCode =
  | 'INVALID_JSON'
  | 'INVALID_SCHEMA'
  | 'UNSUPPORTED_METRIC_ID'
  | 'UNSUPPORTED_NUMERIC_CLAIM'
  | 'METRIC_LABEL_MISMATCH'
  | 'CONTEXT_MISMATCH'
  | 'PROJECTION_AS_ACTUAL'
  | 'FACT_CONTRADICTION';

export type FactValidationResult =
  | { ok: true; data: AiModelRawOutput }
  | { ok: false; code: FactValidationFailureCode; reason: string };

const INDONESIAN_MONTHS: Record<string, string> = {
  januari: '01',
  februari: '02',
  maret: '03',
  april: '04',
  mei: '05',
  juni: '06',
  juli: '07',
  agustus: '08',
  september: '09',
  oktober: '10',
  november: '11',
  desember: '12',
};

/**
 * Extracts a JSON object safely from raw LLM output (strips <think> reasoning tags
 * and markdown fences). Never uses eval.
 */
export function extractJsonFromModelOutput(rawText: string): string {
  const withoutThink = rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fenced = withoutThink.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  const firstBrace = withoutThink.indexOf('{');
  const lastBrace = withoutThink.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return withoutThink.slice(firstBrace, lastBrace + 1);
  }
  return withoutThink;
}

/**
 * Parses a single Indonesian formatted Rupiah string fragment into an integer Rupiah value.
 */
function parseIndonesianAmountFragment(rawNum: string, unitWord?: string): number | null {
  const unit = unitWord?.toLowerCase();
  let numeric: number;

  if (unit === 'ribu' || unit === 'rb') {
    const normalized = /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(rawNum)
      ? rawNum.replace(/\./g, '').replace(',', '.')
      : rawNum.replace(',', '.');
    numeric = parseFloat(normalized) * 1000;
  } else if (unit === 'juta' || unit === 'jt') {
    const normalized = /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(rawNum)
      ? rawNum.replace(/\./g, '').replace(',', '.')
      : rawNum.replace(',', '.');
    numeric = parseFloat(normalized) * 1_000_000;
  } else if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(rawNum)) {
    // Indonesian thousands separator: 1.000, 27.500, 1.250.000, 6.500,00
    numeric = parseFloat(rawNum.replace(/\./g, '').replace(',', '.'));
  } else if (/^\d+,\d{1,2}$/.test(rawNum)) {
    numeric = parseFloat(rawNum.replace(',', '.'));
  } else {
    numeric = parseFloat(rawNum.replace(/,/g, ''));
  }

  return Number.isFinite(numeric) ? Math.round(numeric) : null;
}

/**
 * Parses explicit Indonesian Rupiah amounts from text:
 * e.g. "Rp1.000" -> 1000, "Rp 27.500" -> 27500, "Rp6.500,00" -> 6500,
 * "Rp24 ribu" -> 24000, "Rp1,5 juta" -> 1500000, "IDR 12.000" -> 12000.
 */
export function extractRupiahAmounts(text: string): number[] {
  const results: number[] = [];
  const regex = /(?:Rp\.?|IDR)\s*([0-9]+(?:[.,][0-9]+)*)(?:\s*(ribu|rb|juta|jt))?/gi;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const rawNum = match[1];
    if (!rawNum) continue;
    const parsed = parseIndonesianAmountFragment(rawNum, match[2]);
    if (parsed !== null) {
      results.push(parsed);
    }
  }
  return results;
}

function addRounded(set: Set<number>, val: number | null | undefined): void {
  if (typeof val !== 'number' || !Number.isFinite(val)) return;
  const rounded = Math.round(val);
  set.add(rounded);
  set.add(Math.abs(rounded));
}

function matchesSet(amount: number, allowed: Set<number>, tolerance = 2): boolean {
  if (amount === 0) return true;
  for (const ref of allowed) {
    if (Math.abs(ref - amount) <= tolerance) {
      return true;
    }
  }
  return false;
}

interface GroundingPools {
  allAllowedRupiah: Set<number>;
  userHypotheticalRupiah: Set<number>;
  byCategory: {
    revenue: Set<number>;
    operating_profit: Set<number>;
    net_cashflow: Set<number>;
    gross_profit: Set<number>;
    hpp: Set<number>;
    selling_price: Set<number>;
  };
}

/**
 * Builds structured, domain-grounded Rupiah pools from explicit engine fields.
 * - Does NOT compute arbitrary all-pairs metric diffs.
 * - Does NOT scrape arbitrary numbers from free-text warnings/assumptions.
 * - Explicitly supports structured scenario deltas (sellingPriceDeltaRp, hppDeltaRp, deltaVsBaselineRp)
 *   and separates user-supplied hypothetical amounts from req.question.
 */
function buildGroundingPools(req: AiAnalyzeRequest): GroundingPools {
  const allAllowedRupiah = new Set<number>();
  const userHypotheticalRupiah = new Set<number>();
  const byCategory = {
    revenue: new Set<number>(),
    operating_profit: new Set<number>(),
    net_cashflow: new Set<number>(),
    gross_profit: new Set<number>(),
    hpp: new Set<number>(),
    selling_price: new Set<number>(),
  };

  const metricById = new Map<string, number>();
  for (const m of req.context.metrics) {
    if (typeof m.value === 'number' && Number.isFinite(m.value)) {
      addRounded(allAllowedRupiah, m.value);
      metricById.set(m.id, Math.round(m.value));
    }
  }

  // Categorize canonical metrics strictly
  const addMetricToCat = (id: string, target: Set<number>) => {
    const val = metricById.get(id);
    if (val !== undefined) addRounded(target, val);
  };

  addMetricToCat('revenue', byCategory.revenue);
  addMetricToCat('operating_profit', byCategory.operating_profit);
  addMetricToCat('baseline_operating_profit', byCategory.operating_profit);
  addMetricToCat('best_scenario_operating_profit', byCategory.operating_profit);
  addMetricToCat('net_cashflow', byCategory.net_cashflow);
  addMetricToCat('gross_profit', byCategory.gross_profit);
  addMetricToCat('hpp_old', byCategory.hpp);
  addMetricToCat('hpp_projected', byCategory.hpp);
  addMetricToCat('hpp_actual', byCategory.hpp);
  addMetricToCat('baseline_hpp', byCategory.hpp);
  addMetricToCat('primary_product_hpp', byCategory.hpp);
  addMetricToCat('estimated_cogs', byCategory.hpp);
  addMetricToCat('baseline_selling_price', byCategory.selling_price);

  // Explicit structured deltas for known single-entity pairs only
  const hppOld = metricById.get('hpp_old');
  const hppNew = metricById.get('hpp_projected') ?? metricById.get('hpp_actual');
  if (hppOld !== undefined && hppNew !== undefined) {
    addRounded(allAllowedRupiah, hppNew - hppOld);
  }
  const srcOld = metricById.get('source_price_old');
  const srcNew = metricById.get('source_price_new');
  if (srcOld !== undefined && srcNew !== undefined) {
    addRounded(allAllowedRupiah, srcNew - srcOld);
  }

  for (const p of req.context.products ?? []) {
    addRounded(allAllowedRupiah, p.sellingPriceRp);
    addRounded(byCategory.selling_price, p.sellingPriceRp);
    addRounded(allAllowedRupiah, p.hppRp);
    addRounded(byCategory.hpp, p.hppRp);
    if (p.hppRp !== null) {
      addRounded(allAllowedRupiah, p.sellingPriceRp - p.hppRp);
      addRounded(byCategory.gross_profit, p.sellingPriceRp - p.hppRp);
    }
  }

  for (const ing of req.context.ingredients ?? []) {
    addRounded(allAllowedRupiah, ing.actualUnitPriceRp);
    addRounded(allAllowedRupiah, ing.marketReferencePriceRp);
    if (
      typeof ing.actualUnitPriceRp === 'number' &&
      typeof ing.marketReferencePriceRp === 'number'
    ) {
      addRounded(allAllowedRupiah, ing.marketReferencePriceRp - ing.actualUnitPriceRp);
    }
  }

  for (const r of req.context.risks ?? []) {
    addRounded(allAllowedRupiah, r.oldHppRp);
    addRounded(byCategory.hpp, r.oldHppRp);
    addRounded(allAllowedRupiah, r.projectedOrNewHppRp);
    addRounded(byCategory.hpp, r.projectedOrNewHppRp);
    addRounded(allAllowedRupiah, r.dailyProfitDeltaRp);
    if (r.oldHppRp !== null && r.projectedOrNewHppRp !== null) {
      addRounded(allAllowedRupiah, r.projectedOrNewHppRp - r.oldHppRp);
    }
    if (r.dailyProfitDeltaRp !== null) {
      addRounded(allAllowedRupiah, r.dailyProfitDeltaRp * 30);
    }
  }

  const fallbackBaselinePrice = metricById.get('baseline_selling_price');
  const fallbackBaselineHpp = metricById.get('baseline_hpp');
  const fallbackBaselineOpProfit = metricById.get('baseline_operating_profit');

  for (const sc of req.context.scenarios ?? []) {
    const basePrice = sc.baselineSellingPriceRp ?? fallbackBaselinePrice;
    const baseHpp = sc.baselineHppRp ?? fallbackBaselineHpp;
    const baseOpProfit = sc.baselineOperatingProfitRp ?? fallbackBaselineOpProfit;

    addRounded(allAllowedRupiah, sc.sellingPriceRp);
    addRounded(byCategory.selling_price, sc.sellingPriceRp);
    if (basePrice !== undefined) {
      addRounded(allAllowedRupiah, basePrice);
      addRounded(byCategory.selling_price, basePrice);
      addRounded(allAllowedRupiah, sc.sellingPriceRp - basePrice);
    }
    addRounded(allAllowedRupiah, sc.sellingPriceDeltaRp);

    addRounded(allAllowedRupiah, sc.hppRp);
    addRounded(byCategory.hpp, sc.hppRp);
    if (baseHpp !== undefined) {
      addRounded(allAllowedRupiah, baseHpp);
      addRounded(byCategory.hpp, baseHpp);
      addRounded(allAllowedRupiah, sc.hppRp - baseHpp);
    }
    addRounded(allAllowedRupiah, sc.hppDeltaRp);

    addRounded(allAllowedRupiah, sc.operatingProfitRp);
    addRounded(byCategory.operating_profit, sc.operatingProfitRp);
    if (baseOpProfit !== undefined) {
      addRounded(allAllowedRupiah, baseOpProfit);
      addRounded(byCategory.operating_profit, baseOpProfit);
      addRounded(allAllowedRupiah, sc.operatingProfitRp - baseOpProfit);
    }
    addRounded(allAllowedRupiah, sc.deltaVsBaselineRp);
    addRounded(allAllowedRupiah, sc.dailyOperatingExpenseRp);

    const unitGross = sc.sellingPriceRp - sc.hppRp;
    const dailyRev = sc.sellingPriceRp * sc.dailyVolume;
    const dailyHpp = sc.hppRp * sc.dailyVolume;
    const dailyGross = unitGross * sc.dailyVolume;

    addRounded(allAllowedRupiah, unitGross);
    addRounded(byCategory.gross_profit, unitGross);
    addRounded(allAllowedRupiah, dailyRev);
    addRounded(byCategory.revenue, dailyRev);
    addRounded(allAllowedRupiah, dailyHpp);
    addRounded(allAllowedRupiah, dailyGross);
    addRounded(byCategory.gross_profit, dailyGross);
    addRounded(allAllowedRupiah, sc.deltaVsBaselineRp * 30);
  }

  // User hypothetical amounts written in the user's own question (allowed ONLY as hypothetical/assumption)
  for (const amount of extractRupiahAmounts(req.question ?? '')) {
    addRounded(userHypotheticalRupiah, amount);
    addRounded(allAllowedRupiah, amount);
  }

  return { allAllowedRupiah, userHypotheticalRupiah, byCategory };
}

/**
 * Checks whether a canonical metric label in the model text is directly bound to a wrong value
 * (e.g., citing revenue Rp720.000 as "laba operasional Rp720.000", or sellingPrice Rp12.000 as "HPP Rp12.000").
 */
function detectMetricLabelMismatch(text: string, pools: GroundingPools): string | null {
  const checks: Array<{
    name: string;
    allowed: Set<number>;
    regex: RegExp;
  }> = [
    {
      name: 'omzet',
      allowed: pools.byCategory.revenue,
      regex:
        /\bomzet(?:\s+(?:periode|anda|harian|bulanan|usaha|saat\s+ini))?\s*(?:sebesar|adalah|tercatat|mencapai|:|=)\s*(?:Rp\.?|IDR)\s*([0-9]+(?:[.,][0-9]+)*)(?:\s*(ribu|rb|juta|jt))?/gi,
    },
    {
      name: 'laba operasional',
      allowed: pools.byCategory.operating_profit,
      regex:
        /\blaba\s+operasional(?:\s+(?:anda|periode|baseline|skenario|estimasi|harian|saat\s+ini))?\s*(?:sebesar|adalah|tercatat|mencapai|menjadi|:|=)\s*(?:-?\s*)(?:Rp\.?|IDR)\s*([0-9]+(?:[.,][0-9]+)*)(?:\s*(ribu|rb|juta|jt))?/gi,
    },
    {
      name: 'arus kas bersih',
      allowed: pools.byCategory.net_cashflow,
      regex:
        /\barus\s+kas\s+bersih(?:\s+(?:anda|periode|usaha|saat\s+ini))?\s*(?:sebesar|adalah|tercatat|mencapai|:|=)\s*(?:-?\s*)(?:Rp\.?|IDR)\s*([0-9]+(?:[.,][0-9]+)*)(?:\s*(ribu|rb|juta|jt))?/gi,
    },
    {
      name: 'HPP',
      allowed: pools.byCategory.hpp,
      regex:
        /\bhpp(?:\s+(?:aktual|lama|baru|proyeksi|baseline|per\s+porsi|penjualan))?\s*(?:sebesar|adalah|tercatat|menjadi|:|=)\s*(?:Rp\.?|IDR)\s*([0-9]+(?:[.,][0-9]+)*)(?:\s*(ribu|rb|juta|jt))?/gi,
    },
    {
      name: 'harga jual',
      allowed: pools.byCategory.selling_price,
      regex:
        /\bharga\s+jual(?:\s+(?:aktual|saat\s+ini|lama|baru|baseline|skenario))?\s*(?:sebesar|adalah|tercatat|menjadi|:|=)\s*(?:Rp\.?|IDR)\s*([0-9]+(?:[.,][0-9]+)*)(?:\s*(ribu|rb|juta|jt))?/gi,
    },
  ];

  for (const check of checks) {
    if (check.allowed.size === 0) continue;
    let match: RegExpExecArray | null;
    while ((match = check.regex.exec(text)) !== null) {
      const amount = parseIndonesianAmountFragment(match[1] ?? '', match[2]);
      if (amount === null) continue;
      if (!matchesSet(amount, check.allowed)) {
        return `Nominal Rp${amount.toLocaleString('id-ID')} tidak cocok dengan nilai metrik ${check.name} pada konteks mesin bisnis.`;
      }
    }
  }

  return null;
}

/**
 * Checks for cross-profile / foreign business name leakage in model output.
 */
function detectProfileMismatch(text: string, req: AiAnalyzeRequest): string | null {
  const businessName = req.context.businessName?.trim();
  const businessLower = (businessName ?? '').toLowerCase();
  const textLower = text.toLowerCase();
  const questionLower = (req.question ?? '').toLowerCase();
  const productNamesLower = (req.context.products ?? []).map((p) => p.name.toLowerCase());
  const ingredientNamesLower = (req.context.ingredients ?? []).map((i) => i.name.toLowerCase());

  const isMentionedInOwnContext = (phrase: string) =>
    businessLower.includes(phrase) ||
    questionLower.includes(phrase) ||
    productNamesLower.some((p) => p.includes(phrase)) ||
    ingredientNamesLower.some((i) => i.includes(phrase));

  // Explicit guard against leaking built-in demo profile names into another profile
  const knownDemoMarkers = ['mi ayam putra', 'es teh bu rani', 'bu rani'];
  for (const marker of knownDemoMarkers) {
    if (textLower.includes(marker) && !isMentionedInOwnContext(marker)) {
      return `Respons menyebut profil usaha lain ("${marker}") yang tidak sesuai profil aktif.`;
    }
  }

  if (businessName) {
    const quotedProfileRegex = /(?:profil|usaha)\s+["']([^"'\n]{2,50})["']/gi;
    let match: RegExpExecArray | null;
    while ((match = quotedProfileRegex.exec(text)) !== null) {
      const candidate = (match[1] ?? '').trim().toLowerCase();
      if (!candidate) continue;
      if (
        !businessLower.includes(candidate) &&
        !candidate.includes(businessLower) &&
        !isMentionedInOwnContext(candidate)
      ) {
        return `Respons merujuk nama profil "${match[1]}" yang berbeda dari profil aktif "${businessName}".`;
      }
    }
  }

  return null;
}

/**
 * Checks whether the model cites dates or Month-Year periods outside the supplied context period
 * and observed market dates.
 */
function detectPeriodMismatch(text: string, req: AiAnalyzeRequest): string | null {
  const { startDate, endDate, label } = req.context.period;
  const auxText = [
    label,
    startDate ?? '',
    endDate ?? '',
    req.question ?? '',
    ...(req.context.ingredients ?? []).map((i) => i.marketObservedDate ?? ''),
  ].join(' ');

  const allowedIsoDates = new Set<string>();
  const isoRegex = /\b(20\d{2}-\d{2}-\d{2})\b/g;
  let m: RegExpExecArray | null;
  while ((m = isoRegex.exec(auxText)) !== null) {
    if (m[1]) allowedIsoDates.add(m[1]);
  }

  const allowedYearMonths = new Set<string>();
  for (const d of allowedIsoDates) {
    allowedYearMonths.add(d.slice(0, 7));
  }
  const monthRegex =
    /\b(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember)\s+(20\d{2})\b/gi;
  while ((m = monthRegex.exec(auxText)) !== null) {
    const mm = INDONESIAN_MONTHS[(m[1] ?? '').toLowerCase()];
    if (mm && m[2]) allowedYearMonths.add(`${m[2]}-${mm}`);
  }

  const startYm = startDate ? startDate.slice(0, 7) : null;
  const endYm = endDate ? endDate.slice(0, 7) : null;

  // Check ISO dates mentioned in model text
  const textIsoRegex = /\b(20\d{2}-\d{2}-\d{2})\b/g;
  while ((m = textIsoRegex.exec(text)) !== null) {
    const cited = m[1];
    if (!cited) continue;
    const inExplicit = allowedIsoDates.has(cited);
    const inRange = Boolean(startDate && endDate && cited >= startDate && cited <= endDate);
    if (!inExplicit && !inRange && (allowedIsoDates.size > 0 || (startDate && endDate))) {
      return `Respons menyebut tanggal ${cited} yang berada di luar periode konteks aktif.`;
    }
  }

  // Check explicit "Bulan YYYY" mentions in model text
  const textMonthRegex =
    /\b(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember)\s+(20\d{2})\b/gi;
  while ((m = textMonthRegex.exec(text)) !== null) {
    const mm = INDONESIAN_MONTHS[(m[1] ?? '').toLowerCase()];
    const yyyy = m[2];
    if (!mm || !yyyy) continue;
    const ym = `${yyyy}-${mm}`;
    const inExplicit = allowedYearMonths.has(ym);
    const inRange = Boolean(startYm && endYm && ym >= startYm && ym <= endYm);
    if (!inExplicit && !inRange && (allowedYearMonths.size > 0 || (startYm && endYm))) {
      return `Respons menyebut periode ${m[1]} ${yyyy} yang tidak sesuai periode analisis aktif.`;
    }
  }

  return null;
}

/**
 * Rejects model claims that present a projected market-reference risk as actual recorded HPP or actual loss.
 */
function detectProjectionAsActual(text: string, req: AiAnalyzeRequest): string | null {
  const hasProjectedHppMetric = req.context.metrics.some((m) => m.id === 'hpp_projected');
  const risks = req.context.risks ?? [];
  const onlyMarketRisks =
    risks.length > 0 && risks.every((r) => r.alertType === 'market_reference');

  if (!hasProjectedHppMetric && !onlyMarketRisks) return null;

  if (/(?<!bukan\s)(?<!tidak\s)\bkerugian\s+aktual\b/i.test(text)) {
    return 'Model menyebut proyeksi dampak harga pasar sebagai "kerugian aktual".';
  }
  if (
    /(?<!belum\s)(?<!tidak\s)\bhpp\s+aktual(?:\s+\w+){0,3}\s+(?:sudah|telah)\s+(?:naik|berubah|meningkat)\b/i.test(
      text
    )
  ) {
    return 'Model mengklaim HPP aktual sudah berubah padahal sinyal berasal dari referensi pasar (proyeksi).';
  }
  if (
    /(?<!belum\s)(?<!tidak\s)\bharga\s+beli(?:\s+aktual)?(?:\s+\w+){0,3}\s+(?:otomatis|sudah|telah)\s+(?:naik|berubah)\b/i.test(
      text
    )
  ) {
    return 'Model mengklaim harga beli aktual sudah/otomatis berubah padahal sinyal pasar memerlukan konfirmasi pemasok.';
  }

  return null;
}

/**
 * Checks core factual polarity contradictions against deterministic engine metrics.
 */
function detectFactContradiction(text: string, req: AiAnalyzeRequest): string | null {
  const lower = text.toLowerCase();
  const metricById = new Map(req.context.metrics.map((m) => [m.id, m.value]));

  const netCash = metricById.get('net_cashflow');
  if (typeof netCash === 'number' && netCash < 0) {
    if (/(?<!tidak\s)\barus kas(?:\s+bersih)?\s+(?:anda\s+)?positif\b/.test(lower)) {
      return 'Model menyatakan arus kas positif padahal metrik net_cashflow bernilai negatif.';
    }
  }

  const opProfit = metricById.get('operating_profit');
  if (typeof opProfit === 'number' && opProfit > 0) {
    if (/(?<!tidak\s)\blaba operasional(?:\s+anda)?\s+negatif\b/.test(lower)) {
      return 'Model menyatakan laba operasional negatif padahal metrik operating_profit bernilai positif.';
    }
  } else if (typeof opProfit === 'number' && opProfit < 0) {
    if (/(?<!tidak\s)\blaba operasional(?:\s+anda)?\s+positif\b/.test(lower)) {
      return 'Model menyatakan laba operasional positif padahal metrik operating_profit bernilai negatif.';
    }
  }

  return null;
}

/**
 * Full pipeline: JSON extraction -> Zod validation -> metricId grounding ->
 * numeric Rupiah grounding -> metric label/value check -> profile/period context check ->
 * projection-vs-actual check -> polarity check (Section 19).
 */
export function validateAndGroundAiOutput(
  rawText: string,
  req: AiAnalyzeRequest
): FactValidationResult {
  const jsonCandidate = extractJsonFromModelOutput(rawText);
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(jsonCandidate);
  } catch {
    return {
      ok: false,
      code: 'INVALID_JSON',
      reason: 'Respons model tidak dapat diparse sebagai JSON valid.',
    };
  }

  const schemaRes = AiModelRawOutputSchema.safeParse(parsedJson);
  if (!schemaRes.success) {
    return {
      ok: false,
      code: 'INVALID_SCHEMA',
      reason: `Respons model gagal validasi skema: ${schemaRes.error.issues[0]?.message ?? 'tidak sesuai kontrak'}.`,
    };
  }

  const data = schemaRes.data;
  const allowedMetricIds = new Set(req.context.metrics.map((m) => m.id));

  // Verify every metricId referenced by findings exists in trusted context.metrics
  const invalidMetricIds: string[] = [];
  for (const f of data.findings) {
    for (const id of f.metricIds) {
      if (!allowedMetricIds.has(id)) {
        invalidMetricIds.push(id);
      }
    }
  }

  if (invalidMetricIds.length > 0) {
    return {
      ok: false,
      code: 'UNSUPPORTED_METRIC_ID',
      reason: `Respons model merujuk metricId yang tidak ada di konteks terhitung (${invalidMetricIds.join(', ')}).`,
    };
  }

  const pools = buildGroundingPools(req);
  const checkedTexts = [data.summary, ...data.findings.map((f) => f.reason)];

  for (const segment of checkedTexts) {
    const profileErr = detectProfileMismatch(segment, req);
    if (profileErr) {
      return { ok: false, code: 'CONTEXT_MISMATCH', reason: profileErr };
    }

    const periodErr = detectPeriodMismatch(segment, req);
    if (periodErr) {
      return { ok: false, code: 'CONTEXT_MISMATCH', reason: periodErr };
    }

    const projectionErr = detectProjectionAsActual(segment, req);
    if (projectionErr) {
      return { ok: false, code: 'PROJECTION_AS_ACTUAL', reason: projectionErr };
    }

    const contradiction = detectFactContradiction(segment, req);
    if (contradiction) {
      return { ok: false, code: 'FACT_CONTRADICTION', reason: contradiction };
    }

    const labelMismatch = detectMetricLabelMismatch(segment, pools);
    if (labelMismatch) {
      return { ok: false, code: 'METRIC_LABEL_MISMATCH', reason: labelMismatch };
    }

    const mentionedRp = extractRupiahAmounts(segment);
    for (const amount of mentionedRp) {
      if (!matchesSet(amount, pools.allAllowedRupiah)) {
        return {
          ok: false,
          code: 'UNSUPPORTED_NUMERIC_CLAIM',
          reason: `Respons model menyebut nominal Rp${amount.toLocaleString('id-ID')} yang tidak ditemukan dalam konteks mesin bisnis.`,
        };
      }
    }
  }

  return { ok: true, data };
}
