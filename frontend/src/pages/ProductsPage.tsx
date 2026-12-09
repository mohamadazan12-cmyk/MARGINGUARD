import React, { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calculator, Edit3, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../app/AppProvider';
import { calculateProductHpp, calculateTargetPrice } from '../domain/hpp';
import { getJakartaToday } from '../domain/pricing';
import { convertUnit } from '../domain/units';
import { roundToDecimals } from '../domain/math';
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
  TickMeter,
} from '../components/ui';

interface DraftRecipeRow {
  rowKey: string;
  ingredientId: string;
  quantity: string;
}

function parseLocaleNumber(raw: string): number {
  const cleaned = raw.trim().replace(',', '.');
  if (!cleaned) return Number.NaN;
  return Number(cleaned);
}

function formatBaseUnitLabel(unit: Unit): string {
  if (unit === 'l') return 'liter';
  if (unit === 'pcs') return 'buah/pcs';
  return unit;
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
    pushToast,
  } = useApp();
  const navigate = useNavigate();

  const today = getJakartaToday();
  const rowSeqRef = useRef(0);
  const nextRowKey = () => {
    rowSeqRef.current += 1;
    return `row-${rowSeqRef.current}`;
  };

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [prodName, setProdName] = useState('');
  const [sellingPriceStr, setSellingPriceStr] = useState('');
  const [sellingPriceError, setSellingPriceError] = useState<string | null>(null);
  const [extraCostStr, setExtraCostStr] = useState('0');
  const [assumedVolStr, setAssumedVolStr] = useState('');
  const [targetMarginStr, setTargetMarginStr] = useState('');
  const [rows, setRows] = useState<DraftRecipeRow[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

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
    setSellingPriceError(null);
    setExtraCostStr('0');
    setAssumedVolStr('');
    setTargetMarginStr(
      activeBusiness.targetMarginPct != null ? String(activeBusiness.targetMarginPct) : ''
    );
    setRows(
      usableIngredients[0]
        ? [
            {
              rowKey: nextRowKey(),
              ingredientId: usableIngredients[0].id,
              quantity: usableIngredients[0].baseUnit === 'pcs' ? '1' : '0.1',
            },
          ]
        : []
    );
    setFormError(null);
    setEditorOpen(true);
  };

  const openEditModal = (prod: Product) => {
    const items = activeRecipeItems.filter((r) => r.productId === prod.id);
    const oldYield = prod.batchYield > 1 ? prod.batchYield : 1;
    setEditingId(prod.id);
    setProdName(prod.name);
    setSellingPriceStr(prod.sellingPriceRp > 0 ? String(prod.sellingPriceRp) : '');
    setSellingPriceError(null);
    setExtraCostStr(
      String(oldYield > 1 ? roundToDecimals(prod.extraProductionCostRp / oldYield, 2) : prod.extraProductionCostRp)
    );
    setAssumedVolStr(prod.assumedDailyVolume != null ? String(prod.assumedDailyVolume) : '');
    setTargetMarginStr(prod.targetMarginPct != null ? String(prod.targetMarginPct) : '');
    setRows(
      items.map((i) => {
        const ing = activeIngredients.find((a) => a.id === i.ingredientId);
        let qty = i.quantity;
        if (ing && i.unit !== ing.baseUnit) {
          const conv = convertUnit(i.quantity, i.unit, ing.baseUnit);
          if (conv.ok) qty = conv.value;
        }
        if (oldYield > 1) qty = qty / oldYield;
        return {
          rowKey: nextRowKey(),
          ingredientId: i.ingredientId,
          quantity: String(roundToDecimals(qty, 6)),
        };
      })
    );
    setFormError(null);
    setEditorOpen(true);
  };

  const handleSaveProduct = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSellingPriceError(null);
    const failForm = (msg: string) => {
      setFormError(msg);
      pushToast('warning', msg);
    };

    const sellingPrice = parseLocaleNumber(sellingPriceStr);
    const extraCost = extraCostStr.trim() === '' ? 0 : parseLocaleNumber(extraCostStr);
    const assumedVol = assumedVolStr.trim() ? parseLocaleNumber(assumedVolStr) : null;
    const targetMargin = targetMarginStr.trim() ? parseLocaleNumber(targetMarginStr) : null;

    if (!prodName.trim()) {
      failForm('Nama produk wajib diisi.');
      return;
    }
    if (!sellingPriceStr.trim() || !Number.isFinite(sellingPrice) || sellingPrice <= 0) {
      setSellingPriceError('Harga jual harus lebih dari Rp0.');
      failForm('Harga jual harus lebih dari Rp0.');
      return;
    }
    if (!Number.isFinite(extraCost) || extraCost < 0) {
      failForm('Biaya produksi tambahan per porsi tidak boleh negatif.');
      return;
    }
    if (assumedVol !== null && (!Number.isInteger(assumedVol) || assumedVol < 0)) {
      failForm('Perkiraan penjualan harian harus bilangan bulat 0 atau lebih.');
      return;
    }
    if (rows.length === 0) {
      failForm('Tambahkan minimal 1 bahan ke dalam resep.');
      return;
    }
    if (
      targetMargin !== null &&
      (!Number.isFinite(targetMargin) || targetMargin < 0 || targetMargin >= 100)
    ) {
      failForm('Target persentase keuntungan harus di antara 0% sampai 99,99%.');
      return;
    }

    const parsedItems = rows.map((r) => {
      const ing = usableIngredients.find((u) => u.id === r.ingredientId);
      return {
        ingredientId: r.ingredientId,
        quantity: parseLocaleNumber(r.quantity),
        unit: (ing?.baseUnit ?? 'kg') as Unit,
      };
    });

    if (parsedItems.some((i) => !Number.isFinite(i.quantity) || i.quantity <= 0)) {
      failForm('Semua takaran bahan dalam resep harus lebih besar dari 0.');
      return;
    }

    const uniqueIds = new Set(parsedItems.map((i) => i.ingredientId));
    if (uniqueIds.size !== parsedItems.length) {
      failForm(
        'Bahan yang sama tidak boleh dimasukkan dua kali dalam satu resep — gabungkan takarannya.'
      );
      return;
    }

    const saved = saveProductWithRecipe({
      productId: editingId,
      name: prodName,
      sellingPriceRp: sellingPrice,
      pricingMode: 'portion',
      batchYield: 1,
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
    <div className="mg-page-enter space-y-5">
      <PageHeader
        title="Produk & Resep (Hitung HPP)"
        subtitle="HPP adalah biaya yang diperlukan untuk membuat satu porsi produk — dihitung otomatis dari harga beli terakhir bahan baku Anda."
        actions={
          <Button
            onClick={openCreateModal}
            disabled={usableIngredients.length === 0}
            data-testid="btn-add-product"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Tambah Produk &amp; Resep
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
          Untuk menyusun resep dan menghitung HPP, catat minimal satu bahan baku beserta harga
          belinya.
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
                <div className="flex flex-col gap-3 border-b border-[var(--border-subtle)] pb-3.5 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-semibold text-[var(--foreground)]">{prod.name}</h2>
                      <StatusBadge tone={calc.status === 'complete' ? 'success' : 'danger'}>
                        {calc.status === 'complete' ? 'HPP Lengkap' : 'HPP belum lengkap'}
                      </StatusBadge>
                      <StatusBadge tone="neutral">Resep 1 porsi</StatusBadge>
                    </div>
                    <p className="mt-1 text-xs text-[var(--foreground-muted)]">
                      {calc.costBasisLabel} • Revisi resep ke-{prod.recipeVersion}
                      {prod.assumedDailyVolume
                        ? ` • Perkiraan penjualan ${prod.assumedDailyVolume} porsi/hari`
                        : ''}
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
                      <Trash2
                        className="h-3.5 w-3.5 text-[var(--danger-text)]"
                        aria-hidden="true"
                      />
                      Hapus
                    </Button>
                  </div>
                </div>

                {calc.status === 'incomplete' && (
                  <InlineAlert
                    tone="danger"
                    title="HPP belum lengkap — subtotal parsial tidak dipublikasikan"
                  >
                    <ul className="list-disc pl-4">
                      {calc.incompleteReasons.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </InlineAlert>
                )}

                {/* Headline numbers (Hybrid Oritics Display Numerals + Pill-Tick Margin Meter) */}
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-4">
                    <p className="text-xs font-medium text-[var(--foreground-muted)]">
                      Harga Jual Aktual
                    </p>
                    <p className="mg-kpi-num mt-1.5 text-[1.6rem] font-normal text-[var(--foreground)]">
                      {formatRp(prod.sellingPriceRp)}
                    </p>
                  </div>
                  <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-4">
                    <p className="text-xs font-medium text-[var(--foreground-muted)]">HPP / Porsi</p>
                    <p
                      data-testid={`product-hpp-${prod.id}`}
                      className="mg-kpi-num mt-1.5 text-[1.6rem] font-normal text-[var(--foreground)]"
                    >
                      {calc.hppPerPortionRp !== null
                        ? formatRp(calc.hppPerPortionRp)
                        : 'Belum dapat dihitung'}
                    </p>
                  </div>
                  <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-4">
                    <p className="text-xs font-medium text-[var(--foreground-muted)]">
                      Keuntungan Kotor / Porsi
                    </p>
                    <p
                      className={`mg-kpi-num mt-1.5 text-[1.6rem] font-normal ${
                        calc.grossProfitPerPortionRp !== null && calc.grossProfitPerPortionRp <= 0
                          ? 'text-[var(--danger-text)]'
                          : 'text-[var(--success-text)]'
                      }`}
                    >
                      {calc.grossProfitPerPortionRp !== null
                        ? formatRp(calc.grossProfitPerPortionRp)
                        : 'Belum dapat dihitung'}
                    </p>
                  </div>
                  <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-medium text-[var(--foreground-muted)]">
                        Persentase Keuntungan
                      </p>
                      {effectiveTarget !== null && (
                        <span className="text-[11px] text-[var(--foreground-subtle)] tabular-nums">
                          Target {effectiveTarget}%
                        </span>
                      )}
                    </div>
                    <p
                      className={`mg-kpi-num mt-1.5 text-[1.6rem] font-normal ${
                        calc.grossMarginPct !== null && calc.grossMarginPct < 0
                          ? 'text-[var(--danger-text)]'
                          : 'text-[var(--foreground)]'
                      }`}
                    >
                      {formatPct(calc.grossMarginPct)}
                    </p>
                    {calc.grossMarginPct !== null ? (
                      <div className="mt-2.5 space-y-1.5">
                        <TickMeter
                          percent={Math.max(0, Math.min(100, calc.grossMarginPct))}
                          targetPct={effectiveTarget}
                          ticks={20}
                          ariaLabel={`Persentase keuntungan ${prod.name}`}
                          tone={
                            calc.grossMarginPct <= 0
                              ? 'danger'
                              : effectiveTarget !== null && calc.grossMarginPct < effectiveTarget
                                ? 'warning'
                                : 'positive'
                          }
                          heightClass="h-2.5"
                        />
                        <p className="text-[11px] font-medium text-[var(--foreground-muted)]">
                          {calc.grossMarginPct <= 0
                            ? 'Rugi — harga jual di bawah atau sama dengan HPP'
                            : effectiveTarget === null
                              ? 'Target keuntungan belum diatur'
                              : calc.grossMarginPct >= effectiveTarget
                                ? 'Target tercapai'
                                : `Di bawah target (${(effectiveTarget - calc.grossMarginPct).toFixed(1).replace('.', ',')} poin)`}
                        </p>
                      </div>
                    ) : (
                      <p className="mt-2 text-[11px] text-[var(--foreground-muted)]">
                        Lengkapi harga bahan &amp; harga jual untuk menghitung.
                      </p>
                    )}
                  </div>
                </div>

                {/* Recipe Breakdown — Vertical Cards on Mobile, Table on Tablet/Desktop */}
                <div className="space-y-2 sm:hidden">
                  {calc.items.map((item) => (
                    <div
                      key={item.recipeItemId}
                      className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-muted)]/55 px-3 py-2.5 text-xs tabular-nums"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-[var(--foreground)]">
                            {item.ingredientName}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[var(--foreground-muted)]">
                            {formatNumberId(item.quantity)} {item.unit}
                            {item.unitPricePerBaseRp !== null && item.baseUnit
                              ? ` • ${formatRp(item.unitPricePerBaseRp)}/${item.baseUnit}`
                              : ''}
                          </p>
                        </div>
                        <p className="shrink-0 font-semibold text-[var(--foreground)]">
                          {item.itemCostPerPortionRp !== null
                            ? formatRp(item.itemCostPerPortionRp)
                            : '—'}
                        </p>
                      </div>
                      <div className="mt-1.5">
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
                              ? 'Pantau Otomatis'
                              : item.mappingType === 'proxy'
                                ? 'Indikasi Tren'
                                : 'Manual'}
                          </StatusBadge>
                        ) : (
                          <StatusBadge tone="danger">{item.error ?? 'Error'}</StatusBadge>
                        )}
                      </div>
                    </div>
                  ))}
                  <div className="flex items-center justify-between gap-2 rounded-[12px] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2.5 text-xs tabular-nums">
                    <span className="font-medium text-[var(--foreground-secondary)]">
                      Biaya Produksi Tambahan / Porsi
                    </span>
                    <span className="shrink-0 font-semibold text-[var(--foreground)]">
                      {formatRp(prod.extraProductionCostRp)}
                    </span>
                  </div>
                </div>

                <div className="hidden overflow-x-auto sm:block">
                  <table className="w-full min-w-[520px] text-left text-xs">
                    <thead className="border-b border-[var(--border)] text-[var(--foreground-muted)]">
                      <tr>
                        <th className="py-2 pr-3 font-medium">Bahan</th>
                        <th className="py-2 pr-3 font-medium">Takaran</th>
                        <th className="py-2 pr-3 font-medium">Harga Beli Terakhir</th>
                        <th className="py-2 pr-3 font-medium">Cara Pantau</th>
                        <th className="py-2 text-right font-medium">Biaya / Porsi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums text-[var(--foreground)]">
                      {calc.items.map((item) => (
                        <tr key={item.recipeItemId}>
                          <td className="py-2.5 pr-3 font-medium">{item.ingredientName}</td>
                          <td className="py-2.5 pr-3 text-[var(--foreground-secondary)]">
                            {formatNumberId(item.quantity)} {item.unit}
                          </td>
                          <td className="py-2.5 pr-3 text-[var(--foreground-secondary)]">
                            {item.unitPricePerBaseRp !== null && item.baseUnit
                              ? `${formatRp(item.unitPricePerBaseRp)}/${item.baseUnit}`
                              : '—'}
                          </td>
                          <td className="py-2.5 pr-3">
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
                                  ? 'Pantau Otomatis'
                                  : item.mappingType === 'proxy'
                                    ? 'Indikasi Tren'
                                    : 'Manual'}
                              </StatusBadge>
                            ) : (
                              <StatusBadge tone="danger">{item.error ?? 'Error'}</StatusBadge>
                            )}
                          </td>
                          <td className="py-2.5 text-right font-medium">
                            {item.itemCostPerPortionRp !== null
                              ? formatRp(item.itemCostPerPortionRp)
                              : 'Belum dapat dihitung'}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-[var(--surface-muted)]">
                        <td
                          className="px-2 py-2.5 font-medium text-[var(--foreground-secondary)]"
                          colSpan={4}
                        >
                          Biaya Produksi Tambahan / Porsi (gas, listrik, bumbu pelengkap)
                        </td>
                        <td className="px-2 py-2.5 text-right font-semibold">
                          {formatRp(prod.extraProductionCostRp)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* BR17 Market Coverage Disclosure */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-2.5 text-xs text-[var(--foreground-muted)]">
                  <span>
                    <strong className="text-[var(--foreground)]">
                      Cakupan Referensi Pasar (biaya bahan):
                    </strong>{' '}
                    <span
                      data-testid={`product-coverage-${prod.id}`}
                      className="font-semibold text-[var(--foreground)] tabular-nums"
                    >
                      {formatPct(calc.coverage.coveragePct)}
                    </span>{' '}
                    ({formatRp(calc.coverage.monitoredDirectCostRp)} dari{' '}
                    {formatRp(calc.coverage.totalIngredientCostRp)} biaya bahan, tidak termasuk
                    biaya produksi tambahan).
                  </span>
                  <span className="tabular-nums">
                    Otomatis: {calc.coverage.monitoredIngredientCount} • Indikasi:{' '}
                    {calc.coverage.proxyIngredientCount} • Manual:{' '}
                    {calc.coverage.manualIngredientCount}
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
        <form onSubmit={handleSaveProduct} noValidate className="space-y-4">
          {formError && <InlineAlert tone="danger">{formError}</InlineAlert>}

          <InlineAlert tone="info">
            Masukkan takaran bahan untuk membuat <strong>1 porsi produk</strong>. Satuan otomatis
            mengikuti satuan utama bahan baku yang Anda pilih.
          </InlineAlert>

          <div>
            <label
              htmlFor="prod-name"
              className="block text-xs font-semibold text-[var(--foreground-secondary)]"
            >
              Nama Produk *
            </label>
            <input
              id="prod-name"
              type="text"
              value={prodName}
              onChange={(e) => setProdName(e.target.value)}
              placeholder="Contoh: Mi Ayam Bakso"
              className="mg-input mt-1 px-3 py-2"
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="prod-sell"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Harga Jual / Porsi (Rp) *
              </label>
              <input
                id="prod-sell"
                type="number"
                min="1"
                step="1"
                value={sellingPriceStr}
                onChange={(e) => {
                  setSellingPriceStr(e.target.value);
                  if (sellingPriceError) setSellingPriceError(null);
                }}
                aria-invalid={Boolean(sellingPriceError)}
                aria-describedby={sellingPriceError ? 'prod-sell-error' : undefined}
                placeholder="12000"
                className="mg-input mt-1 px-3 py-2"
                required
              />
              {sellingPriceError && (
                <p
                  id="prod-sell-error"
                  data-testid="prod-sell-error"
                  role="alert"
                  className="mt-1 text-xs font-medium text-[var(--danger-text)]"
                >
                  {sellingPriceError}
                </p>
              )}
            </div>
            <div>
              <label
                htmlFor="prod-extra"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Biaya Produksi Tambahan / Porsi (Rp)
              </label>
              <input
                id="prod-extra"
                type="number"
                min="0"
                step="1"
                value={extraCostStr}
                onChange={(e) => setExtraCostStr(e.target.value)}
                placeholder="0 (boleh nol)"
                className="mg-input mt-1 px-3 py-2"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="prod-vol"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Perkiraan Penjualan Harian (porsi, opsional)
              </label>
              <input
                id="prod-vol"
                type="number"
                min="0"
                step="1"
                value={assumedVolStr}
                onChange={(e) => setAssumedVolStr(e.target.value)}
                placeholder="60"
                className="mg-input mt-1 px-3 py-2"
              />
            </div>
            <div>
              <label
                htmlFor="prod-target"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Target Persentase Keuntungan % (opsional)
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
                className="mg-input mt-1 px-3 py-2"
              />
            </div>
          </div>

          {/* Recipe Rows — 1-Portion Single-Unit Consistent Input */}
          <div className="space-y-2.5 rounded-[10px] border border-[var(--border)] bg-[var(--surface-muted)] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-[var(--foreground)]">
                  Kebutuhan Bahan untuk 1 Porsi
                </p>
                <p className="text-[11px] text-[var(--foreground-muted)]">
                  Contoh: 100 gram = 0,1 kg • 50 gram = 0,05 kg • 250 ml = 0,25 liter
                </p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  const first =
                    usableIngredients.find(
                      (u) => !rows.some((existing) => existing.ingredientId === u.id)
                    ) ?? usableIngredients[0];
                  if (!first) return;
                  setRows((prev) => [
                    ...prev,
                    {
                      rowKey: nextRowKey(),
                      ingredientId: first.id,
                      quantity: first.baseUnit === 'pcs' ? '1' : '0.1',
                    },
                  ]);
                }}
              >
                + Tambah Bahan
              </Button>
            </div>

            {rows.map((row, idx) => {
              const ing = usableIngredients.find((i) => i.id === row.ingredientId);
              const unitText = ing ? formatBaseUnitLabel(ing.baseUnit) : 'kg';

              return (
                <div
                  key={row.rowKey}
                  className="flex flex-col gap-2 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-muted)]/45 p-2.5 sm:grid sm:grid-cols-12 sm:items-center sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0"
                >
                  <select
                    aria-label={`Bahan baris ${idx + 1}`}
                    value={row.ingredientId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setRows((prev) =>
                        prev.map((r) =>
                          r.rowKey === row.rowKey ? { ...r, ingredientId: nextId } : r
                        )
                      );
                    }}
                    className="mg-select w-full px-2.5 py-2 text-xs sm:col-span-6"
                  >
                    {usableIngredients.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} ({formatBaseUnitLabel(i.baseUnit)})
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center gap-1.5 sm:col-span-6">
                    <input
                      aria-label={`Takaran baris ${idx + 1}`}
                      type="text"
                      inputMode="decimal"
                      value={row.quantity}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (/^[0-9]*[.,]?[0-9]*$/.test(val)) {
                          setRows((prev) =>
                            prev.map((r) =>
                              r.rowKey === row.rowKey ? { ...r, quantity: val } : r
                            )
                          );
                        }
                      }}
                      placeholder="0.05"
                      className="mg-input min-w-0 flex-1 px-2.5 py-2 text-xs tabular-nums"
                    />
                    <span
                      data-testid={`recipe-unit-badge-${idx}`}
                      className="shrink-0 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-xs font-semibold text-[var(--foreground-secondary)]"
                    >
                      {unitText}
                    </span>
                    <button
                      type="button"
                      aria-label={`Hapus baris ${idx + 1}`}
                      onClick={() =>
                        setRows((prev) => prev.filter((r) => r.rowKey !== row.rowKey))
                      }
                      className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-[8px] text-[var(--foreground-muted)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger-text)]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEditorOpen(false)}>
              Batal
            </Button>
            <Button type="submit" data-testid="submit-product-recipe">
              Simpan Produk &amp; Resep
            </Button>
          </div>
        </form>
      </Modal>

      {/* Target Margin Pricing Calculator Modal */}
      <Modal
        open={Boolean(calcModalProd)}
        title={`Kalkulator Harga Target Margin — ${calcModalProd?.product.name ?? ''}`}
        onClose={() => setCalcModalProd(null)}
      >
        {calcModalProd && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3 rounded-[10px] border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-xs">
              <div>
                <p className="text-[var(--foreground-muted)]">HPP Aktual / Porsi</p>
                <p className="mt-0.5 text-base font-semibold text-[var(--foreground)] tabular-nums">
                  {formatRp(calcModalProd.hppRp)}
                </p>
              </div>
              <div>
                <p className="text-[var(--foreground-muted)]">Harga Jual Saat Ini</p>
                <p className="mt-0.5 text-base font-semibold text-[var(--foreground)] tabular-nums">
                  {formatRp(calcModalProd.product.sellingPriceRp)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="calc-target-pct"
                  className="block text-xs font-semibold text-[var(--foreground-secondary)]"
                >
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
                  className="mg-input mt-1 px-3 py-2"
                />
              </div>
              <div>
                <label
                  htmlFor="calc-round"
                  className="block text-xs font-semibold text-[var(--foreground-secondary)]"
                >
                  Pembulatan ke Atas
                </label>
                <select
                  id="calc-round"
                  value={calcRounding}
                  onChange={(e) => setCalcRounding(Number(e.target.value) as 0 | 100 | 500)}
                  className="mg-select mt-1 px-3 py-2"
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
              <div className="space-y-2 rounded-[10px] border border-[var(--primary-soft-border)] bg-[var(--primary-soft)] p-4">
                <p className="text-xs font-semibold text-[var(--primary-text)]">
                  Rekomendasi Harga Jual (bukan perubahan otomatis)
                </p>
                <p className="text-2xl font-semibold text-[var(--foreground)] tabular-nums">
                  {formatRp(targetCalcResult.recommendedPriceRp)}
                </p>
                <p className="text-xs text-[var(--foreground-secondary)] tabular-nums">
                  Minimal eksak: {formatRp(targetCalcResult.exactMinPriceRp)} • Margin aktual
                  setelah pembulatan:{' '}
                  <strong>{formatPct(targetCalcResult.actualMarginAfterRoundingPct)}</strong>
                </p>

                <label className="mt-2 flex cursor-pointer items-start gap-2 pt-2 text-xs text-[var(--foreground-secondary)]">
                  <input
                    type="checkbox"
                    checked={confirmApplyPrice}
                    onChange={(e) => setConfirmApplyPrice(e.target.checked)}
                  />
                  <span>
                    Saya mengonfirmasi penerapan harga jual baru untuk penjualan berikutnya (riwayat
                    penjualan lama tetap utuh).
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

      {/* Delete Product Confirmation Modal */}
      <Modal
        open={Boolean(deleteTargetProduct)}
        onClose={() => setDeleteTargetProduct(null)}
        title={deleteTargetProduct ? `Hapus produk ${deleteTargetProduct.name}?` : 'Hapus Produk'}
      >
        {deleteTargetProduct && (
          <div className="space-y-4">
            <p className="text-sm leading-relaxed text-[var(--foreground-secondary)]">
              Tindakan ini akan menghapus produk{' '}
              <strong className="text-[var(--foreground)]">{deleteTargetProduct.name}</strong> dari
              daftar aktif. Riwayat penjualan lama dan catatan HPP sebelumnya tetap dipertahankan
              agar laporan keuangan tidak rusak.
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
