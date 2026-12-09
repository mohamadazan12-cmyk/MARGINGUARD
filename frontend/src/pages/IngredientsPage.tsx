import React, { lazy, Suspense, useMemo, useState } from 'react';
import { History, Plus, RefreshCw, Search, ShoppingCart, Table2, Trash2 } from 'lucide-react';
import { useApp } from '../app/AppProvider';
import { searchCommodityCatalog } from '../domain/catalogSearch';
import {
  isDateInRangeInclusive,
  resolvePeriodRange,
  type PeriodPreset,
} from '../domain/finance';
import {
  getIngredientPriceHistory,
  getJakartaToday,
  getLatestPriceEntry,
  isManualPriceStale,
} from '../domain/pricing';
import {
  areUnitsCompatible,
  computeUnitPricePerBase,
  getBaseUnitFor,
  normalizeExternalUnit,
} from '../domain/units';
import type {
  Commodity,
  Ingredient,
  MappingType,
  PaymentMethod,
  Purchase,
  Unit,
} from '../domain/types';
import { formatDateId, formatNumberId, formatRp } from '../lib/format';
import {
  Button,
  Card,
  EmptyState,
  InlineAlert,
  KpiCard,
  Modal,
  PageHeader,
  Skeleton,
  StatusBadge,
} from '../components/ui';

const PurchaseSummaryChart = lazy(() =>
  import('../components/charts/PurchaseSummaryChart').then((m) => ({
    default: m.PurchaseSummaryChart,
  }))
);

const UNITS: Unit[] = ['kg', 'g', 'l', 'ml', 'pcs', 'unit'];

function formatPaymentMethodLabel(method: PaymentMethod): string {
  if (method === 'cash') return 'Tunai';
  if (method === 'qris') return 'QRIS';
  return 'Transfer';
}

export function IngredientsPage() {
  const {
    state,
    activeBusiness,
    activeIngredients,
    activePriceEntries,
    activeProducts,
    activeRecipeItems,
    activePurchases,
    addIngredient,
    updateIngredientMapping,
    archiveOrDeleteIngredient,
    recordPriceQuote,
    recordPurchase,
    deletePurchase,
    pushToast,
  } = useApp();

  const today = getJakartaToday();
  const [searchFilter, setSearchFilter] = useState('');
  const [mappingFilter, setMappingFilter] = useState<'all' | 'monitored' | 'manual' | 'purchases'>(
    'all'
  );
  const [purchasePreset, setPurchasePreset] = useState<Exclude<PeriodPreset, 'this_month'>>('30d');
  const [purchaseCustomStart, setPurchaseCustomStart] = useState(today);
  const [purchaseCustomEnd, setPurchaseCustomEnd] = useState(today);
  const [showPurchaseTable, setShowPurchaseTable] = useState(false);
  const [deletePurchaseTarget, setDeletePurchaseTarget] = useState<Purchase | null>(null);
  const [deleteIngTarget, setDeleteIngTarget] = useState<Ingredient | null>(null);
  const [showAdvancedAdd, setShowAdvancedAdd] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [ingName, setIngName] = useState('');
  const [qtyStr, setQtyStr] = useState('1');
  const [unit, setUnit] = useState<Unit>('kg');
  const [totalRpStr, setTotalRpStr] = useState('');
  const [isExplicitFree, setIsExplicitFree] = useState(false);
  const [actualDate, setActualDate] = useState(today);
  const [supplier, setSupplier] = useState('');
  const [note, setNote] = useState('');
  const [recordAsCashPurchase, setRecordAsCashPurchase] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [mappingType, setMappingType] = useState<MappingType>('manual');
  const [selectedCommodity, setSelectedCommodity] = useState<Commodity | null>(null);
  const [mappingConfirmed, setMappingConfirmed] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const [actionModal, setActionModal] = useState<{
    mode: 'purchase' | 'quote';
    ingredient: Ingredient;
  } | null>(null);
  const [actQty, setActQty] = useState('1');
  const [actUnit, setActUnit] = useState<Unit>('kg');
  const [actTotalRp, setActTotalRp] = useState('');
  const [actDate, setActDate] = useState(today);
  const [actSupplier, setActSupplier] = useState('');
  const [actPayment, setActPayment] = useState<PaymentMethod>('cash');
  const [actNote, setActNote] = useState('');
  const [actExplicitFree, setActExplicitFree] = useState(false);
  const [actError, setActError] = useState<string | null>(null);

  const [historyIng, setHistoryIng] = useState<Ingredient | null>(null);
  const [editMapIng, setEditMapIng] = useState<Ingredient | null>(null);
  const [editMapSearch, setEditMapSearch] = useState('');
  const [editMapType, setEditMapType] = useState<MappingType>('manual');
  const [editMapCommodity, setEditMapCommodity] = useState<Commodity | null>(null);
  const [editMapConfirmed, setEditMapConfirmed] = useState(false);
  const [editMapError, setEditMapError] = useState<string | null>(null);

  const catalogSuggestions = useMemo(
    () => searchCommodityCatalog(ingName, state.catalogCache, 5),
    [ingName, state.catalogCache]
  );

  const editMapSuggestions = useMemo(
    () => searchCommodityCatalog(editMapSearch, state.catalogCache, 5),
    [editMapSearch, state.catalogCache]
  );

  const purchaseRange = useMemo(
    () =>
      resolvePeriodRange(purchasePreset, today, {
        startDate: purchaseCustomStart,
        endDate: purchaseCustomEnd,
      }),
    [purchasePreset, today, purchaseCustomStart, purchaseCustomEnd]
  );

  const filteredPurchases = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    return activePurchases
      .filter(
        (p) =>
          isDateInRangeInclusive(p.date, purchaseRange.startDate, purchaseRange.endDate) &&
          (!q ||
            p.ingredientNameSnapshot.toLowerCase().includes(q) ||
            (p.supplier?.toLowerCase().includes(q) ?? false) ||
            (p.note?.toLowerCase().includes(q) ?? false) ||
            formatPaymentMethodLabel(p.paymentMethod).toLowerCase().includes(q))
      )
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [activePurchases, purchaseRange.startDate, purchaseRange.endDate, searchFilter]);

  const purchaseSummary = useMemo(() => {
    const totalSpendRp = filteredPurchases.reduce((sum, p) => sum + p.totalRp, 0);
    const byIngredientMap = new Map<string, { ingredientName: string; totalRp: number; count: number }>();
    const payCounts: Record<PaymentMethod, number> = { cash: 0, transfer: 0, qris: 0 };

    for (const p of filteredPurchases) {
      payCounts[p.paymentMethod] = (payCounts[p.paymentMethod] ?? 0) + 1;
      const existing = byIngredientMap.get(p.ingredientNameSnapshot);
      if (existing) {
        existing.totalRp += p.totalRp;
        existing.count += 1;
      } else {
        byIngredientMap.set(p.ingredientNameSnapshot, {
          ingredientName: p.ingredientNameSnapshot,
          totalRp: p.totalRp,
          count: 1,
        });
      }
    }

    const byIngredient = Array.from(byIngredientMap.values()).sort((a, b) => b.totalRp - a.totalRp);
    const topIngredient = byIngredient[0] ?? null;
    const topSharePct =
      topIngredient && totalSpendRp > 0 ? Math.round((topIngredient.totalRp / totalSpendRp) * 100) : 0;

    return {
      totalSpendRp,
      byIngredient,
      topIngredient,
      topSharePct,
      payCounts,
    };
  }, [filteredPurchases]);

  if (!activeBusiness) return null;

  const activeNonArchived = activeIngredients.filter((ing) => !ing.archivedAt);
  const monitoredCount = activeNonArchived.filter((ing) => ing.mappingType !== 'manual').length;
  const manualCount = activeNonArchived.filter((ing) => ing.mappingType === 'manual').length;

  const filteredIngredients = activeNonArchived.filter((ing) => {
    if (mappingFilter === 'monitored' && ing.mappingType === 'manual') return false;
    if (mappingFilter === 'manual' && ing.mappingType !== 'manual') return false;
    if (!searchFilter.trim()) return true;
    const q = searchFilter.toLowerCase();
    return (
      ing.name.toLowerCase().includes(q) ||
      (ing.commodityLabel?.toLowerCase().includes(q) ?? false)
    );
  });

  const liveAddUnitPrice = (() => {
    const qty = Number(qtyStr);
    const total = totalRpStr.trim() === '' ? NaN : Number(totalRpStr);
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(total) || total < 0) return null;
    if (total === 0 && !isExplicitFree) return null;
    const res = computeUnitPricePerBase({
      totalPriceRp: total,
      quantity: qty,
      purchaseUnit: unit,
      isExplicitFree,
    });
    return res.ok ? res : null;
  })();

  const liveActUnitPrice = (() => {
    if (!actionModal) return null;
    const qty = Number(actQty);
    const total = actTotalRp.trim() === '' ? NaN : Number(actTotalRp);
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(total) || total < 0) return null;
    if (total === 0 && !actExplicitFree) return null;
    const res = computeUnitPricePerBase({
      totalPriceRp: total,
      quantity: qty,
      purchaseUnit: actUnit,
      expectedBaseUnit: actionModal.ingredient.baseUnit,
      isExplicitFree: actExplicitFree,
    });
    return res.ok ? res : null;
  })();

  const activeProductsUsingIngredient = (ingredientId: string) => {
    const prodIds = new Set(
      activeRecipeItems.filter((ri) => ri.ingredientId === ingredientId).map((ri) => ri.productId)
    );
    return activeProducts.filter((p) => !p.archivedAt && prodIds.has(p.id));
  };

  const selectedUnitCompatibleWithCommodity = (() => {
    if (!selectedCommodity) return true;
    const extUnit = normalizeExternalUnit(selectedCommodity.referenceUnit);
    if (!extUnit) return false;
    return areUnitsCompatible(getBaseUnitFor(unit), extUnit);
  })();

  const resetAddForm = () => {
    setIngName('');
    setQtyStr('1');
    setUnit('kg');
    setTotalRpStr('');
    setIsExplicitFree(false);
    setActualDate(today);
    setSupplier('');
    setNote('');
    setRecordAsCashPurchase(false);
    setPaymentMethod('cash');
    setMappingType('manual');
    setSelectedCommodity(null);
    setMappingConfirmed(false);
    setAddError(null);
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAddError(null);
    const failAdd = (msg: string) => {
      setAddError(msg);
      pushToast('warning', msg);
    };
    const qty = Number(qtyStr);
    const totalRp = totalRpStr.trim() === '' ? NaN : Number(totalRpStr);

    if (!ingName.trim()) {
      failAdd('Nama bahan wajib diisi.');
      return;
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      failAdd('Jumlah beli wajib angka valid > 0.');
      return;
    }
    if (!Number.isFinite(totalRp) || totalRp < 0) {
      failAdd('Nominal total wajib diisi (kolom kosong tidak dianggap Rp0).');
      return;
    }
    if (totalRp === 0 && !isExplicitFree) {
      failAdd('Harga Rp0 hanya valid jika bahan ditandai gratis secara eksplisit.');
      return;
    }
    if (mappingType !== 'manual' && (!selectedCommodity || !mappingConfirmed)) {
      failAdd('Centang konfirmasi pemantauan harga otomatis sebelum menyimpan.');
      return;
    }

    const created = addIngredient({
      name: ingName,
      quantity: qty,
      purchaseUnit: unit,
      totalPriceRp: totalRp,
      isExplicitFree,
      actualDate,
      supplier,
      note,
      recordAsCashPurchase,
      paymentMethod,
      mappingType,
      commodityId: selectedCommodity?.externalId ?? null,
      commodityLabel: selectedCommodity?.label ?? null,
      commodityUnit: selectedCommodity?.referenceUnit ?? null,
      mappingConfirmed,
    });

    if (created) {
      resetAddForm();
      setAddOpen(false);
    }
  };

  const openActionModal = (mode: 'purchase' | 'quote', ing: Ingredient) => {
    setActionModal({ mode, ingredient: ing });
    setActQty('1');
    setActUnit(ing.baseUnit);
    setActTotalRp('');
    setActDate(today);
    setActSupplier('');
    setActPayment('cash');
    setActNote('');
    setActExplicitFree(false);
    setActError(null);
  };

  const handleActionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionModal) return;
    setActError(null);
    const qty = Number(actQty);
    const totalRp = actTotalRp.trim() === '' ? NaN : Number(actTotalRp);

    if (!Number.isFinite(qty) || qty <= 0) {
      setActError('Jumlah wajib angka > 0.');
      return;
    }
    if (!Number.isFinite(totalRp) || totalRp < 0) {
      setActError('Nominal harga wajib diisi berupa angka valid.');
      return;
    }
    if (totalRp === 0 && !actExplicitFree) {
      setActError('Harga Rp0 wajib ditandai bahan gratis secara eksplisit.');
      return;
    }

    if (actionModal.mode === 'purchase') {
      const created = recordPurchase({
        ingredientId: actionModal.ingredient.id,
        quantity: qty,
        unit: actUnit,
        totalRp,
        isExplicitFree: actExplicitFree,
        date: actDate,
        paymentMethod: actPayment,
        supplier: actSupplier,
        note: actNote,
      });
      if (created) setActionModal(null);
    } else {
      const ok = recordPriceQuote({
        ingredientId: actionModal.ingredient.id,
        quantity: qty,
        purchaseUnit: actUnit,
        totalPriceRp: totalRp,
        isExplicitFree: actExplicitFree,
        actualDate: actDate,
        supplier: actSupplier,
        note: actNote,
      });
      if (ok) setActionModal(null);
    }
  };

  return (
    <div className="mg-page-enter space-y-5">
      <PageHeader
        title="Bahan Baku & Pembelian"
        subtitle="Catat bahan baku dan harga beli usaha Anda. Pilih pantau otomatis untuk bahan yang tersedia di data harga pangan, atau catat manual untuk bahan lainnya."
        actions={
          <Button
            onClick={() => {
              resetAddForm();
              setShowAdvancedAdd(false);
              setAddOpen(true);
            }}
            data-testid="btn-add-ingredient"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Tambah Bahan Baru
          </Button>
        }
      />

      {/* Pill Filter Tabs + Search Bar (Hybrid Design 1 + Oritics) */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
        <div
          role="group"
          aria-label="Filter jenis pemantauan bahan"
          className="mg-scrollbar-none flex w-full flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 sm:w-auto sm:flex-wrap"
        >
          {(
            [
              ['all', `Semua Bahan (${activeNonArchived.length})`],
              ['monitored', `Pantau Harga Pasar (${monitoredCount})`],
              ['manual', `Catat Manual (${manualCount})`],
              ['purchases', `Riwayat Pembelian (${activePurchases.length})`],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              aria-pressed={mappingFilter === val}
              data-testid={val === 'purchases' ? 'tab-purchase-history' : undefined}
              onClick={() => setMappingFilter(val)}
              className={`min-h-[36px] shrink-0 cursor-pointer whitespace-nowrap rounded-full border px-3.5 text-xs font-semibold transition-colors ${
                mappingFilter === val
                  ? 'border-[var(--nav-active-bg)] bg-[var(--nav-active-bg)] text-[var(--nav-active-fg)] shadow-[var(--shadow-xs)]'
                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-muted)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:min-w-[200px] sm:max-w-xs sm:flex-1">
          <Search
            className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-[var(--foreground-subtle)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            placeholder={
              mappingFilter === 'purchases'
                ? 'Cari bahan, pemasok, atau metode bayar...'
                : 'Cari bahan baku...'
            }
            aria-label={
              mappingFilter === 'purchases' ? 'Cari riwayat pembelian bahan' : 'Cari daftar bahan'
            }
            className="mg-input rounded-full py-2 pl-9 pr-3.5 text-xs"
          />
        </div>
      </div>

      {mappingFilter === 'purchases' ? (
        <div className="space-y-4" data-testid="purchase-history-section">
          {/* Period Filter Bar: Hari ini | 7 Hari | 30 Hari | Kustom */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
              <div
                role="group"
                aria-label="Filter periode riwayat pembelian"
                className="mg-scrollbar-none flex w-full flex-nowrap items-center gap-0.5 overflow-x-auto rounded-full border border-[var(--border)] bg-[var(--surface)] p-1 shadow-[var(--shadow-xs)] sm:inline-flex sm:w-auto"
              >
                {(
                  [
                    ['today', 'Hari ini'],
                    ['7d', '7 Hari'],
                    ['30d', '30 Hari'],
                    ['custom', 'Kustom'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={purchasePreset === val}
                    data-testid={`purchase-period-${val}`}
                    onClick={() => setPurchasePreset(val)}
                    className={`min-h-[34px] shrink-0 cursor-pointer whitespace-nowrap rounded-full px-3 text-xs font-medium transition-colors sm:min-h-[32px] ${
                      purchasePreset === val
                        ? 'bg-[var(--nav-active-bg)] text-[var(--nav-active-fg)]'
                        : 'text-[var(--foreground-secondary)] hover:bg-[var(--surface-muted)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {purchasePreset === 'custom' && (
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 text-xs text-[var(--foreground-muted)] sm:flex">
                  <input
                    aria-label="Tanggal mulai pembelian"
                    type="date"
                    value={purchaseCustomStart}
                    onChange={(e) => setPurchaseCustomStart(e.target.value)}
                    className="mg-input px-2.5 py-1.5 text-xs sm:w-auto"
                  />
                  <span className="text-center">–</span>
                  <input
                    aria-label="Tanggal akhir pembelian"
                    type="date"
                    value={purchaseCustomEnd}
                    onChange={(e) => setPurchaseCustomEnd(e.target.value)}
                    className="mg-input px-2.5 py-1.5 text-xs sm:w-auto"
                  />
                </div>
              )}
            </div>

            <p className="text-xs text-[var(--foreground-muted)]">
              Periode: <strong className="text-[var(--foreground)]">{purchaseRange.label}</strong>
            </p>
          </div>

          {/* 3 Summary KPI Cards */}
          <div className="grid gap-3.5 sm:grid-cols-3">
            <KpiCard
              label="Total Belanja Bahan"
              value={filteredPurchases.length > 0 ? formatRp(purchaseSummary.totalSpendRp) : 'Rp0'}
              sublabel={
                filteredPurchases.length > 0
                  ? `Akumulasi pengeluaran belanja bahan (${purchaseRange.label}).`
                  : 'Belum ada pembelian bahan tercatat pada periode ini.'
              }
            />
            <KpiCard
              label="Jumlah Pembelian"
              value={`${filteredPurchases.length} transaksi`}
              sublabel={
                filteredPurchases.length > 0
                  ? `Tunai: ${purchaseSummary.payCounts.cash} • Transfer: ${purchaseSummary.payCounts.transfer} • QRIS: ${purchaseSummary.payCounts.qris}`
                  : 'Seluruh pembelian dari Bahan & Keuangan tampil otomatis di sini.'
              }
            />
            <KpiCard
              label="Pengeluaran Terbesar"
              value={purchaseSummary.topIngredient ? purchaseSummary.topIngredient.ingredientName : 'Belum ada data'}
              sublabel={
                purchaseSummary.topIngredient
                  ? `${formatRp(purchaseSummary.topIngredient.totalRp)} (${purchaseSummary.topSharePct}% dari total belanja periode ini)`
                  : 'Catat pembelian bahan untuk melihat porsi belanja terbesar.'
              }
            />
          </div>

          {filteredPurchases.length === 0 ? (
            <EmptyState
              title="Belum ada pembelian bahan pada periode ini"
              description="Coba pilih rentang waktu 30 Hari / Kustom atau catat pembelian baru dari daftar bahan baku Anda."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  {purchasePreset !== '30d' && activePurchases.length > 0 && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setPurchasePreset('30d')}
                    >
                      Lihat 30 Hari Terakhir
                    </Button>
                  )}
                  <Button size="sm" onClick={() => setMappingFilter('all')}>
                    Kembali ke Daftar Bahan
                  </Button>
                </div>
              }
            />
          ) : (
            <Card className="min-w-0 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                <div>
                  <h2 className="text-base font-semibold text-[var(--foreground)]">
                    Ringkasan Belanja per Bahan
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">
                    Perbandingan total pengeluaran pembelian bahan baku pada {purchaseRange.label}.
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setShowPurchaseTable((v) => !v)}
                  data-testid="btn-toggle-purchase-table"
                >
                  <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {showPurchaseTable ? 'Sembunyikan Tabel' : 'Tampilkan Tabel'}
                </Button>
              </div>

              <Suspense fallback={<Skeleton className="h-[250px] w-full" />}>
                <PurchaseSummaryChart data={purchaseSummary.byIngredient} />
              </Suspense>

              {showPurchaseTable && (
                <div
                  className="border-t border-[var(--border-subtle)] pt-3"
                  data-testid="purchase-history-table"
                >
                  <div className="space-y-2.5 sm:hidden">
                    {filteredPurchases.map((p) => {
                      const unitPrice = p.quantity > 0 ? Math.round(p.totalRp / p.quantity) : 0;
                      return (
                        <div
                          key={p.id}
                          className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-muted)]/60 p-3.5 text-xs tabular-nums"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-semibold text-[var(--foreground)]">
                                {p.ingredientNameSnapshot}
                              </p>
                              <p className="mt-0.5 text-[11px] text-[var(--foreground-muted)]">
                                {formatDateId(p.date)} • {formatNumberId(p.quantity)} {p.unit} ({formatRp(unitPrice)}/{p.unit})
                              </p>
                            </div>
                            <p className="shrink-0 font-semibold text-[var(--danger-text)]">
                              -{formatRp(p.totalRp)}
                            </p>
                          </div>
                          {p.note && (
                            <p className="mt-1.5 text-[11px] text-[var(--foreground-muted)]">{p.note}</p>
                          )}
                          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
                            <span className="truncate text-[11px] text-[var(--foreground-muted)]">
                              {p.supplier || '—'} • {formatPaymentMethodLabel(p.paymentMethod)}
                            </span>
                            <button
                              type="button"
                              onClick={() => setDeletePurchaseTarget(p)}
                              className="inline-flex min-h-[34px] shrink-0 cursor-pointer items-center gap-1 rounded-[8px] border border-[var(--danger-border)] bg-[var(--danger-bg)]/60 px-2.5 py-1 text-xs font-medium text-[var(--danger-text)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Hapus
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="hidden overflow-x-auto sm:block">
                    <table className="w-full min-w-[660px] text-left text-xs">
                      <thead className="border-b border-[var(--border)] text-[var(--foreground-muted)]">
                        <tr>
                          <th className="py-2 pr-3 font-medium">Tanggal</th>
                          <th className="py-2 pr-3 font-medium">Bahan</th>
                          <th className="py-2 pr-3 font-medium">Jumlah</th>
                          <th className="py-2 pr-3 font-medium">Harga Satuan</th>
                          <th className="py-2 pr-3 font-medium">Total Bayar</th>
                          <th className="py-2 pr-3 font-medium">Pemasok &amp; Bayar</th>
                          <th className="py-2 text-right font-medium">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums text-[var(--foreground)]">
                        {filteredPurchases.map((p) => {
                          const unitPrice = p.quantity > 0 ? Math.round(p.totalRp / p.quantity) : 0;
                          return (
                            <tr key={p.id}>
                              <td className="whitespace-nowrap py-2.5 pr-3 text-[var(--foreground-secondary)]">
                                {formatDateId(p.date)}
                              </td>
                              <td className="py-2.5 pr-3">
                                <span className="font-semibold text-[var(--foreground)]">
                                  {p.ingredientNameSnapshot}
                                </span>
                                {p.note && (
                                  <p className="mt-0.5 text-[11px] text-[var(--foreground-muted)]">
                                    {p.note}
                                  </p>
                                )}
                              </td>
                              <td className="whitespace-nowrap py-2.5 pr-3">
                                {formatNumberId(p.quantity)} {p.unit}
                              </td>
                              <td className="whitespace-nowrap py-2.5 pr-3 text-[var(--foreground-secondary)]">
                                {formatRp(unitPrice)}/{p.unit}
                              </td>
                              <td className="whitespace-nowrap py-2.5 pr-3 font-semibold text-[var(--danger-text)]">
                                -{formatRp(p.totalRp)}
                              </td>
                              <td className="py-2.5 pr-3 text-[var(--foreground-muted)]">
                                {p.supplier || '—'} • {formatPaymentMethodLabel(p.paymentMethod)}
                              </td>
                              <td className="whitespace-nowrap py-2.5 text-right">
                                <button
                                  type="button"
                                  aria-label={`Hapus pembelian ${p.ingredientNameSnapshot}`}
                                  onClick={() => setDeletePurchaseTarget(p)}
                                  className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-[6px] px-2 py-1 text-xs font-medium text-[var(--danger-text)] hover:bg-[var(--danger-bg)]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  Hapus
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </Card>
          )}
        </div>
      ) : filteredIngredients.length === 0 ? (
        <EmptyState
          title="Belum ada bahan baku tercatat"
          description="Tambahkan bahan pertama Anda (baik yang terhubung katalog PIHPS maupun bahan manual seperti mi basah atau kemasan) untuk menghitung HPP resep."
          action={
            <Button
              onClick={() => {
                resetAddForm();
                setAddOpen(true);
              }}
            >
              Tambah Bahan Pertama
            </Button>
          }
        />
      ) : (
        <div id="ingredients-list-section" className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {filteredIngredients.map((ing) => {
            const latest = getLatestPriceEntry(activePriceEntries, ing.id, activeBusiness.id);
            const staleInfo = isManualPriceStale(
              ing,
              latest,
              today,
              activeBusiness.manualPriceStaleDays
            );

            return (
              <Card key={ing.id} className="flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-base font-semibold text-[var(--foreground)]">{ing.name}</h2>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {ing.mappingType === 'direct' && (
                          <StatusBadge tone="success">
                            Pantau Otomatis: {ing.commodityLabel}
                          </StatusBadge>
                        )}
                        {ing.mappingType === 'proxy' && (
                          <StatusBadge tone="warning">
                            Indikasi Tren Pasar: {ing.commodityLabel}
                          </StatusBadge>
                        )}
                        {ing.mappingType === 'manual' && (
                          <StatusBadge tone="neutral">Catat Harga Sendiri</StatusBadge>
                        )}
                        {staleInfo.isStale && (
                          <StatusBadge tone="warning">
                            Harga terakhir belum diperbarui ({staleInfo.ageDays ?? '>14'} hari)
                          </StatusBadge>
                        )}
                      </div>
                    </div>
                    <div className="shrink-0 text-right tabular-nums">
                      <p className="text-[11px] font-medium text-[var(--foreground-muted)]">
                        Harga beli kamu
                      </p>
                      <p className="mg-kpi-num mt-0.5 text-xl font-medium text-[var(--foreground)]">
                        {latest
                          ? `${formatRp(latest.unitPricePerBaseRp)}/${ing.baseUnit}`
                          : 'Belum ada'}
                      </p>
                    </div>
                  </div>

                  {latest && (
                    <p className="mt-2.5 text-xs leading-relaxed text-[var(--foreground-muted)] tabular-nums">
                      Terakhir diperbarui:{' '}
                      <strong className="text-[var(--foreground-secondary)]">
                        {formatDateId(latest.actualDate)}
                      </strong>{' '}
                      • {formatNumberId(latest.quantity)} {latest.purchaseUnit} ={' '}
                      {formatRp(latest.totalPriceRp)} (
                      {latest.kind === 'purchase'
                        ? 'Pembelian aktual'
                        : latest.kind === 'quote'
                          ? 'Penawaran/Referensi'
                          : 'Harga awal'}
                      ){latest.supplier ? ` • ${latest.supplier}` : ''}
                    </p>
                  )}
                </div>

                {!ing.archivedAt && (
                  <div className="mt-3.5 flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-3">
                    <Button
                      size="sm"
                      onClick={() => openActionModal('purchase', ing)}
                      data-testid={`btn-purchase-${ing.id}`}
                    >
                      <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
                      Catat Pembelian
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => openActionModal('quote', ing)}
                      data-testid={`btn-quote-${ing.id}`}
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Catat Harga Saja
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setHistoryIng(ing)}>
                      <History className="h-3.5 w-3.5" aria-hidden="true" />
                      Riwayat
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setEditMapIng(ing);
                        setEditMapSearch(ing.commodityLabel ?? ing.name);
                        setEditMapType(ing.mappingType);
                        setEditMapCommodity(
                          state.catalogCache.find((c) => c.externalId === ing.commodityId) ?? null
                        );
                        setEditMapConfirmed(Boolean(ing.confirmedAt));
                      }}
                    >
                      Pantau Harga
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Hapus bahan ${ing.name}`}
                      data-testid={`btn-delete-ing-${ing.id}`}
                      onClick={() => setDeleteIngTarget(ing)}
                    >
                      <Trash2
                        className="h-3.5 w-3.5 text-[var(--danger-text)]"
                        aria-hidden="true"
                      />
                      Hapus
                    </Button>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Add Ingredient Modal */}
      <Modal open={addOpen} title="Tambah Bahan Baku Baru" onClose={() => setAddOpen(false)}>
        <form onSubmit={handleAddSubmit} className="space-y-4">
          {addError && <InlineAlert tone="danger">{addError}</InlineAlert>}

          <div>
            <label
              htmlFor="new-ing-name"
              className="block text-xs font-semibold text-[var(--foreground-secondary)]"
            >
              Nama Bahan Baku (ketik untuk saran katalog lokal) *
            </label>
            <input
              id="new-ing-name"
              type="text"
              value={ingName}
              onChange={(e) => setIngName(e.target.value)}
              placeholder="Contoh: Daging ayam ras, Mi basah, Telur, Bawang merah"
              className="mg-input mt-1.5 px-3 py-2"
              required
            />

            {catalogSuggestions.length > 0 ? (
              <div
                data-testid="catalog-suggestions"
                className="mt-2 rounded-[10px] border border-[var(--border)] bg-[var(--surface-muted)] p-2.5"
              >
                <p className="mb-1.5 text-[11px] font-medium text-[var(--foreground-muted)]">
                  Komoditas acuan harga pasar yang tersedia (opsional, pilih jika cocok):
                </p>
                <div className="space-y-1">
                  {catalogSuggestions.map((hit) => {
                    const isSelected = selectedCommodity?.externalId === hit.commodity.externalId;
                    return (
                      <button
                        key={hit.commodity.externalId}
                        type="button"
                        onClick={() => {
                          setSelectedCommodity(hit.commodity);
                          const extUnit = normalizeExternalUnit(hit.commodity.referenceUnit);
                          const compat = extUnit
                            ? areUnitsCompatible(getBaseUnitFor(unit), extUnit)
                            : false;
                          setMappingType(compat ? 'direct' : 'manual');
                          setMappingConfirmed(false);
                        }}
                        className={`flex w-full cursor-pointer items-center justify-between rounded-[7px] border px-2.5 py-2 text-left text-xs transition-colors ${
                          isSelected
                            ? 'border-[var(--primary-soft-border)] bg-[var(--primary-soft)] font-semibold text-[var(--primary-text)]'
                            : 'border-transparent bg-[var(--surface)] text-[var(--foreground)] hover:bg-[var(--surface-hover)]'
                        }`}
                      >
                        <span>
                          {hit.commodity.label}{' '}
                          <span className="text-[var(--foreground-muted)]">
                            ({hit.commodity.category} • per {hit.commodity.referenceUnit})
                          </span>
                        </span>
                        <span className="text-[11px] font-semibold text-[var(--primary-text)]">
                          {isSelected ? 'Dipilih' : 'Pilih'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              ingName.trim().length >= 2 && (
                <p
                  data-testid="catalog-not-found-notice"
                  className="mt-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-xs text-[var(--foreground-muted)]"
                >
                  Harga <strong className="text-[var(--foreground)]">{ingName.trim()}</strong> belum
                  tersedia dalam data harga pangan. Anda tetap dapat mencatat harga beli secara
                  manual.
                </p>
              )
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <div>
              <label
                htmlFor="new-ing-qty"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Jumlah Beli *
              </label>
              <input
                id="new-ing-qty"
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
                htmlFor="new-ing-unit"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Satuan *
              </label>
              <select
                id="new-ing-unit"
                value={unit}
                onChange={(e) => {
                  const nextUnit = e.target.value as Unit;
                  setUnit(nextUnit);
                  if (selectedCommodity) {
                    const ext = normalizeExternalUnit(selectedCommodity.referenceUnit);
                    const compat = ext ? areUnitsCompatible(getBaseUnitFor(nextUnit), ext) : false;
                    if (!compat && mappingType === 'direct') {
                      setMappingType('proxy');
                      setMappingConfirmed(false);
                    }
                  }
                }}
                className="mg-select mt-1 px-3 py-2"
              >
                {UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label
                htmlFor="new-ing-price"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Total Harga (Rp) *
              </label>
              <input
                id="new-ing-price"
                type="number"
                min="0"
                step="1"
                value={totalRpStr}
                onChange={(e) => setTotalRpStr(e.target.value)}
                placeholder="200000"
                className="mg-input mt-1 px-3 py-2"
                required
              />
            </div>
          </div>

          {liveAddUnitPrice && (
            <div
              data-testid="add-unit-price-preview"
              className="rounded-[8px] border border-[var(--primary-soft-border)] bg-[var(--primary-soft)] px-3 py-2 text-xs text-[var(--primary-text)] tabular-nums"
            >
              Harga per satuan terhitung otomatis:{' '}
              <strong>
                {formatRp(liveAddUnitPrice.unitPricePerBaseRp)}/{liveAddUnitPrice.baseUnit}
              </strong>
            </div>
          )}

          {/* Simplified Price Monitoring Choice */}
          <div className="space-y-2 rounded-[10px] border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-xs">
            <p className="font-semibold text-[var(--foreground)]">Cara Memantau Harga</p>
            <p className="text-[11px] text-[var(--foreground-muted)]">
              Harga pasar digunakan sebagai acuan pemantauan. Harga beli usaha Anda tidak berubah
              secara otomatis.
            </p>
            <div className="flex flex-wrap gap-3 text-[var(--foreground-secondary)]">
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="radio"
                  name="addMapType"
                  checked={mappingType === 'manual'}
                  onChange={() => {
                    setMappingType('manual');
                    setSelectedCommodity(null);
                    setMappingConfirmed(false);
                  }}
                />
                Catat Harga Sendiri
              </label>
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="radio"
                  name="addMapType"
                  disabled={!selectedCommodity || !selectedUnitCompatibleWithCommodity}
                  checked={mappingType === 'direct'}
                  onChange={() => setMappingType('direct')}
                />
                Pantau Harga Otomatis
              </label>
            </div>

            {selectedCommodity && !selectedUnitCompatibleWithCommodity && (
              <p className="text-[var(--warning-text)]">
                Satuan bahan Anda ({getBaseUnitFor(unit)}) berbeda jenis dengan acuan pasar (
                {selectedCommodity.referenceUnit}). Gunakan <strong>Catat Harga Sendiri</strong>{' '}
                agar perhitungan HPP tetap akurat.
              </p>
            )}

            {mappingType !== 'manual' && selectedCommodity && (
              <label className="flex cursor-pointer items-start gap-2 rounded-[8px] border border-[var(--primary-soft-border)] bg-[var(--primary-soft)] p-2.5 text-[var(--primary-text)]">
                <input
                  type="checkbox"
                  checked={mappingConfirmed}
                  onChange={(e) => setMappingConfirmed(e.target.checked)}
                />
                <span>
                  Saya mengonfirmasi pemantauan otomatis bahan ini menggunakan acuan pasar{' '}
                  <strong>{selectedCommodity.label}</strong> (per {selectedCommodity.referenceUnit}
                  ).
                </span>
              </label>
            )}
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowAdvancedAdd((v) => !v)}
              className="cursor-pointer text-xs font-medium text-[var(--foreground-muted)] underline hover:text-[var(--foreground)]"
            >
              {showAdvancedAdd
                ? 'Sembunyikan Opsi Tambahan'
                : 'Opsi Tambahan (bahan gratis / indikasi tren)'}
            </button>
            {showAdvancedAdd && (
              <div className="mt-2 space-y-2 rounded-[10px] border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-xs text-[var(--foreground-secondary)]">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={isExplicitFree}
                    onChange={(e) => setIsExplicitFree(e.target.checked)}
                  />
                  Bahan benar-benar gratis (izinkan harga Rp0 secara eksplisit)
                </label>
                {selectedCommodity && !selectedUnitCompatibleWithCommodity && (
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="radio"
                      name="addMapType"
                      checked={mappingType === 'proxy'}
                      onChange={() => setMappingType('proxy')}
                    />
                    Pantau indikasi tren pasar saja (tidak menghitung angka perkiraan HPP)
                  </label>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="new-ing-date"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Tanggal Harga / Belanja
              </label>
              <input
                id="new-ing-date"
                type="date"
                value={actualDate}
                onChange={(e) => setActualDate(e.target.value)}
                className="mg-input mt-1 px-3 py-2"
              />
            </div>
            <div>
              <label
                htmlFor="new-ing-supplier"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Pemasok (opsional)
              </label>
              <input
                id="new-ing-supplier"
                type="text"
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                placeholder="Pasar Ciputat"
                className="mg-input mt-1 px-3 py-2"
              />
            </div>
          </div>

          <div className="space-y-2 rounded-[10px] border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-xs text-[var(--foreground-secondary)]">
            <p className="font-semibold text-[var(--foreground)]">Jenis Pencatatan</p>
            <label className="flex cursor-pointer items-start gap-2">
              <input
                type="radio"
                name="cashChoice"
                checked={!recordAsCashPurchase}
                onChange={() => setRecordAsCashPurchase(false)}
              />
              <span>
                <strong className="text-[var(--foreground)]">Catat harga saja</strong> — hanya
                menyimpan harga acuan HPP, tidak mencatat uang keluar.
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2">
              <input
                type="radio"
                name="cashChoice"
                checked={recordAsCashPurchase}
                onChange={() => setRecordAsCashPurchase(true)}
              />
              <span>
                <strong className="text-[var(--foreground)]">
                  Catat pembelian dan pengeluaran uang
                </strong>{' '}
                — mencatat 1 transaksi pengeluaran kas hari ini.
              </span>
            </label>
            {recordAsCashPurchase && (
              <select
                aria-label="Metode pembayaran"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="mg-select mt-1 w-auto px-2.5 py-1.5 text-xs"
              >
                <option value="cash">Tunai</option>
                <option value="transfer">Transfer</option>
                <option value="qris">QRIS</option>
              </select>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setAddOpen(false)}>
              Batal
            </Button>
            <Button type="submit" data-testid="submit-new-ingredient">
              Simpan Bahan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Purchase / Quote Modal */}
      <Modal
        open={Boolean(actionModal)}
        title={
          actionModal?.mode === 'purchase'
            ? `Catat Pembelian Aktual — ${actionModal.ingredient.name}`
            : `Perbarui Referensi / Penawaran — ${actionModal?.ingredient.name ?? ''}`
        }
        onClose={() => setActionModal(null)}
      >
        {actionModal && (
          <form onSubmit={handleActionSubmit} className="space-y-4">
            <InlineAlert tone={actionModal.mode === 'purchase' ? 'info' : 'warning'}>
              {actionModal.mode === 'purchase'
                ? 'Akan mencatat 1 transaksi kas keluar sekaligus memperbarui estimasi HPP produksi berikutnya (snapshot penjualan lama tidak berubah).'
                : 'Hanya memperbarui referensi harga beli pemasok untuk HPP berikutnya — TIDAK mencatat arus kas keluar (BR11).'}
            </InlineAlert>
            {actError && <InlineAlert tone="danger">{actError}</InlineAlert>}

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="act-qty"
                  className="block text-xs font-semibold text-[var(--foreground-secondary)]"
                >
                  Jumlah *
                </label>
                <input
                  id="act-qty"
                  type="number"
                  step="any"
                  min="0.001"
                  value={actQty}
                  onChange={(e) => setActQty(e.target.value)}
                  className="mg-input mt-1 px-3 py-2"
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="act-unit"
                  className="block text-xs font-semibold text-[var(--foreground-secondary)]"
                >
                  Satuan *
                </label>
                <select
                  id="act-unit"
                  value={actUnit}
                  onChange={(e) => setActUnit(e.target.value as Unit)}
                  className="mg-select mt-1 px-3 py-2"
                >
                  {UNITS.filter((u) => areUnitsCompatible(u, actionModal.ingredient.baseUnit)).map(
                    (u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <label
                  htmlFor="act-total"
                  className="block text-xs font-semibold text-[var(--foreground-secondary)]"
                >
                  Total Harga (Rp) *
                </label>
                <input
                  id="act-total"
                  type="number"
                  min="0"
                  step="1"
                  value={actTotalRp}
                  onChange={(e) => setActTotalRp(e.target.value)}
                  placeholder="220000"
                  className="mg-input mt-1 px-3 py-2"
                  required
                />
              </div>
            </div>

            {liveActUnitPrice && (
              <div className="rounded-[8px] border border-[var(--primary-soft-border)] bg-[var(--primary-soft)] px-3 py-2 text-xs text-[var(--primary-text)] tabular-nums">
                Harga per satuan terhitung otomatis:{' '}
                <strong>
                  {formatRp(liveActUnitPrice.unitPricePerBaseRp)}/{liveActUnitPrice.baseUnit}
                </strong>
              </div>
            )}

            <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--foreground-muted)]">
              <input
                type="checkbox"
                checked={actExplicitFree}
                onChange={(e) => setActExplicitFree(e.target.checked)}
              />
              Bahan gratis (Rp0 eksplisit)
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="act-date"
                  className="block text-xs font-semibold text-[var(--foreground-secondary)]"
                >
                  Tanggal Aktual
                </label>
                <input
                  id="act-date"
                  type="date"
                  value={actDate}
                  onChange={(e) => setActDate(e.target.value)}
                  className="mg-input mt-1 px-3 py-2"
                />
              </div>
              <div>
                <label
                  htmlFor="act-supplier"
                  className="block text-xs font-semibold text-[var(--foreground-secondary)]"
                >
                  Pemasok
                </label>
                <input
                  id="act-supplier"
                  type="text"
                  value={actSupplier}
                  onChange={(e) => setActSupplier(e.target.value)}
                  className="mg-input mt-1 px-3 py-2"
                />
              </div>
            </div>

            {actionModal.mode === 'purchase' && (
              <div>
                <label
                  htmlFor="act-pay"
                  className="block text-xs font-semibold text-[var(--foreground-secondary)]"
                >
                  Pembayaran Langsung
                </label>
                <select
                  id="act-pay"
                  value={actPayment}
                  onChange={(e) => setActPayment(e.target.value as PaymentMethod)}
                  className="mg-select mt-1 px-3 py-2"
                >
                  <option value="cash">Tunai</option>
                  <option value="transfer">Transfer</option>
                  <option value="qris">QRIS</option>
                </select>
              </div>
            )}

            <div>
              <label
                htmlFor="act-note"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Catatan (opsional)
              </label>
              <input
                id="act-note"
                type="text"
                value={actNote}
                onChange={(e) => setActNote(e.target.value)}
                className="mg-input mt-1 px-3 py-2"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setActionModal(null)}>
                Batal
              </Button>
              <Button type="submit" data-testid="submit-price-action">
                {actionModal.mode === 'purchase'
                  ? 'Simpan Pembelian Aktual'
                  : 'Simpan Referensi Harga'}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Price History Modal */}
      <Modal
        open={Boolean(historyIng)}
        title={`Riwayat Harga — ${historyIng?.name ?? ''}`}
        onClose={() => setHistoryIng(null)}
      >
        {historyIng && (
          <div className="space-y-2.5">
            {getIngredientPriceHistory(activePriceEntries, historyIng.id, activeBusiness.id).map(
              (entry, idx) => (
                <div
                  key={entry.id}
                  className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--foreground)] tabular-nums">
                      {formatRp(entry.unitPricePerBaseRp)}/{historyIng.baseUnit}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {idx === 0 && <StatusBadge tone="success">Harga Aktif Terbaru</StatusBadge>}
                      <StatusBadge tone="neutral">
                        {entry.kind === 'opening'
                          ? 'Harga awal'
                          : entry.kind === 'purchase'
                            ? 'Pembelian aktual'
                            : 'Penawaran pemasok'}
                      </StatusBadge>
                    </div>
                  </div>
                  <p className="mt-1 text-[var(--foreground-muted)] tabular-nums">
                    Tanggal: {formatDateId(entry.actualDate)} • {formatNumberId(entry.quantity)}{' '}
                    {entry.purchaseUnit} = {formatRp(entry.totalPriceRp)}
                    {entry.supplier ? ` • ${entry.supplier}` : ''}
                  </p>
                  {entry.note && (
                    <p className="mt-0.5 text-[var(--foreground-subtle)]">{entry.note}</p>
                  )}
                </div>
              )
            )}
          </div>
        )}
      </Modal>

      {/* Edit Price Monitoring Modal */}
      <Modal
        open={Boolean(editMapIng)}
        title={`Cara Memantau Harga — ${editMapIng?.name ?? ''}`}
        onClose={() => setEditMapIng(null)}
      >
        {editMapIng &&
          (() => {
            const editExtUnit = editMapCommodity
              ? normalizeExternalUnit(editMapCommodity.referenceUnit)
              : null;
            const editUnitCompatible = editExtUnit
              ? areUnitsCompatible(editMapIng.baseUnit, editExtUnit)
              : false;

            return (
              <div className="space-y-4 text-xs">
                <p className="text-[var(--foreground-muted)]">
                  Harga pasar digunakan sebagai acuan pemantauan. Harga beli usaha Anda tidak
                  berubah secara otomatis.
                </p>
                {editMapError && <InlineAlert tone="danger">{editMapError}</InlineAlert>}
                <div>
                  <label
                    htmlFor="edit-map-search"
                    className="block font-semibold text-[var(--foreground-secondary)]"
                  >
                    Cari Komoditas Harga Pangan
                  </label>
                  <input
                    id="edit-map-search"
                    type="text"
                    value={editMapSearch}
                    onChange={(e) => setEditMapSearch(e.target.value)}
                    className="mg-input mt-1.5 px-3 py-2"
                  />
                  {editMapSuggestions.length > 0 ? (
                    <div className="mt-2 space-y-1 rounded-[10px] border border-[var(--border)] bg-[var(--surface-muted)] p-2">
                      {editMapSuggestions.map((hit) => (
                        <button
                          key={hit.commodity.externalId}
                          type="button"
                          onClick={() => {
                            setEditMapError(null);
                            setEditMapCommodity(hit.commodity);
                            const ext = normalizeExternalUnit(hit.commodity.referenceUnit);
                            const ok = ext ? areUnitsCompatible(editMapIng.baseUnit, ext) : false;
                            setEditMapType(ok ? 'direct' : 'manual');
                            setEditMapConfirmed(false);
                          }}
                          className={`block w-full cursor-pointer rounded-[7px] border px-2.5 py-2 text-left transition-colors ${
                            editMapCommodity?.externalId === hit.commodity.externalId
                              ? 'border-[var(--primary-soft-border)] bg-[var(--primary-soft)] font-semibold text-[var(--primary-text)]'
                              : 'border-transparent bg-[var(--surface)] text-[var(--foreground)] hover:bg-[var(--surface-hover)]'
                          }`}
                        >
                          {hit.commodity.label} (per {hit.commodity.referenceUnit})
                        </button>
                      ))}
                    </div>
                  ) : (
                    editMapSearch.trim().length >= 2 && (
                      <p className="mt-2 text-[var(--foreground-muted)]">
                        Harga{' '}
                        <strong className="text-[var(--foreground)]">{editMapSearch.trim()}</strong>{' '}
                        belum tersedia dalam data harga pangan. Anda tetap dapat mencatat harga beli
                        secara manual.
                      </p>
                    )
                  )}
                </div>

                <div className="flex flex-wrap gap-3 text-[var(--foreground-secondary)]">
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="radio"
                      checked={editMapType === 'manual'}
                      onChange={() => {
                        setEditMapError(null);
                        setEditMapType('manual');
                        setEditMapCommodity(null);
                      }}
                    />
                    Catat Harga Sendiri
                  </label>
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="radio"
                      disabled={!editMapCommodity || !editUnitCompatible}
                      checked={editMapType === 'direct'}
                      onChange={() => {
                        setEditMapError(null);
                        setEditMapType('direct');
                      }}
                    />
                    Pantau Harga Otomatis
                  </label>
                  {editMapCommodity && !editUnitCompatible && (
                    <label className="flex cursor-pointer items-center gap-1.5">
                      <input
                        type="radio"
                        checked={editMapType === 'proxy'}
                        onChange={() => {
                          setEditMapError(null);
                          setEditMapType('proxy');
                        }}
                      />
                      Indikasi Tren Saja
                    </label>
                  )}
                </div>

                {editMapCommodity && !editUnitCompatible && (
                  <p className="text-[var(--warning-text)]">
                    Satuan bahan Anda ({editMapIng.baseUnit}) berbeda jenis dengan acuan pasar (
                    {editMapCommodity.referenceUnit}). Pemantauan otomatis dinonaktifkan agar
                    perhitungan HPP tetap akurat.
                  </p>
                )}

                {editMapType !== 'manual' && editMapCommodity && (
                  <label className="flex cursor-pointer items-start gap-2 rounded-[8px] border border-[var(--primary-soft-border)] bg-[var(--primary-soft)] p-2.5 text-[var(--primary-text)]">
                    <input
                      type="checkbox"
                      checked={editMapConfirmed}
                      onChange={(e) => setEditMapConfirmed(e.target.checked)}
                    />
                    <span>
                      Saya mengonfirmasi pemantauan harga menggunakan acuan pasar{' '}
                      <strong>{editMapCommodity.label}</strong>.
                    </span>
                  </label>
                )}

                <div className="flex justify-end gap-2">
                  <Button variant="secondary" onClick={() => setEditMapIng(null)}>
                    Batal
                  </Button>
                  <Button
                    onClick={() => {
                      setEditMapError(null);
                      if (editMapType !== 'manual' && (!editMapCommodity || !editMapConfirmed)) {
                        setEditMapError('Centang konfirmasi pemantauan harga sebelum menyimpan.');
                        return;
                      }
                      const ok = updateIngredientMapping({
                        ingredientId: editMapIng.id,
                        mappingType: editMapType,
                        commodityId: editMapCommodity?.externalId ?? null,
                        commodityLabel: editMapCommodity?.label ?? null,
                        commodityUnit: editMapCommodity?.referenceUnit ?? null,
                        confirmed: editMapType === 'manual' ? true : editMapConfirmed,
                      });
                      if (ok) setEditMapIng(null);
                    }}
                  >
                    Simpan Pengaturan
                  </Button>
                </div>
              </div>
            );
          })()}
      </Modal>

      {/* Delete Purchase Confirmation Modal */}
      <Modal
        open={Boolean(deletePurchaseTarget)}
        title="Hapus Catatan Pembelian?"
        onClose={() => setDeletePurchaseTarget(null)}
      >
        {deletePurchaseTarget && (
          <div className="space-y-4">
            <p className="text-sm leading-relaxed text-[var(--foreground-secondary)]">
              Apakah Anda yakin ingin menghapus pembelian{' '}
              <strong className="text-[var(--foreground)]">
                {deletePurchaseTarget.ingredientNameSnapshot} ({formatRp(deletePurchaseTarget.totalRp)})
              </strong>
              ? Harga beli terakhir bahan akan dihitung ulang otomatis dari riwayat tersisa.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setDeletePurchaseTarget(null)}>
                Batal
              </Button>
              <Button
                variant="danger"
                data-testid="confirm-delete-purchase-btn"
                onClick={() => {
                  deletePurchase(deletePurchaseTarget.id);
                  setDeletePurchaseTarget(null);
                }}
              >
                Ya, Hapus
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Ingredient Confirmation Modal */}
      <Modal
        open={Boolean(deleteIngTarget)}
        title={`Hapus bahan ${deleteIngTarget?.name ?? ''}?`}
        onClose={() => setDeleteIngTarget(null)}
      >
        {deleteIngTarget &&
          (() => {
            const usedByProducts = activeProductsUsingIngredient(deleteIngTarget.id);
            return (
              <div className="space-y-4">
                <p className="text-sm leading-relaxed text-[var(--foreground-secondary)]">
                  Tindakan ini akan menghapus{' '}
                  <strong className="text-[var(--foreground)]">{deleteIngTarget.name}</strong> dari
                  daftar bahan aktif. Riwayat transaksi pembelian dan penjualan lama tetap
                  dipertahankan.
                </p>
                {usedByProducts.length > 0 && (
                  <InlineAlert
                    tone="warning"
                    title={`Bahan ini masih digunakan di ${usedByProducts.length} resep produk aktif`}
                  >
                    <p>Produk yang memakai bahan ini:</p>
                    <ul className="mt-1 list-disc pl-4 font-medium">
                      {usedByProducts.map((p) => (
                        <li key={p.id}>{p.name}</li>
                      ))}
                    </ul>
                    <p className="mt-1.5">
                      Untuk menjaga resep dan HPP tidak rusak, perbarui resep produk di halaman{' '}
                      <strong>Produk &amp; Resep</strong> terlebih dahulu jika Anda ingin mengganti
                      bahan ini. Jika tetap dihapus dari daftar aktif, data internal bahan tetap
                      dijaga aman untuk resep yang sudah ada.
                    </p>
                  </InlineAlert>
                )}
                <div className="flex justify-end gap-2">
                  <Button variant="secondary" onClick={() => setDeleteIngTarget(null)}>
                    Batal
                  </Button>
                  <Button
                    variant="danger"
                    data-testid="confirm-delete-ingredient-btn"
                    onClick={() => {
                      archiveOrDeleteIngredient(deleteIngTarget.id);
                      setDeleteIngTarget(null);
                    }}
                  >
                    Ya, Hapus
                  </Button>
                </div>
              </div>
            );
          })()}
      </Modal>
    </div>
  );
}
