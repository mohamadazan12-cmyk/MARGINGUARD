import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bot,
  Calculator,
  Plus,
  ShoppingCart,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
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
import {
  Button,
  Card,
  EmptyState,
  InlineAlert,
  KpiCard,
  PageHeader,
  StatusBadge,
} from '../components/ui';
import { AiAnalysisResultView } from '../components/AiExplainDrawer';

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
      question: 'Jelaskan kondisi omzet, laba operasional, margin kotor, dan arus kas bersih periode ini.',
      context,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Ringkasan — ${activeBusiness.name}`}
        subtitle={`Periode: ${range.label} (WIB / Asia/Jakarta) • Data terakhir: ${formatDateId(summary.lastActivityDate)}`}
        actions={
          <>
            <Button size="sm" onClick={() => navigate('/app/keuangan')}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Catat Penjualan
            </Button>
            <Button size="sm" variant="secondary" onClick={() => navigate('/app/bahan')}>
              <ShoppingCart className="h-4 w-4" aria-hidden="true" />
              Catat Pembelian
            </Button>
            <Button size="sm" variant="secondary" onClick={() => navigate('/app/simulasi')}>
              <Calculator className="h-4 w-4" aria-hidden="true" />
              Simulasi
            </Button>
          </>
        }
      />

      {/* Period Filter Bar (F07.2) */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3">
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
            onClick={() => setPreset(val)}
            className={`min-h-[36px] cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              preset === val
                ? 'bg-emerald-700 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
        {preset === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 pl-1 text-xs">
            <input
              aria-label="Tanggal mulai"
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="rounded-lg border border-slate-300 px-2 py-1.5"
            />
            <span>s.d.</span>
            <input
              aria-label="Tanggal selesai"
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="rounded-lg border border-slate-300 px-2 py-1.5"
            />
          </div>
        )}
      </div>

      {/* Priority Risk Card ("Risiko laba Anda" — PRD 13.2 & F07.7) */}
      <Card className="border-amber-200 bg-amber-50/40">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-700" aria-hidden="true" />
              <h2 className="text-sm font-bold text-slate-900">Risiko Laba Anda</h2>
              {priorityAlert ? (
                <StatusBadge tone={priorityAlert.severity === 'critical' ? 'danger' : 'warning'}>
                  {priorityAlert.type === 'market_reference'
                    ? 'Sinyal Pasar (Proyeksi)'
                    : 'Perubahan Harga Aktual'}
                </StatusBadge>
              ) : (
                <StatusBadge tone="neutral">Belum ada risiko aktif</StatusBadge>
              )}
            </div>
            {priorityAlert ? (
              <p className="text-sm text-slate-700">
                <strong>{priorityAlert.ingredientName}</strong> berubah{' '}
                <strong>{formatPct(priorityAlert.sourceSnapshot.changePct, { showSign: true })}</strong>{' '}
                — berdampak ke{' '}
                <strong>{priorityAlert.productImpacts[0]?.productName ?? 'produk terkait'}</strong>
                {priorityAlert.productImpacts[0]?.dailyProfitDeltaRp != null && (
                  <>
                    {' '}
                    (estimasi{' '}
                    <strong className="text-red-700">
                      {formatRp(priorityAlert.productImpacts[0].dailyProfitDeltaRp, { showSign: true })}/hari
                    </strong>
                    )
                  </>
                )}
                .
              </p>
            ) : (
              <p className="text-xs text-slate-600">
                {activeBusiness.mode === 'demo' && activeBusiness.demoKey === 'putra'
                  ? 'Pada demo Putra, klik tombol simulasi di samping untuk melihat contoh lonjakan harga ayam +20% langsung ke HPP Mi Ayam.'
                  : 'Pantau referensi pasar atau catat pembaruan harga beli untuk mendeteksi tekanan margin.'}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {priorityAlert ? (
              <>
                <Button size="sm" onClick={() => navigate('/app/risiko')}>
                  Lihat Rincian Risiko
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    const firstProdId = priorityAlert.productImpacts[0]?.productId;
                    const qs = new URLSearchParams();
                    if (firstProdId) qs.set('productId', firstProdId);
                    qs.set('alertId', priorityAlert.id);
                    navigate(`/app/simulasi?${qs.toString()}`);
                  }}
                >
                  Simulasikan Solusi
                </Button>
              </>
            ) : (
              <>
                {activeBusiness.mode === 'demo' && activeBusiness.demoKey === 'putra' && (
                  <Button
                    size="sm"
                    data-testid="dashboard-simulate-shock"
                    onClick={() => {
                      simulateDemoShock('com_7', 20);
                      navigate('/app/risiko');
                    }}
                  >
                    <TrendingUp className="h-4 w-4" aria-hidden="true" />
                    Simulasikan Ayam +20% (Demo)
                  </Button>
                )}
                <Button size="sm" variant="secondary" onClick={() => navigate('/app/risiko')}>
                  Buka Radar Risiko
                </Button>
              </>
            )}
          </div>
        </div>
      </Card>

      {/* Financial Health KPIs (F07.1) */}
      <section aria-label="Ringkasan kesehatan keuangan">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <KpiCard
            testId="kpi-revenue"
            label="Omzet Periode"
            value={summary.hasData ? formatRp(summary.revenueRp) : 'Belum ada data'}
            sublabel={
              summary.salesCount > 0
                ? `${summary.totalUnitsSold} porsi/unit terjual (${summary.salesCount} rekap)`
                : 'Catat penjualan untuk melihat omzet'
            }
          />
          <KpiCard
            testId="kpi-cogs"
            label="Estimasi HPP Penjualan"
            value={summary.hasData ? formatRp(summary.estimatedCogsRp) : 'Belum ada data'}
            sublabel="Berdasarkan HPP snapshot tiap penjualan"
          />
          <KpiCard
            testId="kpi-margin"
            label="Margin Kotor Tertimbang"
            value={formatPct(summary.weightedGrossMarginPct)}
            sublabel={
              activeBusiness.targetMarginPct != null
                ? `Target profil: ${activeBusiness.targetMarginPct}%${activeBusiness.targetMarginIsExample ? ' (contoh)' : ''}`
                : 'Σ laba kotor / Σ omzet (target belum diatur)'
            }
            tone={
              summary.weightedGrossMarginPct !== null &&
              activeBusiness.targetMarginPct != null &&
              summary.weightedGrossMarginPct < activeBusiness.targetMarginPct
                ? 'warning'
                : 'neutral'
            }
          />
          <KpiCard
            testId="kpi-gross-profit"
            label="Laba Kotor"
            value={summary.hasData ? formatRp(summary.grossProfitRp) : 'Belum ada data'}
            sublabel="Omzet dikurangi estimasi HPP penjualan"
            tone={summary.grossProfitRp < 0 ? 'danger' : summary.grossProfitRp > 0 ? 'positive' : 'neutral'}
          />
          <KpiCard
            testId="kpi-operating-profit"
            label="Laba Operasional (Estimasi)"
            value={summary.hasData ? formatRp(summary.estimatedOperatingProfitRp) : 'Belum ada data'}
            sublabel={`Setelah biaya operasional ${formatRp(summary.operatingExpensesRp)} (bukan laba bersih pajak)`}
            tone={
              summary.estimatedOperatingProfitRp < 0
                ? 'danger'
                : summary.estimatedOperatingProfitRp > 0
                  ? 'positive'
                  : 'neutral'
            }
          />
          <KpiCard
            testId="kpi-net-cashflow"
            label="Kas Bersih Periode"
            value={summary.hasData ? formatRp(summary.netCashflowRp) : 'Belum ada data'}
            sublabel={`Masuk ${formatRp(summary.totalCashInRp)} − Keluar ${formatRp(summary.totalCashOutRp)} (bukan saldo rekening)`}
            tone={summary.netCashflowRp < 0 ? 'danger' : summary.netCashflowRp > 0 ? 'positive' : 'neutral'}
          />
        </div>
      </section>

      {/* Explainable "Mengapa" Health Signals (F07.4, F07.5, BR24 — NO fake 0-100 score!) */}
      <section className="space-y-2.5" aria-label="Sinyal kesehatan bisnis">
        <h2 className="text-base font-bold text-slate-900">Penjelasan Kondisi Usaha</h2>
        {signals.length === 0 ? (
          <InlineAlert tone="success" title="Tidak ada sinyal peringatan aktif pada periode ini">
            Laba operasional dan arus kas periode tercatat positif, dan tidak ada risiko biaya yang belum ditinjau.
          </InlineAlert>
        ) : (
          signals.map((sig) => (
            <InlineAlert
              key={sig.id}
              tone={sig.severity === 'critical' ? 'danger' : sig.severity === 'positive' ? 'success' : sig.severity}
              title={sig.title}
              action={
                <Button size="sm" variant="secondary" onClick={() => navigate(sig.ctaPath)}>
                  {sig.ctaLabel}
                </Button>
              }
            >
              {sig.explanation}
            </InlineAlert>
          ))
        )}
      </section>

      {/* Trend Chart + Top Contribution Products */}
      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">Tren Harian: Laba Operasional vs Kas Bersih</h2>
              <p className="text-xs text-slate-500">
                Hari tanpa transaksi ditampilkan bernilai 0 tanpa membuat data fiktif.
              </p>
            </div>
            <Button size="sm" variant="ghost" onClick={() => setShowChartTable((v) => !v)}>
              {showChartTable ? 'Sembunyikan Tabel Data' : 'Lihat Tabel Data'}
            </Button>
          </div>

          {!summary.hasData ? (
            <EmptyState
              title="Belum ada transaksi di rentang tanggal ini"
              description="Catat penjualan atau pembelian untuk menampilkan grafik tren omzet, estimasi laba operasional, dan arus kas."
              action={
                <Button size="sm" onClick={() => navigate('/app/keuangan')}>
                  Catat Transaksi Pertama
                </Button>
              }
            />
          ) : (
            <>
              <div className="h-64 w-full" aria-label="Grafik tren harian omzet, laba operasional, dan arus kas bersih">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={trend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(d: string) => d.slice(5)} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={(v: number) => `${Math.round(v / 1000)}rb`} />
                    <Tooltip formatter={(val: number) => formatRp(val)} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="revenueRp" name="Omzet" fill="#0f766e" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="operatingProfitRp" name="Laba Operasional (Est.)" fill="#10b981" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="netCashflowRp" name="Kas Bersih" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              {showChartTable && (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="py-1.5 pr-3">Tanggal</th>
                        <th className="py-1.5 pr-3">Omzet</th>
                        <th className="py-1.5 pr-3">Laba Ops (Est.)</th>
                        <th className="py-1.5">Kas Bersih</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {trend.map((pt) => (
                        <tr key={pt.date}>
                          <td className="py-1.5 pr-3">{pt.date} {!pt.hasTransaction && '(tanpa data)'}</td>
                          <td className="py-1.5 pr-3">{formatRp(pt.revenueRp)}</td>
                          <td className="py-1.5 pr-3">{formatRp(pt.operatingProfitRp)}</td>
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

        {/* Top Contribution Products (F07.6) */}
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Kontribusi Laba Kotor</h2>
            <Link to="/app/produk" className="text-xs font-medium text-emerald-700 hover:underline">
              Kelola Resep
            </Link>
          </div>
          {topProducts.length === 0 ? (
            <p className="text-xs text-slate-500">
              Belum ada penjualan produk dengan HPP lengkap pada periode ini.
            </p>
          ) : (
            <ul className="space-y-3">
              {topProducts.map((p, idx) => (
                <li key={p.productId} className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      #{idx + 1} {p.productName}
                    </span>
                    <span className="text-xs font-bold text-emerald-700 tabular-nums">
                      {formatRp(p.grossProfitRp)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 tabular-nums">
                    {p.unitsSold} terjual • Omzet {formatRp(p.revenueRp)} • Margin{' '}
                    {formatPct(p.weightedMarginPct)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* Embedded Optional AI Health Insight (F07.8 & F09.1) */}
      <Card>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Analisis Kesehatan Usaha dengan AI</h2>
            <p className="text-xs text-slate-600">
              Opsional: AI hanya menjelaskan metrik terhitung di atas dan tidak mengubah angka KPI.
            </p>
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={handleAiHealth}
            disabled={aiSession.loading}
            data-testid="dashboard-ai-health-btn"
          >
            <Bot className="h-4 w-4" aria-hidden="true" />
            {aiSession.loading ? 'Menganalisis...' : 'Analisis Kesehatan Usaha'}
          </Button>
        </div>

        {(aiSession.loading || aiSession.error || aiSession.result) && (
          <div className="mt-4">
            <AiAnalysisResultView
              result={aiSession.result}
              requestPayload={aiSession.lastRequestPayload}
              loading={aiSession.loading}
              error={aiSession.error}
              onCancel={cancelAiAnalysis}
              onRetry={handleAiHealth}
            />
          </div>
        )}
      </Card>
    </div>
  );
}
