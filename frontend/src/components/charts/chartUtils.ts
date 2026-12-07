import type { Observation } from '../../domain/types';

export interface SanitizedMarketPoint {
  observedDate: string;
  priceRp: number;
  unit: string;
}

export function formatChartAxisRp(value: number): string {
  if (!Number.isFinite(value)) return 'Rp0';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  if (abs === 0) return 'Rp0';
  if (abs >= 1_000_000) {
    const jt = abs / 1_000_000;
    return `${sign}${jt % 1 === 0 ? jt.toFixed(0) : jt.toFixed(1).replace('.', ',')}jt`;
  }
  if (abs >= 1_000) {
    const rb = abs / 1_000;
    return `${sign}${rb >= 100 || rb % 1 === 0 ? Math.round(rb) : rb.toFixed(1).replace('.', ',')}rb`;
  }
  return `${sign}Rp${Math.round(abs)}`;
}

export function formatShortAxisDate(dateStr: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}`;
  }
  return dateStr.slice(5);
}

/**
 * Sanitizes, deduplicates by date, and sorts market observation series ascending by date.
 * Filters out null/undefined/NaN/non-positive prices so the chart never renders broken SVG paths.
 */
export function sanitizeMarketHistorySeries(data: Observation[]): SanitizedMarketPoint[] {
  if (!Array.isArray(data)) return [];
  const byDate = new Map<string, SanitizedMarketPoint>();
  for (const item of data) {
    if (!item || typeof item.observedDate !== 'string' || !item.observedDate.trim()) continue;
    const price = Number(item.priceRp);
    if (!Number.isFinite(price) || price <= 0) continue;
    byDate.set(item.observedDate.trim(), {
      observedDate: item.observedDate.trim(),
      priceRp: Math.round(price),
      unit: item.unit || 'kg',
    });
  }
  return Array.from(byDate.values()).sort((a, b) => a.observedDate.localeCompare(b.observedDate));
}

export function computeMarketYAxisDomain(points: SanitizedMarketPoint[]): [number, number] {
  if (points.length === 0) return [0, 1000];
  let minVal = points[0]!.priceRp;
  let maxVal = points[0]!.priceRp;
  for (const pt of points) {
    if (pt.priceRp < minVal) minVal = pt.priceRp;
    if (pt.priceRp > maxVal) maxVal = pt.priceRp;
  }
  const spread = maxVal - minVal;
  const pad =
    spread > 0 ? Math.max(500, Math.ceil(spread * 0.22)) : Math.max(500, Math.round(minVal * 0.06));
  const step = pad >= 5000 ? 1000 : 500;
  const lower = Math.max(0, Math.floor((minVal - pad) / step) * step);
  const upper = Math.ceil((maxVal + pad) / step) * step;
  return [lower, upper > lower ? upper : lower + step];
}
