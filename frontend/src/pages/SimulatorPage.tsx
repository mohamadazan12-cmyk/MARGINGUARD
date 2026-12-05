import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Bot, Lock, RotateCcw, Save, Trash2 } from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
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
  StatusBadge,
} from '../components/ui';
import { AiAnalysisResultView } from '../components/AiExplainDrawer';

const SCENARIO_COLORS = ['#047857', '#2563eb', '#d97706'];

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
        : `Opsi B: Pertahankan Harga (Stres Bahan +${clampedStress}%)`,
      sellingPriceRp: baseline.sellingPriceRp,
      dailyVolume: baseline.dailyVolume,
      dailyOperatingExpenseRp: baseline.dailyOperatingExpenseRp,
      ingredientPriceAdjustmentsPct: primaryIngredientId ? { [primaryIngredientId]: clampedStress } : {},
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

  // Estimate default daily operating expense from business expenses if available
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

  // Reset local simulator draft when switching active profile (F01.4)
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
  }, [baseline, candidates, objective, selectedProduct, activeRecipeItems, activeIngredients, activePriceEntries]);

  const chartSeries = useMemo(() => {
    if (!baseline || results.length === 0) return [];
    return buildProfitVsVolumeSeries(baseline, results);
  }, [baseline, results]);

  if (!activeBusiness) return null;

  const commitLockBaseline = () => {
    setBaselineErr(null);
    if (!selectedProduct) return;
    if (baseVolStr.trim() === '') {
      setBaselineErr('Masukkan asumsi volume harian secara eksplisit sebelum mengunci baseline (F08.1).');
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
  };

  // F08.2: Require explicit confirmation before replacing an already locked baseline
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
      question: `Bandingkan skenario simulasi untuk ${baseline.productName} terhadap baseline terkunci dan jelaskan trade-off volume minimum serta risikonya.`,
      context,
    });
  };

  const handleLoadSaved = (scen: Scenario) => {
    setSelectedProdId(scen.productId);
    setBaseline(scen.baselineSnapshot);
    setCandidates(scen.candidates);
    setObjective(scen.objective);
    setScenarioTitle(scen.title);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Decision Simulator (Simulasi Keputusan)"
        subtitle="Skenario, bukan transaksi — uji perubahan harga jual, biaya bahan, dan jumlah penjualan terhadap kondisi awal (baseline) tanpa mengubah data nyata."
      />

      {linkedAlert && (
        <InlineAlert
          tone="warning"
          title={`Membawa Konteks Risiko dari Profit Risk Radar: ${linkedAlert.ingredientName} (${linkedAlert.sourceSnapshot.changePct > 0 ? '+' : ''}${linkedAlert.sourceSnapshot.changePct.toFixed(1).replace('.', ',')}%)`}
        >
          Produk, bahan terdampak, dan persentase perubahan harga telah disiapkan otomatis. Klik <strong>Kunci Kondisi Awal</strong> untuk langsung membandingkan skenario solusi tanpa mengetik ulang.
        </InlineAlert>
      )}

      {usableProducts.length === 0 ? (
        <EmptyState
          title="Belum ada produk untuk disimulasikan"
          description="Buat minimal satu produk dengan HPP lengkap di halaman Produk & Resep terlebih dahulu."
          action={<Button onClick={() => navigate('/app/produk')}>Buka Produk & Resep</Button>}
        />
      ) : (
        <>
          {/* Step 1: Select Product & Lock Baseline (F08.1, F08.2) */}
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">1. Tetapkan & Kunci Kondisi Awal (Baseline)</h2>
              {baseline && <StatusBadge tone="success">Kondisi Awal Terkunci ({baseline.productName})</StatusBadge>}
            </div>

            {baselineErr && <InlineAlert tone="danger">{baselineErr}</InlineAlert>}

            <div className="grid gap-3 sm:grid-cols-4">
              <div>
                <label htmlFor="sim-prod" className="block text-xs font-semibold text-slate-700">
                  Produk
                </label>
                <select
                  id="sim-prod"
                  value={selectedProduct?.id ?? ''}
                  onChange={(e) => setSelectedProdId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {usableProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="sim-base-vol" className="block text-xs font-semibold text-slate-700">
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
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="sim-base-opex" className="block text-xs font-semibold text-slate-700">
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
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="sim-obj" className="block text-xs font-semibold text-slate-700">
                  Prioritas Pemeringkatan
                </label>
                <select
                  id="sim-obj"
                  value={objective}
                  onChange={(e) => setObjective(e.target.value as ScenarioObjective)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="max_operating_profit">Laba Operasional Tertinggi</option>
                  <option value="maintain_price">Pertahankan Harga Jual</option>
                  <option value="target_margin">Capai Target Margin</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
              <span>
                Data aktual saat ini: Harga jual{' '}
                <strong>{formatRp(selectedProduct?.sellingPriceRp)}</strong> • HPP terakhir{' '}
                <strong>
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
                {baseline ? 'Kunci Ulang Baseline' : 'Kunci Baseline & Mulai Simulasi'}
              </Button>
            </div>
          </Card>

          {/* Step 2: Baseline vs Up to 3 Candidate Scenarios */}
          {baseline && (
            <>
              {/* Frozen Baseline Summary */}
              <Card className="border-emerald-200 bg-emerald-50/40" >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      Baseline Terkunci — {baseline.productName} (v{baseline.recipeVersion})
                    </h2>
                    <p className="text-xs text-slate-600">
                      Seluruh skenario dibandingkan pada horizon & baseline yang identik.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-4 text-xs tabular-nums">
                    <div>
                      <span className="text-slate-500">Harga / HPP</span>
                      <p className="font-bold text-slate-900">
                        {formatRp(baseline.sellingPriceRp)} / {formatRp(baseline.hppPerPortionRp)}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500">Volume / Biaya Ops</span>
                      <p className="font-bold text-slate-900">
                        {baseline.dailyVolume} porsi / {formatRp(baseline.dailyOperatingExpenseRp)}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500">Margin Kotor</span>
                      <p className="font-bold text-slate-900">{formatPct(baseline.grossMarginPct)}</p>
                    </div>
                    <div>
                      <span className="text-slate-500">Laba Ops Baseline</span>
                      <p data-testid="baseline-operating-profit" className="font-bold text-emerald-800">
                        {formatRp(baseline.operatingProfitRp)}
                      </p>
                    </div>
                  </div>
                </div>
              </Card>

              {/* Candidate Scenario Cards (max 3 per F08.4) */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900">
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
                      className="flex flex-col justify-between space-y-4"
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
                            className="w-full rounded-md border border-slate-200 px-2 py-1 text-sm font-bold text-slate-900"
                          />
                          {res && (
                            <StatusBadge tone={res.rank === 1 ? 'success' : 'neutral'}>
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
                              className="cursor-pointer rounded p-1 text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div>
                            <label className="block font-medium text-slate-600">Harga Jual (Rp)</label>
                            <input
                              aria-label={`Harga jual ${cand.label}`}
                              type="number"
                              min="0"
                              step="500"
                              value={cand.sellingPriceRp}
                              onChange={(e) =>
                                updateCandidate(cand.id, (p) => ({
                                  ...p,
                                  sellingPriceRp: Number(e.target.value) || 0,
                                }))
                              }
                              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block font-medium text-slate-600">Asumsi Volume / Hari</label>
                            <input
                              aria-label={`Volume harian ${cand.label}`}
                              type="number"
                              min="0"
                              step="1"
                              value={cand.dailyVolume}
                              onChange={(e) =>
                                updateCandidate(cand.id, (p) => ({
                                  ...p,
                                  dailyVolume: Number(e.target.value) || 0,
                                }))
                              }
                              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                            />
                          </div>
                        </div>

                        <div className="text-xs">
                          <label className="block font-medium text-slate-600">
                            Biaya Operasional / Hari (Rp)
                          </label>
                          <input
                            aria-label={`Biaya operasional ${cand.label}`}
                            type="number"
                            min="0"
                            step="5000"
                            value={cand.dailyOperatingExpenseRp}
                            onChange={(e) =>
                              updateCandidate(cand.id, (p) => ({
                                ...p,
                                dailyOperatingExpenseRp: Number(e.target.value) || 0,
                              }))
                            }
                            className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                          />
                        </div>

                        {/* Ingredient Stress Sliders (±30% per Section 8.3 — supports multi-ingredient stress) */}
                        {productIngredients.length > 0 && cand.manualHppOverrideRp === null && (
                          <div className="space-y-2 rounded-lg bg-slate-50 p-2.5 text-xs">
                            <p className="font-semibold text-slate-700">Stres Harga Bahan (±30%)</p>
                            {productIngredients.slice(0, 3).map((ing) => {
                              const pct = cand.ingredientPriceAdjustmentsPct[ing.id] ?? 0;
                              return (
                                <div key={ing.id}>
                                  <div className="flex items-center justify-between">
                                    <span className="truncate text-slate-700">{ing.name}</span>
                                    <span className="font-bold text-slate-900 tabular-nums">
                                      {pct > 0 ? `+${pct}%` : `${pct}%`}
                                    </span>
                                  </div>
                                  <input
                                    aria-label={`Stres harga ${ing.name} untuk ${cand.label}`}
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
                                    className="mt-0.5 w-full accent-emerald-700"
                                  />
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Optional explicit manual HPP override (no double-adjust per F08.3) */}
                        <div className="text-xs">
                          <label className="flex items-center gap-1.5 text-slate-600">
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
                            Override HPP manual (nonaktifkan stres bahan)
                          </label>
                          {cand.manualHppOverrideRp !== null && (
                            <input
                              aria-label={`HPP manual ${cand.label}`}
                              type="number"
                              min="0"
                              step="100"
                              value={cand.manualHppOverrideRp}
                              onChange={(e) =>
                                updateCandidate(cand.id, (p) => ({
                                  ...p,
                                  manualHppOverrideRp: Number(e.target.value) || 0,
                                }))
                              }
                              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                            />
                          )}
                        </div>
                      </div>

                      {/* Computed Result & Trade-off Analyzer */}
                      {res && (
                        <div
                          data-testid={`scenario-result-${idx}`}
                          className="space-y-2.5 border-t border-slate-200 pt-3 text-xs tabular-nums"
                        >
                          {res.warnings.map((w, wi) => (
                            <InlineAlert key={wi} tone="danger">
                              {w}
                            </InlineAlert>
                          ))}

                          <div className="grid grid-cols-2 gap-2">
                            <div className="rounded bg-slate-50 p-2">
                              <span className="text-slate-500">HPP Simulasi</span>
                              <p className="font-bold text-slate-900">{formatRp(res.hppPerPortionRp)}</p>
                            </div>
                            <div className="rounded bg-slate-50 p-2">
                              <span className="text-slate-500">Perkiraan Margin Keuntungan</span>
                              <p className="font-bold text-slate-900">{formatPct(res.grossMarginPct)}</p>
                            </div>
                            <div className="rounded bg-slate-50 p-2">
                              <span className="text-slate-500">Perkiraan Laba Ops / Hari</span>
                              <p
                                className={`font-bold ${
                                  res.operatingProfitRp < 0 ? 'text-red-700' : 'text-emerald-700'
                                }`}
                              >
                                {formatRp(res.operatingProfitRp)}
                              </p>
                            </div>
                            <div className="rounded bg-slate-50 p-2">
                              <span className="text-slate-500">Selisih vs Kondisi Awal</span>
                              <p
                                className={`font-bold ${
                                  res.operatingProfitDeltaRp >= 0
                                    ? 'text-emerald-700'
                                    : 'text-red-700'
                                }`}
                              >
                                {formatRp(res.operatingProfitDeltaRp, { showSign: true })}
                              </p>
                            </div>
                          </div>

                          <div className="rounded-lg border border-blue-100 bg-blue-50/70 p-2.5 text-blue-950">
                            <p className="font-semibold">Minimal Penjualan agar Keuntungan Tetap Sama</p>
                            {res.minVolumeToMatchBaseline !== null ? (
                              <>
                                <p className="mt-1">
                                  Minimal terjual menyamai kondisi awal:{' '}
                                  <strong>{res.minVolumeToMatchBaseline} porsi/hari</strong>
                                  {res.volumeBufferVsBaseline !== null && res.volumeBufferVsBaseline > 0 && (
                                    <span>
                                      {' '}
                                      (boleh turun hingga {res.volumeBufferVsBaseline} porsi)
                                    </span>
                                  )}
                                </p>
                                <p className="mt-0.5 text-[11px] text-blue-900">
                                  Titik impas (break-even):{' '}
                                  <strong>{res.breakEvenVolume} porsi/hari</strong>
                                </p>
                              </>
                            ) : (
                              <p className="mt-1 text-red-700">
                                Kontribusi per porsi ≤ Rp0 — menaikkan volume tidak akan menutup biaya (BR18).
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
                  <div className="flex-1 max-w-md">
                    <label htmlFor="scen-title" className="block text-xs font-semibold text-slate-700">
                      Judul Skenario untuk Disimpan (tidak mengubah transaksi nyata)
                    </label>
                    <input
                      id="scen-title"
                      type="text"
                      value={scenarioTitle}
                      onChange={(e) => setScenarioTitle(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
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
                      <Bot className="h-4 w-4" aria-hidden="true" />
                      Bandingkan dengan AI
                    </Button>
                  </div>
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  Pemeringkatan (#1, #2, #3) bersifat deterministik sesuai prioritas & asumsi yang Anda masukkan — bukan jaminan hasil maupun prediksi permintaan pasar.
                </p>
              </Card>

              {(aiSession.loading || aiSession.error || aiSession.result) && (
                <AiAnalysisResultView
                  result={aiSession.result}
                  requestPayload={aiSession.lastRequestPayload}
                  loading={aiSession.loading}
                  error={aiSession.error}
                  onCancel={cancelAiAnalysis}
                  onRetry={handleAiCompare}
                />
              )}

              {/* Profit vs Volume Comparison Chart + Accessible Table (Section 8.3) */}
              <Card>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Grafik Sensitivitas: Laba Operasional vs Volume Penjualan
                    </h2>
                    <p className="text-xs text-slate-500">
                      Membandingkan kurva laba baseline dan skenario pada berbagai tingkat penjualan harian.
                    </p>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => setShowTable((v) => !v)}>
                    {showTable ? 'Sembunyikan Tabel' : 'Lihat Tabel Sensitivitas'}
                  </Button>
                </div>

                <div className="h-64 w-full" aria-label="Grafik perbandingan laba operasional vs volume penjualan">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartSeries} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="volume" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} tickFormatter={(v: number) => `${Math.round(v / 1000)}rb`} />
                      <Tooltip formatter={(v: number) => formatRp(v)} labelFormatter={(l) => `${l} porsi/hari`} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Line
                        type="monotone"
                        dataKey="baselineProfitRp"
                        name="Baseline"
                        stroke="#475569"
                        strokeDasharray="5 5"
                        strokeWidth={2}
                        dot={false}
                      />
                      {results.map((r, i) => (
                        <Line
                          key={r.candidateId}
                          type="monotone"
                          dataKey={r.candidateId}
                          name={r.label}
                          stroke={SCENARIO_COLORS[i % SCENARIO_COLORS.length]}
                          strokeWidth={2}
                          dot={false}
                        />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </div>

                {showTable && (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="py-1.5 pr-3">Volume (porsi/hari)</th>
                          <th className="py-1.5 pr-3">Baseline</th>
                          {results.map((r) => (
                            <th key={r.candidateId} className="py-1.5 pr-3">
                              {r.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 tabular-nums">
                        {chartSeries.map((pt) => (
                          <tr key={pt.volume}>
                            <td className="py-1.5 pr-3 font-medium">{pt.volume}</td>
                            <td className="py-1.5 pr-3">{formatRp(pt.baselineProfitRp)}</td>
                            {results.map((r) => (
                              <td key={r.candidateId} className="py-1.5 pr-3">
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

          {/* Saved Scenarios Archive (F08.7, F08.8) */}
          {activeScenarios.length > 0 && (
            <Card className="space-y-3">
              <h2 className="text-base font-bold text-slate-900">
                Riwayat Skenario Tersimpan ({activeScenarios.length})
              </h2>
              <div className="space-y-2">
                {activeScenarios.map((sc) => (
                  <div
                    key={sc.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-xs"
                  >
                    <div>
                      <p className="font-bold text-slate-900">{sc.title}</p>
                      <p className="text-slate-500">
                        {sc.productNameSnapshot} • Disimpan {formatDateId(sc.createdAt.slice(0, 10))} • v{sc.calculationVersion} • Baseline {formatRp(sc.baselineSnapshot.operatingProfitRp)}
                      </p>
                    </div>
                    <div className="flex gap-2">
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
                        <Trash2 className="h-3.5 w-3.5 text-red-600" aria-hidden="true" />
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

      {/* F08.2: Confirmation modal when replacing an already-locked baseline */}
      <Modal
        open={confirmRelockOpen}
        title="Konfirmasi Ubah Kondisi Awal Terkunci"
        onClose={() => setConfirmRelockOpen(false)}
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-700">
            Mengunci ulang kondisi awal (baseline) akan mengganti patokan saat ini dan mereset rancangan skenario yang sedang diedit (skenario yang sudah disimpan tidak terhapus). Lanjutkan?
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

      {/* Section 13: Delete Saved Scenario Confirmation Modal */}
      <Modal
        open={Boolean(deleteScenarioTarget)}
        title="Konfirmasi Hapus Skenario"
        onClose={() => setDeleteScenarioTarget(null)}
      >
        {deleteScenarioTarget && (
          <div className="space-y-4">
            <p className="text-sm text-slate-700">
              Hapus skenario tersimpan <strong>{deleteScenarioTarget.title}</strong>? Data produk, resep, dan transaksi aktual Anda tidak akan berubah.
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
