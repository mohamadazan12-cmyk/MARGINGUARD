import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Bot,
  Calculator,
  CheckCircle2,
  ChevronRight,
  Loader2,
  Plus,
  ShoppingCart,
  Sparkles,
  Table2,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '../app/AppProvider';
import {
  buildDailyTrendSeries,
  calculateFinancialSummary,
  calculateProductContributions,
  generateHealthSignals,
  resolvePeriodRange,
  type PeriodPreset,
} from '../domain/finance';
import { calculateProductHpp } from '../domain/hpp';
import { getJakartaToday } from '../domain/pricing';
import { buildBusinessAiContext } from '../domain/aiContextBuilder';
import { formatDateId, formatPct, formatRp } from '../lib/format';
import { Button, Card, EmptyState, Skeleton } from '../components/ui';
import { AiAnalysisResultView } from '../components/AiExplainDrawer';

// Lazy-load Recharts bundle below initial KPIs (fixed h-56 skeleton fallback guarantees 0 CLS)
const DashboardTrendChart = lazy(() =>
  import('../components/charts/DashboardTrendChart').then((m) => ({
    default: m.DashboardTrendChart,
  }))
);

export function DashboardPage() {
  const {
    activeBusiness,
    activeIngredients,
    activePriceEntries,
    activeProducts,
    activeRecipeItems,
    activeSales,
    activePurchases,
    activeExpenses,
    activeCashAdjustments,
    activeAlerts,
    activeScenarios,
    activeObservations,
    aiSession,
    aiExternalConsent,
    activeDataFingerprint,
    cancelAiAnalysis,
    runAiAnalysis,
    simulateDemoShock,
  } = useApp();
  const navigate = useNavigate();

  const today = getJakartaToday();
  const [preset, setPreset] = useState<PeriodPreset>('7d');
  const [customStart, setCustomStart] = useState(today);
  const [customEnd, setCustomEnd] = useState(today);
  const [showChartTable, setShowChartTable] = useState(false);
  const chartSlotRef = useRef<HTMLDivElement | null>(null);
  const [chartVisible, setChartVisible] = useState(
    () => typeof IntersectionObserver === 'undefined'
  );

  const range = useMemo(
    () => resolvePeriodRange(preset, today, { startDate: customStart, endDate: customEnd }),
    [preset, today, customStart, customEnd]
  );

  const businessId = activeBusiness?.id ?? '';

  const summary = useMemo(
    () =>
      calculateFinancialSummary({
        businessId,
        sales: activeSales,
        purchases: activePurchases,
        expenses: activeExpenses,
        cashAdjustments: activeCashAdjustments,
        startDate: range.startDate,
        endDate: range.endDate,
      }),
    [
      businessId,
      activeSales,
      activePurchases,
      activeExpenses,
      activeCashAdjustments,
      range.startDate,
      range.endDate,
    ]
  );

  // Defer Recharts chunk download/mount when the trend card is below the fold (mobile) — 0 CLS
  useEffect(() => {
    if (chartVisible || !summary.hasData) return;
    const node = chartSlotRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setChartVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [chartVisible, summary.hasData]);

  const trend = useMemo(
    () =>
      buildDailyTrendSeries({
        businessId,
        sales: activeSales,
        purchases: activePurchases,
        expenses: activeExpenses,
        cashAdjustments: activeCashAdjustments,
        startDate: range.startDate,
        endDate: range.endDate,
      }),
    [
      businessId,
      activeSales,
      activePurchases,
      activeExpenses,
      activeCashAdjustments,
      range.startDate,
      range.endDate,
    ]
  );

  const productCalcs = useMemo(() => {
    return activeProducts
      .filter((p) => !p.archivedAt)
      .map((p) =>
        calculateProductHpp(p, activeRecipeItems, activeIngredients, activePriceEntries, {
          todayJakarta: today,
          manualStaleDays: activeBusiness?.manualPriceStaleDays ?? 14,
        })
      );
  }, [activeProducts, activeRecipeItems, activeIngredients, activePriceEntries, today, activeBusiness]);

  const incompleteProductIds = useMemo(
    () => new Set(productCalcs.filter((c) => c.status === 'incomplete').map((c) => c.productId)),
    [productCalcs]
  );

  const topProducts = useMemo(
    () =>
      calculateProductContributions({
        businessId,
        sales: activeSales,
        products: activeProducts,
        incompleteProductIds,
        startDate: range.startDate,
        endDate: range.endDate,
      }),
    [businessId, activeSales, activeProducts, incompleteProductIds, range.startDate, range.endDate]
  );

  const signals = useMemo(() => {
    if (!activeBusiness) return [];
    return generateHealthSignals({
      business: activeBusiness,
      summary,
      alerts: activeAlerts,
      ingredients: activeIngredients,
      priceEntries: activePriceEntries,
      todayJakarta: today,
    });
  }, [activeBusiness, summary, activeAlerts, activeIngredients, activePriceEntries, today]);

  if (!activeBusiness) return null;

  const activeUnreadAlerts = activeAlerts.filter((a) => a.status !== 'resolved');
  const priorityAlert = activeUnreadAlerts[0] ?? null;
  const primaryImpact = priorityAlert?.productImpacts[0] ?? null;

  // Target margin comparison for Left Hero Card
  const targetMargin = activeBusiness.targetMarginPct ?? null;
  const actualMargin = summary.weightedGrossMarginPct;
  const marginGapPp =
    actualMargin !== null && targetMargin !== null ? actualMargin - targetMargin : null;
  const clampedMarginBar = actualMargin !== null ? Math.max(0, Math.min(100, actualMargin)) : 0;
  const clampedTargetTick = targetMargin !== null ? Math.max(4, Math.min(96, targetMargin)) : null;

  // Real waterfall breakdown percentages for Center Analysis Card
  const revenueBase = summary.revenueRp > 0 ? summary.revenueRp : 0;
  const cogsSharePct = revenueBase > 0 ? (summary.estimatedCogsRp / revenueBase) * 100 : 0;
  const opexSharePct = revenueBase > 0 ? (summary.operatingExpensesRp / revenueBase) * 100 : 0;
  const opProfitSharePct =
    revenueBase > 0 ? (summary.estimatedOperatingProfitRp / revenueBase) * 100 : 0;

  // Recipe ingredient cost breakdown for impacted or top product
  const highlightedProductId = primaryImpact?.productId ?? topProducts[0]?.productId ?? productCalcs[0]?.productId;
  const highlightedCalc = productCalcs.find((c) => c.productId === highlightedProductId) ?? null;

  const handleAiHealth = () => {
    if (activeBusiness.mode === 'local' && !aiExternalConsent) {
      navigate('/app/asisten');
      return;
    }
    const context = buildBusinessAiContext({
      kind: 'health_analysis',
      business: activeBusiness,
      dataFingerprint: activeDataFingerprint,
      period: { label: range.label, startDate: range.startDate, endDate: range.endDate },
      summary,
      productCalcs,
      ingredients: activeIngredients,
      priceEntries: activePriceEntries,
      alerts: activeAlerts,
      observations: activeObservations,
      savedScenarios: activeScenarios,
    });
    void runAiAnalysis({
      kind: 'health_analysis',
      question:
        'Jelaskan kondisi omzet, laba operasional, margin kotor, dan arus kas bersih periode ini.',
      context,
    });
  };

  const openPrioritySimulator = () => {
    if (!priorityAlert) {
      navigate('/app/simulasi');
      return;
    }
    const qs = new URLSearchParams();
    if (primaryImpact?.productId) qs.set('productId', primaryImpact.productId);
    qs.set('alertId', priorityAlert.id);
    navigate(`/app/simulasi?${qs.toString()}`);
  };

  return (
    <div className="min-w-0 space-y-5">
      {/* =====================================================================
          TOP EDITORIAL HEADER BAR (Title left • Inline Period & Quick Actions right)
         ===================================================================== */}
      <header className="mg-stagger-1 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0">
          <h1 className="truncate text-[1.35rem] font-semibold tracking-[-0.03em] text-[var(--foreground)] sm:text-[1.45rem] 2xl:text-[1.8rem] sm:leading-tight">
            Ringkasan — {activeBusiness.name}
          </h1>
          <p className="mt-0.5 truncate text-xs text-[var(--foreground-muted)] sm:text-[13px]">
            {activeBusiness.type} • {range.label} (WIB) • Data terakhir:{' '}
            <span className="font-medium text-[var(--foreground-secondary)]">
              {formatDateId(summary.lastActivityDate)}
            </span>
          </p>
        </div>

        {/* Inline Toolbar matching Master Reference top-right strip — fits 1 row on 1440px+ */}
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <div
            role="group"
            aria-label="Filter periode analisis"
            className="inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-[11px] border border-[var(--border)] bg-[var(--surface)] p-1 shadow-[var(--shadow-xs)]"
          >
            {(
              [
                ['today', 'Hari ini'],
                ['7d', '7 Hari'],
                ['30d', '30 Hari'],
                ['this_month', 'Bulan ini'],
                ['custom', 'Kustom'],
              ] as Array<[PeriodPreset, string]>
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                aria-pressed={preset === val}
                onClick={() => setPreset(val)}
                className={`min-h-[32px] cursor-pointer rounded-[8px] px-2 py-1 text-xs font-medium transition-colors duration-150 ${
                  preset === val
                    ? 'bg-[var(--nav-active-bg)] text-[var(--nav-active-fg)]'
                    : 'text-[var(--foreground-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <Button size="sm" className="px-2.5" onClick={() => navigate('/app/keuangan')}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Catat Penjualan
          </Button>
          <Button size="sm" variant="secondary" className="px-2.5" onClick={() => navigate('/app/bahan')}>
            <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
            Pembelian
          </Button>
          <Button size="sm" variant="secondary" className="px-2.5" onClick={() => navigate('/app/simulasi')}>
            <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
            Simulasi
          </Button>
        </div>
      </header>

      {preset === 'custom' && (
        <div className="flex flex-wrap items-center gap-2 rounded-[12px] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-xs text-[var(--foreground-muted)] shadow-[var(--shadow-xs)]">
          <span className="font-medium text-[var(--foreground-secondary)]">Rentang kustom:</span>
          <input
            aria-label="Tanggal mulai"
            type="date"
            value={customStart}
            onChange={(e) => setCustomStart(e.target.value)}
            className="mg-input w-auto px-2.5 py-1.5 text-xs"
          />
          <span>s.d.</span>
          <input
            aria-label="Tanggal selesai"
            type="date"
            value={customEnd}
            onChange={(e) => setCustomEnd(e.target.value)}
            className="mg-input w-auto px-2.5 py-1.5 text-xs"
          />
        </div>
      )}

      {/* =====================================================================
          MASTER REFERENCE 3-COLUMN ASYMMETRIC BENTO DASHBOARD
          Col 1 (4/12): Business Overview Hero + Hatched Daily Trend Chart
          Col 2 (4/12): Tall Margin & Cost Breakdown Waterfall Analysis
          Col 3 (4/12): Hero Profit Risk Spotlight + "Perlu Perhatian Anda" List
         ===================================================================== */}
      <div className="grid grid-cols-1 items-stretch gap-5 xl:grid-cols-12">
        {/* ===================================================================
            COLUMN 1 (LEFT) — BUSINESS OVERVIEW & TREND
           =================================================================== */}
        <section
          aria-label="Ringkasan kesehatan keuangan"
          className="mg-stagger-2 flex min-w-0 flex-col gap-5 xl:col-span-4"
        >
          {/* Hero Financial Overview Card */}
          <Card className="flex flex-col justify-between space-y-5">
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--foreground)]">
                    Margin Kotor Tertimbang
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">
                    {range.label} • {summary.salesCount > 0 ? `${summary.totalUnitsSold} porsi terjual` : 'Belum ada transaksi'}
                  </p>
                </div>
                <Link
                  to="/app/keuangan"
                  className="inline-flex items-center gap-0.5 text-xs font-medium text-[var(--foreground-muted)] transition-colors hover:text-[var(--foreground)]"
                >
                  Rincian
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>

              {/* Giant Editorial Hero Numeral */}
              <div className="mt-4" data-testid="kpi-margin">
                <p className="text-[2.75rem] font-medium tracking-[-0.035em] text-[var(--foreground)] tabular-nums leading-none sm:text-[3.1rem]">
                  {actualMargin !== null ? formatPct(actualMargin) : '—'}
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                  {marginGapPp !== null ? (
                    <>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-semibold tabular-nums ${
                          marginGapPp >= 0
                            ? 'border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-text)]'
                            : 'border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-text)]'
                        }`}
                      >
                        {marginGapPp >= 0 ? (
                          <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <ArrowDownRight className="h-3 w-3" aria-hidden="true" />
                        )}
                        {formatPct(marginGapPp, { suffix: ' pp', showSign: true })}
                      </span>
                      <span className="text-[var(--foreground-muted)]">
                        vs target {targetMargin}%{activeBusiness.targetMarginIsExample ? ' (contoh)' : ''}
                      </span>
                    </>
                  ) : (
                    <span className="text-[var(--foreground-muted)]">
                      {summary.hasData
                        ? 'Σ laba kotor / Σ omzet (target margin belum diatur)'
                        : 'Catat penjualan untuk menghitung margin usaha'}
                    </span>
                  )}
                </div>

                {/* Editorial Target Progress Track (directly echoing Reference top-left bar) */}
                {summary.hasData && (
                  <div className="mt-4">
                    <div className="relative h-2.5 w-full overflow-visible rounded-full bg-[var(--surface-muted)]">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${clampedMarginBar}%`,
                          backgroundColor:
                            marginGapPp !== null && marginGapPp < 0
                              ? 'var(--warning)'
                              : 'var(--primary)',
                        }}
                      />
                      {clampedTargetTick !== null && (
                        <span
                          aria-hidden="true"
                          title={`Target margin ${targetMargin}%`}
                          className="absolute -top-1 bottom-[-4px] w-[2px] rounded-full bg-[var(--foreground)]"
                          style={{ left: `${clampedTargetTick}%` }}
                        />
                      )}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-[var(--foreground-subtle)] tabular-nums">
                      <span>0%</span>
                      <span>
                        {targetMargin !== null ? `Target ${targetMargin}%` : 'Skala Margin 0–100%'}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Clean Editorial Key Financial Ledger Rows (All 5 remaining KPIs preserved with testids!) */}
            <dl className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] pt-1 text-[13.5px]">
              <div
                className="flex items-center justify-between gap-3 py-2.5"
                data-testid="kpi-revenue"
              >
                <dt className="text-[var(--foreground-muted)]">Omzet Periode</dt>
                <dd className="text-right font-semibold text-[var(--foreground)] tabular-nums">
                  {summary.hasData ? formatRp(summary.revenueRp) : 'Belum ada data'}
                </dd>
              </div>

              <div
                className="flex items-center justify-between gap-3 py-2.5"
                data-testid="kpi-cogs"
              >
                <dt className="text-[var(--foreground-muted)]">Estimasi HPP Penjualan</dt>
                <dd className="text-right font-semibold text-[var(--foreground)] tabular-nums">
                  {summary.hasData ? formatRp(summary.estimatedCogsRp) : 'Belum ada data'}
                </dd>
              </div>

              <div
                className="flex items-center justify-between gap-3 py-2.5"
                data-testid="kpi-gross-profit"
              >
                <dt className="text-[var(--foreground-muted)]">Laba Kotor</dt>
                <dd
                  className={`text-right font-semibold tabular-nums ${
                    summary.grossProfitRp < 0
                      ? 'text-[var(--danger-text)]'
                      : summary.grossProfitRp > 0
                        ? 'text-[var(--success-text)]'
                        : 'text-[var(--foreground)]'
                  }`}
                >
                  {summary.hasData ? formatRp(summary.grossProfitRp) : 'Belum ada data'}
                </dd>
              </div>

              <div
                className="flex items-center justify-between gap-3 py-2.5"
                data-testid="kpi-operating-profit"
              >
                <dt className="min-w-0">
                  <span className="block text-[var(--foreground-muted)]">
                    Laba Operasional (Estimasi)
                  </span>
                  <span className="block text-[11px] text-[var(--foreground-subtle)]">
                    Biaya ops {formatRp(summary.operatingExpensesRp)} • bukan laba bersih pajak
                  </span>
                </dt>
                <dd className="shrink-0 text-right tabular-nums">
                  <span
                    className={`font-semibold ${
                      summary.estimatedOperatingProfitRp < 0
                        ? 'text-[var(--danger-text)]'
                        : summary.estimatedOperatingProfitRp > 0
                          ? 'text-[var(--success-text)]'
                          : 'text-[var(--foreground)]'
                    }`}
                  >
                    {summary.hasData ? formatRp(summary.estimatedOperatingProfitRp) : 'Belum ada data'}
                  </span>
                </dd>
              </div>

              <div
                className="flex items-center justify-between gap-3 pt-2.5"
                data-testid="kpi-net-cashflow"
              >
                <dt className="min-w-0">
                  <span className="block text-[var(--foreground-muted)]">Kas Bersih Periode</span>
                  <span className="block text-[11px] text-[var(--foreground-subtle)]">
                    Masuk {formatRp(summary.totalCashInRp)} − Keluar {formatRp(summary.totalCashOutRp)}
                  </span>
                </dt>
                <dd className="shrink-0 text-right tabular-nums">
                  <span
                    className={`font-semibold ${
                      summary.netCashflowRp < 0
                        ? 'text-[var(--danger-text)]'
                        : summary.netCashflowRp > 0
                          ? 'text-[var(--success-text)]'
                          : 'text-[var(--foreground)]'
                    }`}
                  >
                    {summary.hasData ? formatRp(summary.netCashflowRp) : 'Belum ada data'}
                  </span>
                </dd>
              </div>
            </dl>
          </Card>

          {/* Bottom-Left Compact Trend Chart Card (Hatched Reference Aesthetic) */}
          <Card className="flex flex-1 flex-col justify-between">
            <div className="mb-3 flex items-start justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--foreground)]">
                  Tren Harian Usaha
                </h2>
                <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">
                  Hari tanpa transaksi bernilai 0 (tanpa data fiktif)
                </p>
              </div>
              <Button
                size="sm"
                variant="ghost"
                className="shrink-0"
                onClick={() => setShowChartTable((v) => !v)}
              >
                <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
                {showChartTable ? 'Tutup' : 'Tabel'}
              </Button>
            </div>

            {!summary.hasData ? (
              <div className="rounded-[12px] border border-dashed border-[var(--border)] p-5 text-center text-xs text-[var(--foreground-muted)]">
                Belum ada transaksi di rentang tanggal ini.
              </div>
            ) : (
              <>
                <div ref={chartSlotRef} className="min-h-[224px] w-full">
                  {chartVisible ? (
                    <Suspense fallback={<Skeleton className="h-56 w-full" />}>
                      <DashboardTrendChart data={trend} />
                    </Suspense>
                  ) : (
                    <Skeleton className="h-56 w-full" />
                  )}
                </div>

                {showChartTable && (
                  <div className="mt-3 max-h-48 overflow-auto border-t border-[var(--border-subtle)] pt-2.5">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--border)] text-[var(--foreground-muted)]">
                        <tr>
                          <th className="py-1.5 pr-2 font-medium">Tgl</th>
                          <th className="py-1.5 pr-2 font-medium">Omzet</th>
                          <th className="py-1.5 pr-2 font-medium">Laba Ops</th>
                          <th className="py-1.5 font-medium">Kas</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums text-[var(--foreground)]">
                        {trend.map((pt) => (
                          <tr key={pt.date}>
                            <td className="py-1.5 pr-2">{pt.date.slice(5)}</td>
                            <td className="py-1.5 pr-2">{formatRp(pt.revenueRp)}</td>
                            <td className="py-1.5 pr-2">{formatRp(pt.operatingProfitRp)}</td>
                            <td className="py-1.5">{formatRp(pt.netCashflowRp)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </Card>
        </section>

        {/* ===================================================================
            COLUMN 2 (CENTER) — TALL MARGIN & COST BREAKDOWN ANALYSIS CARD
            (Master Reference Centerpiece Waterfall + Recipe Cost Drivers)
           =================================================================== */}
        <section
          aria-label="Analisis struktur margin dan biaya"
          className="mg-stagger-3 flex min-w-0 flex-col xl:col-span-4"
        >
          <Card className="flex flex-1 flex-col justify-between space-y-5">
            <div className="space-y-5">
              {/* Header */}
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--foreground)]">
                    {priorityAlert
                      ? 'Analisis Tekanan Margin & HPP'
                      : 'Struktur Biaya & Pembentuk Margin'}
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">
                    {priorityAlert
                      ? `Dampak ${priorityAlert.ingredientName} (${formatPct(priorityAlert.sourceSnapshot.changePct, { showSign: true })}) terhadap produk terkait`
                      : `Alokasi setiap Rupiah omzet pada ${range.label}`}
                  </p>
                </div>
                <Link
                  to={priorityAlert ? '/app/risiko' : '/app/produk'}
                  className="inline-flex shrink-0 items-center gap-0.5 text-xs font-medium text-[var(--foreground-muted)] transition-colors hover:text-[var(--foreground)]"
                >
                  {priorityAlert ? 'Radar Risiko' : 'Resep & HPP'}
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>

              {/* Bridge / Waterfall Visual Rows */}
              {!summary.hasData && !priorityAlert ? (
                <EmptyState
                  title="Belum cukup data struktur biaya"
                  description="Catat bahan baku, resep produk, dan penjualan untuk menampilkan rincian HPP serta faktor pembentuk margin usaha Anda."
                  action={
                    <Button size="sm" onClick={() => navigate('/app/keuangan')}>
                      Catat Transaksi Pertama
                    </Button>
                  }
                />
              ) : (
                <div className="space-y-4">
                  {/* Waterfall Section 1: Period P&L Bridge or Active Risk Margin Bridge */}
                  {priorityAlert && primaryImpact && !primaryImpact.incomplete && !primaryImpact.trendOnly ? (
                    <div className="space-y-3.5">
                      {/* Row 1: Aktual Margin */}
                      <div className="space-y-1.5">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-medium text-[var(--foreground)]">
                            Margin Aktual — {primaryImpact.productName}
                          </span>
                          <span className="font-semibold text-[var(--foreground)] tabular-nums">
                            {formatPct(primaryImpact.oldMarginPct)}
                          </span>
                        </div>
                        <div className="h-5 w-full overflow-hidden rounded-[6px] bg-[var(--surface-muted)]">
                          <div
                            className="mg-hatch-neutral h-full rounded-[6px]"
                            style={{
                              width: `${Math.max(8, Math.min(100, primaryImpact.oldMarginPct ?? 0))}%`,
                            }}
                          />
                        </div>
                      </div>

                      {/* Row 2: Tekanan Harga Bahan (Hatched Danger Leakage Bar) */}
                      <div className="space-y-1.5">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-medium text-[var(--foreground-secondary)]">
                            Kenaikan {priorityAlert.ingredientName}
                          </span>
                          <span className="font-semibold text-[var(--danger-text)] tabular-nums">
                            {formatPct(primaryImpact.deltaMarginPp, { suffix: ' pp', showSign: true })} •{' '}
                            {formatRp(primaryImpact.deltaHppRp, { showSign: true })}/porsi
                          </span>
                        </div>
                        <div className="relative h-5 w-full overflow-hidden rounded-[6px] bg-[var(--surface-muted)]">
                          <div
                            className="mg-hatch-danger h-full rounded-[6px]"
                            style={{
                              marginLeft: `${Math.max(0, Math.min(88, primaryImpact.projectedMarginPct ?? 0))}%`,
                              width: `${Math.max(
                                8,
                                Math.min(
                                  100,
                                  Math.abs(primaryImpact.deltaMarginPp ?? 0) * 2.2
                                )
                              )}%`,
                            }}
                          />
                        </div>
                      </div>

                      {/* Row 3: Proyeksi Margin Baru (Solid Primary Anchor Bar) */}
                      <div className="space-y-1.5">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-semibold text-[var(--foreground)]">
                            Proyeksi Margin (jika beli ikut naik)
                          </span>
                          <span className="font-semibold text-[var(--primary-text)] tabular-nums">
                            {formatPct(primaryImpact.projectedMarginPct)}
                          </span>
                        </div>
                        <div className="h-5 w-full overflow-hidden rounded-[6px] bg-[var(--surface-muted)]">
                          <div
                            className="h-full rounded-[6px] bg-[var(--primary)]"
                            style={{
                              width: `${Math.max(6, Math.min(100, primaryImpact.projectedMarginPct ?? 0))}%`,
                            }}
                          />
                        </div>
                        <p className="text-[11px] text-[var(--foreground-muted)] tabular-nums">
                          HPP Aktual {formatRp(primaryImpact.oldHppRp)} → Proyeksi{' '}
                          <strong className="text-[var(--foreground)]">
                            {formatRp(primaryImpact.projectedHppRp)}/porsi
                          </strong>
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3.5">
                      {/* Row 1: Omzet 100% */}
                      <div className="space-y-1.5">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-medium text-[var(--foreground)]">Omzet Penjualan</span>
                          <span className="font-semibold text-[var(--foreground)] tabular-nums">
                            100% • {formatRp(summary.revenueRp)}
                          </span>
                        </div>
                        <div className="mg-hatch-neutral h-5 w-full rounded-[6px]" />
                      </div>

                      {/* Row 2: Estimasi HPP */}
                      <div className="space-y-1.5">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-medium text-[var(--foreground-secondary)]">
                            Estimasi HPP Bahan &amp; Produksi
                          </span>
                          <span className="font-semibold text-[var(--danger-text)] tabular-nums">
                            −{cogsSharePct.toFixed(1).replace('.', ',')}% • −
                            {formatRp(summary.estimatedCogsRp)}
                          </span>
                        </div>
                        <div className="h-5 w-full overflow-hidden rounded-[6px] bg-[var(--surface-muted)]">
                          <div
                            className="mg-hatch-danger h-full rounded-[6px]"
                            style={{ width: `${Math.max(4, Math.min(100, cogsSharePct))}%` }}
                          />
                        </div>
                      </div>

                      {/* Row 3: Biaya Operasional */}
                      <div className="space-y-1.5">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-medium text-[var(--foreground-secondary)]">
                            Biaya Operasional
                          </span>
                          <span className="font-semibold text-[var(--warning-text)] tabular-nums">
                            −{opexSharePct.toFixed(1).replace('.', ',')}% • −
                            {formatRp(summary.operatingExpensesRp)}
                          </span>
                        </div>
                        <div className="h-5 w-full overflow-hidden rounded-[6px] bg-[var(--surface-muted)]">
                          <div
                            className="mg-hatch-warning h-full rounded-[6px]"
                            style={{
                              width: `${opexSharePct > 0 ? Math.max(4, Math.min(100, opexSharePct)) : 0}%`,
                            }}
                          />
                        </div>
                      </div>

                      {/* Row 4: Sisa Laba Operasional (Solid Primary Anchor) */}
                      <div className="space-y-1.5">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-semibold text-[var(--foreground)]">
                            Estimasi Laba Operasional
                          </span>
                          <span
                            className={`font-semibold tabular-nums ${
                              summary.estimatedOperatingProfitRp < 0
                                ? 'text-[var(--danger-text)]'
                                : 'text-[var(--primary-text)]'
                            }`}
                          >
                            {opProfitSharePct.toFixed(1).replace('.', ',')}% •{' '}
                            {formatRp(summary.estimatedOperatingProfitRp)}
                          </span>
                        </div>
                        <div className="h-5 w-full overflow-hidden rounded-[6px] bg-[var(--surface-muted)]">
                          <div
                            className="h-full rounded-[6px]"
                            style={{
                              width: `${Math.max(
                                4,
                                Math.min(100, Math.abs(opProfitSharePct))
                              )}%`,
                              backgroundColor:
                                summary.estimatedOperatingProfitRp < 0
                                  ? 'var(--danger)'
                                  : 'var(--primary)',
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Section 2: Top Recipe Cost Drivers & Product Profit Contribution */}
                  <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold tracking-wide text-[var(--foreground-muted)] uppercase">
                        {highlightedCalc
                          ? `Porsi Biaya HPP — ${highlightedCalc.productName}`
                          : 'Kontribusi Laba Kotor Menu'}
                      </h3>
                      {highlightedCalc?.hppPerPortionRp != null && (
                        <span className="text-xs font-semibold text-[var(--foreground)] tabular-nums">
                          HPP {formatRp(highlightedCalc.hppPerPortionRp)}/porsi
                        </span>
                      )}
                    </div>

                    {highlightedCalc && highlightedCalc.status === 'complete' && highlightedCalc.hppPerBatchRp ? (
                      <ul className="space-y-2.5">
                        {[...highlightedCalc.items]
                          .filter((it) => it.valid && it.itemCostBatchRp !== null)
                          .sort((a, b) => (b.itemCostBatchRp ?? 0) - (a.itemCostBatchRp ?? 0))
                          .slice(0, 4)
                          .map((item) => {
                            const costPerPortion =
                              (item.itemCostBatchRp ?? 0) / Math.max(1, highlightedCalc.batchYield);
                            const sharePct =
                              highlightedCalc.hppPerPortionRp && highlightedCalc.hppPerPortionRp > 0
                                ? (costPerPortion / highlightedCalc.hppPerPortionRp) * 100
                                : 0;
                            const isRiskIngredient =
                              priorityAlert?.ingredientId === item.ingredientId;
                            return (
                              <li key={item.recipeItemId} className="space-y-1 text-xs">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="truncate font-medium text-[var(--foreground)]">
                                    {item.ingredientName}
                                    {isRiskIngredient && (
                                      <span className="ml-1.5 text-[11px] font-semibold text-[var(--danger-text)]">
                                        • Terdampak
                                      </span>
                                    )}
                                  </span>
                                  <span className="shrink-0 text-[var(--foreground-secondary)] tabular-nums">
                                    {formatRp(Math.round(costPerPortion))} ({sharePct.toFixed(0)}%)
                                  </span>
                                </div>
                                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                                  <div
                                    className={`h-full rounded-full ${
                                      isRiskIngredient ? 'mg-hatch-danger' : 'mg-hatch-primary'
                                    }`}
                                    style={{ width: `${Math.max(5, Math.min(100, sharePct))}%` }}
                                  />
                                </div>
                              </li>
                            );
                          })}
                      </ul>
                    ) : null}

                    {/* Compact Top Product Contribution Summary */}
                    {topProducts.length > 0 && (
                      <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-3">
                        <p className="text-[11px] font-semibold tracking-wide text-[var(--foreground-muted)] uppercase">
                          Kontribusi Laba Kotor ({range.label})
                        </p>
                        {topProducts.slice(0, 3).map((p, idx) => (
                          <div
                            key={p.productId}
                            className="flex items-center justify-between gap-2 text-xs tabular-nums"
                          >
                            <span className="truncate text-[var(--foreground-secondary)]">
                              <strong className="text-[var(--foreground)]">#{idx + 1}</strong>{' '}
                              {p.productName} ({p.unitsSold} porsi)
                            </span>
                            <span
                              className={`shrink-0 font-semibold ${
                                p.grossProfitRp < 0
                                  ? 'text-[var(--danger-text)]'
                                  : 'text-[var(--success-text)]'
                              }`}
                            >
                              {formatRp(p.grossProfitRp)} • {formatPct(p.weightedMarginPct)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Inset Editorial Takeaway Box (Master Reference Signature Detail — unique cost/margin takeaway) */}
            <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3.5 text-xs leading-relaxed">
              {priorityAlert && primaryImpact && !primaryImpact.incomplete && !primaryImpact.trendOnly ? (
                <>
                  <p className="font-semibold text-[var(--foreground)]">
                    Ringkasan Dampak ke {primaryImpact.productName}
                  </p>
                  <p className="mt-1 text-[var(--foreground-muted)] tabular-nums">
                    Jika harga beli {priorityAlert.ingredientName} ikut naik{' '}
                    {formatPct(priorityAlert.sourceSnapshot.changePct, { showSign: true })}, margin
                    kotor berpotensi turun{' '}
                    <strong className="text-[var(--foreground)]">
                      {formatPct(Math.abs(primaryImpact.deltaMarginPp ?? 0), { suffix: ' pp' })}
                    </strong>
                    {primaryImpact.dailyProfitDeltaRp !== null
                      ? ` (${formatRp(primaryImpact.dailyProfitDeltaRp, { showSign: true })}/hari).`
                      : '.'}
                  </p>
                </>
              ) : summary.hasData ? (
                <>
                  <p className="font-semibold text-[var(--foreground)]">
                    Komposisi Pembentuk Laba ({range.label})
                  </p>
                  <p className="mt-1 text-[var(--foreground-muted)] tabular-nums">
                    Estimasi HPP menyerap{' '}
                    <strong className="text-[var(--foreground)]">
                      {cogsSharePct.toFixed(1).replace('.', ',')}%
                    </strong>{' '}
                    dan biaya operasional{' '}
                    <strong className="text-[var(--foreground)]">
                      {opexSharePct.toFixed(1).replace('.', ',')}%
                    </strong>{' '}
                    dari omzet, menyisakan laba operasional estimasi{' '}
                    <strong className="text-[var(--foreground)]">
                      {formatRp(summary.estimatedOperatingProfitRp)}
                    </strong>
                    .
                  </p>
                </>
              ) : (
                <>
                  <p className="font-semibold text-[var(--foreground)]">
                    Belum cukup data untuk analisis struktur biaya
                  </p>
                  <p className="mt-1 text-[var(--foreground-muted)]">
                    Tambahkan bahan baku, resep produk, dan penjualan agar MarginGuard dapat
                    memetakan kontribusi HPP terhadap margin usaha Anda.
                  </p>
                </>
              )}
            </div>
          </Card>
        </section>

        {/* ===================================================================
            COLUMN 3 (RIGHT) — HERO PROFIT RISK SPOTLIGHT + "PERLU PERHATIAN ANDA"
           =================================================================== */}
        <section
          aria-label="Profit Risk Radar dan tindakan cepat"
          className="mg-stagger-4 flex min-w-0 flex-col gap-5 xl:col-span-4"
        >
          {/* Top-Right Iconic Editorial Spotlight Card (Profit Risk Radar) */}
          <div className="mg-spotlight-card relative flex min-h-[264px] flex-col justify-between overflow-hidden rounded-[16px] p-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/12 px-2.5 py-1 text-[11px] font-medium text-white">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  {priorityAlert ? 'Risiko Laba Terdeteksi' : 'Profit Risk Radar'}
                </span>
                <span className="text-[11px] font-medium text-white/75 tabular-nums">
                  {activeUnreadAlerts.length > 0
                    ? `${activeUnreadAlerts.length} sinyal aktif`
                    : '0 sinyal aktif'}
                </span>
              </div>

              {priorityAlert ? (
                <div className="mt-5 space-y-2.5">
                  <div className="flex flex-wrap items-baseline gap-2.5">
                    <p className="text-[2.1rem] font-medium tracking-[-0.03em] text-white tabular-nums leading-none">
                      {primaryImpact?.dailyProfitDeltaRp != null
                        ? `${formatRp(primaryImpact.dailyProfitDeltaRp, { showSign: true })}`
                        : formatPct(priorityAlert.sourceSnapshot.changePct, { showSign: true })}
                    </p>
                    <span className="text-xs font-medium text-white/80">
                      {primaryImpact?.dailyProfitDeltaRp != null
                        ? 'estimasi dampak / hari'
                        : 'perubahan harga bahan'}
                    </span>
                  </div>

                  <h2 className="text-[16px] font-semibold leading-snug text-white">
                    {priorityAlert.ingredientName} naik{' '}
                    {formatPct(priorityAlert.sourceSnapshot.changePct, { showSign: true })} menekan{' '}
                    {primaryImpact?.productName ?? 'margin produk'}
                  </h2>

                  <p className="text-xs leading-relaxed text-[var(--spotlight-muted)]">
                    {primaryImpact && !primaryImpact.incomplete && !primaryImpact.trendOnly
                      ? `Proyeksi HPP naik ${formatRp(primaryImpact.oldHppRp)} → ${formatRp(primaryImpact.projectedHppRp)}/porsi (${formatPct(primaryImpact.deltaMarginPp, { suffix: ' pp', showSign: true })}). Harga beli aktual Anda belum berubah.`
                      : 'Tinjau rincian risiko dan konfirmasi harga beli pemasok Anda.'}
                  </p>
                </div>
              ) : (
                <div className="mt-5 space-y-2.5">
                  <div className="flex flex-wrap items-baseline gap-2.5">
                    <p className="text-[2.1rem] font-medium tracking-[-0.03em] text-white tabular-nums leading-none">
                      {activeBusiness.mode === 'demo' && activeBusiness.demoKey === 'putra'
                        ? '+20% Ayam'
                        : 'Aman'}
                    </p>
                    <span className="text-xs font-medium text-white/80">
                      {activeBusiness.mode === 'demo' && activeBusiness.demoKey === 'putra'
                        ? 'skenario uji demo'
                        : 'pemantauan aktif'}
                    </span>
                  </div>

                  <h2 className="text-[16px] font-semibold leading-snug text-white">
                    {activeBusiness.mode === 'demo' && activeBusiness.demoKey === 'putra'
                      ? 'Uji dampak kenaikan harga ayam langsung ke HPP Mi Ayam'
                      : 'Belum ada sinyal lonjakan biaya bahan aktif'}
                  </h2>

                  <p className="text-xs leading-relaxed text-[var(--spotlight-muted)]">
                    {activeBusiness.mode === 'demo' && activeBusiness.demoKey === 'putra'
                      ? 'Klik tombol simulasi di bawah untuk melihat bagaimana Profit Risk Radar menelusuri perubahan harga pasar ke proyeksi laba harian.'
                      : 'Pantau referensi harga pangan atau perbarui harga beli pemasok untuk mendeteksi tekanan margin secara dini.'}
                  </p>
                </div>
              )}
            </div>

            {/* Crisp White Pill CTA Row (Master Reference Bottom Action Anchor) */}
            <div className="mt-5 flex flex-wrap items-center gap-2">
              {priorityAlert ? (
                <>
                  <button
                    type="button"
                    onClick={() => navigate('/app/risiko')}
                    className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-[10px] bg-[var(--spotlight-pill-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--spotlight-pill-fg)] shadow-xs transition-opacity hover:opacity-90"
                  >
                    Lihat Rincian Risiko
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={openPrioritySimulator}
                    className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-[10px] border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
                  >
                    Simulasikan Solusi
                  </button>
                </>
              ) : (
                <>
                  {activeBusiness.mode === 'demo' && activeBusiness.demoKey === 'putra' && (
                    <button
                      type="button"
                      data-testid="dashboard-simulate-shock"
                      onClick={() => {
                        simulateDemoShock('com_7', 20);
                        navigate('/app/risiko');
                      }}
                      className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-[10px] bg-[var(--spotlight-pill-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--spotlight-pill-fg)] shadow-xs transition-opacity hover:opacity-90"
                    >
                      <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                      Simulasikan Ayam +20% (Demo)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => navigate('/app/risiko')}
                    className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-[10px] px-3.5 py-2 text-xs font-semibold transition-colors ${
                      activeBusiness.mode === 'demo' && activeBusiness.demoKey === 'putra'
                        ? 'border border-white/25 bg-white/10 text-white hover:bg-white/20'
                        : 'bg-[var(--spotlight-pill-bg)] text-[var(--spotlight-pill-fg)] hover:opacity-90'
                    }`}
                  >
                    Buka Radar Risiko
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Bottom-Right "Perlu Perhatian Anda" Interactive Action List (Master Reference "Needs you") */}
          <Card className="flex flex-1 flex-col justify-between">
            <div>
              <div className="mb-3 flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--foreground)]">
                    Perlu Perhatian Anda
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">
                    {signals.length > 0
                      ? `${signals.length} sinyal bisnis & langkah cepat`
                      : 'Aksi cepat & analisis sesuai permintaan'}
                  </p>
                </div>
              </div>

              <ul className="divide-y divide-[var(--border-subtle)]">
                {/* Real Health Signals from Business Engine */}
                {signals.slice(0, 3).map((sig) => {
                  const toneColors =
                    sig.severity === 'critical'
                      ? 'bg-[var(--danger-bg)] text-[var(--danger-text)] border-[var(--danger-border)]'
                      : sig.severity === 'warning'
                        ? 'bg-[var(--warning-bg)] text-[var(--warning-text)] border-[var(--warning-border)]'
                        : sig.severity === 'positive'
                          ? 'bg-[var(--success-bg)] text-[var(--success-text)] border-[var(--success-border)]'
                          : 'bg-[var(--info-bg)] text-[var(--info-text)] border-[var(--info-border)]';
                  const Icon = sig.severity === 'positive' ? CheckCircle2 : AlertTriangle;

                  return (
                    <li key={sig.id}>
                      <button
                        type="button"
                        onClick={() => navigate(sig.ctaPath)}
                        className="group flex w-full cursor-pointer items-center gap-3 py-3 text-left transition-colors hover:opacity-85"
                      >
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${toneColors}`}
                        >
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13.5px] font-semibold text-[var(--foreground)]">
                            {sig.title}
                          </span>
                          <span className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-[var(--foreground-muted)]">
                            {sig.explanation}
                          </span>
                        </span>
                        <ChevronRight
                          className="h-4 w-4 shrink-0 text-[var(--foreground-subtle)] transition-transform group-hover:translate-x-0.5"
                          aria-hidden="true"
                        />
                      </button>
                    </li>
                  );
                })}

                {/* On-Demand MarginGuard AI Trigger Row (NEVER auto-called) */}
                <li>
                  <button
                    type="button"
                    onClick={handleAiHealth}
                    disabled={aiSession.loading}
                    data-testid="dashboard-ai-health-btn"
                    className="group flex w-full cursor-pointer items-center gap-3 py-3 text-left transition-colors hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--primary-soft-border)] bg-[var(--primary-soft)] text-[var(--primary-text)]">
                      {aiSession.loading ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Bot className="h-4 w-4" aria-hidden="true" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13.5px] font-semibold text-[var(--foreground)]">
                        {aiSession.loading
                          ? 'Menganalisis Kesehatan Usaha...'
                          : 'Analisis Kesehatan Usaha dengan AI'}
                      </span>
                      <span className="mt-0.5 block text-xs text-[var(--foreground-muted)]">
                        Opsional • Menjelaskan angka mesin periode ini tanpa ubah data
                      </span>
                    </span>
                    <ChevronRight
                      className="h-4 w-4 shrink-0 text-[var(--foreground-subtle)] transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </button>
                </li>

                {/* Decision Simulator Quick Entry Row */}
                <li>
                  <button
                    type="button"
                    onClick={openPrioritySimulator}
                    className="group flex w-full cursor-pointer items-center gap-3 py-3 text-left transition-colors hover:opacity-85"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--foreground-secondary)]">
                      <Calculator className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13.5px] font-semibold text-[var(--foreground)]">
                        Uji Skenario di Decision Simulator
                      </span>
                      <span className="mt-0.5 block text-xs text-[var(--foreground-muted)]">
                        Bandingkan naik harga vs tahan harga tanpa ubah transaksi
                      </span>
                    </span>
                    <ChevronRight
                      className="h-4 w-4 shrink-0 text-[var(--foreground-subtle)] transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </button>
                </li>

                {/* Market Reference Check Row */}
                <li>
                  <button
                    type="button"
                    onClick={() => navigate('/app/pasar')}
                    className="group flex w-full cursor-pointer items-center gap-3 pt-3 text-left transition-colors hover:opacity-85"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--foreground-secondary)]">
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13.5px] font-semibold text-[var(--foreground)]">
                        Pantau Referensi Harga Pangan
                      </span>
                      <span className="mt-0.5 block text-xs text-[var(--foreground-muted)]">
                        Acuan PIHPS {activeBusiness.referenceRegion?.name ?? 'Manual penuh'}
                      </span>
                    </span>
                    <ChevronRight
                      className="h-4 w-4 shrink-0 text-[var(--foreground-subtle)] transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </button>
                </li>
              </ul>
            </div>
          </Card>
        </section>
      </div>

      {/* On-Demand MarginGuard AI Result Drawer (only appears when user triggers analysis) */}
      {(aiSession.loading || aiSession.error || aiSession.result) && (
        <section aria-label="Hasil analisis MarginGuard AI">
          <AiAnalysisResultView
            result={aiSession.result}
            requestPayload={aiSession.lastRequestPayload}
            loading={aiSession.loading}
            error={aiSession.error}
            onCancel={cancelAiAnalysis}
            onRetry={handleAiHealth}
          />
        </section>
      )}
    </div>
  );
}
