import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Bot,
  Calculator,
  CheckCircle2,
  ChevronRight,
  Clock,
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
import { formatDateId, formatPct, formatRp } from '../lib/format';
import {
  Button,
  Card,
  CardCornerLink,
  EmptyState,
  MiniEqualizer,
  Skeleton,
  SplitTickBar,
  TickMeter,
} from '../components/ui';
import { QuickGuideModal } from '../components/QuickGuideModal';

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
    simulateDemoShock,
  } = useApp();
  const navigate = useNavigate();

  const today = getJakartaToday();
  const [preset, setPreset] = useState<PeriodPreset>('7d');
  const [customStart, setCustomStart] = useState(today);
  const [customEnd, setCustomEnd] = useState(today);
  const [showChartTable, setShowChartTable] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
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
      { rootMargin: '240px 0px' }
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

  const targetMargin = activeBusiness.targetMarginPct ?? null;
  const actualMargin = summary.weightedGrossMarginPct;
  const marginGapPp =
    actualMargin !== null && targetMargin !== null ? actualMargin - targetMargin : null;
  const clampedMarginBar = actualMargin !== null ? Math.max(0, Math.min(100, actualMargin)) : null;
  const clampedTargetTick = targetMargin !== null ? Math.max(0, Math.min(100, targetMargin)) : null;

  const revenueBase = summary.revenueRp > 0 ? summary.revenueRp : 0;
  const cogsSharePct = revenueBase > 0 ? (summary.estimatedCogsRp / revenueBase) * 100 : 0;
  const opexSharePct = revenueBase > 0 ? (summary.operatingExpensesRp / revenueBase) * 100 : 0;
  const opProfitSharePct =
    revenueBase > 0 ? (summary.estimatedOperatingProfitRp / revenueBase) * 100 : 0;

  // Strictly proportional real ratios (never decorative constants or 100% for negatives!)
  const cashRetentionPct =
    !summary.hasData
      ? null
      : summary.totalCashInRp > 0
        ? Math.max(0, Math.min(100, (summary.netCashflowRp / summary.totalCashInRp) * 100))
        : 0;
  const opProfitPct =
    !summary.hasData || revenueBase <= 0
      ? null
      : Math.max(0, Math.min(100, (summary.estimatedOperatingProfitRp / revenueBase) * 100));
  const grossProfitRatioPct =
    !summary.hasData || revenueBase <= 0
      ? null
      : Math.max(0, Math.min(100, (summary.grossProfitRp / revenueBase) * 100));

  const highlightedProductId =
    primaryImpact?.productId ?? topProducts[0]?.productId ?? productCalcs[0]?.productId;
  const highlightedCalc = productCalcs.find((c) => c.productId === highlightedProductId) ?? null;

  const monitoredIngredientsCount = activeIngredients.filter(
    (i) => !i.archivedAt && i.mappingType !== 'manual' && i.confirmedAt
  ).length;

  const handleAiHealth = () => {
    navigate('/app/asisten', {
      state: {
        autoAsk: {
          kind: 'health_analysis' as const,
          question:
            'Jelaskan kondisi omzet, laba operasional, margin kotor, dan arus kas bersih periode ini.',
        },
      },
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
          HYBRID HEADER BAR (Oritics Context Chips + MarginGuard Pill Toolbar)
         ===================================================================== */}
      <header className="mg-stagger-1 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="truncate text-[1.35rem] font-semibold tracking-[-0.03em] text-[var(--foreground)] sm:text-[1.6rem] sm:leading-tight">
              Ringkasan — {activeBusiness.name}
            </h1>
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              aria-label="Panduan Penggunaan"
              title="Panduan Penggunaan"
              data-testid="btn-open-quick-guide"
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] shadow-[var(--shadow-xs)] transition-colors hover:border-[var(--primary-soft-border)] hover:bg-[var(--primary-soft)] hover:text-[var(--primary-text)]"
            >
              <BookOpen className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="mg-context-chip hidden sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--primary)]" aria-hidden="true" />
              {activeBusiness.type}
              {activeBusiness.referenceRegion ? ` • ${activeBusiness.referenceRegion.name}` : ''}
            </span>
            <span className="mg-context-chip hidden md:inline-flex">
              <Clock className="h-3 w-3 text-[var(--foreground-subtle)]" aria-hidden="true" />
              Data terakhir: {formatDateId(summary.lastActivityDate)}
            </span>
          </div>
          <p className="hidden text-xs text-[var(--foreground-muted)] sm:block">
            Pantau penjualan, estimasi laba usaha, arus kas, dan risiko kenaikan harga bahan dalam satu layar.
          </p>
          <p className="truncate text-xs text-[var(--foreground-muted)] sm:hidden">
            {activeBusiness.type} • {range.label} (WIB) • {formatDateId(summary.lastActivityDate)}
          </p>
        </div>

        {/* Pill Period Filter + Quick Actions */}
        <div className="flex w-full shrink-0 flex-col gap-2.5 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-2">
          <div
            role="group"
            aria-label="Filter periode analisis"
            className="mg-scrollbar-none flex w-full flex-nowrap items-center gap-0.5 overflow-x-auto rounded-full border border-[var(--border)] bg-[var(--surface)] p-1 shadow-[var(--shadow-xs)] sm:inline-flex sm:w-auto"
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
                className={`min-h-[34px] shrink-0 cursor-pointer whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium transition-colors duration-150 sm:min-h-[30px] sm:px-2.5 ${
                  preset === val
                    ? 'bg-[var(--nav-active-bg)] text-[var(--nav-active-fg)]'
                    : 'text-[var(--foreground-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
            <Button
              size="sm"
              onClick={() => navigate('/app/keuangan')}
              className="col-span-2 w-full sm:col-span-1 sm:w-auto"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Catat Penjualan
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => navigate('/app/bahan')}
              className="w-full sm:w-auto"
            >
              <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
              Pembelian
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => navigate('/app/simulasi')}
              className="w-full sm:w-auto"
            >
              <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
              Simulasi
            </Button>
          </div>
        </div>
      </header>

      {preset === 'custom' && (
        <div className="grid grid-cols-1 gap-2 rounded-[14px] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-xs text-[var(--foreground-muted)] shadow-[var(--shadow-xs)] sm:flex sm:flex-wrap sm:items-center sm:px-4">
          <span className="font-medium text-[var(--foreground-secondary)]">Rentang kustom:</span>
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:flex sm:items-center">
            <input
              aria-label="Tanggal mulai"
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="mg-input px-2.5 py-1.5 text-xs sm:w-auto"
            />
            <span className="text-center">s.d.</span>
            <input
              aria-label="Tanggal selesai"
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="mg-input px-2.5 py-1.5 text-xs sm:w-auto"
            />
          </div>
        </div>
      )}

      {/* =====================================================================
          ROW 1: ORITICS-INSPIRED UNIFIED 4-KPI TELEMETRY STRIP WITH TICK METERS
         ===================================================================== */}
      <section
        aria-label="Ringkasan kesehatan keuangan"
        className="mg-stagger-2 lg:rounded-[20px] lg:border lg:border-[var(--border)] lg:bg-[var(--surface)] lg:shadow-[var(--shadow-sm)]"
      >
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4 lg:gap-0 lg:divide-x lg:divide-[var(--border-subtle)]">
          {/* KPI 1: Total Penjualan */}
          <div
            className="flex min-w-0 flex-col justify-between rounded-[15px] border border-[var(--border)] bg-[var(--surface)] p-2.5 shadow-[var(--shadow-xs)] sm:rounded-[18px] sm:p-4 lg:rounded-none lg:border-0 lg:bg-transparent lg:p-5 lg:shadow-none"
            data-testid="kpi-revenue"
          >
            <div>
              <p className="text-[11px] leading-tight font-medium text-[var(--foreground-muted)] sm:text-[12.5px]">
                Total Penjualan
              </p>
              <p
                className={`mg-kpi-num mt-1 break-words text-[var(--foreground)] sm:mt-2 ${
                  summary.hasData
                    ? 'text-[1.05rem] font-normal sm:text-[1.85rem] xl:text-[2.1rem]'
                    : 'text-[0.9rem] leading-snug font-medium sm:text-[1.45rem] sm:font-normal xl:text-[1.65rem]'
                }`}
              >
                {summary.hasData ? formatRp(summary.revenueRp) : 'Belum ada data'}
              </p>
            </div>
            <div className="mt-2 space-y-1 sm:mt-4 sm:space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-x-1.5 gap-y-0.5 text-[10px] leading-tight tabular-nums sm:text-[11px]">
                <span className="truncate text-[var(--foreground-muted)]">
                  {summary.hasData ? `Terjual ${summary.totalUnitsSold} porsi` : 'Belum ada penjualan'}
                </span>
                <span className="shrink-0 whitespace-nowrap font-semibold text-[var(--foreground-secondary)]">
                  {grossProfitRatioPct !== null
                    ? `Laba kotor ${grossProfitRatioPct.toFixed(1).replace('.', ',')}%`
                    : '—'}
                </span>
              </div>
              {grossProfitRatioPct !== null ? (
                <TickMeter
                  percent={grossProfitRatioPct}
                  ticks={26}
                  tone="primary"
                  heightClass="h-2.5 sm:h-4"
                  ariaLabel="Porsi laba kotor dari total penjualan"
                />
              ) : (
                <p className="text-[10px] leading-snug text-[var(--foreground-subtle)] sm:text-[11px]">
                  Catat penjualan pertama untuk melihat grafik perbandingan.
                </p>
              )}
            </div>
          </div>

          {/* KPI 2: Persentase Keuntungan */}
          <div
            className="flex min-w-0 flex-col justify-between rounded-[15px] border border-[var(--border)] bg-[var(--surface)] p-2.5 shadow-[var(--shadow-xs)] sm:rounded-[18px] sm:p-4 lg:rounded-none lg:border-0 lg:bg-transparent lg:p-5 lg:shadow-none"
            data-testid="kpi-margin"
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-1">
                <p className="text-[11px] leading-tight font-medium text-[var(--foreground-muted)] sm:text-[12.5px]">
                  Persentase Keuntungan
                </p>
                {marginGapPp !== null && (
                  <span
                    className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[9.5px] font-semibold tabular-nums sm:px-2 sm:text-[10.5px] ${
                      marginGapPp >= 0
                        ? 'border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-text)]'
                        : 'border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-text)]'
                    }`}
                  >
                    {marginGapPp >= 0 ? (
                      <ArrowUpRight className="h-2.5 w-2.5 sm:h-3 sm:w-3" aria-hidden="true" />
                    ) : (
                      <ArrowDownRight className="h-2.5 w-2.5 sm:h-3 sm:w-3" aria-hidden="true" />
                    )}
                    {marginGapPp >= 0 ? 'Target tercapai' : 'Di bawah target'}
                  </span>
                )}
              </div>
              <p
                className={`mg-kpi-num mt-1 break-words sm:mt-2 ${
                  actualMargin !== null
                    ? 'text-[1.05rem] font-normal sm:text-[1.85rem] xl:text-[2.1rem]'
                    : 'text-[0.9rem] leading-snug font-medium sm:text-[1.45rem] sm:font-normal xl:text-[1.65rem]'
                } ${
                  actualMargin !== null && actualMargin < 0
                    ? 'text-[var(--danger-text)]'
                    : 'text-[var(--foreground)]'
                }`}
              >
                {actualMargin !== null ? formatPct(actualMargin) : 'Belum dapat dihitung'}
              </p>
            </div>
            <div className="mt-2 space-y-1 sm:mt-4 sm:space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-x-1.5 gap-y-0.5 text-[10px] leading-tight tabular-nums sm:text-[11px]">
                <span className="truncate text-[var(--foreground-muted)]">
                  {targetMargin !== null
                    ? `Target${activeBusiness.targetMarginIsExample ? ' (contoh)' : ''}`
                    : 'Target keuntungan'}
                </span>
                <span className="shrink-0 whitespace-nowrap font-semibold text-[var(--foreground-secondary)]">
                  {targetMargin !== null ? `${targetMargin}%` : 'Belum diatur'}
                </span>
              </div>
              {clampedMarginBar !== null ? (
                <TickMeter
                  percent={clampedMarginBar}
                  ticks={26}
                  tone={
                    actualMargin !== null && actualMargin <= 0
                      ? 'danger'
                      : marginGapPp !== null && marginGapPp < 0
                        ? 'warning'
                        : 'positive'
                  }
                  targetPct={clampedTargetTick}
                  heightClass="h-2.5 sm:h-4"
                  ariaLabel="Persentase keuntungan terhadap target"
                />
              ) : (
                <p className="text-[10px] leading-snug text-[var(--foreground-subtle)] sm:text-[11px]">
                  Belum cukup data penjualan untuk menghitung persentase keuntungan.
                </p>
              )}
            </div>
          </div>

          {/* KPI 3: Estimasi Laba Usaha */}
          <div
            className="flex min-w-0 flex-col justify-between rounded-[15px] border border-[var(--border)] bg-[var(--surface)] p-2.5 shadow-[var(--shadow-xs)] sm:rounded-[18px] sm:p-4 lg:rounded-none lg:border-0 lg:bg-transparent lg:p-5 lg:shadow-none"
            data-testid="kpi-operating-profit"
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-1">
                <p className="text-[11px] leading-tight font-medium text-[var(--foreground-muted)] sm:text-[12.5px]">
                  Estimasi Laba Usaha
                </p>
                {summary.hasData && (
                  <span
                    className={`rounded-full border px-1.5 py-0.5 text-[9.5px] font-semibold sm:px-2 sm:text-[10.5px] ${
                      summary.estimatedOperatingProfitRp < 0
                        ? 'border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-text)]'
                        : summary.estimatedOperatingProfitRp > 0
                          ? 'border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-text)]'
                          : 'border-[var(--border)] bg-[var(--surface-muted)] text-[var(--foreground-muted)]'
                    }`}
                  >
                    {summary.estimatedOperatingProfitRp < 0
                      ? 'Rugi'
                      : summary.estimatedOperatingProfitRp > 0
                        ? 'Untung'
                        : 'Impas'}
                  </span>
                )}
              </div>
              <p
                className={`mg-kpi-num mt-1 break-words sm:mt-2 ${
                  summary.hasData
                    ? 'text-[1.05rem] font-normal sm:text-[1.85rem] xl:text-[2.1rem]'
                    : 'text-[0.9rem] leading-snug font-medium sm:text-[1.45rem] sm:font-normal xl:text-[1.65rem]'
                } ${
                  summary.estimatedOperatingProfitRp < 0
                    ? 'text-[var(--danger-text)]'
                    : 'text-[var(--foreground)]'
                }`}
              >
                {summary.hasData ? formatRp(summary.estimatedOperatingProfitRp) : 'Belum ada data'}
              </p>
            </div>
            <div className="mt-2 space-y-1 sm:mt-4 sm:space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-x-1.5 gap-y-0.5 text-[10px] leading-tight tabular-nums sm:text-[11px]">
                <span className="truncate text-[var(--foreground-muted)]">Biaya operasional</span>
                <span className="shrink-0 font-semibold text-[var(--foreground-secondary)]">
                  {formatRp(summary.operatingExpensesRp)}
                </span>
              </div>
              {opProfitPct !== null ? (
                <TickMeter
                  percent={opProfitPct}
                  ticks={26}
                  tone={
                    summary.estimatedOperatingProfitRp < 0
                      ? 'danger'
                      : summary.estimatedOperatingProfitRp > 0
                        ? 'positive'
                        : 'neutral'
                  }
                  heightClass="h-2.5 sm:h-4"
                  ariaLabel="Rasio estimasi laba usaha terhadap penjualan"
                />
              ) : (
                <p className="text-[10px] leading-snug text-[var(--foreground-subtle)] sm:text-[11px]">
                  Estimasi sebelum pajak &amp; biaya lain.
                </p>
              )}
            </div>
          </div>

          {/* KPI 4: Arus Kas Bersih */}
          <div
            className="flex min-w-0 flex-col justify-between rounded-[15px] border border-[var(--border)] bg-[var(--surface)] p-2.5 shadow-[var(--shadow-xs)] sm:rounded-[18px] sm:p-4 lg:rounded-none lg:border-0 lg:bg-transparent lg:p-5 lg:shadow-none"
            data-testid="kpi-net-cashflow"
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-1">
                <p className="text-[11px] leading-tight font-medium text-[var(--foreground-muted)] sm:text-[12.5px]">
                  Arus Kas Bersih
                </p>
                {summary.hasData && (
                  <span
                    className={`rounded-full border px-1.5 py-0.5 text-[9.5px] font-semibold sm:px-2 sm:text-[10.5px] ${
                      summary.netCashflowRp < 0
                        ? 'border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-text)]'
                        : summary.netCashflowRp > 0
                          ? 'border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-text)]'
                          : 'border-[var(--border)] bg-[var(--surface-muted)] text-[var(--foreground-muted)]'
                    }`}
                  >
                    {summary.netCashflowRp < 0
                      ? 'Kas keluar > masuk'
                      : summary.netCashflowRp > 0
                        ? 'Surplus'
                        : 'Seimbang'}
                  </span>
                )}
              </div>
              <p
                className={`mg-kpi-num mt-1 break-words sm:mt-2 ${
                  summary.hasData
                    ? 'text-[1.05rem] font-normal sm:text-[1.85rem] xl:text-[2.1rem]'
                    : 'text-[0.9rem] leading-snug font-medium sm:text-[1.45rem] sm:font-normal xl:text-[1.65rem]'
                } ${
                  summary.netCashflowRp < 0
                    ? 'text-[var(--danger-text)]'
                    : summary.netCashflowRp > 0
                      ? 'text-[var(--success-text)]'
                      : 'text-[var(--foreground)]'
                }`}
              >
                {summary.hasData ? formatRp(summary.netCashflowRp) : 'Belum ada data'}
              </p>
            </div>
            <div className="mt-2 space-y-1 sm:mt-4 sm:space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-x-1.5 gap-y-0.5 text-[10px] leading-tight tabular-nums sm:text-[11px]">
                <span className="truncate text-[var(--foreground-muted)]">Uang masuk − keluar</span>
                <span className="shrink-0 font-semibold text-[var(--foreground-secondary)]">
                  {formatRp(summary.totalCashInRp)} − {formatRp(summary.totalCashOutRp)}
                </span>
              </div>
              {cashRetentionPct !== null ? (
                <TickMeter
                  percent={cashRetentionPct}
                  ticks={26}
                  tone={
                    summary.netCashflowRp < 0
                      ? 'danger'
                      : summary.netCashflowRp > 0
                        ? 'positive'
                        : 'neutral'
                  }
                  heightClass="h-2.5 sm:h-4"
                  ariaLabel="Rasio sisa arus kas bersih terhadap uang masuk"
                />
              ) : (
                <p className="text-[10px] leading-snug text-[var(--foreground-subtle)] sm:text-[11px]">
                  Selisih uang masuk &amp; keluar periode ini.
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          ROW 2: 3-COLUMN HYBRID BENTO GRID
          Col 1 (4/12): Deep Midnight Cobalt Spotlight (Oritics × MarginGuard) + Daily Trend
          Col 2 (4/12): Struktur Biaya & Margin (SplitTickBar + Hatched Waterfall + HPP Drivers)
          Col 3 (4/12): Perlu Perhatian Anda (Oritics Pill-Rows + MiniEqualizer)
         ===================================================================== */}
      <div className="grid grid-cols-1 items-stretch gap-5 xl:grid-cols-12">
        {/* ===================================================================
            COLUMN 1 (LEFT) — DEEP MIDNIGHT SPOTLIGHT + DAILY TREND CHART
           =================================================================== */}
        <section
          aria-label="Profit Risk Radar dan tren harian"
          className="mg-stagger-3 flex min-w-0 flex-col gap-5 xl:col-span-4"
        >
          {/* Hybrid Hero Spotlight Card (Oritics Deep Cobalt Bloom + White Pill-Tick Gauge + MarginGuard Risk Action) */}
          <div className="mg-spotlight-card relative flex min-h-[280px] flex-col justify-between overflow-hidden rounded-[20px] p-5">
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
                <div className="mt-4 space-y-2">
                  <div className="flex flex-wrap items-baseline gap-2.5">
                    <p className="mg-kpi-num text-[2.15rem] font-normal text-white">
                      {primaryImpact?.dailyProfitDeltaRp != null
                        ? `${formatRp(primaryImpact.dailyProfitDeltaRp, { showSign: true })}`
                        : formatPct(priorityAlert.sourceSnapshot.changePct, { showSign: true })}
                    </p>
                    <span className="rounded-full bg-white/16 px-2 py-0.5 text-[11px] font-semibold text-white tabular-nums">
                      {formatPct(priorityAlert.sourceSnapshot.changePct, { showSign: true })}
                    </span>
                  </div>

                  <h2 className="text-[15.5px] font-semibold leading-snug text-white">
                    {priorityAlert.ingredientName} menekan {primaryImpact?.productName ?? 'margin produk'}
                  </h2>

                  <p className="text-xs leading-relaxed text-[var(--spotlight-muted)]">
                    {primaryImpact && !primaryImpact.incomplete && !primaryImpact.trendOnly
                      ? `Proyeksi HPP ${formatRp(primaryImpact.oldHppRp)} → ${formatRp(primaryImpact.projectedHppRp)}/porsi (${formatPct(primaryImpact.deltaMarginPp, { suffix: ' pp', showSign: true })}). Harga beli aktual Anda belum berubah.`
                      : 'Tinjau rincian risiko dan konfirmasi harga beli pemasok Anda.'}
                  </p>
                </div>
              ) : (
                <div className="mt-4 space-y-2">
                  <div className="flex flex-wrap items-baseline gap-2.5">
                    <p className="mg-kpi-num text-[2.15rem] font-normal text-white">
                      {activeBusiness.mode === 'demo' && activeBusiness.demoKey === 'putra'
                        ? '+20% Ayam'
                        : 'Aman'}
                    </p>
                    <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-medium text-white/90">
                      {activeBusiness.mode === 'demo' && activeBusiness.demoKey === 'putra'
                        ? 'skenario uji demo'
                        : 'pemantauan aktif'}
                    </span>
                  </div>

                  <h2 className="text-[15.5px] font-semibold leading-snug text-white">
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

              {/* Oritics-Style Inverted White TickMeter inside Dark Spotlight Card */}
              <div className="mt-4 space-y-1.5">
                <div className="flex items-center justify-between text-[10.5px] text-white/75 tabular-nums">
                  <span>
                    {primaryImpact?.projectedMarginPct != null
                      ? 'Proyeksi keuntungan setelah lonjakan'
                      : 'Persentase keuntungan usaha'}
                  </span>
                  <span className="font-semibold text-white">
                    {primaryImpact?.projectedMarginPct != null
                      ? formatPct(primaryImpact.projectedMarginPct)
                      : actualMargin !== null
                        ? formatPct(actualMargin)
                        : 'Belum ada data'}
                  </span>
                </div>
                {primaryImpact?.projectedMarginPct != null || clampedMarginBar !== null ? (
                  <TickMeter
                    percent={
                      primaryImpact?.projectedMarginPct != null
                        ? Math.max(0, Math.min(100, primaryImpact.projectedMarginPct))
                        : clampedMarginBar
                    }
                    ticks={30}
                    inverted
                    targetPct={clampedTargetTick}
                    heightClass="h-4"
                    ariaLabel="Skala persentase keuntungan"
                  />
                ) : (
                  <p className="text-[11px] text-white/75">
                    Catat resep dan penjualan untuk melihat ketahanan keuntungan.
                  </p>
                )}
              </div>
            </div>

            {/* Crisp White Pill CTA Row */}
            <div className="mt-5 flex flex-wrap items-center gap-2">
              {priorityAlert ? (
                <>
                  <button
                    type="button"
                    onClick={() => navigate('/app/risiko')}
                    className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full bg-[var(--spotlight-pill-bg)] px-4 py-2 text-xs font-semibold text-[var(--spotlight-pill-fg)] shadow-xs transition-opacity hover:opacity-90"
                  >
                    Lihat Rincian Risiko
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={openPrioritySimulator}
                    className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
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
                      className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full bg-[var(--spotlight-pill-bg)] px-4 py-2 text-xs font-semibold text-[var(--spotlight-pill-fg)] shadow-xs transition-opacity hover:opacity-90"
                    >
                      <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                      Simulasikan Ayam +20% (Demo)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => navigate('/app/risiko')}
                    className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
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

          {/* Bottom-Left Compact Trend Chart Card */}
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
                variant="secondary"
                className="shrink-0"
                onClick={() => setShowChartTable((v) => !v)}
              >
                <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
                {showChartTable ? 'Tutup' : 'Tabel'}
              </Button>
            </div>

            {!summary.hasData ? (
              <div className="rounded-[14px] border border-dashed border-[var(--border)] p-5 text-center text-xs text-[var(--foreground-muted)]">
                Belum ada transaksi di rentang tanggal ini.
              </div>
            ) : (
              <>
                <div ref={chartSlotRef} className="min-h-[224px] w-full min-w-0">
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
            COLUMN 2 (CENTER) — STRUKTUR BIAYA & PEMBENTUK MARGIN
            (Hybrid: Oritics SplitTickBar + MarginGuard Hatched Waterfall)
           =================================================================== */}
        <section
          aria-label="Analisis struktur margin dan biaya"
          className="mg-stagger-3 flex min-w-0 flex-col xl:col-span-4"
        >
          <Card className="flex flex-1 flex-col justify-between space-y-5">
            <div className="space-y-4">
              {/* Header with Oritics circular corner arrow */}
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-[15.5px] font-semibold tracking-[-0.015em] text-[var(--foreground)]">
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
                <CardCornerLink
                  to={priorityAlert ? '/app/risiko' : '/app/produk'}
                  label={priorityAlert ? 'Buka Profit Risk Radar' : 'Buka Produk & Resep'}
                />
              </div>

              {/* Compact HPP & Gross Profit Stat Row (Preserves kpi-cogs & kpi-gross-profit testids!) */}
              <div className="grid grid-cols-2 gap-2.5">
                <div
                  data-testid="kpi-cogs"
                  className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3.5 py-2.5"
                >
                  <p className="text-[11px] font-medium text-[var(--foreground-muted)]">
                    Estimasi HPP Penjualan
                  </p>
                  <p className="mg-kpi-num mt-1 text-lg font-semibold text-[var(--foreground)]">
                    {summary.hasData ? formatRp(summary.estimatedCogsRp) : 'Belum ada data'}
                  </p>
                </div>
                <div
                  data-testid="kpi-gross-profit"
                  className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3.5 py-2.5"
                >
                  <p className="text-[11px] font-medium text-[var(--foreground-muted)]">
                    Laba Kotor
                  </p>
                  <p
                    className={`mg-kpi-num mt-1 text-lg font-semibold ${
                      summary.grossProfitRp < 0
                        ? 'text-[var(--danger-text)]'
                        : summary.grossProfitRp > 0
                          ? 'text-[var(--success-text)]'
                          : 'text-[var(--foreground)]'
                    }`}
                  >
                    {summary.hasData ? formatRp(summary.grossProfitRp) : 'Belum ada data'}
                  </p>
                </div>
              </div>

              {/* Oritics Payment-Channels-Style Proportional Split Tick Bar */}
              {summary.hasData && revenueBase > 0 && (
                <div className="space-y-2 rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums">
                    <span className="inline-flex items-center gap-1.5 font-medium text-[var(--foreground-secondary)]">
                      <span className="h-2 w-2 rounded-full bg-[var(--danger-bar)]" aria-hidden="true" />
                      HPP {cogsSharePct.toFixed(0)}%
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-medium text-[var(--foreground-secondary)]">
                      <span className="h-2 w-2 rounded-full bg-[var(--warning)]" aria-hidden="true" />
                      Biaya Ops {opexSharePct.toFixed(0)}%
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-medium text-[var(--foreground-secondary)]">
                      <span className="h-2 w-2 rounded-full bg-[var(--primary)]" aria-hidden="true" />
                      Laba Ops {Math.max(0, opProfitSharePct).toFixed(0)}%
                    </span>
                  </div>
                  <SplitTickBar
                    ticks={44}
                    segments={[
                      { key: 'cogs', label: 'HPP', sharePct: cogsSharePct, color: 'var(--danger-bar)' },
                      { key: 'opex', label: 'Biaya Ops', sharePct: opexSharePct, color: 'var(--warning)' },
                      {
                        key: 'profit',
                        label: 'Laba Ops',
                        sharePct: Math.max(0, opProfitSharePct),
                        color: 'var(--primary)',
                      },
                    ]}
                  />
                </div>
              )}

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
                  {priorityAlert && primaryImpact && !primaryImpact.incomplete && !primaryImpact.trendOnly ? (
                    <div className="space-y-3">
                      <div className="space-y-1.5">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-medium text-[var(--foreground)]">
                            Keuntungan Saat Ini — {primaryImpact.productName}
                          </span>
                          <span className="font-semibold text-[var(--foreground)] tabular-nums">
                            {formatPct(primaryImpact.oldMarginPct)}
                          </span>
                        </div>
                        <div className="h-4.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                          <div
                            className="mg-hatch-neutral h-full rounded-full"
                            style={{
                              width: `${Math.max(0, Math.min(100, primaryImpact.oldMarginPct ?? 0))}%`,
                            }}
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-medium text-[var(--foreground-secondary)]">
                            Dampak Kenaikan {priorityAlert.ingredientName}
                          </span>
                          <span className="font-semibold text-[var(--danger-text)] tabular-nums">
                            {formatPct(primaryImpact.deltaMarginPp, { suffix: ' pp', showSign: true })} •{' '}
                            {formatRp(primaryImpact.deltaHppRp, { showSign: true })}/porsi
                          </span>
                        </div>
                        <div className="relative h-4.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                          {(() => {
                            const oldM = Math.max(0, Math.min(100, primaryImpact.oldMarginPct ?? 0));
                            const projM = Math.max(0, Math.min(100, primaryImpact.projectedMarginPct ?? 0));
                            const startPct = Math.min(oldM, projM);
                            const spanPct = Math.max(0, Math.abs(oldM - projM));
                            return (
                              <div
                                className="mg-hatch-danger h-full rounded-full"
                                style={{
                                  marginLeft: `${startPct}%`,
                                  width: `${Math.min(100 - startPct, spanPct)}%`,
                                }}
                              />
                            );
                          })()}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-semibold text-[var(--foreground)]">
                            Proyeksi Keuntungan (jika harga beli ikut naik)
                          </span>
                          <span
                            className={`font-semibold tabular-nums ${
                              (primaryImpact.projectedMarginPct ?? 0) < 0
                                ? 'text-[var(--danger-text)]'
                                : 'text-[var(--primary-text)]'
                            }`}
                          >
                            {formatPct(primaryImpact.projectedMarginPct)}
                          </span>
                        </div>
                        <div className="h-4.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                          <div
                            className="h-full rounded-full bg-[var(--primary)]"
                            style={{
                              width: `${Math.max(0, Math.min(100, primaryImpact.projectedMarginPct ?? 0))}%`,
                            }}
                          />
                        </div>
                        <p className="text-[11px] text-[var(--foreground-muted)] tabular-nums">
                          HPP Saat Ini {formatRp(primaryImpact.oldHppRp)} → Proyeksi{' '}
                          <strong className="text-[var(--foreground)]">
                            {formatRp(primaryImpact.projectedHppRp)}/porsi
                          </strong>
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="space-y-1">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-medium text-[var(--foreground-secondary)]">
                            Biaya Produksi (HPP)
                          </span>
                          <span className="font-semibold text-[var(--danger-text)] tabular-nums">
                            {cogsSharePct.toFixed(1).replace('.', ',')}% •{' '}
                            {formatRp(summary.estimatedCogsRp)}
                          </span>
                        </div>
                        <div className="h-4 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                          <div
                            className="mg-hatch-danger h-full rounded-full"
                            style={{ width: `${Math.max(0, Math.min(100, cogsSharePct))}%` }}
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-medium text-[var(--foreground-secondary)]">
                            Biaya Operasional
                          </span>
                          <span className="font-semibold text-[var(--warning-text)] tabular-nums">
                            {opexSharePct.toFixed(1).replace('.', ',')}% •{' '}
                            {formatRp(summary.operatingExpensesRp)}
                          </span>
                        </div>
                        <div className="h-4 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                          <div
                            className="mg-hatch-warning h-full rounded-full"
                            style={{
                              width: `${Math.max(0, Math.min(100, opexSharePct))}%`,
                            }}
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-semibold text-[var(--foreground)]">
                            Estimasi Laba Usaha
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
                        <div className="h-4 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${
                                summary.estimatedOperatingProfitRp <= 0
                                  ? 0
                                  : Math.min(100, opProfitSharePct)
                              }%`,
                              backgroundColor: 'var(--primary)',
                            }}
                          />
                        </div>
                        {summary.estimatedOperatingProfitRp < 0 && (
                          <p className="text-[11px] font-medium text-[var(--danger-text)]">
                            Biaya melebihi penjualan (estimasi rugi pada periode ini).
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Top Recipe Cost Drivers */}
                  <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-[11px] font-semibold tracking-wider text-[var(--foreground-muted)] uppercase">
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
                      <ul className="space-y-2">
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
                                    style={{ width: `${Math.max(0, Math.min(100, sharePct))}%` }}
                                  />
                                </div>
                              </li>
                            );
                          })}
                      </ul>
                    ) : null}

                    {topProducts.length > 0 && (
                      <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-3">
                        <p className="text-[11px] font-semibold tracking-wider text-[var(--foreground-muted)] uppercase">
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

            {/* Bottom Inset Editorial Takeaway Box */}
            <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3.5 text-xs leading-relaxed">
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
            COLUMN 3 (RIGHT) — ORITICS RISK MONITORING PILL-ROWS & QUICK ACTIONS
           =================================================================== */}
        <section
          aria-label="Sinyal bisnis dan tindakan cepat"
          className="mg-stagger-4 flex min-w-0 flex-col xl:col-span-4"
        >
          <Card className="flex flex-1 flex-col justify-between space-y-4">
            <div className="space-y-4">
              {/* Header with Oritics MiniEqualizer + Corner Arrow */}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-[15.5px] font-semibold tracking-[-0.015em] text-[var(--foreground)]">
                    Perlu Perhatian Anda
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">
                    {signals.length > 0
                      ? `${signals.length} sinyal bisnis & langkah cepat`
                      : 'Aksi cepat & analisis sesuai permintaan'}
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  <MiniEqualizer
                    tone={
                      priorityAlert?.severity === 'critical'
                        ? 'danger'
                        : priorityAlert
                          ? 'warning'
                          : 'primary'
                    }
                  />
                  <CardCornerLink to="/app/risiko" label="Buka daftar lengkap risiko" />
                </div>
              </div>

              {/* Oritics Pill-Row Action List */}
              <ul className="space-y-2.5">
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
                        className="mg-pill-row group flex w-full cursor-pointer items-center gap-3 px-3.5 py-3 text-left"
                      >
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${toneColors}`}
                        >
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-semibold text-[var(--foreground)]">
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

                {/* Direct Navigation to MarginGuard AI Assistant (NEVER renders answer inline on Dashboard) */}
                <li>
                  <button
                    type="button"
                    onClick={handleAiHealth}
                    data-testid="dashboard-ai-health-btn"
                    className="mg-pill-row group flex w-full cursor-pointer items-center gap-3 px-3.5 py-3 text-left"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--primary-soft-border)] bg-[var(--primary-soft)] text-[var(--primary-text)]">
                      <Bot className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-semibold text-[var(--foreground)]">
                        Analisis Kesehatan Usaha dengan AI
                      </span>
                      <span className="mt-0.5 block text-xs text-[var(--foreground-muted)]">
                        Buka Asisten AI untuk menjelaskan angka usaha periode ini tanpa ubah data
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
                    className="mg-pill-row group flex w-full cursor-pointer items-center gap-3 px-3.5 py-3 text-left"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)]">
                      <Calculator className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-semibold text-[var(--foreground)]">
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
                    className="mg-pill-row group flex w-full cursor-pointer items-center gap-3 px-3.5 py-3 text-left"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)]">
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-semibold text-[var(--foreground)]">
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

            {/* Compact Operational Telemetry Footer */}
            <div className="grid grid-cols-3 gap-2 border-t border-[var(--border-subtle)] pt-3.5 text-center tabular-nums">
              <div className="rounded-[12px] bg-[var(--surface-muted)] px-2 py-2">
                <p className="text-base font-semibold text-[var(--foreground)]">
                  {productCalcs.length}
                </p>
                <p className="text-[10.5px] text-[var(--foreground-muted)]">Menu Aktif</p>
              </div>
              <div className="rounded-[12px] bg-[var(--surface-muted)] px-2 py-2">
                <p className="text-base font-semibold text-[var(--foreground)]">
                  {monitoredIngredientsCount}
                </p>
                <p className="text-[10.5px] text-[var(--foreground-muted)]">Pantau PIHPS</p>
              </div>
              <div className="rounded-[12px] bg-[var(--surface-muted)] px-2 py-2">
                <p className="text-base font-semibold text-[var(--foreground)]">
                  {activeScenarios.length}
                </p>
                <p className="text-[10.5px] text-[var(--foreground-muted)]">Skenario</p>
              </div>
            </div>
          </Card>
        </section>
      </div>

      {/* Quick Guide Popup (placed exclusively on Dashboard) */}
      <QuickGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  );
}
