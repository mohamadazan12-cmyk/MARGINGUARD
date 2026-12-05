import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calculator, Edit3, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../app/AppProvider';
import { calculateProductHpp, calculateTargetPrice } from '../domain/hpp';
import { getJakartaToday } from '../domain/pricing';
import { areUnitsCompatible } from '../domain/units';
import type { Product, Unit } from '../domain/types';
import { formatNumberId, formatPct, formatRp } from '../lib/format';
import {
  Button,
  Card,
  EmptyState,
  InlineAlert,
  Modal,
  PageHeader,
  StatusBadge,
} from '../components/ui';

const ALL_UNITS: Unit[] = ['kg', 'g', 'l', 'ml', 'pcs', 'unit'];

interface DraftRecipeRow {
  ingredientId: string;
  quantity: string;
  unit: Unit;
}

export function ProductsPage() {
  const {
    activeBusiness,
    activeIngredients,
    activePriceEntries,
    activeProducts,
    activeRecipeItems,
    activeObservations,
    saveProductWithRecipe,
    applyProductSellingPrice,
    archiveOrDeleteProduct,
  } = useApp();
  const navigate = useNavigate();

  const today = getJakartaToday();
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [prodName, setProdName] = useState('');
  const [sellingPriceStr, setSellingPriceStr] = useState('');
  const [pricingMode, setPricingMode] = useState<'portion' | 'batch'>('portion');
  const [batchYieldStr, setBatchYieldStr] = useState('1');
  const [extraCostStr, setExtraCostStr] = useState('0');
  const [assumedVolStr, setAssumedVolStr] = useState('');
  const [targetMarginStr, setTargetMarginStr] = useState('');
  const [rows, setRows] = useState<DraftRecipeRow[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  // Target margin calculator modal
  const [calcModalProd, setCalcModalProd] = useState<{
    product: Product;
    hppRp: number;
  } | null>(null);
  const [calcTargetPct, setCalcTargetPct] = useState('50');
  const [calcRounding, setCalcRounding] = useState<0 | 100 | 500>(100);
  const [confirmApplyPrice, setConfirmApplyPrice] = useState(false);
  const [deleteTargetProduct, setDeleteTargetProduct] = useState<Product | null>(null);

  const availableCommodityIds = useMemo(() => {
    return new Set(
      activeObservations
        .filter((o) => o.valid && o.provenance !== 'stale')
        .map((o) => o.commodityId)
    );
  }, [activeObservations]);

  if (!activeBusiness) return null;

  const usableIngredients = activeIngredients.filter((i) => !i.archivedAt);
  const visibleProducts = activeProducts.filter((p) => !p.archivedAt);

  const openCreateModal = () => {
    setEditingId(undefined);
    setProdName('');
    setSellingPriceStr('');
    setPricingMode('portion');
    setBatchYieldStr('1');
    setExtraCostStr('0');
    setAssumedVolStr('');
    setTargetMarginStr(
      activeBusiness.targetMarginPct != null ? String(activeBusiness.targetMarginPct) : ''
    );
    setRows(
      usableIngredients[0]
        ? [
            {
              ingredientId: usableIngredients[0].id,
              quantity: '1',
              unit: usableIngredients[0].baseUnit,
            },
          ]
        : []
    );
    setFormError(null);
    setEditorOpen(true);
  };

  const openEditModal = (prod: Product) => {
    const items = activeRecipeItems.filter((r) => r.productId === prod.id);
    setEditingId(prod.id);
    setProdName(prod.name);
    setSellingPriceStr(String(prod.sellingPriceRp));
    setPricingMode(prod.pricingMode);
    setBatchYieldStr(String(prod.batchYield));
    setExtraCostStr(String(prod.extraProductionCostRp));
    setAssumedVolStr(prod.assumedDailyVolume != null ? String(prod.assumedDailyVolume) : '');
    setTargetMarginStr(prod.targetMarginPct != null ? String(prod.targetMarginPct) : '');
    setRows(
      items.map((i) => ({
        ingredientId: i.ingredientId,
        quantity: String(i.quantity),
        unit: i.unit,
      }))
    );
    setFormError(null);
    setEditorOpen(true);
  };

  const handleSaveProduct = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const sellingPrice = Number(sellingPriceStr);
    const yieldNum = pricingMode === 'portion' ? 1 : Number(batchYieldStr);
    const extraCost = Number(extraCostStr || '0');
    const assumedVol = assumedVolStr.trim() ? Number(assumedVolStr) : null;
    const targetMargin = targetMarginStr.trim() ? Number(targetMarginStr) : null;

    if (!prodName.trim()) {
      setFormError('Nama produk wajib diisi.');
      return;
    }
    if (!Number.isInteger(yieldNum) || yieldNum <= 0) {
      setFormError('Jumlah hasil produksi (yield) wajib bilangan bulat > 0.');
      return;
    }
    if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
      setFormError('Harga jual harus angka valid >= 0.');
      return;
    }
    if (rows.length === 0) {
      setFormError('Tambahkan minimal 1 bahan ke dalam resep.');
      return;
    }
    if (
      targetMargin !== null &&
      (!Number.isFinite(targetMargin) || targetMargin < 0 || targetMargin >= 100)
    ) {
      setFormError('Target margin harus di antara 0% sampai 99,99%.');
      return;
    }

    const parsedItems = rows.map((r) => ({
      ingredientId: r.ingredientId,
      quantity: Number(r.quantity),
      unit: r.unit,
    }));

    if (parsedItems.some((i) => !Number.isFinite(i.quantity) || i.quantity <= 0)) {
      setFormError('Semua takaran bahan harus lebih besar dari 0.');
      return;
    }

    const uniqueIds = new Set(parsedItems.map((i) => i.ingredientId));
    if (uniqueIds.size !== parsedItems.length) {
      setFormError('Bahan yang sama tidak boleh dimasukkan dua kali dalam satu resep — gabungkan takarannya.');
      return;
    }

    const saved = saveProductWithRecipe({
      productId: editingId,
      name: prodName,
      sellingPriceRp: sellingPrice,
      pricingMode,
      batchYield: yieldNum,
      extraProductionCostRp: extraCost,
      assumedDailyVolume: assumedVol,
      targetMarginPct: targetMargin,
      items: parsedItems,
    });

    if (saved) {
      setEditorOpen(false);
    }
  };

  const targetCalcResult = calcModalProd
    ? calculateTargetPrice(calcModalProd.hppRp, Number(calcTargetPct), calcRounding)
    : null;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Produk & Resep (Hitung HPP)"
        subtitle="Hitung HPP (biaya untuk menghasilkan satu porsi produk) secara transparan berdasarkan harga beli terakhir."
        actions={
          <Button
            onClick={openCreateModal}
            disabled={usableIngredients.length === 0}
            data-testid="btn-add-product"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Tambah Produk & Resep
          </Button>
        }
      />

      {usableIngredients.length === 0 && (
        <InlineAlert
          tone="info"
          title="Tambahkan bahan baku terlebih dahulu"
          action={
            <Button size="sm" onClick={() => navigate('/app/bahan')}>
              Buka Bahan Baku
            </Button>
          }
        >
          Untuk menyusun resep dan menghitung HPP, catat minimal satu bahan baku beserta harga belinya.
        </InlineAlert>
      )}

      {visibleProducts.length === 0 ? (
        <EmptyState
          title="Belum ada produk atau resep"
          description="Buat menu produk pertama Anda, masukkan takaran bahan dan harga jual untuk mengetahui HPP serta margin kotor per porsi."
          action={
            usableIngredients.length > 0 ? (
              <Button onClick={openCreateModal}>Buat Produk Pertama</Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          {visibleProducts.map((prod) => {
            const calc = calculateProductHpp(
              prod,
              activeRecipeItems,
              activeIngredients,
              activePriceEntries,
              {
                todayJakarta: today,
                manualStaleDays: activeBusiness.manualPriceStaleDays,
                availableCommodityIds: !activeBusiness.referenceRegion
                  ? new Set<string>()
                  : availableCommodityIds.size > 0
                    ? availableCommodityIds
                    : undefined,
              }
            );
            const effectiveTarget = prod.targetMarginPct ?? activeBusiness.targetMarginPct ?? null;

            return (
              <Card key={prod.id} className="space-y-4">
                <div className="flex flex-col gap-3 border-b border-slate-100 pb-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-bold text-slate-900">{prod.name}</h2>
                      <StatusBadge tone={calc.status === 'complete' ? 'success' : 'danger'}>
                        {calc.status === 'complete' ? 'HPP Lengkap' : 'HPP belum lengkap'}
                      </StatusBadge>
                      <StatusBadge tone="neutral">
                        {prod.pricingMode === 'batch'
                          ? `Batch (${prod.batchYield} porsi)`
                          : 'Per porsi'}
                      </StatusBadge>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {calc.costBasisLabel} • Versi resep v{prod.recipeVersion}
                      {prod.assumedDailyVolume ? ` • Asumsi volume ${prod.assumedDailyVolume} porsi/hari` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="secondary" onClick={() => openEditModal(prod)}>
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      Edit Resep
                    </Button>
                    {calc.status === 'complete' && calc.hppPerPortionRp !== null && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setCalcModalProd({ product: prod, hppRp: calc.hppPerPortionRp! });
                          setCalcTargetPct(String(effectiveTarget ?? 50));
                          setConfirmApplyPrice(false);
                        }}
                      >
                        <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
                        Kalkulator Target Margin
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Hapus ${prod.name}`}
                      data-testid={`btn-delete-product-${prod.id}`}
                      onClick={() => setDeleteTargetProduct(prod)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
                      Hapus
                    </Button>
                  </div>
                </div>

                {calc.status === 'incomplete' && (
                  <InlineAlert tone="danger" title="HPP belum lengkap — subtotal parsial tidak dipublikasikan">
                    <ul className="list-disc pl-4">
                      {calc.incompleteReasons.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </InlineAlert>
                )}

                {/* Headline numbers */}
                <div className="grid gap-3 sm:grid-cols-4">
                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">Harga Jual Aktual</p>
                    <p className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">
                      {formatRp(prod.sellingPriceRp)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">HPP / Porsi</p>
                    <p
                      data-testid={`product-hpp-${prod.id}`}
                      className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums"
                    >
                      {calc.hppPerPortionRp !== null ? formatRp(calc.hppPerPortionRp) : 'N/A'}
                    </p>
                    {prod.batchYield > 1 && calc.hppPerBatchRp !== null && (
                      <p className="text-[11px] text-slate-500">
                        Total batch: {formatRp(calc.hppPerBatchRp)}
                      </p>
                    )}
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">Laba Kotor / Porsi</p>
                    <p
                      className={`mt-0.5 text-lg font-bold tabular-nums ${
                        calc.grossProfitPerPortionRp !== null && calc.grossProfitPerPortionRp <= 0
                          ? 'text-red-700'
                          : 'text-emerald-700'
                      }`}
                    >
                      {calc.grossProfitPerPortionRp !== null
                        ? formatRp(calc.grossProfitPerPortionRp)
                        : 'N/A'}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">Margin Kotor</p>
                    <p className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">
                      {formatPct(calc.grossMarginPct)}
                    </p>
                    {effectiveTarget !== null && (
                      <p className="text-[11px] text-slate-500">Target: {effectiveTarget}%</p>
                    )}
                  </div>
                </div>

                {/* Recipe Breakdown Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="py-2 pr-3">Bahan</th>
                        <th className="py-2 pr-3">Takaran</th>
                        <th className="py-2 pr-3">Harga Beli Terakhir</th>
                        <th className="py-2 pr-3">Sumber / Mapping</th>
                        <th className="py-2 text-right">Biaya ({prod.batchYield > 1 ? 'Batch' : 'Porsi'})</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {calc.items.map((item) => (
                        <tr key={item.recipeItemId}>
                          <td className="py-2 pr-3 font-medium text-slate-900">
                            {item.ingredientName}
                          </td>
                          <td className="py-2 pr-3">
                            {formatNumberId(item.quantity)} {item.unit}
                          </td>
                          <td className="py-2 pr-3">
                            {item.unitPricePerBaseRp !== null && item.baseUnit
                              ? `${formatRp(item.unitPricePerBaseRp)}/${item.baseUnit}`
                              : '—'}
                          </td>
                          <td className="py-2 pr-3">
                            {item.valid ? (
                              <StatusBadge
                                tone={
                                  item.mappingType === 'direct'
                                    ? 'success'
                                    : item.mappingType === 'proxy'
                                      ? 'warning'
                                      : 'neutral'
                                }
                              >
                                {item.mappingType === 'direct'
                                  ? 'Terpantau Pasar'
                                  : item.mappingType === 'proxy'
                                    ? 'Proxy Tren'
                                    : 'Manual'}
                              </StatusBadge>
                            ) : (
                              <StatusBadge tone="danger">{item.error ?? 'Error'}</StatusBadge>
                            )}
                          </td>
                          <td className="py-2 text-right font-medium text-slate-900">
                            {item.itemCostBatchRp !== null ? formatRp(item.itemCostBatchRp) : 'N/A'}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-slate-50/70">
                        <td className="py-2 pr-3 font-medium text-slate-700" colSpan={4}>
                          Biaya Produksi Tambahan (gas, listrik, bumbu pelengkap per batch)
                        </td>
                        <td className="py-2 text-right font-medium text-slate-900">
                          {formatRp(prod.extraProductionCostRp)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* BR17 Market Coverage Disclosure */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  <span>
                    <strong>Cakupan Referensi Pasar (biaya bahan):</strong>{' '}
                    <span data-testid={`product-coverage-${prod.id}`} className="font-bold text-slate-900">
                      {formatPct(calc.coverage.coveragePct)}
                    </span>{' '}
                    ({formatRp(calc.coverage.monitoredDirectCostRp)} dari{' '}
                    {formatRp(calc.coverage.totalIngredientCostRp)} biaya bahan, tidak termasuk biaya produksi tambahan).
                  </span>
                  <span>
                    Terpantau: {calc.coverage.monitoredIngredientCount} • Proxy: {calc.coverage.proxyIngredientCount} • Manual: {calc.coverage.manualIngredientCount}
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Product & Recipe Editor Modal */}
      <Modal
        open={editorOpen}
        title={editingId ? 'Edit Produk & Resep' : 'Tambah Produk & Resep Baru'}
        onClose={() => setEditorOpen(false)}
      >
        <form onSubmit={handleSaveProduct} className="space-y-4">
          {formError && <InlineAlert tone="danger">{formError}</InlineAlert>}

          <div>
            <label htmlFor="prod-name" className="block text-xs font-semibold text-slate-700">
              Nama Produk *
            </label>
            <input
              id="prod-name"
              type="text"
              value={prodName}
              onChange={(e) => setProdName(e.target.value)}
              placeholder="Contoh: Mi Ayam Bakso"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="prod-sell" className="block text-xs font-semibold text-slate-700">
                Harga Jual / Porsi (Rp) *
              </label>
              <input
                id="prod-sell"
                type="number"
                min="0"
                step="1"
                value={sellingPriceStr}
                onChange={(e) => setSellingPriceStr(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label htmlFor="prod-extra" className="block text-xs font-semibold text-slate-700">
                Biaya Produksi Tambahan / Batch (Rp)
              </label>
              <input
                id="prod-extra"
                type="number"
                min="0"
                step="1"
                value={extraCostStr}
                onChange={(e) => setExtraCostStr(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="prod-mode" className="block text-xs font-semibold text-slate-700">
                Mode Resep
              </label>
              <select
                id="prod-mode"
                value={pricingMode}
                onChange={(e) => {
                  const m = e.target.value as 'portion' | 'batch';
                  setPricingMode(m);
                  if (m === 'portion') setBatchYieldStr('1');
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="portion">Per Porsi (yield = 1)</option>
                <option value="batch">Per Batch (beberapa porsi)</option>
              </select>
            </div>
            <div>
              <label htmlFor="prod-yield" className="block text-xs font-semibold text-slate-700">
                Yield (jumlah porsi)
              </label>
              <input
                id="prod-yield"
                type="number"
                min="1"
                step="1"
                disabled={pricingMode === 'portion'}
                value={pricingMode === 'portion' ? '1' : batchYieldStr}
                onChange={(e) => setBatchYieldStr(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="prod-vol" className="block text-xs font-semibold text-slate-700">
                Asumsi Volume Harian (opsional)
              </label>
              <input
                id="prod-vol"
                type="number"
                min="0"
                step="1"
                value={assumedVolStr}
                onChange={(e) => setAssumedVolStr(e.target.value)}
                placeholder="60"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="prod-target" className="block text-xs font-semibold text-slate-700">
                Target Margin Produk % (opsional)
              </label>
              <input
                id="prod-target"
                type="number"
                min="0"
                max="99.99"
                step="0.5"
                value={targetMarginStr}
                onChange={(e) => setTargetMarginStr(e.target.value)}
                placeholder="45"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {/* Recipe Rows */}
          <div className="space-y-2 rounded-lg border border-slate-200 p-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-800">Daftar Bahan dalam Resep</p>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  const first = usableIngredients[0];
                  if (!first) return;
                  setRows((prev) => [
                    ...prev,
                    { ingredientId: first.id, quantity: '1', unit: first.baseUnit },
                  ]);
                }}
              >
                + Tambah Baris
              </Button>
            </div>

            {rows.map((row, idx) => {
              const ing = usableIngredients.find((i) => i.id === row.ingredientId);
              const compatibleUnits = ing
                ? ALL_UNITS.filter((u) => areUnitsCompatible(u, ing.baseUnit))
                : ALL_UNITS;

              return (
                <div key={idx} className="grid grid-cols-12 items-center gap-2">
                  <select
                    aria-label={`Bahan baris ${idx + 1}`}
                    value={row.ingredientId}
                    onChange={(e) => {
                      const nextIng = usableIngredients.find((i) => i.id === e.target.value);
                      setRows((prev) =>
                        prev.map((r, i) =>
                          i === idx
                            ? {
                                ...r,
                                ingredientId: e.target.value,
                                unit: nextIng ? nextIng.baseUnit : r.unit,
                              }
                            : r
                        )
                      );
                    }}
                    className="col-span-5 rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs"
                  >
                    {usableIngredients.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} ({i.baseUnit})
                      </option>
                    ))}
                  </select>
                  <input
                    aria-label={`Takaran baris ${idx + 1}`}
                    type="number"
                    step="any"
                    min="0.001"
                    value={row.quantity}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, quantity: e.target.value } : r))
                      )
                    }
                    className="col-span-3 rounded-lg border border-slate-300 px-2 py-2 text-xs"
                  />
                  <select
                    aria-label={`Satuan baris ${idx + 1}`}
                    value={row.unit}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, unit: e.target.value as Unit } : r))
                      )
                    }
                    className="col-span-3 rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs"
                  >
                    {compatibleUnits.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    aria-label={`Hapus baris ${idx + 1}`}
                    onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                    className="col-span-1 flex h-9 cursor-pointer items-center justify-center rounded text-slate-400 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEditorOpen(false)}>
              Batal
            </Button>
            <Button type="submit" data-testid="submit-product-recipe">
              Simpan Produk & Resep
            </Button>
          </div>
        </form>
      </Modal>

      {/* Target Margin Pricing Calculator Modal (F03.5, F03.6, BR06) */}
      <Modal
        open={Boolean(calcModalProd)}
        title={`Kalkulator Harga Target Margin — ${calcModalProd?.product.name ?? ''}`}
        onClose={() => setCalcModalProd(null)}
      >
        {calcModalProd && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-xs">
              <div>
                <p className="text-slate-500">HPP Aktual / Porsi</p>
                <p className="text-base font-bold text-slate-900 tabular-nums">
                  {formatRp(calcModalProd.hppRp)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Harga Jual Saat Ini</p>
                <p className="text-base font-bold text-slate-900 tabular-nums">
                  {formatRp(calcModalProd.product.sellingPriceRp)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="calc-target-pct" className="block text-xs font-semibold text-slate-700">
                  Target Margin Kotor (%)
                </label>
                <input
                  id="calc-target-pct"
                  type="number"
                  min="0"
                  max="99.99"
                  step="0.5"
                  value={calcTargetPct}
                  onChange={(e) => setCalcTargetPct(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="calc-round" className="block text-xs font-semibold text-slate-700">
                  Pembulatan ke Atas
                </label>
                <select
                  id="calc-round"
                  value={calcRounding}
                  onChange={(e) => setCalcRounding(Number(e.target.value) as 0 | 100 | 500)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value={0}>Tanpa pembulatan</option>
                  <option value={100}>Kelipatan Rp100</option>
                  <option value={500}>Kelipatan Rp500</option>
                </select>
              </div>
            </div>

            {targetCalcResult && !targetCalcResult.valid && (
              <InlineAlert tone="danger">{targetCalcResult.error}</InlineAlert>
            )}

            {targetCalcResult?.valid && targetCalcResult.recommendedPriceRp !== null && (
              <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-4">
                <p className="text-xs font-semibold text-emerald-900">
                  Rekomendasi Harga Jual (bukan perubahan otomatis)
                </p>
                <p className="text-2xl font-bold text-emerald-800 tabular-nums">
                  {formatRp(targetCalcResult.recommendedPriceRp)}
                </p>
                <p className="text-xs text-emerald-900">
                  Minimal eksak: {formatRp(targetCalcResult.exactMinPriceRp)} • Margin aktual setelah pembulatan:{' '}
                  <strong>{formatPct(targetCalcResult.actualMarginAfterRoundingPct)}</strong>
                </p>

                <label className="mt-2 flex items-start gap-2 pt-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={confirmApplyPrice}
                    onChange={(e) => setConfirmApplyPrice(e.target.checked)}
                  />
                  <span>
                    Saya mengonfirmasi penerapan harga jual baru untuk penjualan berikutnya (riwayat penjualan lama tetap utuh).
                  </span>
                </label>

                <div className="pt-2">
                  <Button
                    size="sm"
                    disabled={!confirmApplyPrice}
                    onClick={() => {
                      const ok = applyProductSellingPrice(
                        calcModalProd.product.id,
                        targetCalcResult.recommendedPriceRp!
                      );
                      if (ok) setCalcModalProd(null);
                    }}
                  >
                    Terapkan Harga Jual Ini
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(deleteTargetProduct)}
        onClose={() => setDeleteTargetProduct(null)}
        title={deleteTargetProduct ? `Hapus produk ${deleteTargetProduct.name}?` : 'Hapus Produk'}
      >
        {deleteTargetProduct && (
          <div className="space-y-4">
            <p className="text-sm text-slate-700">
              Tindakan ini akan menghapus produk <strong>{deleteTargetProduct.name}</strong> dari daftar aktif.
              Riwayat penjualan lama dan catatan HPP sebelumnya tetap dipertahankan agar laporan keuangan tidak rusak.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setDeleteTargetProduct(null)}>
                Batal
              </Button>
              <Button
                variant="danger"
                data-testid="confirm-delete-product-btn"
                onClick={() => {
                  archiveOrDeleteProduct(deleteTargetProduct.id);
                  setDeleteTargetProduct(null);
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
