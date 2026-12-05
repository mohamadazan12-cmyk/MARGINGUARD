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

  // Confirm supplier price modal directly from alert (F05.7)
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
    <div className="space-y-5">
      <PageHeader
        title="Profit Risk Radar"
        subtitle="Menelusuri perubahan harga pangan & pembelian aktual langsung ke HPP, margin, dan estimasi dampak laba tiap menu."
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

      {/* Coverage Evidence Strip (F05.9 & Section 4/7.1) */}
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
          <p className="text-slate-600">
            Cakupan biaya bahan dipantau:{' '}
            <strong className="text-slate-900">{formatPct(coverageStats.avgCoveragePct)}</strong> • Ambang peringatan:{' '}
            <strong>≥ {activeBusiness.priceAlertThresholdPct}%</strong>
          </p>
        </div>
        <p className="mt-2 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
          Harga pasar digunakan sebagai acuan pemantauan saat aplikasi terbuka (bukan pemantauan latar 24 jam). Harga beli usaha Anda tidak berubah otomatis.
          {marketSync.lastSyncedAt && (
            <> • Terakhir diperiksa: <strong>{new Date(marketSync.lastSyncedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} WIB</strong></>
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

      {/* Filter tabs */}
      <div className="flex gap-2">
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
            onClick={() => setStatusFilter(val)}
            className={`min-h-[36px] cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium ${
              statusFilter === val
                ? 'bg-emerald-700 text-white'
                : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* AI Risk Explanation Drawer when invoked */}
      {(aiSession.loading || aiSession.error || aiSession.result) && (
        <AiAnalysisResultView
          result={aiSession.result}
          requestPayload={aiSession.lastRequestPayload}
          loading={aiSession.loading}
          error={aiSession.error}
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
          title="Belum ada notifikasi risiko pada filter ini"
          description={
            activeBusiness.mode === 'demo'
              ? 'Klik tombol "Simulasikan Harga +20% (Demo)" di kanan atas untuk mencoba alur deteksi dampak harga bahan ke HPP dan margin produk.'
              : 'Notifikasi muncul saat referensi pasar bahan terpetakan naik melebihi ambang batas atau saat Anda mengonfirmasi pembelian aktual yang mengubah HPP.'
          }
        />
      ) : (
        <div className="space-y-4">
          {filteredAlerts.map((alert) => {
            const isMarket = alert.type === 'market_reference';
            return (
              <Card
                key={alert.id}
                className={
                  alert.severity === 'critical'
                    ? 'border-red-200'
                    : alert.severity === 'warning'
                      ? 'border-amber-200'
                      : ''
                }
              >
                <div className="flex flex-col gap-3 border-b border-slate-100 pb-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <AlertTriangle
                        className={`h-4 w-4 ${
                          alert.severity === 'critical'
                            ? 'text-red-700'
                            : alert.severity === 'warning'
                              ? 'text-amber-700'
                              : 'text-blue-700'
                        }`}
                        aria-hidden="true"
                      />
                      <h2 className="text-base font-bold text-slate-900">
                        {alert.ingredientName}{' '}
                        <span className="text-red-700 tabular-nums">
                          {formatPct(alert.sourceSnapshot.changePct, { showSign: true })}
                        </span>
                      </h2>
                      <StatusBadge tone={isMarket ? 'warning' : 'info'}>
                        {isMarket
                          ? 'Sinyal Pasar (Proyeksi — HPP Aktual Belum Berubah)'
                          : 'Perubahan Harga Beli Aktual'}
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
                    <p className="text-xs text-slate-600">
                      {alert.sourceSnapshot.source} ({alert.sourceSnapshot.regionLabel}) •{' '}
                      {formatDateId(alert.sourceSnapshot.previousDate)}:{' '}
                      <strong>
                        {formatRp(alert.sourceSnapshot.previousPriceRp)}/{alert.sourceSnapshot.unit}
                      </strong>{' '}
                      → {formatDateId(alert.sourceSnapshot.currentDate)}:{' '}
                      <strong>
                        {formatRp(alert.sourceSnapshot.currentPriceRp)}/{alert.sourceSnapshot.unit}
                      </strong>
                      {alert.sourceSnapshot.sevenDayChangePct != null && (
                        <>
                          {' '}• Kumulatif 7 hari:{' '}
                          <strong>
                            {formatPct(alert.sourceSnapshot.sevenDayChangePct, { showSign: true })}
                          </strong>
                        </>
                      )}
                    </p>
                  </div>
                </div>

                {/* Product Impacts */}
                <div className="mt-3 space-y-3">
                  {alert.productImpacts.map((imp) => (
                    <div
                      key={imp.productId}
                      data-testid={`risk-impact-${imp.productId}`}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-slate-900">
                          {imp.productName}{' '}
                          <span className="text-xs font-normal text-slate-500">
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
                              ? 'Indikasi Tren Saja'
                              : imp.severity === 'critical'
                                ? 'Risiko Tinggi (Di Bawah Target / Negatif)'
                                : 'Perlu Dipantau'}
                        </StatusBadge>
                      </div>

                      {imp.incomplete ? (
                        <p className="mt-2 text-xs text-red-700">{imp.incompleteReason}</p>
                      ) : imp.trendOnly ? (
                        <p className="mt-2 text-xs text-amber-800">{imp.trendOnlyReason}</p>
                      ) : (
                        <div className="mt-3 grid gap-2 sm:grid-cols-4 text-xs tabular-nums">
                          <div className="rounded bg-white p-2.5">
                            <p className="text-slate-500">HPP Lama → {isMarket ? 'Proyeksi' : 'Aktual Baru'}</p>
                            <p className="mt-0.5 font-bold text-slate-900">
                              {formatRp(imp.oldHppRp)} → {formatRp(imp.projectedHppRp)}
                            </p>
                            <p className="text-red-700">
                              {formatRp(imp.deltaHppRp, { showSign: true })}/porsi
                            </p>
                          </div>
                          <div className="rounded bg-white p-2.5">
                            <p className="text-slate-500">Margin Kotor</p>
                            <p className="mt-0.5 font-bold text-slate-900">
                              {formatPct(imp.oldMarginPct)} → {formatPct(imp.projectedMarginPct)}
                            </p>
                            <p className="text-red-700">
                              {formatPct(imp.deltaMarginPp, { suffix: ' pp', showSign: true })}
                            </p>
                          </div>
                          <div className="rounded bg-white p-2.5">
                            <p className="text-slate-500">Dampak Laba / Porsi</p>
                            <p className="mt-0.5 font-bold text-red-700">
                              {formatRp(imp.deltaProfitPerPortionRp, { showSign: true })}
                            </p>
                            <p className="text-slate-500">
                              Laba kotor: {formatRp(imp.projectedGrossProfitPerPortionRp)}
                            </p>
                          </div>
                          <div className="rounded bg-white p-2.5">
                            <p className="text-slate-500">
                              Estimasi Dampak Harian
                              {imp.assumedDailyVolume ? ` (${imp.assumedDailyVolume} porsi)` : ''}
                            </p>
                            {imp.dailyProfitDeltaRp !== null ? (
                              <>
                                <p className="mt-0.5 font-bold text-red-700">
                                  {formatRp(imp.dailyProfitDeltaRp, { showSign: true })}/hari
                                </p>
                                <p className="text-slate-500">
                                  Asumsi {imp.assumedMonthlyDays} hari jual:{' '}
                                  {formatRp(imp.monthlyProfitDeltaRp, { showSign: true })}
                                </p>
                              </>
                            ) : (
                              <p className="mt-0.5 text-slate-600">
                                Volume harian belum diisi (hanya per porsi).
                              </p>
                            )}
                          </div>
                        </div>
                      )}

                      <ul className="mt-2 list-disc pl-4 text-[11px] text-slate-600">
                        {imp.assumptions.map((a, i) => (
                          <li key={i}>{a}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>

                {/* Alert Actions (F05.7 & Section 7.5 — 4 clear resolution options) */}
                <div className="mt-4 flex flex-wrap gap-2">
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
                    <Bot className="h-3.5 w-3.5" aria-hidden="true" />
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

      {/* Confirm Supplier Price Modal directly from Risk Radar */}
      <Modal
        open={Boolean(confirmAlert)}
        title={`Konfirmasi Harga Pemasok — ${confirmAlert?.ingredientName ?? ''}`}
        onClose={() => setConfirmAlert(null)}
      >
        {confirmAlert && (
          <form onSubmit={handleConfirmSubmit} className="space-y-4">
            <InlineAlert tone="info">
              Harga referensi pasar tidak otomatis mengubah HPP Anda. Masukkan harga nyata dari pemasok untuk memperbarui HPP produksi berikutnya (penjualan lama tetap utuh).
            </InlineAlert>
            {confirmError && <InlineAlert tone="danger">{confirmError}</InlineAlert>}

            <div className="flex flex-wrap gap-3 text-xs">
              <label className="flex items-center gap-1.5">
                <input
                  type="radio"
                  checked={confirmMode === 'purchase'}
                  onChange={() => setConfirmMode('purchase')}
                />
                Catat Pembelian Aktual (mengurangi kas)
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="radio"
                  checked={confirmMode === 'quote'}
                  onChange={() => setConfirmMode('quote')}
                />
                Simpan Penawaran Harga Saja (tanpa kas keluar)
              </label>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label htmlFor="conf-qty" className="block text-xs font-semibold text-slate-700">
                  Jumlah *
                </label>
                <input
                  id="conf-qty"
                  type="number"
                  step="any"
                  min="0.001"
                  value={qtyStr}
                  onChange={(e) => setQtyStr(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  required
                />
              </div>
              <div>
                <label htmlFor="conf-unit" className="block text-xs font-semibold text-slate-700">
                  Satuan *
                </label>
                <select
                  id="conf-unit"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value as Unit)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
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
                <label htmlFor="conf-total" className="block text-xs font-semibold text-slate-700">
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
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="conf-date" className="block text-xs font-semibold text-slate-700">
                  Tanggal
                </label>
                <input
                  id="conf-date"
                  type="date"
                  value={dateStr}
                  onChange={(e) => setDateStr(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="conf-sup" className="block text-xs font-semibold text-slate-700">
                  Pemasok
                </label>
                <input
                  id="conf-sup"
                  type="text"
                  value={supplier}
                  onChange={(e) => setSupplier(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            {confirmMode === 'purchase' && (
              <div>
                <label htmlFor="conf-pay" className="block text-xs font-semibold text-slate-700">
                  Pembayaran Langsung
                </label>
                <select
                  id="conf-pay"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="cash">Tunai</option>
                  <option value="transfer">Transfer</option>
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
