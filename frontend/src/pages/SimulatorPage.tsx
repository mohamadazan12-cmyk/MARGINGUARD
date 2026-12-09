import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Bot, Lock, RotateCcw, Save, Table2, Trash2 } from 'lucide-react';
import { useApp } from '../app/AppProvider';
import {
  buildProfitVsVolumeSeries,
  createFrozenBaseline,
  evaluateScenarioCandidates,
} from '../domain/simulator';
import { calculateProductHpp } from '../domain/hpp';
import { buildBusinessAiContext } from '../domain/aiContextBuilder';
import {
  CALCULATION_VERSION,
  type Scenario,
  type ScenarioBaselineSnapshot,
  type ScenarioCandidateInput,
  type ScenarioObjective,
} from '../domain/types';
import { formatDateId, formatPct, formatRp, generateId } from '../lib/format';
import {
  Button,
  Card,
  EmptyState,
  InlineAlert,
  Modal,
  PageHeader,
  Skeleton,
  StatusBadge,
  TickMeter,
} from '../components/ui';
import { AiAnalysisResultView } from '../components/AiExplainDrawer';

const SimulatorSensitivityChart = lazy(() =>
  import('../components/charts/SimulatorSensitivityChart').then((m) => ({
    default: m.SimulatorSensitivityChart,
  }))
);

function NumericDraftInput({
  value,
  onValueChange,
  min = 0,
  step = 1,
  ariaLabel,
  className = '',
  invalid = false,
}: {
  value: number;
  onValueChange: (nextVal: number) => void;
  min?: number;
  step?: number;
  ariaLabel: string;
  className?: string;
  invalid?: boolean;
}) {
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  return (
    <input
      aria-label={ariaLabel}
      aria-invalid={invalid || undefined}
      type="number"
      min={min}
      step={step}
      value={focused ? draft : String(value)}
      onFocus={() => {
        setFocused(true);
        setDraft(String(value));
      }}
      onBlur={() => {
        setFocused(false);
        const parsed = Number(draft);
        if (draft.trim() === '' || !Number.isFinite(parsed)) {
          setDraft(String(value));
        } else {
          onValueChange(parsed);
        }
      }}
      onChange={(e) => {
        const nextStr = e.target.value;
        setDraft(nextStr);
        if (nextStr.trim() === '') {
          onValueChange(0);
          return;
        }
        const parsed = Number(nextStr);
        if (Number.isFinite(parsed)) {
          onValueChange(parsed);
        }
      }}
      className={className}
    />
  );
}

function buildDefaultCandidates(
  baseline: ScenarioBaselineSnapshot,
  primaryIngredientId?: string,
  riskStressPct = 20,
  riskIngredientName?: string
): ScenarioCandidateInput[] {
  const drop5Vol = Math.max(0, baseline.dailyVolume - 5);
  const clampedStress = Math.max(-30, Math.min(50, Math.round(riskStressPct)));
  return [
    {
      id: 'cand-1',
      label: 'Opsi A: Naik Harga (+Rp1.000)',
      sellingPriceRp: baseline.sellingPriceRp + 1000,
      dailyVolume: drop5Vol,
      dailyOperatingExpenseRp: baseline.dailyOperatingExpenseRp,
      ingredientPriceAdjustmentsPct: {},
      manualHppOverrideRp: null,
    },
    {
      id: 'cand-2',
      label: riskIngredientName
        ? `Opsi B: Pertahankan Harga (${riskIngredientName} ${clampedStress > 0 ? '+' : ''}${clampedStress}%)`
        : `Opsi B: Pertahankan Harga (Kenaikan Bahan +${clampedStress}%)`,
      sellingPriceRp: baseline.sellingPriceRp,
      dailyVolume: baseline.dailyVolume,
      dailyOperatingExpenseRp: baseline.dailyOperatingExpenseRp,
      ingredientPriceAdjustmentsPct: primaryIngredientId
        ? { [primaryIngredientId]: clampedStress }
        : {},
      manualHppOverrideRp: null,
    },
  ];
}

export function SimulatorPage() {
  const {
    activeBusiness,
    activeIngredients,
    activePriceEntries,
    activeProducts,
    activeRecipeItems,
    activeExpenses,
    activeAlerts,
    activeObservations,
    activeScenarios,
    saveScenario,
    deleteScenario,
    pushToast,
    aiSession,
    aiExternalConsent,
    activeDataFingerprint,
    cancelAiAnalysis,
    runAiAnalysis,
  } = useApp();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const usableProducts = useMemo(
    () => activeProducts.filter((p) => !p.archivedAt),
    [activeProducts]
  );

  const queryProdId = searchParams.get('productId');
  const queryAlertId = searchParams.get('alertId');
  const linkedAlert = useMemo(
    () => (queryAlertId ? activeAlerts.find((a) => a.id === queryAlertId) ?? null : null),
    [queryAlertId, activeAlerts]
  );
  const [selectedProdId, setSelectedProdId] = useState<string>(
    queryProdId && usableProducts.some((p) => p.id === queryProdId)
      ? queryProdId
      : linkedAlert?.productImpacts[0]?.productId &&
          usableProducts.some((p) => p.id === linkedAlert.productImpacts[0]?.productId)
        ? linkedAlert.productImpacts[0].productId
        : usableProducts[0]?.id ?? ''
  );

  const selectedProduct =
    usableProducts.find((p) => p.id === selectedProdId) ?? usableProducts[0] ?? null;

  const inferredDailyOpex = useMemo(() => {
    const opexEntries = activeExpenses.filter((e) => e.type === 'operating');
    if (opexEntries.length === 0) return '';
    const latest = [...opexEntries].sort((a, b) => b.date.localeCompare(a.date))[0];
    return latest ? String(latest.amountRp) : '';
  }, [activeExpenses]);

  const [baseVolStr, setBaseVolStr] = useState<string>(
    selectedProduct?.assumedDailyVolume != null ? String(selectedProduct.assumedDailyVolume) : ''
  );
  const [baseOpexStr, setBaseOpexStr] = useState<string>(inferredDailyOpex || '0');
  const [objective, setObjective] = useState<ScenarioObjective>('max_operating_profit');
  const [scenarioTitle, setScenarioTitle] = useState('');
  const [baseline, setBaseline] = useState<ScenarioBaselineSnapshot | null>(null);
  const [baselineErr, setBaselineErr] = useState<string | null>(null);
  const [confirmRelockOpen, setConfirmRelockOpen] = useState(false);
  const [deleteScenarioTarget, setDeleteScenarioTarget] = useState<Scenario | null>(null);
  const [candidates, setCandidates] = useState<ScenarioCandidateInput[]>([]);
  const [showTable, setShowTable] = useState(false);

  useEffect(() => {
    const first = usableProducts[0] ?? null;
    setSelectedProdId(
      queryProdId && usableProducts.some((p) => p.id === queryProdId)
        ? queryProdId
        : first?.id ?? ''
    );
    setBaseline(null);
    setCandidates([]);
    setBaselineErr(null);
  }, [activeBusiness?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!selectedProduct) return;
    setBaseVolStr(
      selectedProduct.assumedDailyVolume != null ? String(selectedProduct.assumedDailyVolume) : ''
    );
    setBaseOpexStr(inferredDailyOpex || '0');
    setBaseline(null);
    setCandidates([]);
  }, [selectedProduct?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const productRecipeItems = useMemo(
    () =>
      selectedProduct
        ? activeRecipeItems.filter((r) => r.productId === selectedProduct.id)
        : [],
    [selectedProduct, activeRecipeItems]
  );

  const productIngredients = useMemo(() => {
    const ids = new Set(productRecipeItems.map((r) => r.ingredientId));
    return activeIngredients.filter((i) => ids.has(i.id));
  }, [productRecipeItems, activeIngredients]);

  const currentHppCalc = useMemo(() => {
    if (!selectedProduct) return null;
    return calculateProductHpp(
      selectedProduct,
      activeRecipeItems,
      activeIngredients,
      activePriceEntries
    );
  }, [selectedProduct, activeRecipeItems, activeIngredients, activePriceEntries]);

  const results = useMemo(() => {
    if (!baseline || !selectedProduct || candidates.length === 0) return [];
    return evaluateScenarioCandidates({
      baseline,
      candidates,
      objective,
      product: selectedProduct,
      recipeItems: activeRecipeItems,
      ingredients: activeIngredients,
      priceEntries: activePriceEntries,
    });
  }, [
    baseline,
    candidates,
    objective,
    selectedProduct,
    activeRecipeItems,
    activeIngredients,
    activePriceEntries,
  ]);

  const chartSeries = useMemo(() => {
    if (!baseline || results.length === 0) return [];
    return buildProfitVsVolumeSeries(baseline, results);
  }, [baseline, results]);

  if (!activeBusiness) return null;

  const commitLockBaseline = () => {
    setBaselineErr(null);
    if (!selectedProduct) return;
    if (baseVolStr.trim() === '') {
      setBaselineErr('Masukkan asumsi volume harian secara eksplisit sebelum mengunci kondisi awal.');
      return;
    }
    const vol = Number(baseVolStr);
    const opex = baseOpexStr.trim() === '' ? 0 : Number(baseOpexStr);

    const res = createFrozenBaseline({
      product: selectedProduct,
      recipeItems: activeRecipeItems,
      ingredients: activeIngredients,
      priceEntries: activePriceEntries,
      dailyVolume: vol,
      dailyOperatingExpenseRp: opex,
      targetMarginPct: selectedProduct.targetMarginPct ?? activeBusiness.targetMarginPct ?? null,
      horizonDays: 1,
    });

    if (!res.ok) {
      setBaselineErr(res.error);
      return;
    }

    setBaseline(res.baseline);
    const primaryIng =
      (linkedAlert
        ? productIngredients.find((i) => i.id === linkedAlert.ingredientId)
        : undefined) ??
      productIngredients.find((i) => i.mappingType === 'direct') ??
      productIngredients[0];
    setCandidates(
      buildDefaultCandidates(
        res.baseline,
        primaryIng?.id,
        linkedAlert ? linkedAlert.sourceSnapshot.changePct : 20,
        linkedAlert?.ingredientName
      )
    );
    setScenarioTitle(
      linkedAlert
        ? `Simulasi Solusi ${selectedProduct.name} (${linkedAlert.ingredientName})`
        : `Simulasi ${selectedProduct.name}`
    );
    setConfirmRelockOpen(false);
    pushToast(
      'success',
      'Simulasi selesai. Hasil ini merupakan perkiraan dan tidak mengubah data usaha Anda.'
    );
  };

  const handleLockBaseline = () => {
    if (baseline) {
      setConfirmRelockOpen(true);
      return;
    }
    commitLockBaseline();
  };

  const updateCandidate = (
    candId: string,
    updater: (prev: ScenarioCandidateInput) => ScenarioCandidateInput
  ) => {
    setCandidates((prev) => prev.map((c) => (c.id === candId ? updater(c) : c)));
  };

  const handleSaveScenario = () => {
    if (!baseline || !selectedProduct || results.length === 0) return;
    const invalidCandidate = candidates.find(
      (c) => !Number.isFinite(c.sellingPriceRp) || c.sellingPriceRp <= 0
    );
    if (invalidCandidate) {
      pushToast(
        'error',
        `Harga jual pada "${invalidCandidate.label}" harus lebih dari Rp0 sebelum disimpan.`
      );
      return;
    }
    const scenario: Scenario = {
      id: generateId('scen'),
      businessId: activeBusiness.id,
      productId: selectedProduct.id,
      productNameSnapshot: selectedProduct.name,
      title: scenarioTitle.trim() || `Simulasi ${selectedProduct.name}`,
      objective,
      baselineSnapshot: baseline,
      candidates,
      results,
      calculationVersion: CALCULATION_VERSION,
      createdAt: new Date().toISOString(),
    };
    saveScenario(scenario);
  };

  const handleAiCompare = () => {
    if (!baseline || results.length === 0) return;
    if (activeBusiness.mode === 'local' && !aiExternalConsent) {
      pushToast(
        'warning',
        'Aktifkan persetujuan Asisten AI terlebih dahulu untuk membandingkan skenario.'
      );
      navigate('/app/asisten');
      return;
    }
    const productCalcs = activeProducts
      .filter((p) => !p.archivedAt)
      .map((p) => calculateProductHpp(p, activeRecipeItems, activeIngredients, activePriceEntries));

    const context = buildBusinessAiContext({
      kind: 'scenario_comparison',
      business: activeBusiness,
      dataFingerprint: activeDataFingerprint,
      entityId: baseline.productId,
      period: { label: `Simulasi ${baseline.horizonDays} hari (harian)` },
      productCalcs,
      ingredients: activeIngredients,
      priceEntries: activePriceEntries,
      alerts: activeAlerts,
      observations: activeObservations,
      scenarioContext: { baseline, results },
    });

    void runAiAnalysis({
      kind: 'scenario_comparison',
      question: `Bandingkan skenario simulasi untuk ${baseline.productName} terhadap kondisi awal terkunci dan jelaskan minimal penjualan serta risikonya.`,
      context,
    });
  };

  const handleLoadSaved = (scen: Scenario) => {
    setSelectedProdId(scen.productId);
    setBaseline(scen.baselineSnapshot);
    setCandidates(scen.candidates);
    setObjective(scen.objective);
    setScenarioTitle(scen.title);
    pushToast('info', `Skenario "${scen.title}" berhasil dimuat.`);
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <div className="mg-page-enter space-y-5">
      <PageHeader
        title="Simulasi Bisnis (Decision Simulator)"
        subtitle="Uji perubahan harga jual, kenaikan harga bahan, dan jumlah penjualan terhadap kondisi awal tanpa mengubah data usaha Anda."
      />

      {linkedAlert && (
        <InlineAlert
          tone="warning"
          title={`Membawa Konteks Risiko dari Profit Risk Radar: ${linkedAlert.ingredientName} (${linkedAlert.sourceSnapshot.changePct > 0 ? '+' : ''}${linkedAlert.sourceSnapshot.changePct.toFixed(1).replace('.', ',')}%)`}
        >
          Produk, bahan terdampak, dan persentase perubahan harga telah disiapkan otomatis. Klik{' '}
          <strong>Kunci Kondisi Awal</strong> untuk langsung membandingkan skenario solusi tanpa
          mengetik ulang.
        </InlineAlert>
      )}

      {usableProducts.length === 0 ? (
        <EmptyState
          title="Belum ada produk untuk disimulasikan"
          description="Buat minimal satu produk dengan HPP lengkap di halaman Produk & Resep terlebih dahulu."
          action={<Button onClick={() => navigate('/app/produk')}>Buka Produk &amp; Resep</Button>}
        />
      ) : (
        <>
          {/* Step 1: Select Product & Lock Baseline */}
          <div id="simulator-form-section">
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[var(--foreground)]">
                1. Tetapkan &amp; Kunci Kondisi Awal
              </h2>
              {baseline && (
                <StatusBadge tone="accent">
                  Kondisi Awal Terkunci ({baseline.productName})
                </StatusBadge>
              )}
            </div>

            {baselineErr && <InlineAlert tone="danger">{baselineErr}</InlineAlert>}

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label
                  htmlFor="sim-prod"
                  className="block text-xs font-semibold text-[var(--foreground-secondary)]"
                >
                  Produk
                </label>
                <select
                  id="sim-prod"
                  value={selectedProduct?.id ?? ''}
                  onChange={(e) => setSelectedProdId(e.target.value)}
                  className="mg-select mt-1.5 px-3 py-2"
                >
                  {usableProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="sim-base-vol"
                  className="block text-xs font-semibold text-[var(--foreground-secondary)]"
                >
                  Asumsi Volume Harian (porsi) *
                </label>
                <input
                  id="sim-base-vol"
                  type="number"
                  min="0"
                  step="1"
                  value={baseVolStr}
                  onChange={(e) => setBaseVolStr(e.target.value)}
                  placeholder="Contoh: 60"
                  className="mg-input mt-1.5 px-3 py-2"
                />
              </div>
              <div>
                <label
                  htmlFor="sim-base-opex"
                  className="block text-xs font-semibold text-[var(--foreground-secondary)]"
                >
                  Biaya Operasional / Hari (Rp)
                </label>
                <input
                  id="sim-base-opex"
                  type="number"
                  min="0"
                  step="1"
                  value={baseOpexStr}
                  onChange={(e) => setBaseOpexStr(e.target.value)}
                  placeholder="Contoh: 50000"
                  className="mg-input mt-1.5 px-3 py-2"
                />
              </div>
              <div>
                <label
                  htmlFor="sim-obj"
                  className="block text-xs font-semibold text-[var(--foreground-secondary)]"
                >
                  Prioritas Pemeringkatan
                </label>
                <select
                  id="sim-obj"
                  value={objective}
                  onChange={(e) => setObjective(e.target.value as ScenarioObjective)}
                  className="mg-select mt-1.5 px-3 py-2"
                >
                  <option value="max_operating_profit">Laba Operasional Tertinggi</option>
                  <option value="maintain_price">Pertahankan Harga Jual</option>
                  <option value="target_margin">Capai Target Margin</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3.5 py-2.5 text-xs text-[var(--foreground-secondary)]">
              <span className="tabular-nums">
                Data aktual saat ini: Harga jual{' '}
                <strong className="text-[var(--foreground)]">
                  {formatRp(selectedProduct?.sellingPriceRp)}
                </strong>{' '}
                • HPP terakhir{' '}
                <strong className="text-[var(--foreground)]">
                  {currentHppCalc?.status === 'complete'
                    ? formatRp(currentHppCalc.hppPerPortionRp)
                    : 'HPP belum lengkap'}
                </strong>
              </span>
              <Button
                size="sm"
                onClick={handleLockBaseline}
                disabled={currentHppCalc?.status !== 'complete'}
                data-testid="btn-lock-baseline"
              >
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                {baseline ? 'Kunci Ulang Kondisi Awal' : 'Kunci Kondisi Awal & Mulai Simulasi'}
              </Button>
            </div>
          </Card>
          </div>

          {/* Step 2: Baseline vs Candidate Scenarios */}
          {baseline && (
            <>
              {/* Frozen Baseline Summary (Oritics Midnight Spotlight + Inverted TickMeter) */}
              <div className="mg-spotlight-card space-y-4 rounded-[20px] p-5 sm:p-6">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <span className="inline-flex items-center rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-white">
                      Kondisi Awal Terkunci • Resep v{baseline.recipeVersion}
                    </span>
                    <h2 className="mt-2 text-lg font-semibold tracking-tight text-white">
                      {baseline.productName}
                    </h2>
                    <p className="mt-0.5 text-xs text-[var(--spotlight-muted)]">
                      Seluruh skenario dibandingkan pada patokan kondisi awal yang identik tanpa
                      mengubah transaksi nyata.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-4 text-xs tabular-nums sm:flex sm:flex-wrap sm:gap-6">
                    <div>
                      <span className="text-[var(--spotlight-muted)]">Harga / HPP</span>
                      <p className="mg-kpi-num mt-0.5 text-[15px] font-medium text-white">
                        {formatRp(baseline.sellingPriceRp)} / {formatRp(baseline.hppPerPortionRp)}
                      </p>
                    </div>
                    <div>
                      <span className="text-[var(--spotlight-muted)]">Volume / Biaya Ops</span>
                      <p className="mg-kpi-num mt-0.5 text-[15px] font-medium text-white">
                        {baseline.dailyVolume} porsi / {formatRp(baseline.dailyOperatingExpenseRp)}
                      </p>
                    </div>
                    <div>
                      <span className="text-[var(--spotlight-muted)]">Margin Kotor</span>
                      <p className="mg-kpi-num mt-0.5 text-[15px] font-medium text-white">
                        {formatPct(baseline.grossMarginPct)}
                      </p>
                    </div>
                    <div>
                      <span className="text-[var(--spotlight-muted)]">Laba Ops Kondisi Awal</span>
                      <p
                        data-testid="baseline-operating-profit"
                        className="mg-kpi-num mt-0.5 text-xl font-normal text-white"
                      >
                        {formatRp(baseline.operatingProfitRp)}
                      </p>
                    </div>
                  </div>
                </div>
                <div className="space-y-1.5 border-t border-white/15 pt-3.5">
                  <div className="flex items-center justify-between text-[11px] text-[var(--spotlight-muted)] tabular-nums">
                    <span>Skala Margin Kondisi Awal</span>
                    <span className="font-medium text-white">
                      {formatPct(baseline.grossMarginPct)}
                      {baseline.targetMarginPct != null
                        ? ` (Target ${baseline.targetMarginPct}%)`
                        : ''}
                    </span>
                  </div>
                  <TickMeter
                    inverted
                    percent={baseline.grossMarginPct ?? 0}
                    targetPct={baseline.targetMarginPct}
                    ticks={34}
                    heightClass="h-4"
                  />
                </div>
              </div>

              {/* Candidate Scenario Cards */}
              <div id="simulator-results-section" className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-[var(--foreground)]">
                  2. Bandingkan Skenario ({candidates.length}/3)
                </h2>
                <div className="flex flex-wrap gap-2">
                  {candidates.length < 3 && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        setCandidates((prev) => [
                          ...prev,
                          {
                            id: `cand-${Date.now()}`,
                            label: `Opsi ${String.fromCharCode(65 + prev.length)}`,
                            sellingPriceRp: baseline.sellingPriceRp,
                            dailyVolume: baseline.dailyVolume,
                            dailyOperatingExpenseRp: baseline.dailyOperatingExpenseRp,
                            ingredientPriceAdjustmentsPct: {},
                            manualHppOverrideRp: null,
                          },
                        ])
                      }
                    >
                      + Tambah Skenario
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      const primaryIng =
                        productIngredients.find((i) => i.mappingType === 'direct') ??
                        productIngredients[0];
                      setCandidates(buildDefaultCandidates(baseline, primaryIng?.id));
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Reset Draft
                  </Button>
                </div>
              </div>

              <div className="grid gap-4 lg:grid-cols-3">
                {candidates.map((cand, idx) => {
                  const res = results.find((r) => r.candidateId === cand.id);

                  return (
                    <Card
                      key={cand.id}
                      className={`flex flex-col justify-between space-y-4 ${
                        res?.rank === 1 ? 'border-[var(--primary-soft-border)] ring-1 ring-[var(--primary-soft)]' : ''
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <input
                            aria-label={`Nama skenario ${idx + 1}`}
                            type="text"
                            value={cand.label}
                            onChange={(e) =>
                              updateCandidate(cand.id, (p) => ({ ...p, label: e.target.value }))
                            }
                            className="mg-input px-2.5 py-1.5 text-sm font-semibold"
                          />
                          {res && (
                            <StatusBadge tone={res.rank === 1 ? 'accent' : 'neutral'}>
                              #{res.rank}
                            </StatusBadge>
                          )}
                          {candidates.length > 1 && (
                            <button
                              type="button"
                              aria-label="Hapus skenario"
                              onClick={() =>
                                setCandidates((prev) => prev.filter((c) => c.id !== cand.id))
                              }
                              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--foreground-muted)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger-text)]"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-2.5 text-xs">
                          <div>
                            <label className="block font-medium text-[var(--foreground-secondary)]">
                              Harga Jual (Rp)
                            </label>
                            <NumericDraftInput
                              ariaLabel={`Harga jual ${cand.label}`}
                              min={1}
                              step={500}
                              value={cand.sellingPriceRp}
                              invalid={cand.sellingPriceRp <= 0}
                              onValueChange={(nextVal) =>
                                updateCandidate(cand.id, (p) => ({
                                  ...p,
                                  sellingPriceRp: nextVal,
                                }))
                              }
                              className="mg-input mt-1 px-2.5 py-1.5"
                            />
                            {cand.sellingPriceRp <= 0 && (
                              <p
                                role="alert"
                                className="mt-1 text-[11px] font-medium text-[var(--danger-text)]"
                              >
                                Harga jual harus lebih dari Rp0.
                              </p>
                            )}
                          </div>
                          <div>
                            <label className="block font-medium text-[var(--foreground-secondary)]">
                              Perkiraan Terjual / Hari
                            </label>
                            <NumericDraftInput
                              ariaLabel={`Volume harian ${cand.label}`}
                              min={0}
                              step={1}
                              value={cand.dailyVolume}
                              onValueChange={(nextVal) =>
                                updateCandidate(cand.id, (p) => ({
                                  ...p,
                                  dailyVolume: Math.max(0, Math.round(nextVal)),
                                }))
                              }
                              className="mg-input mt-1 px-2.5 py-1.5"
                            />
                          </div>
                        </div>

                        <div className="text-xs">
                          <label className="block font-medium text-[var(--foreground-secondary)]">
                            Biaya Operasional / Hari (Rp)
                          </label>
                          <NumericDraftInput
                            ariaLabel={`Biaya operasional ${cand.label}`}
                            min={0}
                            step={5000}
                            value={cand.dailyOperatingExpenseRp}
                            onValueChange={(nextVal) =>
                              updateCandidate(cand.id, (p) => ({
                                ...p,
                                dailyOperatingExpenseRp: Math.max(0, nextVal),
                              }))
                            }
                            className="mg-input mt-1 px-2.5 py-1.5"
                          />
                        </div>

                        {/* Simulasi Kenaikan Harga Bahan (Section 14) */}
                        {productIngredients.length > 0 && cand.manualHppOverrideRp === null && (
                          <div className="space-y-2.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3 text-xs">
                            <div>
                              <p className="font-semibold text-[var(--foreground)]">
                                Simulasi Kenaikan Harga Bahan
                              </p>
                              <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--foreground-muted)]">
                                Coba lihat bagaimana keuntungan usaha Anda berubah apabila harga bahan baku mengalami kenaikan.
                              </p>
                            </div>
                            {productIngredients.slice(0, 3).map((ing) => {
                              const pct = cand.ingredientPriceAdjustmentsPct[ing.id] ?? 0;
                              const baseUnitPrice = baseline.ingredientUnitPrices[ing.id];
                              const simUnitPrice =
                                baseUnitPrice !== undefined
                                  ? Math.round(baseUnitPrice * (1 + pct / 100))
                                  : null;
                              return (
                                <div key={ing.id} className="space-y-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="truncate font-medium text-[var(--foreground-secondary)]">
                                      {ing.name}
                                    </span>
                                    <span className="font-semibold text-[var(--foreground)] tabular-nums">
                                      {pct > 0 ? `+${pct}%` : `${pct}%`}
                                    </span>
                                  </div>
                                  {baseUnitPrice !== undefined && simUnitPrice !== null && (
                                    <p className="text-[11px] text-[var(--foreground-muted)] tabular-nums">
                                      Harga bahan: {formatRp(baseUnitPrice)}/{ing.baseUnit} →{' '}
                                      <strong className="text-[var(--foreground)]">
                                        {formatRp(simUnitPrice)}/{ing.baseUnit}
                                      </strong>
                                    </p>
                                  )}
                                  <input
                                    aria-label={`Simulasi kenaikan harga ${ing.name} untuk ${cand.label}`}
                                    type="range"
                                    min={-30}
                                    max={30}
                                    step={5}
                                    value={pct}
                                    onChange={(e) => {
                                      const val = Number(e.target.value);
                                      updateCandidate(cand.id, (p) => ({
                                        ...p,
                                        ingredientPriceAdjustmentsPct: {
                                          ...p.ingredientPriceAdjustmentsPct,
                                          [ing.id]: val,
                                        },
                                      }));
                                    }}
                                    className="w-full cursor-pointer accent-[var(--primary)]"
                                  />
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Optional explicit manual HPP override */}
                        <div className="text-xs">
                          <label className="flex cursor-pointer items-center gap-1.5 text-[var(--foreground-muted)]">
                            <input
                              type="checkbox"
                              checked={cand.manualHppOverrideRp !== null}
                              onChange={(e) =>
                                updateCandidate(cand.id, (p) => ({
                                  ...p,
                                  manualHppOverrideRp: e.target.checked
                                    ? baseline.hppPerPortionRp
                                    : null,
                                }))
                              }
                            />
                            Masukkan biaya produksi (HPP) manual
                          </label>
                          {cand.manualHppOverrideRp != null && (
                            <NumericDraftInput
                              ariaLabel={`HPP manual ${cand.label}`}
                              min={0}
                              step={100}
                              value={cand.manualHppOverrideRp}
                              onValueChange={(nextVal) =>
                                updateCandidate(cand.id, (p) => ({
                                  ...p,
                                  manualHppOverrideRp: Math.max(0, nextVal),
                                }))
                              }
                              className="mg-input mt-1.5 px-2.5 py-1.5"
                            />
                          )}
                        </div>
                      </div>

                      {/* Computed Result & Minimal Sales Volume */}
                      {res && (
                        <div
                          data-testid={`scenario-result-${idx}`}
                          className="space-y-2.5 border-t border-[var(--border)] pt-3 text-xs tabular-nums"
                        >
                          {res.warnings.map((w, wi) => (
                            <InlineAlert key={wi} tone="danger">
                              {w}
                            </InlineAlert>
                          ))}

                          <div className="grid grid-cols-2 gap-2.5">
                            <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3">
                              <span className="text-[var(--foreground-muted)]">Biaya Produksi (HPP)</span>
                              <p className="mg-kpi-num mt-1 text-[16px] font-medium text-[var(--foreground)]">
                                {formatRp(res.hppPerPortionRp)}
                              </p>
                              <p className="mt-0.5 text-[11px] text-[var(--foreground-muted)]">
                                {res.hppPerPortionRp === baseline.hppPerPortionRp
                                  ? 'Sama dengan kondisi awal'
                                  : `${formatRp(res.hppPerPortionRp - baseline.hppPerPortionRp, { showSign: true })} vs awal`}
                              </p>
                            </div>
                            <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3">
                              <span className="text-[var(--foreground-muted)]">
                                Keuntungan / Porsi
                              </span>
                              <p className="mg-kpi-num mt-1 text-[16px] font-medium text-[var(--foreground)]">
                                {formatRp(res.sellingPriceRp - res.hppPerPortionRp)}
                              </p>
                              <p className="mt-0.5 text-[11px] text-[var(--foreground-muted)]">
                                {formatPct(res.grossMarginPct)} (
                                {formatRp(
                                  res.sellingPriceRp -
                                    res.hppPerPortionRp -
                                    baseline.grossProfitPerPortionRp,
                                  { showSign: true }
                                )}
                                )
                              </p>
                            </div>
                            <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3">
                              <span className="text-[var(--foreground-muted)]">
                                Estimasi Laba / Hari
                              </span>
                              <p
                                className={`mg-kpi-num mt-1 text-[17px] font-medium ${
                                  res.operatingProfitRp < 0
                                    ? 'text-[var(--danger-text)]'
                                    : 'text-[var(--success-text)]'
                                }`}
                              >
                                {formatRp(res.operatingProfitRp)}
                              </p>
                            </div>
                            <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3">
                              <span className="text-[var(--foreground-muted)]">
                                Selisih vs Kondisi Awal
                              </span>
                              <p
                                className={`mg-kpi-num mt-1 text-[17px] font-medium ${
                                  res.operatingProfitDeltaRp >= 0
                                    ? 'text-[var(--success-text)]'
                                    : 'text-[var(--danger-text)]'
                                }`}
                              >
                                {formatRp(res.operatingProfitDeltaRp, { showSign: true })}
                              </p>
                            </div>
                          </div>

                          <div className="rounded-[14px] border border-[var(--info-border)] bg-[var(--info-bg)] p-3 text-[var(--info-text)]">
                            <p className="font-semibold">
                              Minimal Penjualan agar Keuntungan Tetap Sama
                            </p>
                            {res.minVolumeToMatchBaseline !== null ? (
                              <>
                                <p className="mt-1 leading-relaxed">
                                  Minimal terjual menyamai kondisi awal:{' '}
                                  <strong>{res.minVolumeToMatchBaseline} porsi/hari</strong>
                                  {res.volumeBufferVsBaseline !== null &&
                                    res.volumeBufferVsBaseline > 0 && (
                                      <span>
                                        {' '}
                                        (boleh turun hingga {res.volumeBufferVsBaseline} porsi)
                                      </span>
                                    )}
                                </p>
                                <p className="mt-0.5 text-[11px] opacity-90">
                                  Titik impas (break-even):{' '}
                                  <strong>{res.breakEvenVolume} porsi/hari</strong>
                                </p>
                              </>
                            ) : (
                              <p className="mt-1 text-[var(--danger-text)]">
                                Kontribusi per porsi ≤ Rp0 — menaikkan volume tidak akan menutup
                                biaya (BR18).
                              </p>
                            )}
                          </div>
                        </div>
                      )}
                    </Card>
                  );
                })}
              </div>

              {/* Save Scenario + AI Compare Controls */}
              <Card>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                  <div className="max-w-md flex-1">
                    <label
                      htmlFor="scen-title"
                      className="block text-xs font-semibold text-[var(--foreground-secondary)]"
                    >
                      Judul Skenario untuk Disimpan (tidak mengubah transaksi nyata)
                    </label>
                    <input
                      id="scen-title"
                      type="text"
                      value={scenarioTitle}
                      onChange={(e) => setScenarioTitle(e.target.value)}
                      className="mg-input mt-1.5 px-3 py-2"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={handleSaveScenario} data-testid="btn-save-scenario">
                      <Save className="h-4 w-4" aria-hidden="true" />
                      Simpan Skenario
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={handleAiCompare}
                      disabled={aiSession.loading}
                      data-testid="btn-ai-compare-scenario"
                    >
                      <Bot className="h-4 w-4 text-[var(--primary-text)]" aria-hidden="true" />
                      Bandingkan dengan AI
                    </Button>
                  </div>
                </div>
                <p className="mt-2.5 text-xs text-[var(--foreground-muted)]">
                  Pemeringkatan (#1, #2, #3) bersifat deterministik sesuai prioritas &amp; asumsi
                  yang Anda masukkan — bukan jaminan hasil maupun prediksi permintaan pasar.
                </p>
              </Card>

              {(aiSession.loading || aiSession.error || aiSession.result) && (
                <AiAnalysisResultView
                  result={aiSession.result}
                  requestPayload={aiSession.lastRequestPayload}
                  loading={aiSession.loading}
                  error={aiSession.error}
                  collapsibleDetails
                  contextQuery={{ productId: selectedProduct?.id }}
                  onCancel={cancelAiAnalysis}
                  onRetry={handleAiCompare}
                />
              )}

              {/* Profit vs Volume Sensitivity Chart + Accessible Table */}
              <Card className="min-w-0">
                <div className="mb-3.5 flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold text-[var(--foreground)]">
                        Grafik Simulasi: Laba Operasional vs Volume Penjualan
                      </h2>
                      <StatusBadge tone="info">Proyeksi Simulasi</StatusBadge>
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">
                      Membandingkan kurva estimasi laba kondisi awal (garis putus-putus) dan
                      skenario pada berbagai tingkat penjualan harian.
                    </p>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => setShowTable((v) => !v)}>
                    <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {showTable ? 'Sembunyikan Tabel' : 'Lihat Tabel Sensitivitas'}
                  </Button>
                </div>

                <Suspense fallback={<Skeleton className="h-64 w-full" />}>
                  <SimulatorSensitivityChart data={chartSeries} results={results} />
                </Suspense>

                {showTable && (
                  <div className="mt-4 overflow-x-auto border-t border-[var(--border-subtle)] pt-3">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--border)] text-[var(--foreground-muted)]">
                        <tr>
                          <th className="py-2 pr-3 font-medium">Volume (porsi/hari)</th>
                          <th className="py-2 pr-3 font-medium">Kondisi Awal</th>
                          {results.map((r) => (
                            <th key={r.candidateId} className="py-2 pr-3 font-medium">
                              {r.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums text-[var(--foreground)]">
                        {chartSeries.map((pt) => (
                          <tr key={pt.volume}>
                            <td className="py-2 pr-3 font-medium">{pt.volume}</td>
                            <td className="py-2 pr-3">{formatRp(pt.baselineProfitRp)}</td>
                            {results.map((r) => (
                              <td key={r.candidateId} className="py-2 pr-3">
                                {formatRp(pt[r.candidateId])}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </>
          )}

          {/* Saved Scenarios Archive */}
          {activeScenarios.length > 0 && (
            <Card className="space-y-3">
              <h2 className="text-base font-semibold text-[var(--foreground)]">
                Riwayat Skenario Tersimpan ({activeScenarios.length})
              </h2>
              <div className="space-y-2">
                {activeScenarios.map((sc) => (
                  <div
                    key={sc.id}
                    className="mg-pill-row flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[var(--foreground)]">{sc.title}</p>
                      <p className="mt-0.5 text-[var(--foreground-muted)] tabular-nums">
                        {sc.productNameSnapshot} • Disimpan {formatDateId(sc.createdAt.slice(0, 10))}{' '}
                        • v{sc.calculationVersion} • Kondisi Awal{' '}
                        {formatRp(sc.baselineSnapshot.operatingProfitRp)}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="secondary" onClick={() => handleLoadSaved(sc)}>
                        Buka Skenario
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`Hapus skenario ${sc.title}`}
                        data-testid={`btn-delete-scenario-${sc.id}`}
                        onClick={() => setDeleteScenarioTarget(sc)}
                      >
                        <Trash2
                          className="h-3.5 w-3.5 text-[var(--danger-text)]"
                          aria-hidden="true"
                        />
                        Hapus
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </>
      )}

      {/* Confirmation modal when replacing an already-locked baseline */}
      <Modal
        open={confirmRelockOpen}
        title="Konfirmasi Ubah Kondisi Awal Terkunci"
        onClose={() => setConfirmRelockOpen(false)}
      >
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-[var(--foreground-secondary)]">
            Mengunci ulang kondisi awal akan mengganti patokan saat ini dan mereset
            rancangan skenario yang sedang diedit (skenario yang sudah disimpan tidak terhapus).
            Lanjutkan?
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirmRelockOpen(false)}>
              Batal
            </Button>
            <Button onClick={commitLockBaseline} data-testid="confirm-relock-baseline-btn">
              Ya, Kunci Ulang
            </Button>
          </div>
        </div>
      </Modal>

      {/* Delete Saved Scenario Confirmation Modal */}
      <Modal
        open={Boolean(deleteScenarioTarget)}
        title="Konfirmasi Hapus Skenario"
        onClose={() => setDeleteScenarioTarget(null)}
      >
        {deleteScenarioTarget && (
          <div className="space-y-4">
            <p className="text-sm leading-relaxed text-[var(--foreground-secondary)]">
              Hapus skenario tersimpan{' '}
              <strong className="text-[var(--foreground)]">{deleteScenarioTarget.title}</strong>?
              Data produk, resep, dan transaksi aktual Anda tidak akan berubah.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setDeleteScenarioTarget(null)}>
                Batal
              </Button>
              <Button
                variant="danger"
                data-testid="confirm-delete-scenario-btn"
                onClick={() => {
                  deleteScenario(deleteScenarioTarget.id);
                  setDeleteScenarioTarget(null);
                }}
              >
                Ya, Hapus
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
