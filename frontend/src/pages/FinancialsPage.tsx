import React, { useMemo, useRef, useState } from 'react';
import { Edit3, Plus, Search, Trash2 } from 'lucide-react';
import { useApp } from '../app/AppProvider';
import {
  calculateFinancialSummary,
  isDateInRangeInclusive,
  resolvePeriodRange,
  type PeriodPreset,
} from '../domain/finance';
import { calculateProductHpp } from '../domain/hpp';
import { getJakartaToday } from '../domain/pricing';
import { areUnitsCompatible } from '../domain/units';
import type { ExpenseType, PaymentMethod, Sale, Unit } from '../domain/types';
import { formatDateId, formatNumberId, formatPct, formatRp, generateId } from '../lib/format';
import {
  Button,
  Card,
  EmptyState,
  InlineAlert,
  KpiCard,
  Modal,
  PageHeader,
  StatusBadge,
} from '../components/ui';

type FinTab = 'sales' | 'purchases' | 'expenses' | 'adjustments';
const ALL_UNITS: Unit[] = ['kg', 'g', 'l', 'ml', 'pcs', 'unit'];

function formatPaymentMethod(method: PaymentMethod): string {
  if (method === 'cash') return 'Tunai';
  if (method === 'qris') return 'QRIS';
  return 'Transfer';
}

export function FinancialsPage() {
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
    recordSale,
    editSale,
    deleteSale,
    recordPurchase,
    deletePurchase,
    recordExpense,
    deleteExpense,
    recordCashAdjustment,
    deleteCashAdjustment,
  } = useApp();

  const today = getJakartaToday();
  const [tab, setTab] = useState<FinTab>('sales');
  const [preset, setPreset] = useState<PeriodPreset>('30d');
  const [customStart, setCustomStart] = useState(today);
  const [customEnd, setCustomEnd] = useState(today);
  const [search, setSearch] = useState('');

  const [saleModalOpen, setSaleModalOpen] = useState(false);
  const [saleProdId, setSaleProdId] = useState('');
  const [saleDate, setSaleDate] = useState(today);
  const [saleQty, setSaleQty] = useState('1');
  const [salePriceOverride, setSalePriceOverride] = useState('');
  const [saleManualHpp, setSaleManualHpp] = useState('');
  const [salePay, setSalePay] = useState<PaymentMethod>('cash');
  const [saleNote, setSaleNote] = useState('');
  const [saleErr, setSaleErr] = useState<string | null>(null);
  const saleIdempRef = useRef(generateId('idemp-sale'));

  const [editingSale, setEditingSale] = useState<Sale | null>(null);
  const [editQty, setEditQty] = useState('');
  const [editSell, setEditSell] = useState('');
  const [editHpp, setEditHpp] = useState('');
  const [editReason, setEditReason] = useState('');
  const [editErr, setEditErr] = useState<string | null>(null);

  const [purModalOpen, setPurModalOpen] = useState(false);
  const [purIngId, setPurIngId] = useState('');
  const [purDate, setPurDate] = useState(today);
  const [purQty, setPurQty] = useState('1');
  const [purUnit, setPurUnit] = useState<Unit>('kg');
  const [purTotal, setPurTotal] = useState('');
  const [purPay, setPurPay] = useState<PaymentMethod>('cash');
  const [purSup, setPurSup] = useState('');
  const [purNote, setPurNote] = useState('');
  const [purErr, setPurErr] = useState<string | null>(null);
  const purIdempRef = useRef(generateId('idemp-pur'));

  const [expModalOpen, setExpModalOpen] = useState(false);
  const [expDate, setExpDate] = useState(today);
  const [expType, setExpType] = useState<ExpenseType>('operating');
  const [expCat, setExpCat] = useState('');
  const [expAmt, setExpAmt] = useState('');
  const [expNote, setExpNote] = useState('');
  const [expErr, setExpErr] = useState<string | null>(null);
  const expIdempRef = useRef(generateId('idemp-exp'));

  const [adjModalOpen, setAdjModalOpen] = useState(false);
  const [adjDate, setAdjDate] = useState(today);
  const [adjDir, setAdjDir] = useState<'in' | 'out'>('in');
  const [adjReason, setAdjReason] = useState<'capital' | 'draw' | 'other'>('capital');
  const [adjAmt, setAdjAmt] = useState('');
  const [adjNote, setAdjNote] = useState('');
  const [adjErr, setAdjErr] = useState<string | null>(null);
  const adjIdempRef = useRef(generateId('idemp-adj'));

  const [deleteTarget, setDeleteTarget] = useState<{
    kind: FinTab;
    id: string;
    label: string;
  } | null>(null);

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

  if (!activeBusiness) return null;

  const usableProducts = activeProducts.filter((p) => !p.archivedAt);
  const usableIngredients = activeIngredients.filter((i) => !i.archivedAt);

  const selectedSaleProduct = usableProducts.find((p) => p.id === saleProdId) ?? usableProducts[0];
  const salePreviewHpp = selectedSaleProduct
    ? calculateProductHpp(
        selectedSaleProduct,
        activeRecipeItems,
        activeIngredients,
        activePriceEntries,
        { asOfDate: saleDate }
      )
    : null;

  const q = search.trim().toLowerCase();

  const filteredSales = activeSales
    .filter(
      (s) =>
        isDateInRangeInclusive(s.date, range.startDate, range.endDate) &&
        (!q ||
          s.productNameSnapshot.toLowerCase().includes(q) ||
          (s.note?.toLowerCase().includes(q) ?? false))
    )
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

  const filteredPurchases = activePurchases
    .filter(
      (p) =>
        isDateInRangeInclusive(p.date, range.startDate, range.endDate) &&
        (!q ||
          p.ingredientNameSnapshot.toLowerCase().includes(q) ||
          (p.supplier?.toLowerCase().includes(q) ?? false))
    )
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

  const filteredExpenses = activeExpenses
    .filter(
      (e) =>
        isDateInRangeInclusive(e.date, range.startDate, range.endDate) &&
        (!q ||
          e.category.toLowerCase().includes(q) ||
          (e.note?.toLowerCase().includes(q) ?? false))
    )
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

  const filteredAdjustments = activeCashAdjustments
    .filter((a) => {
      const reasonLabel =
        a.reason === 'capital'
          ? 'tambah modal usaha'
          : a.reason === 'draw'
            ? 'ambil uang untuk keperluan pribadi'
            : 'penyesuaian kas lain';
      return (
        isDateInRangeInclusive(a.date, range.startDate, range.endDate) &&
        (!q ||
          a.reason.toLowerCase().includes(q) ||
          reasonLabel.includes(q) ||
          (a.note?.toLowerCase().includes(q) ?? false))
      );
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

  const openSaleModal = () => {
    const first = usableProducts[0];
    setSaleProdId(first?.id ?? '');
    setSaleDate(today);
    setSaleQty('1');
    setSalePriceOverride(first ? String(first.sellingPriceRp) : '');
    setSaleManualHpp('');
    setSalePay('cash');
    setSaleNote('');
    setSaleErr(null);
    saleIdempRef.current = generateId('idemp-sale');
    setSaleModalOpen(true);
  };

  const handleSaleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSaleErr(null);
    if (!selectedSaleProduct) {
      setSaleErr('Pilih produk terlebih dahulu.');
      return;
    }
    const qty = Number(saleQty);
    const sellPrice = salePriceOverride.trim()
      ? Number(salePriceOverride)
      : selectedSaleProduct.sellingPriceRp;
    const manualHpp = saleManualHpp.trim() ? Number(saleManualHpp) : null;

    if (!Number.isInteger(qty) || qty <= 0) {
      setSaleErr('Jumlah produk terjual harus bilangan bulat lebih dari 0.');
      return;
    }
    if (!Number.isFinite(sellPrice) || sellPrice <= 0) {
      setSaleErr('Harga jual harus lebih dari Rp0.');
      return;
    }
    if (manualHpp !== null && (!Number.isFinite(manualHpp) || manualHpp < 0)) {
      setSaleErr('HPP manual wajib angka valid >= Rp0.');
      return;
    }
    if (salePreviewHpp?.status === 'incomplete' && manualHpp === null) {
      setSaleErr(
        'HPP produk ini belum lengkap untuk tanggal tersebut. Lengkapi resep/harga bahan atau isi HPP manual secara eksplisit.'
      );
      return;
    }

    const created = recordSale({
      productId: selectedSaleProduct.id,
      date: saleDate,
      quantity: qty,
      sellPriceRpOverride: sellPrice,
      hppManualOverrideRp: manualHpp,
      paymentMethod: salePay,
      note: saleNote,
      idempotencyKey: saleIdempRef.current,
    });
    if (created) setSaleModalOpen(false);
  };

  const openPurchaseModal = () => {
    const first = usableIngredients[0];
    setPurIngId(first?.id ?? '');
    setPurDate(today);
    setPurQty('1');
    setPurUnit(first?.baseUnit ?? 'kg');
    setPurTotal('');
    setPurPay('cash');
    setPurSup('');
    setPurNote('');
    setPurErr(null);
    purIdempRef.current = generateId('idemp-pur');
    setPurModalOpen(true);
  };

  const handlePurchaseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPurErr(null);
    const qty = Number(purQty);
    const total = purTotal.trim() === '' ? NaN : Number(purTotal);
    if (!purIngId) {
      setPurErr('Pilih bahan baku.');
      return;
    }
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(total) || total <= 0) {
      setPurErr('Jumlah dan total nominal wajib angka > 0.');
      return;
    }
    const created = recordPurchase({
      ingredientId: purIngId,
      date: purDate,
      quantity: qty,
      unit: purUnit,
      totalRp: total,
      paymentMethod: purPay,
      supplier: purSup,
      note: purNote,
      idempotencyKey: purIdempRef.current,
    });
    if (created) setPurModalOpen(false);
  };

  const handleExpenseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setExpErr(null);
    const amt = Number(expAmt);
    if (!expCat.trim() || !Number.isFinite(amt) || amt <= 0) {
      setExpErr('Kategori dan nominal biaya wajib diisi (> Rp0).');
      return;
    }
    const created = recordExpense({
      date: expDate,
      type: expType,
      category: expCat,
      amountRp: amt,
      note: expNote,
      idempotencyKey: expIdempRef.current,
    });
    if (created) {
      setExpModalOpen(false);
      setExpCat('');
      setExpAmt('');
      setExpNote('');
    }
  };

  const handleAdjSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAdjErr(null);
    const amt = Number(adjAmt);
    if (!Number.isFinite(amt) || amt <= 0) {
      setAdjErr('Nominal arus kas tambahan wajib > Rp0.');
      return;
    }
    const created = recordCashAdjustment({
      date: adjDate,
      direction: adjDir,
      reason: adjReason,
      amountRp: amt,
      note: adjNote,
      idempotencyKey: adjIdempRef.current,
    });
    if (created) {
      setAdjModalOpen(false);
      setAdjAmt('');
      setAdjNote('');
    }
  };

  const selectedPurIng = usableIngredients.find((i) => i.id === purIngId);

  return (
    <div className="mg-page-enter space-y-5">
      <PageHeader
        title="Keuangan Usaha"
        subtitle="Catat penjualan, pembelian bahan, dan pengeluaran di satu tempat. Estimasi laba usaha dipisahkan dari uang masuk/keluar agar kondisi keuangan mudah dipahami."
        actions={
          <>
            <Button
              size="sm"
              onClick={openSaleModal}
              disabled={usableProducts.length === 0}
              data-testid="btn-record-sale"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Catat Penjualan
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={openPurchaseModal}
              disabled={usableIngredients.length === 0}
              data-testid="btn-record-purchase"
            >
              Catat Pembelian Bahan
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                expIdempRef.current = generateId('idemp-exp');
                setExpDate(today);
                setExpErr(null);
                setExpModalOpen(true);
              }}
              data-testid="btn-record-expense"
            >
              Catat Pengeluaran
            </Button>
            <Button
              size="sm"
              variant="ghost"
              data-testid="btn-record-cash-adjustment"
              onClick={() => {
                adjIdempRef.current = generateId('idemp-adj');
                setAdjDate(today);
                setAdjReason('capital');
                setAdjDir('in');
                setAdjErr(null);
                setAdjModalOpen(true);
              }}
            >
              Modal &amp; Dana Pribadi
            </Button>
          </>
        }
      />

      {/* Period & Search Controls */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
          <div className="mg-scrollbar-none flex w-full flex-nowrap items-center gap-0.5 overflow-x-auto rounded-full border border-[var(--border)] bg-[var(--surface)] p-1 shadow-[var(--shadow-xs)] sm:inline-flex sm:w-auto">
            {(
              [
                ['today', 'Hari ini'],
                ['7d', '7 Hari'],
                ['30d', '30 Hari'],
                ['this_month', 'Bulan ini'],
                ['custom', 'Kustom'],
              ] as Array<[PeriodPreset, string]>
            ).map(([v, label]) => (
              <button
                key={v}
                type="button"
                aria-pressed={preset === v}
                onClick={() => setPreset(v)}
                className={`min-h-[34px] shrink-0 cursor-pointer whitespace-nowrap rounded-full px-3 text-xs font-medium transition-colors ${
                  preset === v
                    ? 'bg-[var(--nav-active-bg)] text-[var(--nav-active-fg)]'
                    : 'text-[var(--foreground-secondary)] hover:bg-[var(--surface-muted)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {preset === 'custom' && (
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 text-xs text-[var(--foreground-muted)] sm:flex">
              <input
                aria-label="Mulai"
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="mg-input px-2 py-1.5 text-xs sm:w-auto"
              />
              <span className="text-center">–</span>
              <input
                aria-label="Akhir"
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="mg-input px-2 py-1.5 text-xs sm:w-auto"
              />
            </div>
          )}
        </div>

        <div className="relative w-full sm:min-w-[200px] sm:max-w-xs sm:flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--foreground-subtle)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari transaksi..."
            aria-label="Cari catatan keuangan"
            className="mg-input py-2 pl-9 pr-3 text-xs"
          />
        </div>
      </div>

      {/* Primary Business Financial Overview (8 Clear UMKM Metrics, Zero Decorative Bars) */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Total Penjualan"
          value={summary.hasData ? formatRp(summary.revenueRp) : 'Belum ada data'}
          sublabel={
            summary.hasData
              ? `${summary.totalUnitsSold} porsi terjual • Biaya produksi (HPP): ${formatRp(summary.estimatedCogsRp)}`
              : 'Belum ada transaksi penjualan pada periode ini.'
          }
        />
        <KpiCard
          label="Laba Kotor"
          value={summary.hasData ? formatRp(summary.grossProfitRp) : 'Belum ada data'}
          meterPct={
            summary.weightedGrossMarginPct !== null
              ? Math.max(0, Math.min(100, summary.weightedGrossMarginPct))
              : null
          }
          meterLabel="Persentase keuntungan"
          meterValue={
            summary.weightedGrossMarginPct !== null
              ? formatPct(summary.weightedGrossMarginPct)
              : 'Belum dapat dihitung'
          }
          sublabel={
            summary.hasData
              ? `Penjualan ${formatRp(summary.revenueRp)} − Biaya produksi ${formatRp(summary.estimatedCogsRp)}`
              : 'Dihitung otomatis dari penjualan dikurangi biaya produksi (HPP).'
          }
          tone={
            summary.grossProfitRp < 0
              ? 'danger'
              : summary.grossProfitRp > 0
                ? 'positive'
                : 'neutral'
          }
        />
        <KpiCard
          label="Estimasi Laba Usaha"
          value={summary.hasData ? formatRp(summary.estimatedOperatingProfitRp) : 'Belum ada data'}
          meterPct={
            summary.revenueRp > 0 && summary.estimatedOperatingProfitRp > 0
              ? Math.min(100, (summary.estimatedOperatingProfitRp / summary.revenueRp) * 100)
              : summary.revenueRp > 0
                ? 0
                : null
          }
          meterLabel={`Biaya operasional: ${formatRp(summary.operatingExpensesRp)}`}
          meterValue={
            summary.revenueRp > 0
              ? summary.estimatedOperatingProfitRp < 0
                ? 'Rugi'
                : `${((summary.estimatedOperatingProfitRp / summary.revenueRp) * 100).toFixed(1).replace('.', ',')}% dari penjualan`
              : 'Belum ada data'
          }
          sublabel="Estimasi sebelum pajak & biaya lain. Tidak menggandakan pembelian stok."
          tone={
            summary.estimatedOperatingProfitRp < 0
              ? 'danger'
              : summary.estimatedOperatingProfitRp > 0
                ? 'positive'
                : 'neutral'
          }
        />
        <KpiCard
          label="Arus Kas Bersih"
          value={summary.hasData ? formatRp(summary.netCashflowRp) : 'Belum ada data'}
          meterPct={
            summary.totalCashInRp > 0 && summary.netCashflowRp > 0
              ? Math.min(100, (summary.netCashflowRp / summary.totalCashInRp) * 100)
              : summary.hasData
                ? 0
                : null
          }
          meterLabel={`Uang masuk ${formatRp(summary.totalCashInRp)}`}
          meterValue={`Uang keluar ${formatRp(summary.totalCashOutRp)}`}
          sublabel={
            summary.netCashflowRp < 0
              ? 'Uang keluar lebih besar dari uang masuk (termasuk belanja stok bahan).'
              : 'Selisih uang masuk & keluar periode ini (bukan saldo rekening).'
          }
          tone={
            summary.netCashflowRp < 0
              ? 'danger'
              : summary.netCashflowRp > 0
                ? 'positive'
                : 'neutral'
          }
        />
      </div>

      {/* Ledger Category Tabs (Oritics Full-Pill Filter Bar) */}
      <div
        id="financials-ledger-section"
        role="group"
        aria-label="Kategori catatan keuangan"
        className="mg-scrollbar-none flex flex-nowrap gap-2 overflow-x-auto pb-1 sm:flex-wrap"
      >
        {(
          [
            ['sales', `Penjualan (${filteredSales.length})`],
            ['purchases', `Pembelian Bahan (${filteredPurchases.length})`],
            ['expenses', `Pengeluaran (${filteredExpenses.length})`],
            ['adjustments', `Modal & Dana Pribadi (${filteredAdjustments.length})`],
          ] as Array<[FinTab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
            className={`min-h-[38px] shrink-0 cursor-pointer whitespace-nowrap rounded-full border px-4 text-xs font-semibold transition-colors ${
              tab === key
                ? 'border-[var(--nav-active-bg)] bg-[var(--nav-active-bg)] text-[var(--nav-active-fg)] shadow-[var(--shadow-xs)]'
                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-muted)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <Card>
        {tab === 'sales' && (
          <>
            {filteredSales.length === 0 ? (
              <EmptyState
                title="Belum ada penjualan pada periode ini"
                description="Catat penjualan per produk agar omzet, laba kotor, dan arus kas langsung terhitung. Biaya produksi saat penjualan dikunci otomatis."
                action={
                  usableProducts.length > 0 ? (
                    <Button size="sm" onClick={openSaleModal}>
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      Catat Penjualan Pertama
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
                <div className="space-y-2.5 sm:hidden" data-testid="sales-mobile-cards">
                  {filteredSales.map((s) => {
                    const rev = s.quantity * s.sellPriceRpSnapshot;
                    const gp = rev - s.quantity * s.hppRpSnapshot;
                    return (
                      <div
                        key={s.id}
                        className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-muted)]/60 p-3.5 text-xs tabular-nums"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-[var(--foreground)]">
                              {s.productNameSnapshot}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[var(--foreground-muted)]">
                              {formatDateId(s.date)} • {s.quantity}× {formatRp(s.sellPriceRpSnapshot)}
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="font-semibold text-[var(--foreground)]">{formatRp(rev)}</p>
                            <p
                              className={`mt-0.5 text-[11px] font-semibold ${
                                gp < 0 ? 'text-[var(--danger-text)]' : 'text-[var(--success-text)]'
                              }`}
                            >
                              Laba {formatRp(gp)}
                            </p>
                          </div>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--foreground-muted)]">
                          <span>HPP/porsi: {formatRp(s.hppRpSnapshot)}</span>
                          {s.editedAt && <StatusBadge tone="info">Dikoreksi</StatusBadge>}
                          {s.hppManualOverride && <StatusBadge tone="warning">HPP Manual</StatusBadge>}
                        </div>
                        {s.note && (
                          <p className="mt-1.5 text-[11px] text-[var(--foreground-muted)]">{s.note}</p>
                        )}
                        <div className="mt-2.5 flex justify-end gap-1.5 border-t border-[var(--border-subtle)] pt-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSale(s);
                              setEditQty(String(s.quantity));
                              setEditSell(String(s.sellPriceRpSnapshot));
                              setEditHpp(String(s.hppRpSnapshot));
                              setEditReason('');
                            }}
                            className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--foreground-secondary)]"
                          >
                            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({
                                kind: 'sales',
                                id: s.id,
                                label: `Penjualan ${s.quantity}× ${s.productNameSnapshot} (${s.date})`,
                              })
                            }
                            className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-[8px] border border-[var(--danger-border)] bg-[var(--danger-bg)]/60 px-2.5 py-1 text-xs font-medium text-[var(--danger-text)]"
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
                  <table className="w-full min-w-[680px] text-left text-xs">
                    <thead className="border-b border-[var(--border)] text-[var(--foreground-muted)]">
                      <tr>
                        <th className="py-2 pr-3 font-medium">Tanggal</th>
                        <th className="py-2 pr-3 font-medium">Produk</th>
                        <th className="py-2 pr-3 font-medium">Jumlah</th>
                        <th className="py-2 pr-3 font-medium">Harga Jual</th>
                        <th className="py-2 pr-3 font-medium">Biaya Produksi Saat Penjualan</th>
                        <th className="py-2 pr-3 font-medium">Total Penjualan</th>
                        <th className="py-2 pr-3 font-medium">Laba Kotor</th>
                        <th className="py-2 text-right font-medium">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums text-[var(--foreground)]">
                      {filteredSales.map((s) => {
                        const rev = s.quantity * s.sellPriceRpSnapshot;
                        const gp = rev - s.quantity * s.hppRpSnapshot;
                        return (
                          <tr key={s.id} data-testid={`sale-row-${s.id}`}>
                            <td className="whitespace-nowrap py-2.5 pr-3 text-[var(--foreground-secondary)]">
                              {formatDateId(s.date)}
                            </td>
                            <td className="py-2.5 pr-3">
                              <span className="font-semibold text-[var(--foreground)]">
                                {s.productNameSnapshot}
                              </span>
                              {s.editedAt && (
                                <StatusBadge tone="info" className="ml-1.5">
                                  Dikoreksi
                                </StatusBadge>
                              )}
                              {s.hppManualOverride && (
                                <StatusBadge tone="warning" className="ml-1.5">
                                  HPP Manual
                                </StatusBadge>
                              )}
                              {s.note && (
                                <p className="mt-0.5 text-[11px] text-[var(--foreground-muted)]">
                                  {s.note}
                                </p>
                              )}
                            </td>
                            <td className="py-2.5 pr-3">{s.quantity}</td>
                            <td className="whitespace-nowrap py-2.5 pr-3">
                              {formatRp(s.sellPriceRpSnapshot)}
                            </td>
                            <td className="whitespace-nowrap py-2.5 pr-3 font-medium">
                              {formatRp(s.hppRpSnapshot)}
                            </td>
                            <td className="whitespace-nowrap py-2.5 pr-3 font-semibold">
                              {formatRp(rev)}
                            </td>
                            <td
                              className={`whitespace-nowrap py-2.5 pr-3 font-semibold ${
                                gp < 0 ? 'text-[var(--danger-text)]' : 'text-[var(--success-text)]'
                              }`}
                            >
                              {formatRp(gp)}
                            </td>
                            <td className="whitespace-nowrap py-2.5 text-right">
                              <div className="inline-flex gap-1">
                                <button
                                  type="button"
                                  aria-label={`Edit penjualan ${s.productNameSnapshot}`}
                                  onClick={() => {
                                    setEditingSale(s);
                                    setEditQty(String(s.quantity));
                                    setEditSell(String(s.sellPriceRpSnapshot));
                                    setEditHpp(String(s.hppRpSnapshot));
                                    setEditReason('');
                                  }}
                                  className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-[6px] px-2 py-1 text-xs font-medium text-[var(--foreground-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)]"
                                >
                                  <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Hapus penjualan ${s.productNameSnapshot}`}
                                  onClick={() =>
                                    setDeleteTarget({
                                      kind: 'sales',
                                      id: s.id,
                                      label: `Penjualan ${s.quantity}× ${s.productNameSnapshot} (${s.date})`,
                                    })
                                  }
                                  className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-[6px] px-2 py-1 text-xs font-medium text-[var(--danger-text)] hover:bg-[var(--danger-bg)]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  Hapus
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )}

        {tab === 'purchases' && (
          <>
            {filteredPurchases.length === 0 ? (
              <EmptyState
                title="Belum ada pembelian bahan pada periode ini"
                description="Catat belanja bahan baku agar arus kas keluar dan harga beli terakhir bahan langsung diperbarui."
                action={
                  usableIngredients.length > 0 ? (
                    <Button size="sm" variant="secondary" onClick={openPurchaseModal}>
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      Catat Pembelian Bahan
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
                <div className="space-y-2.5 sm:hidden">
                  {filteredPurchases.map((p) => (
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
                            {formatDateId(p.date)} • {formatNumberId(p.quantity)} {p.unit}
                          </p>
                        </div>
                        <p className="shrink-0 font-semibold text-[var(--danger-text)]">
                          -{formatRp(p.totalRp)}
                        </p>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
                        <span className="truncate text-[11px] text-[var(--foreground-muted)]">
                          {p.supplier || '—'} • {formatPaymentMethod(p.paymentMethod)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({
                              kind: 'purchases',
                              id: p.id,
                              label: `Pembelian ${p.ingredientNameSnapshot} (${formatRp(p.totalRp)})`,
                            })
                          }
                          className="inline-flex min-h-[34px] shrink-0 cursor-pointer items-center gap-1 rounded-[8px] border border-[var(--danger-border)] bg-[var(--danger-bg)]/60 px-2.5 py-1 text-xs font-medium text-[var(--danger-text)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Hapus
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden overflow-x-auto sm:block">
                  <table className="w-full min-w-[600px] text-left text-xs">
                    <thead className="border-b border-[var(--border)] text-[var(--foreground-muted)]">
                      <tr>
                        <th className="py-2 pr-3 font-medium">Tanggal</th>
                        <th className="py-2 pr-3 font-medium">Bahan</th>
                        <th className="py-2 pr-3 font-medium">Jumlah</th>
                        <th className="py-2 pr-3 font-medium">Total Kas Keluar</th>
                        <th className="py-2 pr-3 font-medium">Pemasok / Bayar</th>
                        <th className="py-2 text-right font-medium">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums text-[var(--foreground)]">
                      {filteredPurchases.map((p) => (
                        <tr key={p.id}>
                          <td className="whitespace-nowrap py-2.5 pr-3 text-[var(--foreground-secondary)]">
                            {formatDateId(p.date)}
                          </td>
                          <td className="py-2.5 pr-3 font-semibold">{p.ingredientNameSnapshot}</td>
                          <td className="whitespace-nowrap py-2.5 pr-3">
                            {formatNumberId(p.quantity)} {p.unit}
                          </td>
                          <td className="whitespace-nowrap py-2.5 pr-3 font-semibold text-[var(--danger-text)]">
                            -{formatRp(p.totalRp)}
                          </td>
                          <td className="py-2.5 pr-3 text-[var(--foreground-muted)]">
                            {p.supplier || '—'} • {formatPaymentMethod(p.paymentMethod)}
                          </td>
                          <td className="whitespace-nowrap py-2.5 text-right">
                            <button
                              type="button"
                              aria-label={`Hapus pembelian ${p.ingredientNameSnapshot}`}
                              onClick={() =>
                                setDeleteTarget({
                                  kind: 'purchases',
                                  id: p.id,
                                  label: `Pembelian ${p.ingredientNameSnapshot} (${formatRp(p.totalRp)})`,
                                })
                              }
                              className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-[6px] px-2 py-1 text-xs font-medium text-[var(--danger-text)] hover:bg-[var(--danger-bg)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Hapus
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )}

        {tab === 'expenses' && (
          <>
            {filteredExpenses.length === 0 ? (
              <EmptyState
                title="Belum ada pengeluaran tambahan pada periode ini"
                description="Catat biaya operasional seperti sewa, listrik, atau gaji harian terpisah dari biaya produksi yang sudah masuk HPP agar tidak terhitung ganda."
                action={
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      expIdempRef.current = generateId('idemp-exp');
                      setExpDate(today);
                      setExpErr(null);
                      setExpModalOpen(true);
                    }}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Catat Pengeluaran
                  </Button>
                }
              />
            ) : (
              <>
                <div className="space-y-2.5 sm:hidden">
                  {filteredExpenses.map((ex) => (
                    <div
                      key={ex.id}
                      className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-muted)]/60 p-3.5 text-xs tabular-nums"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-[var(--foreground)]">{ex.category}</p>
                          <p className="mt-0.5 text-[11px] text-[var(--foreground-muted)]">
                            {formatDateId(ex.date)}
                          </p>
                        </div>
                        <p className="shrink-0 font-semibold text-[var(--danger-text)]">
                          -{formatRp(ex.amountRp)}
                        </p>
                      </div>
                      {ex.note && (
                        <p className="mt-1.5 text-[11px] text-[var(--foreground-muted)]">{ex.note}</p>
                      )}
                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
                        <StatusBadge tone={ex.type === 'operating' ? 'warning' : 'info'}>
                          {ex.type === 'operating' ? 'Operasional' : 'Kas Produksi HPP'}
                        </StatusBadge>
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({
                              kind: 'expenses',
                              id: ex.id,
                              label: `Pengeluaran ${ex.category} (${formatRp(ex.amountRp)})`,
                            })
                          }
                          className="inline-flex min-h-[34px] shrink-0 cursor-pointer items-center gap-1 rounded-[8px] border border-[var(--danger-border)] bg-[var(--danger-bg)]/60 px-2.5 py-1 text-xs font-medium text-[var(--danger-text)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Hapus
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden overflow-x-auto sm:block">
                  <table className="w-full min-w-[600px] text-left text-xs">
                    <thead className="border-b border-[var(--border)] text-[var(--foreground-muted)]">
                      <tr>
                        <th className="py-2 pr-3 font-medium">Tanggal</th>
                        <th className="py-2 pr-3 font-medium">Kategori</th>
                        <th className="py-2 pr-3 font-medium">Jenis</th>
                        <th className="py-2 pr-3 font-medium">Nominal</th>
                        <th className="py-2 text-right font-medium">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums text-[var(--foreground)]">
                      {filteredExpenses.map((ex) => (
                        <tr key={ex.id}>
                          <td className="whitespace-nowrap py-2.5 pr-3 text-[var(--foreground-secondary)]">
                            {formatDateId(ex.date)}
                          </td>
                          <td className="py-2.5 pr-3 font-semibold">
                            {ex.category}
                            {ex.note && (
                              <p className="mt-0.5 font-normal text-[var(--foreground-muted)]">
                                {ex.note}
                              </p>
                            )}
                          </td>
                          <td className="py-2.5 pr-3">
                            <StatusBadge tone={ex.type === 'operating' ? 'warning' : 'info'}>
                              {ex.type === 'operating'
                                ? 'Operasional (kurangi laba & kas)'
                                : 'Kas Produksi HPP (kas saja, tidak kurangi laba ganda)'}
                            </StatusBadge>
                          </td>
                          <td className="whitespace-nowrap py-2.5 pr-3 font-semibold text-[var(--danger-text)]">
                            -{formatRp(ex.amountRp)}
                          </td>
                          <td className="whitespace-nowrap py-2.5 text-right">
                            <button
                              type="button"
                              aria-label={`Hapus pengeluaran ${ex.category}`}
                              onClick={() =>
                                setDeleteTarget({
                                  kind: 'expenses',
                                  id: ex.id,
                                  label: `Pengeluaran ${ex.category} (${formatRp(ex.amountRp)})`,
                                })
                              }
                              className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-[6px] px-2 py-1 text-xs font-medium text-[var(--danger-text)] hover:bg-[var(--danger-bg)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Hapus
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )}

        {tab === 'adjustments' && (
          <>
            {filteredAdjustments.length === 0 ? (
              <EmptyState
                title="Belum ada catatan Tambah Modal Usaha atau Ambil Uang Pribadi"
                description="Gunakan bagian ini untuk mencatat uang pribadi yang dimasukkan ke usaha atau uang kas usaha yang diambil untuk keperluan pribadi. Keduanya memengaruhi arus kas, bukan penjualan atau laba usaha."
                action={
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      adjIdempRef.current = generateId('idemp-adj');
                      setAdjDate(today);
                      setAdjReason('capital');
                      setAdjDir('in');
                      setAdjErr(null);
                      setAdjModalOpen(true);
                    }}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Catat Modal / Dana Pribadi
                  </Button>
                }
              />
            ) : (
              <>
                <div className="space-y-2.5 sm:hidden">
                  {filteredAdjustments.map((adj) => (
                    <div
                      key={adj.id}
                      className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-muted)]/60 p-3.5 text-xs tabular-nums"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <StatusBadge tone={adj.direction === 'in' ? 'success' : 'warning'}>
                            {adj.reason === 'capital'
                              ? 'Tambah Modal Usaha'
                              : adj.reason === 'draw'
                                ? 'Ambil Dana Pribadi'
                                : adj.direction === 'in'
                                  ? 'Kas Masuk Lain'
                                  : 'Kas Keluar Lain'}
                          </StatusBadge>
                          <p className="text-[11px] text-[var(--foreground-muted)]">
                            {formatDateId(adj.date)}
                          </p>
                        </div>
                        <p
                          className={`shrink-0 font-semibold ${
                            adj.direction === 'in'
                              ? 'text-[var(--success-text)]'
                              : 'text-[var(--danger-text)]'
                          }`}
                        >
                          {adj.direction === 'in' ? '+' : '-'}
                          {formatRp(adj.amountRp)}
                        </p>
                      </div>
                      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
                        <span className="truncate text-[11px] text-[var(--foreground-muted)]">
                          {adj.note || 'Tanpa catatan'}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({
                              kind: 'adjustments',
                              id: adj.id,
                              label: `Arus kas ${formatRp(adj.amountRp)}`,
                            })
                          }
                          className="inline-flex min-h-[34px] shrink-0 cursor-pointer items-center gap-1 rounded-[8px] border border-[var(--danger-border)] bg-[var(--danger-bg)]/60 px-2.5 py-1 text-xs font-medium text-[var(--danger-text)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Hapus
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden overflow-x-auto sm:block">
                  <table className="w-full min-w-[580px] text-left text-xs">
                    <thead className="border-b border-[var(--border)] text-[var(--foreground-muted)]">
                      <tr>
                        <th className="py-2 pr-3 font-medium">Tanggal</th>
                        <th className="py-2 pr-3 font-medium">Jenis</th>
                        <th className="py-2 pr-3 font-medium">Nominal</th>
                        <th className="py-2 pr-3 font-medium">Catatan</th>
                        <th className="py-2 text-right font-medium">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums text-[var(--foreground)]">
                      {filteredAdjustments.map((adj) => (
                        <tr key={adj.id}>
                          <td className="whitespace-nowrap py-2.5 pr-3 text-[var(--foreground-secondary)]">
                            {formatDateId(adj.date)}
                          </td>
                          <td className="py-2.5 pr-3">
                            <StatusBadge tone={adj.direction === 'in' ? 'success' : 'warning'}>
                              {adj.reason === 'capital'
                                ? 'Tambah Modal Usaha (Kas Masuk)'
                                : adj.reason === 'draw'
                                  ? 'Ambil Uang untuk Keperluan Pribadi (Kas Keluar)'
                                  : adj.direction === 'in'
                                    ? 'Kas Masuk Lain'
                                    : 'Kas Keluar Lain'}
                            </StatusBadge>
                          </td>
                          <td
                            className={`whitespace-nowrap py-2.5 pr-3 font-semibold ${
                              adj.direction === 'in'
                                ? 'text-[var(--success-text)]'
                                : 'text-[var(--danger-text)]'
                            }`}
                          >
                            {adj.direction === 'in' ? '+' : '-'}
                            {formatRp(adj.amountRp)}
                          </td>
                          <td className="py-2.5 pr-3 text-[var(--foreground-muted)]">
                            {adj.note || '—'}
                          </td>
                          <td className="whitespace-nowrap py-2.5 text-right">
                            <button
                              type="button"
                              aria-label="Hapus catatan arus kas"
                              onClick={() =>
                                setDeleteTarget({
                                  kind: 'adjustments',
                                  id: adj.id,
                                  label: `Arus kas ${formatRp(adj.amountRp)}`,
                                })
                              }
                              className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-[6px] px-2 py-1 text-xs font-medium text-[var(--danger-text)] hover:bg-[var(--danger-bg)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Hapus
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )}
      </Card>

      {/* Record Sale Modal */}
      <Modal
        open={saleModalOpen}
        title="Catat Penjualan Produk"
        onClose={() => setSaleModalOpen(false)}
      >
        <form onSubmit={handleSaleSubmit} noValidate className="space-y-4">
          {saleErr && <InlineAlert tone="danger">{saleErr}</InlineAlert>}

          <div>
            <label
              htmlFor="sale-prod"
              className="block text-xs font-semibold text-[var(--foreground-secondary)]"
            >
              Produk *
            </label>
            <select
              id="sale-prod"
              value={saleProdId}
              onChange={(e) => {
                setSaleProdId(e.target.value);
                const p = usableProducts.find((x) => x.id === e.target.value);
                if (p) setSalePriceOverride(String(p.sellingPriceRp));
              }}
              className="mg-select mt-1 px-3 py-2"
            >
              {usableProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div>
              <label
                htmlFor="sale-date"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Tanggal *
              </label>
              <input
                id="sale-date"
                type="date"
                value={saleDate}
                onChange={(e) => setSaleDate(e.target.value)}
                className="mg-input mt-1 px-2.5 py-2"
                required
              />
            </div>
            <div>
              <label
                htmlFor="sale-qty"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Jumlah Terjual *
              </label>
              <input
                id="sale-qty"
                type="number"
                min="1"
                step="1"
                value={saleQty}
                onChange={(e) => setSaleQty(e.target.value)}
                className="mg-input mt-1 px-2.5 py-2"
                required
              />
            </div>
            <div>
              <label
                htmlFor="sale-price"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Harga Jual (Rp) *
              </label>
              <input
                id="sale-price"
                type="number"
                min="1"
                step="1"
                value={salePriceOverride}
                onChange={(e) => setSalePriceOverride(e.target.value)}
                className="mg-input mt-1 px-2.5 py-2"
                required
              />
              <p className="mt-1 text-[10.5px] text-[var(--foreground-muted)]">
                Ubah di sini tidak mengubah harga bawaan produk.
              </p>
            </div>
          </div>

          {/* Live Total Sales Preview Before Saving */}
          {(() => {
            const parsedQty = Number(saleQty);
            const parsedPrice = Number(salePriceOverride);
            const validTotal =
              Number.isInteger(parsedQty) &&
              parsedQty > 0 &&
              Number.isFinite(parsedPrice) &&
              parsedPrice > 0;
            if (!validTotal) return null;
            return (
              <div
                data-testid="sale-total-preview"
                className="flex items-center justify-between gap-2 rounded-[10px] border border-[var(--primary-soft-border)] bg-[var(--primary-soft)] px-3.5 py-2.5 text-xs text-[var(--primary-text)] tabular-nums"
              >
                <span>
                  Total Penjualan ({parsedQty} porsi × {formatRp(parsedPrice)})
                </span>
                <strong className="text-sm font-semibold">
                  {formatRp(parsedQty * parsedPrice)}
                </strong>
              </div>
            );
          })()}

          {salePreviewHpp && (
            <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-xs text-[var(--foreground-secondary)]">
              {salePreviewHpp.status === 'complete' ? (
                <p>
                  Biaya produksi (HPP) saat penjualan untuk {formatDateId(saleDate)}:{' '}
                  <strong className="text-[var(--foreground)] tabular-nums">
                    {formatRp(salePreviewHpp.hppPerPortionRp)}/porsi
                  </strong>{' '}
                  — dikunci otomatis agar riwayat lama tetap utuh bila harga bahan naik nanti.
                </p>
              ) : (
                <div className="space-y-2">
                  <p className="font-semibold text-[var(--danger-text)]">
                    Biaya produksi (HPP) belum lengkap untuk tanggal {formatDateId(saleDate)}:{' '}
                    {salePreviewHpp.incompleteReasons[0]}
                  </p>
                  <label
                    htmlFor="sale-manual-hpp"
                    className="block font-medium text-[var(--foreground-secondary)]"
                  >
                    Atau masukkan biaya produksi manual (Rp/porsi) secara eksplisit:
                  </label>
                  <input
                    id="sale-manual-hpp"
                    type="number"
                    min="0"
                    step="1"
                    value={saleManualHpp}
                    onChange={(e) => setSaleManualHpp(e.target.value)}
                    placeholder="Contoh: 6500"
                    className="mg-input px-3 py-1.5"
                  />
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="sale-pay"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Pembayaran Langsung
              </label>
              <select
                id="sale-pay"
                value={salePay}
                onChange={(e) => setSalePay(e.target.value as PaymentMethod)}
                className="mg-select mt-1 px-3 py-2"
              >
                <option value="cash">Tunai</option>
                <option value="transfer">Transfer</option>
                <option value="qris">QRIS</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="sale-note"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Catatan (opsional)
              </label>
              <input
                id="sale-note"
                type="text"
                value={saleNote}
                onChange={(e) => setSaleNote(e.target.value)}
                className="mg-input mt-1 px-3 py-2"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setSaleModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" data-testid="submit-sale">
              Simpan Penjualan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Sale Modal */}
      <Modal
        open={Boolean(editingSale)}
        title={`Koreksi Penjualan — ${editingSale?.productNameSnapshot ?? ''}`}
        onClose={() => setEditingSale(null)}
      >
        {editingSale && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setEditErr(null);
              const qVal = Number(editQty);
              const sVal = Number(editSell);
              const hVal = Number(editHpp);
              if (!Number.isInteger(qVal) || qVal <= 0) {
                setEditErr('Jumlah terjual wajib bilangan bulat > 0.');
                return;
              }
              if (!Number.isFinite(sVal) || sVal <= 0) {
                setEditErr('Harga jual harus lebih dari Rp0.');
                return;
              }
              if (!Number.isFinite(hVal) || hVal < 0) {
                setEditErr('Biaya produksi (HPP) wajib angka Rp0 atau lebih.');
                return;
              }
              if (!editReason.trim()) {
                setEditErr('Alasan koreksi wajib diisi untuk jejak audit.');
                return;
              }
              const ok = editSale({
                saleId: editingSale.id,
                quantity: qVal,
                sellPriceRpSnapshot: sVal,
                hppRpSnapshot: hVal,
                reason: editReason.trim(),
              });
              if (ok) setEditingSale(null);
            }}
            className="space-y-4"
            noValidate
          >
            {editErr && <InlineAlert tone="danger">{editErr}</InlineAlert>}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="corr-qty"
                  className="block text-xs font-semibold text-[var(--foreground-secondary)]"
                >
                  Qty
                </label>
                <input
                  id="corr-qty"
                  type="number"
                  min="1"
                  value={editQty}
                  onChange={(e) => setEditQty(e.target.value)}
                  className="mg-input mt-1 px-2.5 py-2"
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="corr-sell"
                  className="block text-xs font-semibold text-[var(--foreground-secondary)]"
                >
                  Harga Jual
                </label>
                <input
                  id="corr-sell"
                  type="number"
                  min="1"
                  value={editSell}
                  onChange={(e) => setEditSell(e.target.value)}
                  className="mg-input mt-1 px-2.5 py-2"
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="corr-hpp"
                  className="block text-xs font-semibold text-[var(--foreground-secondary)]"
                >
                  Biaya Produksi / Porsi
                </label>
                <input
                  id="corr-hpp"
                  type="number"
                  min="0"
                  value={editHpp}
                  onChange={(e) => setEditHpp(e.target.value)}
                  className="mg-input mt-1 px-2.5 py-2"
                  required
                />
              </div>
            </div>
            <div>
              <label
                htmlFor="corr-reason"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Alasan Koreksi *
              </label>
              <input
                id="corr-reason"
                type="text"
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="Contoh: Salah ketik jumlah porsi terjual"
                className="mg-input mt-1 px-3 py-2"
                required
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setEditingSale(null)}>
                Batal
              </Button>
              <Button type="submit">Simpan Koreksi</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Record Purchase Modal */}
      <Modal
        open={purModalOpen}
        title="Catat Pembelian Bahan Aktual"
        onClose={() => setPurModalOpen(false)}
      >
        <form onSubmit={handlePurchaseSubmit} className="space-y-4">
          {purErr && <InlineAlert tone="danger">{purErr}</InlineAlert>}
          <div>
            <label
              htmlFor="pur-ing"
              className="block text-xs font-semibold text-[var(--foreground-secondary)]"
            >
              Bahan Baku *
            </label>
            <select
              id="pur-ing"
              value={purIngId}
              onChange={(e) => {
                setPurIngId(e.target.value);
                const found = usableIngredients.find((i) => i.id === e.target.value);
                if (found) setPurUnit(found.baseUnit);
              }}
              className="mg-select mt-1 px-3 py-2"
            >
              {usableIngredients.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name} (basis {i.baseUnit})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <div>
              <label
                htmlFor="pur-qty"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Jumlah *
              </label>
              <input
                id="pur-qty"
                type="number"
                step="any"
                min="0.001"
                value={purQty}
                onChange={(e) => setPurQty(e.target.value)}
                className="mg-input mt-1 px-2.5 py-2"
                required
              />
            </div>
            <div>
              <label
                htmlFor="pur-unit"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Satuan *
              </label>
              <select
                id="pur-unit"
                value={purUnit}
                onChange={(e) => setPurUnit(e.target.value as Unit)}
                className="mg-select mt-1 px-2.5 py-2"
              >
                {ALL_UNITS.filter((u) =>
                  selectedPurIng ? areUnitsCompatible(u, selectedPurIng.baseUnit) : true
                ).map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label
                htmlFor="pur-total"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Total (Rp) *
              </label>
              <input
                id="pur-total"
                type="number"
                min="1"
                value={purTotal}
                onChange={(e) => setPurTotal(e.target.value)}
                className="mg-input mt-1 px-2.5 py-2"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="pur-date"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Tanggal Belanja
              </label>
              <input
                id="pur-date"
                type="date"
                value={purDate}
                onChange={(e) => setPurDate(e.target.value)}
                className="mg-input mt-1 px-3 py-2"
              />
            </div>
            <div>
              <label
                htmlFor="pur-pay"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Metode Bayar
              </label>
              <select
                id="pur-pay"
                value={purPay}
                onChange={(e) => setPurPay(e.target.value as PaymentMethod)}
                className="mg-select mt-1 px-3 py-2"
              >
                <option value="cash">Tunai</option>
                <option value="transfer">Transfer</option>
                <option value="qris">QRIS</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              aria-label="Pemasok"
              type="text"
              placeholder="Pemasok (opsional)"
              value={purSup}
              onChange={(e) => setPurSup(e.target.value)}
              className="mg-input px-3 py-2"
            />
            <input
              aria-label="Catatan pembelian"
              type="text"
              placeholder="Catatan (opsional)"
              value={purNote}
              onChange={(e) => setPurNote(e.target.value)}
              className="mg-input px-3 py-2"
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setPurModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit">Simpan Pembelian</Button>
          </div>
        </form>
      </Modal>

      {/* Record Expense Modal */}
      <Modal
        open={expModalOpen}
        title="Catat Biaya Pengeluaran"
        onClose={() => setExpModalOpen(false)}
      >
        <form onSubmit={handleExpenseSubmit} className="space-y-4">
          {expErr && <InlineAlert tone="danger">{expErr}</InlineAlert>}
          <div className="space-y-2 rounded-[10px] border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-xs text-[var(--foreground-secondary)]">
            <p className="font-semibold text-[var(--foreground)]">
              Jenis Pengeluaran (mencegah double-counting)
            </p>
            <label className="flex cursor-pointer items-start gap-2">
              <input
                type="radio"
                checked={expType === 'operating'}
                onChange={() => setExpType('operating')}
              />
              <span>
                <strong className="text-[var(--foreground)]">Biaya Operasional Tambahan</strong> —
                belum masuk HPP (mis. sewa lapak, listrik, gaji harian). Mengurangi laba operasional
                dan kas.
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2">
              <input
                type="radio"
                checked={expType === 'productionCashPayment'}
                onChange={() => setExpType('productionCashPayment')}
              />
              <span>
                <strong className="text-[var(--foreground)]">
                  Pembayaran Kas Produksi (sudah dialokasikan di HPP)
                </strong>{' '}
                — mis. beli tabung gas yang sudah masuk Rp500/porsi di HPP. Mengurangi kas saja,
                tidak mengurangi laba dua kali.
              </span>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="exp-date"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Tanggal
              </label>
              <input
                id="exp-date"
                type="date"
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
                className="mg-input mt-1 px-3 py-2"
              />
            </div>
            <div>
              <label
                htmlFor="exp-amt"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Nominal (Rp) *
              </label>
              <input
                id="exp-amt"
                type="number"
                min="1"
                value={expAmt}
                onChange={(e) => setExpAmt(e.target.value)}
                className="mg-input mt-1 px-3 py-2"
                required
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="exp-cat"
              className="block text-xs font-semibold text-[var(--foreground-secondary)]"
            >
              Kategori *
            </label>
            <input
              id="exp-cat"
              type="text"
              value={expCat}
              onChange={(e) => setExpCat(e.target.value)}
              placeholder="Contoh: Sewa lapak, Listrik, Kebersihan"
              className="mg-input mt-1 px-3 py-2"
              required
            />
          </div>

          <div>
            <label
              htmlFor="exp-note"
              className="block text-xs font-semibold text-[var(--foreground-secondary)]"
            >
              Catatan (opsional)
            </label>
            <input
              id="exp-note"
              type="text"
              value={expNote}
              onChange={(e) => setExpNote(e.target.value)}
              className="mg-input mt-1 px-3 py-2"
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setExpModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" data-testid="submit-expense">
              Simpan Biaya
            </Button>
          </div>
        </form>
      </Modal>

      {/* Cash Adjustment Modal (REV-21: Plain UMKM Terms with Accounting Accuracy Preserved) */}
      <Modal
        open={adjModalOpen}
        title="Tambah Modal Usaha / Ambil Uang Pribadi"
        onClose={() => setAdjModalOpen(false)}
      >
        <form onSubmit={handleAdjSubmit} className="space-y-4">
          <InlineAlert tone="info">
            Penambahan modal bukan pendapatan penjualan, dan pengambilan uang pribadi bukan biaya
            operasional. Keduanya memengaruhi arus kas usaha, tanpa mengubah estimasi laba usaha.
          </InlineAlert>
          {adjErr && <InlineAlert tone="danger">{adjErr}</InlineAlert>}

          <div className="space-y-2" role="radiogroup" aria-label="Pilih jenis catatan kas pemilik">
            <p className="text-xs font-semibold text-[var(--foreground-secondary)]">
              Pilih Jenis Transaksi
            </p>
            <label
              className={`flex cursor-pointer items-start gap-2.5 rounded-[14px] border p-3 text-xs transition-colors ${
                adjReason === 'capital'
                  ? 'border-[var(--primary)] bg-[var(--primary-soft)]'
                  : 'border-[var(--border)] bg-[var(--surface-muted)]'
              }`}
            >
              <input
                type="radio"
                name="adj-reason-radio"
                value="capital"
                checked={adjReason === 'capital'}
                onChange={() => {
                  setAdjReason('capital');
                  setAdjDir('in');
                }}
                data-testid="adj-radio-capital"
                className="mt-0.5"
              />
              <span className="space-y-0.5">
                <strong className="block text-[var(--foreground)]">
                  Tambah Modal Usaha (Kas Masuk +)
                </strong>
                <span className="block text-[var(--foreground-secondary)]">
                  Uang pribadi yang Anda masukkan untuk menambah dana usaha.
                </span>
                <span className="block text-[11px] text-[var(--foreground-muted)]">
                  Contoh: Menambahkan Rp500.000 dari uang pribadi untuk membeli perlengkapan usaha.
                </span>
              </span>
            </label>

            <label
              className={`flex cursor-pointer items-start gap-2.5 rounded-[14px] border p-3 text-xs transition-colors ${
                adjReason === 'draw'
                  ? 'border-[var(--primary)] bg-[var(--primary-soft)]'
                  : 'border-[var(--border)] bg-[var(--surface-muted)]'
              }`}
            >
              <input
                type="radio"
                name="adj-reason-radio"
                value="draw"
                checked={adjReason === 'draw'}
                onChange={() => {
                  setAdjReason('draw');
                  setAdjDir('out');
                }}
                data-testid="adj-radio-draw"
                className="mt-0.5"
              />
              <span className="space-y-0.5">
                <strong className="block text-[var(--foreground)]">
                  Ambil Uang untuk Keperluan Pribadi (Kas Keluar −)
                </strong>
                <span className="block text-[var(--foreground-secondary)]">
                  Uang dari kas usaha yang Anda ambil untuk kebutuhan pribadi.
                </span>
                <span className="block text-[11px] text-[var(--foreground-muted)]">
                  Contoh: Mengambil Rp100.000 dari kas usaha untuk kebutuhan rumah tangga.
                </span>
              </span>
            </label>

            <label
              className={`flex cursor-pointer items-start gap-2.5 rounded-[14px] border p-3 text-xs transition-colors ${
                adjReason === 'other'
                  ? 'border-[var(--primary)] bg-[var(--primary-soft)]'
                  : 'border-[var(--border)] bg-[var(--surface-muted)]'
              }`}
            >
              <input
                type="radio"
                name="adj-reason-radio"
                value="other"
                checked={adjReason === 'other'}
                onChange={() => setAdjReason('other')}
                data-testid="adj-radio-other"
                className="mt-0.5"
              />
              <span className="space-y-0.5">
                <strong className="block text-[var(--foreground)]">
                  Penyesuaian Kas Lainnya
                </strong>
                <span className="block text-[var(--foreground-secondary)]">
                  Pencatatan kas masuk atau keluar di luar penjualan dan biaya operasional rutin.
                </span>
              </span>
            </label>
          </div>

          {adjReason === 'other' && (
            <div>
              <label
                htmlFor="adj-dir"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Arah Uang
              </label>
              <select
                id="adj-dir"
                value={adjDir}
                onChange={(e) => setAdjDir(e.target.value as 'in' | 'out')}
                className="mg-select mt-1 px-3 py-2"
              >
                <option value="in">Kas Masuk (+)</option>
                <option value="out">Kas Keluar (−)</option>
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="adj-date"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Tanggal
              </label>
              <input
                id="adj-date"
                type="date"
                value={adjDate}
                onChange={(e) => setAdjDate(e.target.value)}
                className="mg-input mt-1 px-3 py-2"
              />
            </div>
            <div>
              <label
                htmlFor="adj-amt"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Nominal (Rp) *
              </label>
              <input
                id="adj-amt"
                type="number"
                min="1"
                value={adjAmt}
                onChange={(e) => setAdjAmt(e.target.value)}
                placeholder={
                  adjReason === 'capital'
                    ? 'Contoh: 500000'
                    : adjReason === 'draw'
                      ? 'Contoh: 100000'
                      : 'Contoh: 50000'
                }
                className="mg-input mt-1 px-3 py-2"
                required
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="adj-note"
              className="block text-xs font-semibold text-[var(--foreground-secondary)]"
            >
              Catatan (opsional)
            </label>
            <input
              id="adj-note"
              aria-label="Catatan penyesuaian kas"
              type="text"
              placeholder={
                adjReason === 'capital'
                  ? 'Contoh: Tambahan modal untuk membeli perlengkapan usaha'
                  : adjReason === 'draw'
                    ? 'Contoh: Ambil kas usaha untuk kebutuhan rumah tangga'
                    : 'Catatan tambahan (opsional)'
              }
              value={adjNote}
              onChange={(e) => setAdjNote(e.target.value)}
              className="mg-input mt-1 px-3 py-2"
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setAdjModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" data-testid="submit-cash-adjustment">
              Simpan Catatan Kas
            </Button>
          </div>
        </form>
      </Modal>

      {/* Confirm Delete Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        title="Konfirmasi Hapus Catatan"
        onClose={() => setDeleteTarget(null)}
      >
        {deleteTarget && (
          <div className="space-y-4">
            <p className="text-sm leading-relaxed text-[var(--foreground-secondary)]">
              Apakah Anda yakin ingin menghapus{' '}
              <strong className="text-[var(--foreground)]">{deleteTarget.label}</strong>?
              {deleteTarget.kind === 'purchases' &&
                ' Harga bahan terbaru akan dihitung ulang dari riwayat pembelian tersisa.'}
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
                Batal
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  if (deleteTarget.kind === 'sales') deleteSale(deleteTarget.id);
                  if (deleteTarget.kind === 'purchases') deletePurchase(deleteTarget.id);
                  if (deleteTarget.kind === 'expenses') deleteExpense(deleteTarget.id);
                  if (deleteTarget.kind === 'adjustments') deleteCashAdjustment(deleteTarget.id);
                  setDeleteTarget(null);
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
