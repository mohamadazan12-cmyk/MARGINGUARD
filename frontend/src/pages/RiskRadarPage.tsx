import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bot,
  Calculator,
  Check,
  CheckCircle2,
  RefreshCw,
  ShoppingCart,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '../app/AppProvider';
import { calculateProductHpp } from '../domain/hpp';
import { getJakartaToday, getLatestPriceEntry, isManualPriceStale } from '../domain/pricing';
import { areUnitsCompatible } from '../domain/units';
import { buildBusinessAiContext } from '../domain/aiContextBuilder';
import type { Alert, PaymentMethod, Unit } from '../domain/types';
import { formatDateId, formatPct, formatRp } from '../lib/format';
import {
  Button,
  Card,
  EmptyState,
  InlineAlert,
  MiniEqualizer,
  Modal,
  PageHeader,
  StatusBadge,
} from '../components/ui';
import { AiAnalysisResultView } from '../components/AiExplainDrawer';

const ALL_UNITS: Unit[] = ['kg', 'g', 'l', 'ml', 'pcs', 'unit'];

export function RiskRadarPage() {
  const {
    activeBusiness,
    activeIngredients,
    activePriceEntries,
    activeProducts,
    activeRecipeItems,
    activeAlerts,
    activeObservations,
    marketSync,
    syncMarketForActiveProfile,
    simulateDemoShock,
    updateAlertStatus,
    recordPurchase,
    recordPriceQuote,
    aiSession,
    aiExternalConsent,
    activeDataFingerprint,
    cancelAiAnalysis,
    runAiAnalysis,
  } = useApp();
  const navigate = useNavigate();

  const today = getJakartaToday();
  const [statusFilter, setStatusFilter] = useState<'active' | 'all' | 'resolved'>('active');

  const [confirmAlert, setConfirmAlert] = useState<Alert | null>(null);
  const [confirmMode, setConfirmMode] = useState<'purchase' | 'quote'>('purchase');
  const [qtyStr, setQtyStr] = useState('5');
  const [unit, setUnit] = useState<Unit>('kg');
  const [totalRpStr, setTotalRpStr] = useState('220000');
  const [dateStr, setDateStr] = useState(today);
  const [supplier, setSupplier] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const coverageStats = useMemo(() => {
    if (!activeBusiness) {
      return { direct: 0, proxy: 0, manual: 0, staleManual: 0, avgCoveragePct: null as number | null };
    }
    const usable = activeIngredients.filter((i) => !i.archivedAt);
    const direct = usable.filter((i) => i.mappingType === 'direct' && i.confirmedAt).length;
    const proxy = usable.filter((i) => i.mappingType === 'proxy' && i.confirmedAt).length;
    const manualList = usable.filter((i) => i.mappingType === 'manual');
    const staleManual = manualList.filter((i) => {
      const latest = getLatestPriceEntry(activePriceEntries, i.id, activeBusiness.id);
      return isManualPriceStale(i, latest, today, activeBusiness.manualPriceStaleDays).isStale;
    }).length;

    const activeProds = activeProducts.filter((p) => !p.archivedAt);
    const coverages = activeProds
      .map(
        (p) =>
          calculateProductHpp(p, activeRecipeItems, activeIngredients, activePriceEntries, {
            todayJakarta: today,
          }).coverage.coveragePct
      )
      .filter((v): v is number => v !== null);

    const avgCoveragePct =
      coverages.length > 0
        ? coverages.reduce((sum, v) => sum + v, 0) / coverages.length
        : null;

    return {
      direct,
      proxy,
      manual: manualList.length,
      staleManual,
      avgCoveragePct,
    };
  }, [activeBusiness, activeIngredients, activePriceEntries, activeProducts, activeRecipeItems, today]);

  if (!activeBusiness) return null;

  const filteredAlerts = activeAlerts.filter((a) => {
    if (statusFilter === 'active') return a.status !== 'resolved';
    if (statusFilter === 'resolved') return a.status === 'resolved';
    return true;
  });

  const openConfirmModal = (alert: Alert) => {
    const ing = activeIngredients.find((i) => i.id === alert.ingredientId);
    setConfirmAlert(alert);
    setConfirmMode('purchase');
    setQtyStr('5');
    setUnit(ing?.baseUnit ?? 'kg');
    setTotalRpStr('');
    setDateStr(today);
    setSupplier('');
    setPaymentMethod('cash');
    setConfirmError(null);
  };

  const handleConfirmSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmAlert) return;
    setConfirmError(null);
    const qty = Number(qtyStr);
    const totalRp = totalRpStr.trim() === '' ? NaN : Number(totalRpStr);

    if (!Number.isFinite(qty) || qty <= 0) {
      setConfirmError('Jumlah beli wajib > 0.');
      return;
    }
    if (!Number.isFinite(totalRp) || totalRp <= 0) {
      setConfirmError('Nominal total pembelian wajib angka > 0.');
      return;
    }

    let ok = false;
    if (confirmMode === 'purchase') {
      const created = recordPurchase({
        ingredientId: confirmAlert.ingredientId,
        quantity: qty,
        unit,
        totalRp,
        date: dateStr,
        paymentMethod,
        supplier,
        note: `Konfirmasi harga pemasok dari Radar Risiko (${confirmAlert.id})`,
      });
      ok = Boolean(created);
    } else {
      ok = recordPriceQuote({
        ingredientId: confirmAlert.ingredientId,
        quantity: qty,
        purchaseUnit: unit,
        totalPriceRp: totalRp,
        actualDate: dateStr,
        supplier,
        note: `Konfirmasi penawaran harga dari Radar Risiko (${confirmAlert.id})`,
      });
    }

    if (ok) {
      updateAlertStatus(confirmAlert.id, 'resolved', 'supplier_updated');
      setConfirmAlert(null);
    }
  };

  const handleExplainAlert = (alert: Alert) => {
    if (activeBusiness.mode === 'local' && !aiExternalConsent) {
      navigate('/app/asisten');
      return;
    }
    const top = alert.productImpacts[0];
    const productCalcs = activeProducts
      .filter((p) => !p.archivedAt)
      .map((p) => calculateProductHpp(p, activeRecipeItems, activeIngredients, activePriceEntries));

    const context = buildBusinessAiContext({
      kind: 'risk_explanation',
      business: activeBusiness,
      dataFingerprint: activeDataFingerprint,
      entityId: alert.id,
      period: {
        label:
          alert.type === 'market_reference'
            ? `Referensi ${alert.sourceSnapshot.previousDate} ke ${alert.sourceSnapshot.currentDate}`
            : `Pembaruan aktual ${alert.sourceSnapshot.currentDate}`,
      },
      productCalcs,
      ingredients: activeIngredients,
      priceEntries: activePriceEntries,
      alerts: activeAlerts,
      observations: activeObservations,
      focusedAlert: alert,
    });

    void runAiAnalysis({
      kind: 'risk_explanation',
      question: `Jelaskan dampak perubahan harga ${alert.ingredientName} terhadap HPP dan margin produk ${top?.productName ?? ''} serta strategi mitigasi yang realistis.`,
      context,
    });
  };

  const confirmIng = confirmAlert
    ? activeIngredients.find((i) => i.id === confirmAlert.ingredientId)
    : null;

  return (
    <div className="mg-page-enter space-y-5">
      <PageHeader
        title="Radar Risiko Keuntungan (Profit Risk Radar)"
        subtitle="Pantau kenaikan harga bahan pangan di pasar dan harga beli aktual agar Anda tahu lebih awal dampaknya terhadap biaya produksi (HPP) dan keuntungan."
        actions={
          <>
            {activeBusiness.mode === 'demo' && (
              <Button
                size="sm"
                data-testid="radar-simulate-shock-btn"
                onClick={() => {
                  const targetCom = activeBusiness.demoKey === 'rani' ? 'com_21' : 'com_7';
                  simulateDemoShock(targetCom, 20);
                }}
              >
                <TrendingUp className="h-4 w-4" aria-hidden="true" />
                Simulasikan Harga {activeBusiness.demoKey === 'rani' ? 'Gula' : 'Ayam'} +20% (Demo)
              </Button>
            )}
            <Button
              size="sm"
              variant="secondary"
              disabled={marketSync.syncing}
              onClick={() => void syncMarketForActiveProfile(true)}
            >
              <RefreshCw
                className={`h-4 w-4 ${marketSync.syncing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Cek Sinyal Pasar
            </Button>
          </>
        }
      />

      {/* Coverage Evidence Strip */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone="success">Dipantau Otomatis: {coverageStats.direct}</StatusBadge>
            {coverageStats.proxy > 0 && (
              <StatusBadge tone="warning">Indikasi Tren: {coverageStats.proxy}</StatusBadge>
            )}
            <StatusBadge tone="neutral">Catat Sendiri: {coverageStats.manual}</StatusBadge>
            {coverageStats.staleManual > 0 && (
              <StatusBadge tone="danger">
                Harga Manual Perlu Diperbarui: {coverageStats.staleManual}
              </StatusBadge>
            )}
          </div>
          <p className="text-[var(--foreground-muted)]">
            Cakupan biaya bahan dipantau:{' '}
            <strong className="text-[var(--foreground)] tabular-nums">
              {formatPct(coverageStats.avgCoveragePct)}
            </strong>{' '}
            • Ambang peringatan:{' '}
            <strong className="text-[var(--foreground)] tabular-nums">
              ≥ {activeBusiness.priceAlertThresholdPct}%
            </strong>
          </p>
        </div>
        <p className="mt-2.5 border-t border-[var(--border-subtle)] pt-2.5 text-[11px] leading-relaxed text-[var(--foreground-muted)]">
          Harga pasar digunakan sebagai acuan pemantauan saat aplikasi terbuka (bukan pemantauan
          latar 24 jam). Harga beli usaha Anda tidak berubah otomatis.
          {marketSync.lastSyncedAt && (
            <>
              {' '}
              • Terakhir diperiksa:{' '}
              <strong className="text-[var(--foreground-secondary)]">
                {new Date(marketSync.lastSyncedAt).toLocaleTimeString('id-ID', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}{' '}
                WIB
              </strong>
            </>
          )}
        </p>
      </Card>

      {marketSync.failedCommodities.length > 0 && (
        <InlineAlert
          tone="warning"
          title={
            marketSync.partialFailure
              ? 'Sebagian data harga pasar gagal diperbarui'
              : 'Data harga pasar gagal diperbarui'
          }
        >
          <ul className="list-disc pl-4">
            {marketSync.failedCommodities.map((f) => (
              <li key={f.commodityId}>
                <strong>{f.label}</strong>: {f.reason}
              </li>
            ))}
          </ul>
        </InlineAlert>
      )}

      {/* Filter Segmented Control (Full-Pill Hybrid Control) */}
      <div
        role="group"
        aria-label="Filter status risiko"
        className="inline-flex flex-wrap items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] p-1 shadow-[var(--shadow-xs)]"
      >
        {(
          [
            ['active', 'Aktif'],
            ['all', `Semua (${activeAlerts.length})`],
            ['resolved', 'Selesai'],
          ] as const
        ).map(([val, label]) => (
          <button
            key={val}
            type="button"
            aria-pressed={statusFilter === val}
            onClick={() => setStatusFilter(val)}
            className={`min-h-[34px] cursor-pointer rounded-full px-3.5 py-1 text-xs font-medium transition-colors duration-150 ${
              statusFilter === val
                ? 'bg-[var(--nav-active-bg)] text-[var(--nav-active-fg)]'
                : 'text-[var(--foreground-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* AI Risk Explanation Drawer */}
      {(aiSession.loading || aiSession.error || aiSession.result) && (
        <AiAnalysisResultView
          result={aiSession.result}
          requestPayload={aiSession.lastRequestPayload}
          loading={aiSession.loading}
          error={aiSession.error}
          contextQuery={{
            productId: filteredAlerts[0]?.productImpacts[0]?.productId,
            alertId: filteredAlerts[0]?.id,
          }}
          onCancel={cancelAiAnalysis}
          onRetry={
            aiSession.lastRequestPayload
              ? () => void runAiAnalysis(aiSession.lastRequestPayload!)
              : undefined
          }
        />
      )}

      {filteredAlerts.length === 0 ? (
        <EmptyState
          title="Belum ada peringatan risiko pada filter ini"
          description={
            activeBusiness.mode === 'demo'
              ? 'Klik tombol "Simulasikan Harga +20% (Demo)" di kanan atas untuk melihat dampak kenaikan harga bahan terhadap biaya produksi dan keuntungan produk.'
              : 'Peringatan muncul saat harga acuan pasar bahan naik melebihi batas yang ditentukan atau saat Anda mencatat perubahan harga beli aktual.'
          }
        />
      ) : (
        <div id="risk-alerts-section" className="space-y-4">
          {filteredAlerts.map((alert) => {
            const isMarket = alert.type === 'market_reference';
            const severityBorder =
              alert.severity === 'critical'
                ? 'border-l-[4px] border-l-[var(--danger)]'
                : alert.severity === 'warning'
                  ? 'border-l-[4px] border-l-[var(--warning)]'
                  : 'border-l-[4px] border-l-[var(--info)]';
            const topImpact = alert.productImpacts[0];
            const priorityTitle =
              alert.severity === 'critical'
                ? 'Segera diperiksa'
                : alert.severity === 'warning'
                  ? 'Perlu diperhatikan'
                  : 'Pantau secara berkala';
            const priorityExplanation = (() => {
              if (alert.severity === 'critical') {
                if (topImpact && !topImpact.incomplete && !topImpact.trendOnly) {
                  const impactPhrase =
                    topImpact.dailyProfitDeltaRp !== null
                      ? `keuntungan ${topImpact.productName} ${isMarket ? 'diperkirakan' : 'tercatat'} turun ${formatRp(Math.abs(topImpact.dailyProfitDeltaRp))} per hari`
                      : `keuntungan ${topImpact.productName} turun ${formatRp(Math.abs(topImpact.deltaProfitPerPortionRp ?? 0))} per porsi`;
                  return isMarket
                    ? `Jika harga beli ${alert.ingredientName} mengikuti kenaikan pasar, ${impactPhrase} (proyeksi). Disarankan segera periksa harga pemasok atau uji skenario di Simulasi Bisnis.`
                    : `Perubahan harga beli aktual ${alert.ingredientName} membuat ${impactPhrase} (sudah terjadi). Disarankan evaluasi harga jual di Simulasi Bisnis.`;
                }
                return `Kenaikan harga ${alert.ingredientName} berisiko menekan persentase keuntungan di bawah target. Periksa harga pemasok dan evaluasi harga jual.`;
              }
              if (alert.severity === 'warning') {
                return isMarket
                  ? `Harga ${alert.ingredientName} di pasar meningkat, tetapi dampaknya terhadap keuntungan masih berada dalam batas yang dapat ditoleransi berdasarkan aturan usaha Anda. Konfirmasi harga pemasok bila berbelanja lagi.`
                  : `Harga beli aktual ${alert.ingredientName} naik dan sedikit menekan keuntungan, namun masih di atas batas kritis. Pantau belanja berikutnya.`;
              }
              return `Perubahan harga ${alert.ingredientName} belum menunjukkan risiko besar terhadap keuntungan${topImpact?.trendOnly ? ' (acuan perubahan harga saja)' : ''}. Tetap pantau secara berkala.`;
            })();

            return (
              <Card key={alert.id} className={severityBorder}>
                <div className="flex flex-col gap-2.5 border-b border-[var(--border-subtle)] pb-3.5 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <AlertTriangle
                        className={`h-4 w-4 shrink-0 ${
                          alert.severity === 'critical'
                            ? 'text-[var(--danger-text)]'
                            : alert.severity === 'warning'
                              ? 'text-[var(--warning-text)]'
                              : 'text-[var(--info-text)]'
                        }`}
                        aria-hidden="true"
                      />
                      <h2 className="text-base font-semibold text-[var(--foreground)]">
                        {alert.ingredientName}{' '}
                        <span className="tabular-nums text-[var(--danger-text)]">
                          {formatPct(alert.sourceSnapshot.changePct, { showSign: true })}
                        </span>
                      </h2>
                      <StatusBadge
                        tone={
                          alert.severity === 'critical'
                            ? 'danger'
                            : alert.severity === 'warning'
                              ? 'warning'
                              : 'info'
                        }
                      >
                        {priorityTitle}
                      </StatusBadge>
                      <StatusBadge tone={isMarket ? 'warning' : 'info'}>
                        {isMarket
                          ? 'Harga Pasar (Proyeksi — HPP Aktual Belum Berubah)'
                          : 'Harga Beli Aktual (Sudah Terjadi)'}
                      </StatusBadge>
                      {alert.sourceSnapshot.provenance === 'demo_simulation' && (
                        <StatusBadge tone="demo">Simulasi Demo</StatusBadge>
                      )}
                      {alert.status === 'unread' && <StatusBadge tone="danger">Baru</StatusBadge>}
                      {alert.status === 'resolved' && (
                        <StatusBadge tone="success">
                          {alert.resolutionAction === 'supplier_unchanged'
                            ? 'Selesai — Harga Pemasok Belum Berubah'
                            : alert.resolutionAction === 'supplier_updated'
                              ? 'Selesai — Harga Beli Diperbarui'
                              : 'Selesai'}
                        </StatusBadge>
                      )}
                    </div>
                    <p className="text-xs leading-relaxed text-[var(--foreground-muted)] tabular-nums">
                      {alert.sourceSnapshot.source} ({alert.sourceSnapshot.regionLabel}) •{' '}
                      {formatDateId(alert.sourceSnapshot.previousDate)}:{' '}
                      <strong className="text-[var(--foreground)]">
                        {formatRp(alert.sourceSnapshot.previousPriceRp)}/{alert.sourceSnapshot.unit}
                      </strong>{' '}
                      → {formatDateId(alert.sourceSnapshot.currentDate)}:{' '}
                      <strong className="text-[var(--foreground)]">
                        {formatRp(alert.sourceSnapshot.currentPriceRp)}/{alert.sourceSnapshot.unit}
                      </strong>
                      {alert.sourceSnapshot.sevenDayChangePct != null && (
                        <>
                          {' '}
                          • Kumulatif 7 hari:{' '}
                          <strong className="text-[var(--foreground)]">
                            {formatPct(alert.sourceSnapshot.sevenDayChangePct, { showSign: true })}
                          </strong>
                        </>
                      )}
                    </p>
                    <p className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-2 text-xs leading-relaxed text-[var(--foreground-secondary)]">
                      <strong className="text-[var(--foreground)]">{priorityTitle}</strong> —{' '}
                      {priorityExplanation}
                    </p>
                  </div>
                  {alert.status !== 'resolved' && (
                    <div className="hidden shrink-0 pt-1 sm:block">
                      <MiniEqualizer
                        tone={
                          alert.severity === 'critical'
                            ? 'danger'
                            : alert.severity === 'warning'
                              ? 'warning'
                              : 'primary'
                        }
                      />
                    </div>
                  )}
                </div>

                {/* Product Impacts */}
                <div className="mt-3.5 space-y-3">
                  {alert.productImpacts.map((imp) => (
                    <div
                      key={imp.productId}
                      data-testid={`risk-impact-${imp.productId}`}
                      className="rounded-[16px] border border-[var(--border)] bg-[var(--surface-muted)] p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-[var(--foreground)]">
                          {imp.productName}{' '}
                          <span className="text-xs font-normal text-[var(--foreground-muted)] tabular-nums">
                            (Harga jual {formatRp(imp.sellingPriceRp)})
                          </span>
                        </h3>
                        <StatusBadge
                          tone={
                            imp.severity === 'critical'
                              ? 'danger'
                              : imp.severity === 'warning'
                                ? 'warning'
                                : 'info'
                          }
                        >
                          {imp.incomplete
                            ? 'Belum dapat dihitung'
                            : imp.trendOnly
                              ? 'Acuan Perubahan Harga'
                              : imp.severity === 'critical'
                                ? 'Segera diperiksa'
                                : imp.severity === 'warning'
                                  ? 'Perlu diperhatikan'
                                  : 'Pantau secara berkala'}
                        </StatusBadge>
                      </div>

                      {imp.incomplete ? (
                        <p className="mt-2 text-xs text-[var(--danger-text)]">
                          {imp.incompleteReason}
                        </p>
                      ) : imp.trendOnly ? (
                        <p className="mt-2 text-xs text-[var(--warning-text)]">
                          {imp.trendOnlyReason}
                        </p>
                      ) : (
                        <div className="mt-3.5 space-y-3">
                          <div className="grid gap-3 text-xs tabular-nums sm:grid-cols-2 lg:grid-cols-4">
                            <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-3.5">
                              <p className="text-[var(--foreground-muted)]">
                                HPP Aktual → {isMarket ? 'Proyeksi' : 'Aktual Baru'}
                              </p>
                              <p className="mg-kpi-num mt-1.5 text-[15px] font-semibold text-[var(--foreground)]">
                                {formatRp(imp.oldHppRp)} → {formatRp(imp.projectedHppRp)}
                              </p>
                              <p className="mt-1 font-semibold text-[var(--danger-text)]">
                                {formatRp(imp.deltaHppRp, { showSign: true })}/porsi
                              </p>
                            </div>
                            <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-3.5">
                              <p className="text-[var(--foreground-muted)]">Margin Kotor</p>
                              <p className="mg-kpi-num mt-1.5 text-[15px] font-semibold text-[var(--foreground)]">
                                {formatPct(imp.oldMarginPct)} → {formatPct(imp.projectedMarginPct)}
                              </p>
                              <p className="mt-1 font-semibold text-[var(--danger-text)]">
                                {formatPct(imp.deltaMarginPp, { suffix: ' pp', showSign: true })}
                              </p>
                            </div>
                            <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-3.5">
                              <p className="text-[var(--foreground-muted)]">Dampak Laba / Porsi</p>
                              <p className="mg-kpi-num mt-1.5 text-lg font-medium text-[var(--danger-text)]">
                                {formatRp(imp.deltaProfitPerPortionRp, { showSign: true })}
                              </p>
                              <p className="mt-0.5 text-[var(--foreground-muted)]">
                                Laba kotor baru: {formatRp(imp.projectedGrossProfitPerPortionRp)}
                              </p>
                            </div>
                            <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-3.5">
                              <p className="text-[var(--foreground-muted)]">
                                Estimasi Dampak Harian
                                {imp.assumedDailyVolume ? ` (${imp.assumedDailyVolume} porsi)` : ''}
                              </p>
                              {imp.dailyProfitDeltaRp !== null ? (
                                <>
                                  <p className="mg-kpi-num mt-1.5 text-lg font-medium text-[var(--danger-text)]">
                                    {formatRp(imp.dailyProfitDeltaRp, { showSign: true })}/hari
                                  </p>
                                  <p className="mt-0.5 text-[var(--foreground-muted)]">
                                    Asumsi {imp.assumedMonthlyDays} hari:{' '}
                                    {formatRp(imp.monthlyProfitDeltaRp, { showSign: true })}
                                  </p>
                                </>
                              ) : (
                                <p className="mt-1.5 text-[var(--foreground-muted)]">
                                  Volume harian belum diisi (hanya per porsi).
                                </p>
                              )}
                            </div>
                          </div>

                          {/* Hatched Margin Erosion Bar (Exact Proportional Scale, Zero Distortion) */}
                          {imp.oldMarginPct !== null && imp.projectedMarginPct !== null && (
                            <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface)] px-3.5 py-2.5">
                              <div className="mb-1.5 flex items-center justify-between text-[11.5px] tabular-nums">
                                <span className="font-medium text-[var(--foreground-secondary)]">
                                  Perubahan Persentase Keuntungan ({formatPct(imp.oldMarginPct)} →{' '}
                                  {formatPct(imp.projectedMarginPct)})
                                </span>
                                <span className="font-semibold text-[var(--danger-text)]">
                                  {formatPct(imp.deltaMarginPp, { suffix: ' pp', showSign: true })}
                                </span>
                              </div>
                              {(() => {
                                const oldM = Math.max(0, Math.min(100, imp.oldMarginPct));
                                const projM = Math.max(0, Math.min(100, imp.projectedMarginPct));
                                const erosionStart = Math.min(oldM, projM);
                                const erosionSpan = Math.max(0, Math.abs(oldM - projM));
                                return (
                                  <>
                                    <div className="relative h-3 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                                      <div
                                        className="h-full rounded-l-full bg-[var(--primary)]"
                                        style={{ width: `${projM}%` }}
                                      />
                                      {erosionSpan > 0 && (
                                        <div
                                          className="mg-hatch-danger absolute top-0 bottom-0 rounded-r-full"
                                          style={{
                                            left: `${erosionStart}%`,
                                            width: `${Math.min(100 - erosionStart, erosionSpan)}%`,
                                          }}
                                        />
                                      )}
                                    </div>
                                    {imp.projectedMarginPct <= 0 && (
                                      <p className="mt-1 text-[11px] font-medium text-[var(--danger-text)]">
                                        Proyeksi keuntungan menjadi nol atau negatif (harga jual tidak menutup HPP).
                                      </p>
                                    )}
                                  </>
                                );
                              })()}
                            </div>
                          )}
                        </div>
                      )}

                      <ul className="mt-2.5 list-disc space-y-0.5 pl-4 text-[11px] text-[var(--foreground-muted)]">
                        {imp.assumptions.map((a, i) => (
                          <li key={i}>{a}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>

                {/* 4 Clear Resolution Actions + Simulator + AI */}
                <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-3.5">
                  {isMarket && alert.status !== 'resolved' && (
                    <>
                      <Button
                        size="sm"
                        onClick={() => openConfirmModal(alert)}
                        data-testid={`btn-confirm-supplier-${alert.id}`}
                      >
                        <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
                        Harga Beli Sudah Berubah
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        data-testid={`btn-risk-unchanged-${alert.id}`}
                        onClick={() => updateAlertStatus(alert.id, 'resolved', 'supplier_unchanged')}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Harga Beli Belum Berubah
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        data-testid={`btn-risk-unknown-${alert.id}`}
                        onClick={() => updateAlertStatus(alert.id, 'read', 'unknown_yet')}
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Belum Tahu Harga Terbaru
                      </Button>
                    </>
                  )}
                  <Button
                    size="sm"
                    variant="secondary"
                    data-testid={`btn-risk-simulate-${alert.id}`}
                    onClick={() => {
                      const firstProdId = alert.productImpacts[0]?.productId;
                      const qs = new URLSearchParams();
                      if (firstProdId) qs.set('productId', firstProdId);
                      qs.set('alertId', alert.id);
                      navigate(`/app/simulasi?${qs.toString()}`);
                    }}
                  >
                    <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
                    Simulasikan Solusi
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => handleExplainAlert(alert)}
                    disabled={aiSession.loading}
                  >
                    <Bot className="h-3.5 w-3.5 text-[var(--primary-text)]" aria-hidden="true" />
                    Jelaskan Risiko Ini
                  </Button>
                  {!isMarket && alert.status !== 'resolved' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => updateAlertStatus(alert.id, 'resolved', 'manual_resolved')}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Tandai Selesai
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Confirm Supplier Price Modal */}
      <Modal
        open={Boolean(confirmAlert)}
        title={`Konfirmasi Harga Pemasok — ${confirmAlert?.ingredientName ?? ''}`}
        onClose={() => setConfirmAlert(null)}
      >
        {confirmAlert && (
          <form onSubmit={handleConfirmSubmit} className="space-y-4">
            <InlineAlert tone="info">
              Harga referensi pasar tidak otomatis mengubah HPP Anda. Masukkan harga nyata dari
              pemasok untuk memperbarui HPP produksi berikutnya (penjualan lama tetap utuh).
            </InlineAlert>
            {confirmError && <InlineAlert tone="danger">{confirmError}</InlineAlert>}

            <div className="flex flex-wrap gap-3 text-xs text-[var(--foreground-secondary)]">
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="radio"
                  checked={confirmMode === 'purchase'}
                  onChange={() => setConfirmMode('purchase')}
                />
                Catat Pembelian Aktual (mengurangi kas)
              </label>
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="radio"
                  checked={confirmMode === 'quote'}
                  onChange={() => setConfirmMode('quote')}
                />
                Simpan Penawaran Harga Saja (tanpa kas keluar)
              </label>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label
                  htmlFor="conf-qty"
                  className="block text-xs font-semibold text-[var(--foreground-secondary)]"
                >
                  Jumlah *
                </label>
                <input
                  id="conf-qty"
                  type="number"
                  step="any"
                  min="0.001"
                  value={qtyStr}
                  onChange={(e) => setQtyStr(e.target.value)}
                  className="mg-input mt-1 px-3 py-2"
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="conf-unit"
                  className="block text-xs font-semibold text-[var(--foreground-secondary)]"
                >
                  Satuan *
                </label>
                <select
                  id="conf-unit"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value as Unit)}
                  className="mg-select mt-1 px-3 py-2"
                >
                  {ALL_UNITS.filter((u) =>
                    confirmIng ? areUnitsCompatible(u, confirmIng.baseUnit) : true
                  ).map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="conf-total"
                  className="block text-xs font-semibold text-[var(--foreground-secondary)]"
                >
                  Total Harga (Rp) *
                </label>
                <input
                  id="conf-total"
                  type="number"
                  min="1"
                  step="1"
                  value={totalRpStr}
                  onChange={(e) => setTotalRpStr(e.target.value)}
                  placeholder="220000"
                  className="mg-input mt-1 px-3 py-2"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="conf-date"
                  className="block text-xs font-semibold text-[var(--foreground-secondary)]"
                >
                  Tanggal
                </label>
                <input
                  id="conf-date"
                  type="date"
                  value={dateStr}
                  onChange={(e) => setDateStr(e.target.value)}
                  className="mg-input mt-1 px-3 py-2"
                />
              </div>
              <div>
                <label
                  htmlFor="conf-sup"
                  className="block text-xs font-semibold text-[var(--foreground-secondary)]"
                >
                  Pemasok
                </label>
                <input
                  id="conf-sup"
                  type="text"
                  value={supplier}
                  onChange={(e) => setSupplier(e.target.value)}
                  className="mg-input mt-1 px-3 py-2"
                />
              </div>
            </div>

            {confirmMode === 'purchase' && (
              <div>
                <label
                  htmlFor="conf-pay"
                  className="block text-xs font-semibold text-[var(--foreground-secondary)]"
                >
                  Pembayaran Langsung
                </label>
                <select
                  id="conf-pay"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="mg-select mt-1 px-3 py-2"
                >
                  <option value="cash">Tunai</option>
                  <option value="transfer">Transfer</option>
                  <option value="qris">QRIS</option>
                </select>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setConfirmAlert(null)}>
                Batal
              </Button>
              <Button type="submit" data-testid="submit-confirm-supplier">
                Konfirmasi Harga Aktual
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
