import type {
  Alert,
  Business,
  CashAdjustment,
  Expense,
  Ingredient,
  IngredientPriceEntry,
  Product,
  Purchase,
  Sale,
} from './types';
import { roundRp, roundToDecimals } from './math';
import { getJakartaToday, getLatestPriceEntry, isManualPriceStale } from './pricing';

export type PeriodPreset = 'today' | '7d' | '30d' | 'this_month' | 'custom';

export interface DateRange {
  startDate: string; // YYYY-MM-DD inclusive
  endDate: string; // YYYY-MM-DD inclusive
  label: string;
}

export function shiftJakartaDate(baseDateStr: string, deltaDays: number): string {
  const ms = Date.parse(`${baseDateStr}T00:00:00Z`);
  const shifted = new Date(ms + deltaDays * 24 * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 10);
}

export function resolvePeriodRange(
  preset: PeriodPreset,
  todayJakarta = getJakartaToday(),
  custom?: { startDate: string; endDate: string }
): DateRange {
  if (preset === 'today') {
    return { startDate: todayJakarta, endDate: todayJakarta, label: `Hari ini (${todayJakarta})` };
  }
  if (preset === '7d') {
    const startDate = shiftJakartaDate(todayJakarta, -6);
    return { startDate, endDate: todayJakarta, label: `7 hari terakhir (${startDate} s.d. ${todayJakarta})` };
  }
  if (preset === '30d') {
    const startDate = shiftJakartaDate(todayJakarta, -29);
    return { startDate, endDate: todayJakarta, label: `30 hari terakhir (${startDate} s.d. ${todayJakarta})` };
  }
  if (preset === 'this_month') {
    const startDate = `${todayJakarta.slice(0, 7)}-01`;
    return { startDate, endDate: todayJakarta, label: `Bulan ini (${startDate} s.d. ${todayJakarta})` };
  }
  const startDate = custom?.startDate || todayJakarta;
  const endDate = custom?.endDate || todayJakarta;
  return startDate <= endDate
    ? { startDate, endDate, label: `${startDate} s.d. ${endDate}` }
    : { startDate: endDate, endDate: startDate, label: `${endDate} s.d. ${startDate}` };
}

export function isDateInRangeInclusive(date: string, startDate: string, endDate: string): boolean {
  return date >= startDate && date <= endDate;
}

export interface FinancialSummary {
  startDate: string;
  endDate: string;
  hasData: boolean;
  salesCount: number;
  totalUnitsSold: number;
  revenueRp: number;
  estimatedCogsRp: number;
  grossProfitRp: number;
  weightedGrossMarginPct: number | null; // BR10: null when revenue == 0
  operatingExpensesRp: number; // BR08: only type === 'operating'
  productionCashPaymentsRp: number; // excluded from operating profit to prevent HPP double counting
  estimatedOperatingProfitRp: number;
  purchasesCashOutRp: number;
  cashAdjustmentsInRp: number; // BR09: capital injections (not revenue)
  cashAdjustmentsOutRp: number; // BR09: owner draws (not expense)
  totalCashInRp: number;
  totalCashOutRp: number;
  netCashflowRp: number;
  lastActivityDate: string | null;
}

/**
 * BR07, BR08, BR09, BR10, BR13, BR23:
 * Strictly isolates businessId & inclusive Asia/Jakarta date range.
 * Uses immutable sale snapshots; never double-counts HPP in cashflow.
 */
export function calculateFinancialSummary(params: {
  businessId: string;
  sales: Sale[];
  purchases: Purchase[];
  expenses: Expense[];
  cashAdjustments: CashAdjustment[];
  startDate: string;
  endDate: string;
}): FinancialSummary {
  const { businessId, sales, purchases, expenses, cashAdjustments, startDate, endDate } = params;

  const inPeriodSales = sales.filter(
    (s) => s.businessId === businessId && isDateInRangeInclusive(s.date, startDate, endDate)
  );
  const inPeriodPurchases = purchases.filter(
    (p) => p.businessId === businessId && isDateInRangeInclusive(p.date, startDate, endDate)
  );
  const inPeriodExpenses = expenses.filter(
    (e) => e.businessId === businessId && isDateInRangeInclusive(e.date, startDate, endDate)
  );
  const inPeriodAdjustments = cashAdjustments.filter(
    (a) => a.businessId === businessId && isDateInRangeInclusive(a.date, startDate, endDate)
  );

  let revenueRp = 0;
  let estimatedCogsRp = 0;
  let totalUnitsSold = 0;

  for (const s of inPeriodSales) {
    revenueRp += roundRp(s.quantity * s.sellPriceRpSnapshot);
    estimatedCogsRp += roundRp(s.quantity * s.hppRpSnapshot);
    totalUnitsSold += s.quantity;
  }

  const grossProfitRp = revenueRp - estimatedCogsRp;
  // BR10: Weighted gross margin = total gross profit / total revenue; 0 revenue => null (N/A)
  const weightedGrossMarginPct =
    revenueRp > 0 ? roundToDecimals((grossProfitRp / revenueRp) * 100, 2) : null;

  let operatingExpensesRp = 0;
  let productionCashPaymentsRp = 0;
  for (const e of inPeriodExpenses) {
    if (e.type === 'operating') {
      operatingExpensesRp += roundRp(e.amountRp);
    } else {
      productionCashPaymentsRp += roundRp(e.amountRp);
    }
  }

  const estimatedOperatingProfitRp = grossProfitRp - operatingExpensesRp;

  let purchasesCashOutRp = 0;
  for (const p of inPeriodPurchases) {
    purchasesCashOutRp += roundRp(p.totalRp);
  }

  let cashAdjustmentsInRp = 0;
  let cashAdjustmentsOutRp = 0;
  for (const a of inPeriodAdjustments) {
    if (a.direction === 'in') {
      cashAdjustmentsInRp += roundRp(a.amountRp);
    } else {
      cashAdjustmentsOutRp += roundRp(a.amountRp);
    }
  }

  // BR09: Net cashflow = paid sales + cash adjustments in - paid purchases - expenses - cash adjustments out
  const totalCashInRp = revenueRp + cashAdjustmentsInRp;
  const totalCashOutRp =
    purchasesCashOutRp + operatingExpensesRp + productionCashPaymentsRp + cashAdjustmentsOutRp;
  const netCashflowRp = totalCashInRp - totalCashOutRp;

  const allDates = [
    ...inPeriodSales.map((x) => x.date),
    ...inPeriodPurchases.map((x) => x.date),
    ...inPeriodExpenses.map((x) => x.date),
    ...inPeriodAdjustments.map((x) => x.date),
  ].sort();

  const hasData = allDates.length > 0;
  const lastActivityDate = hasData ? allDates[allDates.length - 1]! : null;

  return {
    startDate,
    endDate,
    hasData,
    salesCount: inPeriodSales.length,
    totalUnitsSold,
    revenueRp,
    estimatedCogsRp,
    grossProfitRp,
    weightedGrossMarginPct,
    operatingExpensesRp,
    productionCashPaymentsRp,
    estimatedOperatingProfitRp,
    purchasesCashOutRp,
    cashAdjustmentsInRp,
    cashAdjustmentsOutRp,
    totalCashInRp,
    totalCashOutRp,
    netCashflowRp,
    lastActivityDate,
  };
}

export interface DailyTrendPoint {
  date: string;
  hasTransaction: boolean;
  revenueRp: number;
  grossProfitRp: number;
  operatingProfitRp: number;
  cashInRp: number;
  cashOutRp: number;
  netCashflowRp: number;
}

export function buildDailyTrendSeries(params: {
  businessId: string;
  sales: Sale[];
  purchases: Purchase[];
  expenses: Expense[];
  cashAdjustments: CashAdjustment[];
  startDate: string;
  endDate: string;
}): DailyTrendPoint[] {
  const points: DailyTrendPoint[] = [];
  let cursor = params.startDate;
  let safetyCounter = 0;

  while (cursor <= params.endDate && safetyCounter < 95) {
    const daySummary = calculateFinancialSummary({
      ...params,
      startDate: cursor,
      endDate: cursor,
    });
    points.push({
      date: cursor,
      hasTransaction: daySummary.hasData,
      revenueRp: daySummary.revenueRp,
      grossProfitRp: daySummary.grossProfitRp,
      operatingProfitRp: daySummary.estimatedOperatingProfitRp,
      cashInRp: daySummary.totalCashInRp,
      cashOutRp: daySummary.totalCashOutRp,
      netCashflowRp: daySummary.netCashflowRp,
    });
    cursor = shiftJakartaDate(cursor, 1);
    safetyCounter += 1;
  }

  return points;
}

export interface ProductContributionItem {
  productId: string;
  productName: string;
  unitsSold: number;
  revenueRp: number;
  estimatedCogsRp: number;
  grossProfitRp: number;
  weightedMarginPct: number | null;
}

/**
 * F07.6: Ranks products by total gross profit contribution (not just revenue).
 * Excludes products currently marked incomplete from ranking.
 */
export function calculateProductContributions(params: {
  businessId: string;
  sales: Sale[];
  products: Product[];
  incompleteProductIds?: Set<string>;
  startDate: string;
  endDate: string;
}): ProductContributionItem[] {
  const { businessId, sales, incompleteProductIds, startDate, endDate } = params;
  const map = new Map<string, ProductContributionItem>();

  for (const s of sales) {
    if (s.businessId !== businessId) continue;
    if (!isDateInRangeInclusive(s.date, startDate, endDate)) continue;
    if (incompleteProductIds?.has(s.productId)) continue;

    const rev = roundRp(s.quantity * s.sellPriceRpSnapshot);
    const cogs = roundRp(s.quantity * s.hppRpSnapshot);
    const gross = rev - cogs;

    const existing = map.get(s.productId);
    if (existing) {
      existing.unitsSold += s.quantity;
      existing.revenueRp += rev;
      existing.estimatedCogsRp += cogs;
      existing.grossProfitRp += gross;
      existing.weightedMarginPct =
        existing.revenueRp > 0
          ? roundToDecimals((existing.grossProfitRp / existing.revenueRp) * 100, 2)
          : null;
    } else {
      map.set(s.productId, {
        productId: s.productId,
        productName: s.productNameSnapshot,
        unitsSold: s.quantity,
        revenueRp: rev,
        estimatedCogsRp: cogs,
        grossProfitRp: gross,
        weightedMarginPct: rev > 0 ? roundToDecimals((gross / rev) * 100, 2) : null,
      });
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    if (b.grossProfitRp !== a.grossProfitRp) return b.grossProfitRp - a.grossProfitRp;
    return a.productId.localeCompare(b.productId);
  });
}

export interface HealthSignal {
  id: string;
  severity: 'critical' | 'warning' | 'info' | 'positive';
  title: string;
  explanation: string;
  ctaLabel: string;
  ctaPath: string;
}

function formatRpPlain(amount: number): string {
  const abs = Math.abs(Math.round(amount));
  const grouped = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return amount < 0 ? `-Rp${grouped}` : `Rp${grouped}`;
}

/**
 * F07.4, F07.5, BR24: Transparent rules-based explainable signals.
 * Never produces arbitrary 0-100 health scores.
 */
export function generateHealthSignals(params: {
  business: Business;
  summary: FinancialSummary;
  alerts: Alert[];
  ingredients: Ingredient[];
  priceEntries: IngredientPriceEntry[];
  todayJakarta?: string;
}): HealthSignal[] {
  const { business, summary, alerts, ingredients, priceEntries } = params;
  const todayJakarta = params.todayJakarta ?? getJakartaToday();
  const signals: HealthSignal[] = [];

  if (!summary.hasData || summary.salesCount === 0) {
    signals.push({
      id: 'insufficient_data',
      severity: 'info',
      title: 'Belum cukup data untuk menilai kondisi usaha Anda',
      explanation:
        'Belum ada catatan penjualan pada periode ini. Catat penjualan dan biaya agar MarginGuard dapat membandingkan perkiraan laba operasional dan arus kas bersih Anda.',
      ctaLabel: 'Catat Penjualan',
      ctaPath: '/app/keuangan',
    });
  }

  // F07.5: Exact computed explanation when profit > 0 but net cashflow < 0 (Bu Rani scenario!)
  if (summary.estimatedOperatingProfitRp > 0 && summary.netCashflowRp < 0) {
    const drivers: string[] = [];
    if (summary.purchasesCashOutRp > 0) {
      drivers.push(`pembelian stok bahan ${formatRpPlain(summary.purchasesCashOutRp)}`);
    }
    if (summary.operatingExpensesRp > 0) {
      drivers.push(`biaya operasional ${formatRpPlain(summary.operatingExpensesRp)}`);
    }
    if (summary.productionCashPaymentsRp > 0) {
      drivers.push(`pembayaran kas produksi ${formatRpPlain(summary.productionCashPaymentsRp)}`);
    }
    if (summary.cashAdjustmentsOutRp > 0) {
      drivers.push(`pengambilan/kas keluar lain ${formatRpPlain(summary.cashAdjustmentsOutRp)}`);
    }

    signals.push({
      id: 'profit_positive_cash_negative',
      severity: 'warning',
      title: 'Laba operasional positif, tetapi arus kas periode negatif',
      explanation: `Estimasi laba operasional periode ini ${formatRpPlain(summary.estimatedOperatingProfitRp)}, namun kas bersih periode ${formatRpPlain(summary.netCashflowRp)} karena kas keluar (${drivers.join(' + ')}) melampaui kas masuk (${formatRpPlain(summary.totalCashInRp)}). Pembelian stok langsung mengurangi kas, sedangkan HPP hanya mencatat biaya porsi terjual.`,
      ctaLabel: 'Lihat Rincian Keuangan',
      ctaPath: '/app/keuangan',
    });
  }

  if (summary.salesCount > 0 && summary.estimatedOperatingProfitRp < 0) {
    signals.push({
      id: 'negative_operating_profit',
      severity: 'critical',
      title: 'Estimasi laba operasional negatif',
      explanation: `Laba kotor (${formatRpPlain(summary.grossProfitRp)}) belum menutup biaya operasional tambahan (${formatRpPlain(summary.operatingExpensesRp)}), menghasilkan selisih ${formatRpPlain(summary.estimatedOperatingProfitRp)}.`,
      ctaLabel: 'Simulasikan Perbaikan',
      ctaPath: '/app/simulasi',
    });
  }

  if (
    summary.weightedGrossMarginPct !== null &&
    business.targetMarginPct !== null &&
    business.targetMarginPct !== undefined &&
    summary.weightedGrossMarginPct < business.targetMarginPct
  ) {
    const gap = roundToDecimals(business.targetMarginPct - summary.weightedGrossMarginPct, 2);
    signals.push({
      id: 'margin_below_target',
      severity: 'warning',
      title: 'Margin kotor tertimbang di bawah target',
      explanation: `Margin kotor periode ${summary.weightedGrossMarginPct.toFixed(2).replace('.', ',')}% lebih rendah ${gap.toFixed(2).replace('.', ',')} pp dari target profil (${business.targetMarginPct}%).`,
      ctaLabel: 'Uji Harga di Simulator',
      ctaPath: '/app/simulasi',
    });
  }

  const activeAlerts = alerts.filter(
    (a) => a.businessId === business.id && a.status !== 'resolved'
  );
  if (activeAlerts.length > 0) {
    const topAlert = activeAlerts[0]!;
    const topImp = topAlert.productImpacts[0];
    const simTag =
      topAlert.sourceSnapshot.provenance === 'demo_simulation' ? ' [Simulasi Demo]' : '';
    const isMarket = topAlert.type === 'market_reference';
    const pctText = `${topAlert.sourceSnapshot.changePct > 0 ? '+' : ''}${topAlert.sourceSnapshot.changePct.toFixed(2).replace('.', ',')}%`;
    let explanation =
      'Ada perubahan harga bahan yang berpotensi atau sudah memengaruhi biaya produksi produk aktif Anda.';
    if (topImp && !topImp.incomplete && !topImp.trendOnly && topImp.projectedHppRp !== null && topImp.oldHppRp !== null) {
      if (isMarket) {
        const dailyNote =
          topImp.dailyProfitDeltaRp !== null
            ? ` perkiraan laba harian berkurang ${formatRpPlain(Math.abs(topImp.dailyProfitDeltaRp))}`
            : ` perkiraan laba per porsi berkurang ${formatRpPlain(Math.abs(topImp.deltaProfitPerPortionRp ?? 0))}`;
        explanation = `Margin usaha Anda berpotensi turun karena kenaikan harga acuan ${topAlert.ingredientName} (${pctText})${simTag}. Jika pemasok mengikuti kenaikan tersebut,${dailyNote} (perkiraan HPP ${topImp.productName} ${formatRpPlain(topImp.oldHppRp)} → ${formatRpPlain(topImp.projectedHppRp)}, HPP aktual belum berubah).`;
      } else {
        const dailyNote =
          topImp.dailyProfitDeltaRp !== null
            ? ` (perkiraan dampak ${formatRpPlain(topImp.dailyProfitDeltaRp)}/hari)`
            : '';
        explanation = `Harga beli aktual ${topAlert.ingredientName} berubah ${pctText}${simTag}, sehingga HPP ${topImp.productName} berubah dari ${formatRpPlain(topImp.oldHppRp)} menjadi ${formatRpPlain(topImp.projectedHppRp)}${dailyNote}.`;
      }
    }

    signals.push({
      id: 'active_cost_risks',
      severity: activeAlerts.some((a) => a.severity === 'critical') ? 'critical' : 'warning',
      title: `${activeAlerts.length} risiko biaya bahan perlu ditinjau${simTag}`,
      explanation,
      ctaLabel: 'Buka Profit Risk Radar',
      ctaPath: '/app/risiko',
    });
  }

  // Check stale manual ingredient prices (F02.8)
  const staleManualIngredients = ingredients.filter((ing) => {
    if (ing.businessId !== business.id || ing.archivedAt) return false;
    const latest = getLatestPriceEntry(priceEntries, ing.id, business.id);
    return isManualPriceStale(ing, latest, todayJakarta, business.manualPriceStaleDays).isStale;
  });

  if (staleManualIngredients.length > 0) {
    signals.push({
      id: 'stale_manual_prices',
      severity: 'info',
      title: `${staleManualIngredients.length} bahan manual perlu diperbarui`,
      explanation: `Harga beli untuk ${staleManualIngredients
        .slice(0, 3)
        .map((i) => i.name)
        .join(', ')} sudah lebih dari ${business.manualPriceStaleDays} hari sejak pembaruan terakhir.`,
      ctaLabel: 'Perbarui Harga Bahan',
      ctaPath: '/app/bahan',
    });
  }

  return signals;
}
