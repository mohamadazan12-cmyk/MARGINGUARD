import React, { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  RefreshCw,
  ShoppingCart,
  Sparkles,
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
    activeRiskAiExplanations,
    saveRiskAiExplanation,
    pushToast,
    cancelAiAnalysis,
    runAiAnalysis,
  } = useApp();
  const navigate = useNavigate();

  const today = getJakartaToday();
  const [statusFilter, setStatusFilter] = useState<'active' | 'all' | 'resolved'>('active');
  const [expandedAlertIds, setExpandedAlertIds] = useState<Record<string, boolean>>({});
  const [activeAiAlertId, setActiveAiAlertId] = useState<string | null>(null);
  const [selectedCoverageTab, setSelectedCoverageTab] = useState<
    'direct' | 'proxy' | 'manual' | 'stale' | null
  >(null);
  const aiSectionRefs = useRef<Record<string, HTMLDivElement | null>>({});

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
      return {
        directItems: [] as typeof activeIngredients,
        proxyItems: [] as typeof activeIngredients,
        manualItems: [] as typeof activeIngredients,
        staleManualItems: [] as typeof activeIngredients,
        avgCoveragePct: null as number | null,
      };
    }
    const usable = activeIngredients.filter((i) => !i.archivedAt);
    const directItems = usable.filter((i) => i.mappingType === 'direct' && i.confirmedAt);
    const proxyItems = usable.filter((i) => i.mappingType === 'proxy' && i.confirmedAt);
    const manualItems = usable.filter((i) => i.mappingType === 'manual');
    const staleManualItems = manualItems.filter((i) => {
      const latest = getLatestPriceEntry(activePriceEntries, i.id, activeBusiness.id);
      return isManualPriceStale(i, latest, today, activeBusiness.manualPriceStaleDays).isStale;
    });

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
      directItems,
      proxyItems,
      manualItems,
      staleManualItems,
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

  const toggleAlertExpanded = (alertId: string) => {
    setExpandedAlertIds((prev) => ({
      ...prev,
      [alertId]: !prev[alertId],
    }));
  };

  const scrollAlertAiIntoView = (alertId: string) => {
    window.requestAnimationFrame(() => {
      const el = aiSectionRefs.current[alertId];
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });
  };

  const handleOpenSavedAiExplanation = (alertId: string) => {
    setExpandedAlertIds((prev) => ({ ...prev, [alertId]: true }));
    scrollAlertAiIntoView(alertId);
  };

  const handleExplainAlert = async (alert: Alert) => {
    if (activeBusiness.mode === 'local' && !aiExternalConsent) {
      navigate('/app/asisten');
      return;
    }

    // Automatically open this card's detail section so loading & AI output appear in-place
    setExpandedAlertIds((prev) => ({ ...prev, [alert.id]: true }));
    setActiveAiAlertId(alert.id);
    scrollAlertAiIntoView(alert.id);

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

    const payload = {
      kind: 'risk_explanation' as const,
      question: `Jelaskan dampak perubahan harga ${alert.ingredientName} terhadap HPP dan margin produk ${top?.productName ?? ''} serta strategi mitigasi yang realistis.`,
      context,
    };

    const res = await runAiAnalysis(payload, { suppressResultToast: true });
    if (res) {
      saveRiskAiExplanation(alert.id, {
        alertId: alert.id,
        result: res,
        requestPayload: payload,
        explainedAt: res.generatedAt || new Date().toISOString(),
      });
      setActiveAiAlertId((curr) => (curr === alert.id ? null : curr));
      if (res.mode === 'ai_live') {
        pushToast(
          'success',
          `Risiko ${alert.ingredientName} telah dijelaskan oleh AI — lihat hasilnya di dalam detail kartu.`
        );
      } else {
        pushToast(
          'warning',
          `Asisten AI belum tersedia — menampilkan analisis otomatis untuk ${alert.ingredientName} di dalam detail kartu.`
        );
      }
      scrollAlertAiIntoView(alert.id);
    }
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

      {/* Compact Interactive Coverage Strip */}
      <Card className="p-3.5 sm:px-4 sm:py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Status pemantauan bahan baku">
            {(
              [
                {
                  key: 'direct' as const,
                  label: `Pantau Harga Pasar: ${coverageStats.directItems.length}`,
                  activeClass:
                    'border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-text)] ring-1 ring-[var(--success-border)]',
                  idleClass:
                    'border-[var(--success-border)]/60 bg-[var(--success-bg)]/60 text-[var(--success-text)] hover:bg-[var(--success-bg)]',
                  show: true,
                },
                {
                  key: 'proxy' as const,
                  label: `Pantau Tren Saja: ${coverageStats.proxyItems.length}`,
                  activeClass:
                    'border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-text)] ring-1 ring-[var(--warning-border)]',
                  idleClass:
                    'border-[var(--warning-border)]/60 bg-[var(--warning-bg)]/60 text-[var(--warning-text)] hover:bg-[var(--warning-bg)]',
                  show: coverageStats.proxyItems.length > 0,
                },
                {
                  key: 'manual' as const,
                  label: `Catat Manual: ${coverageStats.manualItems.length}`,
                  activeClass:
                    'border-[var(--border)] bg-[var(--nav-active-bg)] text-[var(--nav-active-fg)]',
                  idleClass:
                    'border-[var(--border)] bg-[var(--surface-muted)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]',
                  show: true,
                },
                {
                  key: 'stale' as const,
                  label: `Harga Manual Perlu Diperbarui: ${coverageStats.staleManualItems.length}`,
                  activeClass:
                    'border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-text)] ring-1 ring-[var(--danger-border)]',
                  idleClass:
                    'border-[var(--danger-border)]/60 bg-[var(--danger-bg)]/60 text-[var(--danger-text)] hover:bg-[var(--danger-bg)]',
                  show: coverageStats.staleManualItems.length > 0,
                },
              ] as const
            )
              .filter((pill) => pill.show)
              .map((pill) => {
                const isSelected = selectedCoverageTab === pill.key;
                return (
                  <button
                    key={pill.key}
                    type="button"
                    aria-expanded={isSelected}
                    data-testid={`coverage-pill-${pill.key}`}
                    onClick={() =>
                      setSelectedCoverageTab((curr) => (curr === pill.key ? null : pill.key))
                    }
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-all ${
                      isSelected ? pill.activeClass : pill.idleClass
                    }`}
                  >
                    <span>{pill.label}</span>
                    {isSelected ? (
                      <ChevronUp className="h-3 w-3 opacity-80" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-3 w-3 opacity-60" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[var(--foreground-muted)]">
            <span>
              Cakupan dipantau:{' '}
              <strong className="text-[var(--foreground)] tabular-nums">
                {formatPct(coverageStats.avgCoveragePct)}
              </strong>{' '}
              • Ambang:{' '}
              <strong className="text-[var(--foreground)] tabular-nums">
                ≥ {activeBusiness.priceAlertThresholdPct}%
              </strong>
            </span>
            <button
              type="button"
              aria-expanded={selectedCoverageTab !== null}
              data-testid="btn-toggle-coverage-info"
              onClick={() =>
                setSelectedCoverageTab((curr) => (curr !== null ? null : 'direct'))
              }
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-1 text-[11px] font-medium text-[var(--foreground-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
            >
              <Info className="h-3 w-3" aria-hidden="true" />
              {selectedCoverageTab !== null ? 'Tutup Info' : 'Info'}
            </button>
          </div>
        </div>

        {selectedCoverageTab !== null && (() => {
          const meta = {
            direct: {
              title: 'Pantau Harga Pasar',
              desc: `Bahan baku ini cocok langsung dengan data harga pangan PIHPS Bank Indonesia. Jika harga pasar naik ≥ ${activeBusiness.priceAlertThresholdPct}%, sistem otomatis menghitung proyeksi dampaknya ke HPP dan laba Anda.`,
              items: coverageStats.directItems,
              showCommodity: true,
            },
            proxy: {
              title: 'Pantau Tren Saja',
              desc: 'Bahan ini tidak ada persis di PIHPS, sehingga dihubungkan ke komoditas pasar terdekat sebagai patokan arah tren saja (tidak memproyeksikan angka rupiah HPP).',
              items: coverageStats.proxyItems,
              showCommodity: true,
            },
            manual: {
              title: 'Catat Manual',
              desc: 'Bahan ini tidak terhubung ke harga pasar otomatis. Peringatan muncul saat Anda mencatat perubahan harga beli atau penawaran pemasok yang signifikan.',
              items: coverageStats.manualItems,
              showCommodity: false,
            },
            stale: {
              title: 'Harga Manual Perlu Diperbarui',
              desc: `Catatan harga bahan manual berikut sudah lebih dari ${activeBusiness.manualPriceStaleDays} hari. Perbarui agar perhitungan HPP usaha tetap akurat.`,
              items: coverageStats.staleManualItems,
              showCommodity: false,
            },
          }[selectedCoverageTab];

          return (
            <div
              data-testid="coverage-detail-panel"
              className="mt-3 space-y-2.5 border-t border-[var(--border-subtle)] pt-3 text-xs"
            >
              <div className="space-y-1">
                <p className="font-semibold text-[var(--foreground)]">
                  {meta.title} ({meta.items.length} bahan)
                </p>
                <p className="leading-relaxed text-[var(--foreground-secondary)]">{meta.desc}</p>
              </div>

              {meta.items.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {meta.items.map((ing) => (
                    <span
                      key={ing.id}
                      className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-1 text-[11.5px] text-[var(--foreground)]"
                    >
                      <span className="font-medium">{ing.name}</span>
                      {meta.showCommodity && ing.commodityLabel ? (
                        <span className="text-[var(--foreground-muted)]">
                          → {ing.commodityLabel}
                        </span>
                      ) : (
                        <span className="text-[var(--foreground-muted)]">({ing.baseUnit})</span>
                      )}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-[11.5px] italic text-[var(--foreground-muted)]">
                  Belum ada bahan pada kategori ini.
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5 text-[11px] text-[var(--foreground-muted)]">
                <span>
                  Harga pasar dipantau saat aplikasi terbuka (bukan latar 24 jam). Harga beli aktual
                  usaha Anda tidak berubah otomatis.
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
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  data-testid="btn-coverage-manage-ingredients"
                  onClick={() => navigate('/app/bahan')}
                  className="h-7 px-2 text-[11.5px]"
                >
                  Kelola di Bahan &amp; Pembelian
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </Button>
              </div>
            </div>
          );
        })()}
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
        <div id="risk-alerts-section" className="space-y-3.5">
          {filteredAlerts.map((alert) => {
            const isMarket = alert.type === 'market_reference';
            const isExpanded = Boolean(expandedAlertIds[alert.id]);
            const savedAi = activeRiskAiExplanations[alert.id] ?? null;
            const isThisAlertLoading = aiSession.loading && activeAiAlertId === alert.id;
            const inlineAiError =
              !aiSession.loading && activeAiAlertId === alert.id ? aiSession.error : null;
            const showInlineAiSection = Boolean(isThisAlertLoading || inlineAiError || savedAi);

            const severityBorder =
              alert.severity === 'critical'
                ? 'border-l-[4px] border-l-[var(--danger)]'
                : alert.severity === 'warning'
                  ? 'border-l-[4px] border-l-[var(--warning)]'
                  : 'border-l-[4px] border-l-[var(--info)]';
            const changePctTone =
              alert.sourceSnapshot.changePct > 0
                ? 'text-[var(--danger-text)]'
                : alert.sourceSnapshot.changePct < 0
                  ? 'text-[var(--success-text)]'
                  : 'text-[var(--foreground-muted)]';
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

            const compactImpactPreview = (() => {
              if (!topImpact) return 'Belum ada produk resep yang memakai bahan ini.';
              const extraProducts =
                alert.productImpacts.length > 1
                  ? ` (+${alert.productImpacts.length - 1} produk lainnya)`
                  : '';
              if (topImpact.incomplete) {
                return `Terdampak: ${topImpact.productName} (belum dapat dihitung)${extraProducts}`;
              }
              if (topImpact.trendOnly) {
                return `Terdampak: ${topImpact.productName} (acuan perubahan harga)${extraProducts}`;
              }
              const dailyPart =
                topImpact.dailyProfitDeltaRp !== null
                  ? ` • ${formatRp(topImpact.dailyProfitDeltaRp, { showSign: true })}/hari`
                  : topImpact.deltaProfitPerPortionRp !== null
                    ? ` • ${formatRp(topImpact.deltaProfitPerPortionRp, { showSign: true })}/porsi`
                    : '';
              return `Dampak utama: ${topImpact.productName} • HPP ${formatRp(topImpact.oldHppRp)} → ${formatRp(topImpact.projectedHppRp)}${dailyPart}${extraProducts}`;
            })();

            const explainedTimeLabel = (() => {
              if (!savedAi?.explainedAt) return null;
              const d = new Date(savedAi.explainedAt);
              if (Number.isNaN(d.getTime())) return null;
              return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
            })();

            return (
              <Card
                key={alert.id}
                className={severityBorder}
                data-testid={`risk-alert-card-${alert.id}`}
              >
                {/* Compact Card Summary (Always Visible) */}
                <div className="space-y-3">
                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-1.5">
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
                          <span className={`tabular-nums ${changePctTone}`}>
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
                          {isMarket ? 'Harga Pasar (Proyeksi)' : 'Harga Beli Aktual'}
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
                        {isThisAlertLoading && (
                          <StatusBadge tone="accent" data-testid={`badge-ai-loading-${alert.id}`}>
                            AI sedang menganalisis...
                          </StatusBadge>
                        )}
                        {!isThisAlertLoading && savedAi && (
                          <StatusBadge tone="success" data-testid={`badge-ai-explained-${alert.id}`}>
                            <Sparkles className="mr-1 inline h-3 w-3" aria-hidden="true" />
                            Sudah dijelaskan AI
                          </StatusBadge>
                        )}
                      </div>

                      <p className="text-xs leading-relaxed text-[var(--foreground-muted)] tabular-nums">
                        <strong className="text-[var(--foreground)]">
                          {formatRp(alert.sourceSnapshot.previousPriceRp)}/{alert.sourceSnapshot.unit}
                        </strong>{' '}
                        →{' '}
                        <strong className="text-[var(--foreground)]">
                          {formatRp(alert.sourceSnapshot.currentPriceRp)}/{alert.sourceSnapshot.unit}
                        </strong>{' '}
                        • {alert.sourceSnapshot.source} ({alert.sourceSnapshot.regionLabel}) •{' '}
                        {formatDateId(alert.sourceSnapshot.currentDate)}
                      </p>

                      <p className="text-xs font-medium text-[var(--foreground-secondary)] tabular-nums">
                        {compactImpactPreview}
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

                  {/* Compact Card Action Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant={isExpanded ? 'secondary' : 'primary'}
                        aria-expanded={isExpanded}
                        data-testid={`btn-toggle-alert-detail-${alert.id}`}
                        onClick={() => toggleAlertExpanded(alert.id)}
                      >
                        {isExpanded ? (
                          <>
                            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                            Tutup Detail
                          </>
                        ) : (
                          <>
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                            Detail
                          </>
                        )}
                      </Button>

                      {savedAi && !isExpanded ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          data-testid={`btn-view-ai-explanation-${alert.id}`}
                          onClick={() => handleOpenSavedAiExplanation(alert.id)}
                        >
                          <Sparkles
                            className="h-3.5 w-3.5 text-[var(--primary-text)]"
                            aria-hidden="true"
                          />
                          Lihat Penjelasan AI
                        </Button>
                      ) : !savedAi ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          data-testid={`btn-explain-risk-${alert.id}`}
                          onClick={() => void handleExplainAlert(alert)}
                          disabled={aiSession.loading}
                        >
                          <Bot
                            className="h-3.5 w-3.5 text-[var(--primary-text)]"
                            aria-hidden="true"
                          />
                          Jelaskan Risiko Ini
                        </Button>
                      ) : null}
                    </div>

                    {alert.productImpacts.length > 0 && !isExpanded && (
                      <span className="text-[11px] text-[var(--foreground-muted)]">
                        {alert.productImpacts.length} produk terdampak
                      </span>
                    )}
                  </div>
                </div>

                {/* Expandable Detail Panel Inside This Card */}
                {isExpanded && (
                  <div
                    className="mt-4 space-y-4 border-t border-[var(--border)] pt-4"
                    data-testid={`alert-detail-panel-${alert.id}`}
                  >
                    <div className="space-y-2">
                      <p className="text-xs leading-relaxed text-[var(--foreground-muted)] tabular-nums">
                        Perbandingan harga: {formatDateId(alert.sourceSnapshot.previousDate)} (
                        <strong className="text-[var(--foreground)]">
                          {formatRp(alert.sourceSnapshot.previousPriceRp)}/{alert.sourceSnapshot.unit}
                        </strong>
                        ) → {formatDateId(alert.sourceSnapshot.currentDate)} (
                        <strong className="text-[var(--foreground)]">
                          {formatRp(alert.sourceSnapshot.currentPriceRp)}/{alert.sourceSnapshot.unit}
                        </strong>
                        )
                        {alert.sourceSnapshot.sevenDayChangePct != null && (
                          <>
                            {' '}
                            • Kumulatif 7 hari:{' '}
                            <strong className="text-[var(--foreground)]">
                              {formatPct(alert.sourceSnapshot.sevenDayChangePct, { showSign: true })}
                            </strong>
                          </>
                        )}
                        {isMarket && ' • Proyeksi (HPP aktual belum berubah)'}
                      </p>
                      <p className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-2 text-xs leading-relaxed text-[var(--foreground-secondary)]">
                        <strong className="text-[var(--foreground)]">{priorityTitle}</strong> —{' '}
                        {priorityExplanation}
                      </p>
                    </div>

                    {/* Product Impacts */}
                    <div className="space-y-3">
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

                    {/* Resolution Actions + Simulator */}
                    <div className="flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-3.5">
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

                    {/* Inline AI Explanation Area (Right Inside This Alert's Detail Panel) */}
                    {showInlineAiSection && (
                      <div
                        ref={(el) => {
                          aiSectionRefs.current[alert.id] = el;
                        }}
                        data-testid={`alert-ai-section-${alert.id}`}
                        className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3.5"
                      >
                        {!isThisAlertLoading && savedAi && (
                          <div
                            role="status"
                            data-testid={`alert-ai-explained-notice-${alert.id}`}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[var(--success-border)] bg-[var(--success-bg)] px-3.5 py-2 text-xs text-[var(--success-text)]"
                          >
                            <span className="flex items-center gap-1.5 font-medium">
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              Risiko ini telah dijelaskan oleh AI
                              {explainedTimeLabel ? ` (${explainedTimeLabel} WIB)` : ''}.
                            </span>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={aiSession.loading}
                              onClick={() => void handleExplainAlert(alert)}
                              className="h-7 px-2 text-xs"
                            >
                              <RefreshCw className="h-3 w-3" aria-hidden="true" />
                              Perbarui Analisis
                            </Button>
                          </div>
                        )}

                        <AiAnalysisResultView
                          result={isThisAlertLoading ? null : (savedAi?.result ?? null)}
                          requestPayload={
                            isThisAlertLoading
                              ? aiSession.lastRequestPayload
                              : (savedAi?.requestPayload ?? aiSession.lastRequestPayload)
                          }
                          loading={isThisAlertLoading}
                          error={inlineAiError}
                          collapsibleDetails
                          contextQuery={{
                            productId: alert.productImpacts[0]?.productId,
                            alertId: alert.id,
                          }}
                          onCancel={() => {
                            cancelAiAnalysis();
                            setActiveAiAlertId(null);
                          }}
                          onRetry={() => void handleExplainAlert(alert)}
                        />
                      </div>
                    )}
                  </div>
                )}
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

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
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
              <div className="col-span-2 sm:col-span-1">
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

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
