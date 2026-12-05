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
  | 'FACT_CONTRADICTION';

export type FactValidationResult =
  | { ok: true; data: AiModelRawOutput }
  | { ok: false; code: FactValidationFailureCode; reason: string };

/**
 * Extracts a JSON object safely from raw LLM output (strips <think> reasoning tags
 * and markdown fences). Never uses eval.
 */
export function extractJsonFromModelOutput(rawText: string): string {
  // Remove optional <think>...</think> blocks emitted by reasoning models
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
 * Collects all verified numeric values present in the trusted engine context
 * (including exact values, rounded integers, absolute values, pairwise deltas of metrics,
 * and explicit numbers written by the user in their own question such as "Rp1.000").
 */
function buildAllowedRupiahSet(req: AiAnalyzeRequest): Set<number> {
  const nums = new Set<number>();
  const addNum = (val: number | null | undefined) => {
    if (typeof val !== 'number' || !Number.isFinite(val)) return;
    const rounded = Math.round(val);
    nums.add(rounded);
    nums.add(Math.abs(rounded));
  };

  const metricNums: number[] = [];
  for (const m of req.context.metrics) {
    if (typeof m.value === 'number' && Number.isFinite(m.value)) {
      addNum(m.value);
      metricNums.push(Math.round(m.value));
    }
  }

  // Pairwise exact diffs between context metrics (e.g. hpp_actual 6700 - hpp_old 6500 = 200)
  for (let i = 0; i < metricNums.length; i++) {
    for (let j = i + 1; j < metricNums.length; j++) {
      addNum(metricNums[i]! - metricNums[j]!);
    }
  }

  for (const p of req.context.products ?? []) {
    addNum(p.sellingPriceRp);
    addNum(p.hppRp);
    if (p.hppRp !== null) {
      addNum(p.sellingPriceRp - p.hppRp);
    }
  }

  for (const ing of req.context.ingredients ?? []) {
    addNum(ing.actualUnitPriceRp);
    addNum(ing.marketReferencePriceRp);
    if (
      typeof ing.actualUnitPriceRp === 'number' &&
      typeof ing.marketReferencePriceRp === 'number'
    ) {
      addNum(ing.marketReferencePriceRp - ing.actualUnitPriceRp);
    }
  }

  for (const r of req.context.risks ?? []) {
    addNum(r.oldHppRp);
    addNum(r.projectedOrNewHppRp);
    addNum(r.dailyProfitDeltaRp);
    if (r.oldHppRp !== null && r.projectedOrNewHppRp !== null) {
      addNum(r.projectedOrNewHppRp - r.oldHppRp);
    }
    if (r.dailyProfitDeltaRp !== null) {
      addNum(r.dailyProfitDeltaRp * 30);
    }
  }

  for (const sc of req.context.scenarios ?? []) {
    addNum(sc.sellingPriceRp);
    addNum(sc.hppRp);
    addNum(sc.operatingProfitRp);
    addNum(sc.deltaVsBaselineRp);
    addNum(sc.sellingPriceRp - sc.hppRp);
    addNum(sc.sellingPriceRp * sc.dailyVolume);
    addNum(sc.hppRp * sc.dailyVolume);
    addNum((sc.sellingPriceRp - sc.hppRp) * sc.dailyVolume);
    addNum(sc.deltaVsBaselineRp * 30);
  }

  // Also allow explicit Rupiah amounts referenced in user question, assumptions, or dataWarnings
  const auxTexts = [
    req.question ?? '',
    ...req.context.assumptions,
    ...req.context.dataWarnings,
  ];
  for (const text of auxTexts) {
    for (const amount of extractRupiahAmounts(text)) {
      addNum(amount);
    }
  }

  return nums;
}

/**
 * Parses explicit Indonesian Rupiah amounts from text:
 * e.g. "Rp6.700" -> 6700, "Rp 28.500" -> 28500, "Rp24 ribu" -> 24000, "Rp1,5 juta" -> 1500000.
 */
export function extractRupiahAmounts(text: string): number[] {
  const results: number[] = [];
  const regex = /Rp\.?\s*([0-9]+(?:[.,][0-9]+)*)(?:\s*(ribu|rb|juta|jt))?/gi;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const rawNum = match[1];
    const unitWord = match[2]?.toLowerCase();
    if (!rawNum) continue;

    let numeric: number;
    if (unitWord === 'ribu' || unitWord === 'rb') {
      numeric = parseFloat(rawNum.replace(/\./g, '').replace(',', '.')) * 1000;
    } else if (unitWord === 'juta' || unitWord === 'jt') {
      numeric = parseFloat(rawNum.replace(/\./g, '').replace(',', '.')) * 1_000_000;
    } else {
      // Indonesian thousands separator: dots followed by 3 digits (e.g. 12.000, 296.500)
      const normalized = /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(rawNum)
        ? rawNum.replace(/\./g, '').replace(',', '.')
        : rawNum.replace(/,/g, '');
      numeric = parseFloat(normalized);
    }

    if (Number.isFinite(numeric)) {
      results.push(Math.round(numeric));
    }
  }
  return results;
}

/**
 * Checks whether an explicit Rupiah claim matches any trusted context number
 * (within Rp 2 rounding tolerance).
 */
function isRupiahGrounded(amount: number, allowed: Set<number>): boolean {
  if (amount === 0) return true;
  for (const ref of allowed) {
    if (Math.abs(ref - amount) <= 2) {
      return true;
    }
  }
  return false;
}

/**
 * Checks core factual polarity contradictions against deterministic engine metrics.
 */
function detectFactContradiction(text: string, req: AiAnalyzeRequest): string | null {
  const lower = text.toLowerCase();
  const metricById = new Map(req.context.metrics.map((m) => [m.id, m.value]));

  const netCash = metricById.get('net_cashflow');
  if (typeof netCash === 'number' && netCash < 0) {
    if (/\barus kas(?:\s+bersih)?\s+(?:anda\s+)?positif\b/.test(lower)) {
      return 'Model menyatakan arus kas positif padahal metrik net_cashflow bernilai negatif.';
    }
  }

  const opProfit = metricById.get('operating_profit');
  if (typeof opProfit === 'number' && opProfit > 0) {
    if (/\blaba operasional(?:\s+anda)?\s+negatif\b/.test(lower)) {
      return 'Model menyatakan laba operasional negatif padahal metrik operating_profit bernilai positif.';
    }
  }

  return null;
}

/**
 * Full pipeline: JSON extraction -> Zod validation -> metricId grounding ->
 * numeric Rupiah grounding -> factual polarity check (Sections 15 & 16).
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

  // Verify explicit Rupiah claims against trusted numeric pool
  const allowedRupiah = buildAllowedRupiahSet(req);
  const checkedTexts = [data.summary, ...data.findings.map((f) => f.reason)];
  for (const segment of checkedTexts) {
    const contradiction = detectFactContradiction(segment, req);
    if (contradiction) {
      return { ok: false, code: 'FACT_CONTRADICTION', reason: contradiction };
    }

    const mentionedRp = extractRupiahAmounts(segment);
    for (const amount of mentionedRp) {
      if (!isRupiahGrounded(amount, allowedRupiah)) {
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
