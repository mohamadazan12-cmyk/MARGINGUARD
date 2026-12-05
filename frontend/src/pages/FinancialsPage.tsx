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
import { formatDateId, formatNumberId, formatRp, generateId } from '../lib/format';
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

  // Sale modal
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

  // Edit Sale modal
  const [editingSale, setEditingSale] = useState<Sale | null>(null);
  const [editQty, setEditQty] = useState('');
  const [editSell, setEditSell] = useState('');
  const [editHpp, setEditHpp] = useState('');
  const [editReason, setEditReason] = useState('');
  const [editErr, setEditErr] = useState<string | null>(null);

  // Purchase modal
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

  // Expense modal
  const [expModalOpen, setExpModalOpen] = useState(false);
  const [expDate, setExpDate] = useState(today);
  const [expType, setExpType] = useState<ExpenseType>('operating');
  const [expCat, setExpCat] = useState('');
  const [expAmt, setExpAmt] = useState('');
  const [expNote, setExpNote] = useState('');
  const [expErr, setExpErr] = useState<string | null>(null);
  const expIdempRef = useRef(generateId('idemp-exp'));

  // Cash adjustment modal
  const [adjModalOpen, setAdjModalOpen] = useState(false);
  const [adjDate, setAdjDate] = useState(today);
  const [adjDir, setAdjDir] = useState<'in' | 'out'>('in');
  const [adjReason, setAdjReason] = useState<'capital' | 'draw' | 'other'>('capital');
  const [adjAmt, setAdjAmt] = useState('');
  const [adjNote, setAdjNote] = useState('');
  const [adjErr, setAdjErr] = useState<string | null>(null);
  const adjIdempRef = useRef(generateId('idemp-adj'));

  // Confirm delete modal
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
        (!q || e.category.toLowerCase().includes(q) || (e.note?.toLowerCase().includes(q) ?? false))
    )
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

  const filteredAdjustments = activeCashAdjustments
    .filter(
      (a) =>
        isDateInRangeInclusive(a.date, range.startDate, range.endDate) &&
        (!q || a.reason.toLowerCase().includes(q) || (a.note?.toLowerCase().includes(q) ?? false))
    )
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
      setSaleErr('Jumlah porsi terjual wajib bilangan bulat > 0.');
      return;
    }
    if (!Number.isFinite(sellPrice) || sellPrice <= 0) {
      setSaleErr('Harga jual snapshot wajib angka lebih besar dari Rp0.');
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
    <div className="space-y-5">
      <PageHeader
        title="Keuangan (Penjualan, Pembelian & Arus Kas)"
        subtitle="Satu pencatatan sederhana tanpa double-counting. HPP penjualan dikunci sebagai snapshot pada saat dicatat."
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
              Catat Pembelian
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
              Catat Biaya
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                adjIdempRef.current = generateId('idemp-adj');
                setAdjDate(today);
                setAdjErr(null);
                setAdjModalOpen(true);
              }}
            >
              Modal / Prive
            </Button>
          </>
        }
      />

      {/* Period & Search */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center gap-1.5">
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
              onClick={() => setPreset(v)}
              className={`min-h-[34px] cursor-pointer rounded-lg px-2.5 text-xs font-medium ${
                preset === v ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              {label}
            </button>
          ))}
          {preset === 'custom' && (
            <div className="flex items-center gap-1 text-xs">
              <input
                aria-label="Mulai"
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="rounded border border-slate-300 px-2 py-1"
              />
              <span>–</span>
              <input
                aria-label="Akhir"
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="rounded border border-slate-300 px-2 py-1"
              />
            </div>
          )}
        </div>
        <div className="relative min-w-[200px]">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari transaksi..."
            aria-label="Cari catatan keuangan"
            className="w-full rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-xs"
          />
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Omzet" value={formatRp(summary.revenueRp)} />
        <KpiCard
          label="Laba Operasional (Estimasi)"
          value={formatRp(summary.estimatedOperatingProfitRp)}
          sublabel={`Laba kotor ${formatRp(summary.grossProfitRp)} − Biaya ops ${formatRp(summary.operatingExpensesRp)}`}
          tone={summary.estimatedOperatingProfitRp < 0 ? 'danger' : 'positive'}
        />
        <KpiCard
          label="Pembelian Stok Dibayar"
          value={formatRp(summary.purchasesCashOutRp)}
          sublabel="Langsung mengurangi arus kas"
        />
        <KpiCard
          label="Kas Bersih Periode"
          value={formatRp(summary.netCashflowRp)}
          sublabel={`Masuk ${formatRp(summary.totalCashInRp)} − Keluar ${formatRp(summary.totalCashOutRp)}`}
          tone={summary.netCashflowRp < 0 ? 'danger' : 'positive'}
        />
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {(
          [
            ['sales', `Penjualan (${filteredSales.length})`],
            ['purchases', `Pembelian Bahan (${filteredPurchases.length})`],
            ['expenses', `Biaya (${filteredExpenses.length})`],
            ['adjustments', `Modal / Prive (${filteredAdjustments.length})`],
          ] as Array<[FinTab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`min-h-[38px] cursor-pointer rounded-lg px-3.5 text-xs font-semibold ${
              tab === key
                ? 'bg-emerald-700 text-white'
                : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50'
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
                description="Catat penjualan per menu. HPP snapshot akan dikunci saat pencatatan agar histori tidak berubah saat harga bahan naik."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Tanggal</th>
                      <th className="py-2 pr-3">Produk</th>
                      <th className="py-2 pr-3">Qty</th>
                      <th className="py-2 pr-3">Harga Jual</th>
                      <th className="py-2 pr-3">HPP Snapshot</th>
                      <th className="py-2 pr-3">Omzet</th>
                      <th className="py-2 pr-3">Laba Kotor</th>
                      <th className="py-2 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {filteredSales.map((s) => {
                      const rev = s.quantity * s.sellPriceRpSnapshot;
                      const gp = rev - s.quantity * s.hppRpSnapshot;
                      return (
                        <tr key={s.id} data-testid={`sale-row-${s.id}`}>
                          <td className="py-2.5 pr-3">{formatDateId(s.date)}</td>
                          <td className="py-2.5 pr-3">
                            <span className="font-semibold text-slate-900">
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
                            {s.note && <p className="text-[11px] text-slate-500">{s.note}</p>}
                          </td>
                          <td className="py-2.5 pr-3">{s.quantity}</td>
                          <td className="py-2.5 pr-3">{formatRp(s.sellPriceRpSnapshot)}</td>
                          <td className="py-2.5 pr-3 font-medium">{formatRp(s.hppRpSnapshot)}</td>
                          <td className="py-2.5 pr-3 font-semibold">{formatRp(rev)}</td>
                          <td className="py-2.5 pr-3 font-semibold text-emerald-700">
                            {formatRp(gp)}
                          </td>
                          <td className="py-2.5 text-right">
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
                                className="inline-flex cursor-pointer items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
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
                                className="inline-flex cursor-pointer items-center gap-1 rounded px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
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
            )}
          </>
        )}

        {tab === 'purchases' && (
          <>
            {filteredPurchases.length === 0 ? (
              <EmptyState
                title="Belum ada pembelian bahan pada periode ini"
                description="Setiap pembelian bahan aktual dicatat sebagai 1 arus kas keluar dan memperbarui riwayat harga beli bahan."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Tanggal</th>
                      <th className="py-2 pr-3">Bahan</th>
                      <th className="py-2 pr-3">Jumlah</th>
                      <th className="py-2 pr-3">Total Kas Keluar</th>
                      <th className="py-2 pr-3">Pemasok / Bayar</th>
                      <th className="py-2 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {filteredPurchases.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2.5 pr-3">{formatDateId(p.date)}</td>
                        <td className="py-2.5 pr-3 font-semibold text-slate-900">
                          {p.ingredientNameSnapshot}
                        </td>
                        <td className="py-2.5 pr-3">
                          {formatNumberId(p.quantity)} {p.unit}
                        </td>
                        <td className="py-2.5 pr-3 font-semibold text-red-700">
                          -{formatRp(p.totalRp)}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-600">
                          {p.supplier || '—'} • {p.paymentMethod === 'cash' ? 'Tunai' : 'Transfer'}
                        </td>
                        <td className="py-2.5 text-right">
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
                            className="inline-flex cursor-pointer items-center gap-1 rounded px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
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
            )}
          </>
        )}

        {tab === 'expenses' && (
          <>
            {filteredExpenses.length === 0 ? (
              <EmptyState
                title="Belum ada pengeluaran tambahan pada periode ini"
                description="Catat biaya operasional (sewa, listrik, tenaga kerja) terpisah dari biaya produksi yang sudah masuk HPP agar tidak dihitung ganda."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Tanggal</th>
                      <th className="py-2 pr-3">Kategori</th>
                      <th className="py-2 pr-3">Jenis</th>
                      <th className="py-2 pr-3">Nominal</th>
                      <th className="py-2 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {filteredExpenses.map((ex) => (
                      <tr key={ex.id}>
                        <td className="py-2.5 pr-3">{formatDateId(ex.date)}</td>
                        <td className="py-2.5 pr-3 font-semibold text-slate-900">
                          {ex.category}
                          {ex.note && <p className="font-normal text-slate-500">{ex.note}</p>}
                        </td>
                        <td className="py-2.5 pr-3">
                          <StatusBadge tone={ex.type === 'operating' ? 'warning' : 'info'}>
                            {ex.type === 'operating'
                              ? 'Operasional (kurangi laba & kas)'
                              : 'Kas Produksi HPP (kas saja, tidak kurangi laba ganda)'}
                          </StatusBadge>
                        </td>
                        <td className="py-2.5 pr-3 font-semibold text-red-700">
                          -{formatRp(ex.amountRp)}
                        </td>
                        <td className="py-2.5 text-right">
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
                            className="inline-flex cursor-pointer items-center gap-1 rounded px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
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
            )}
          </>
        )}

        {tab === 'adjustments' && (
          <>
            {filteredAdjustments.length === 0 ? (
              <EmptyState
                title="Belum ada arus kas non-operasional (Modal / Prive)"
                description="Setoran modal pemilik atau pengambilan pribadi dicatat di sini agar hanya memengaruhi kas, bukan omzet maupun beban operasional (BR09)."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Tanggal</th>
                      <th className="py-2 pr-3">Jenis</th>
                      <th className="py-2 pr-3">Nominal</th>
                      <th className="py-2 pr-3">Catatan</th>
                      <th className="py-2 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {filteredAdjustments.map((adj) => (
                      <tr key={adj.id}>
                        <td className="py-2.5 pr-3">{formatDateId(adj.date)}</td>
                        <td className="py-2.5 pr-3">
                          <StatusBadge tone={adj.direction === 'in' ? 'success' : 'warning'}>
                            {adj.reason === 'capital'
                              ? 'Setoran Modal (Kas Masuk)'
                              : adj.reason === 'draw'
                                ? 'Pengambilan Pemilik / Prive (Kas Keluar)'
                                : adj.direction === 'in'
                                  ? 'Kas Masuk Lain'
                                  : 'Kas Keluar Lain'}
                          </StatusBadge>
                        </td>
                        <td
                          className={`py-2.5 pr-3 font-semibold ${
                            adj.direction === 'in' ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {adj.direction === 'in' ? '+' : '-'}
                          {formatRp(adj.amountRp)}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-600">{adj.note || '—'}</td>
                        <td className="py-2.5 text-right">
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
                            className="inline-flex cursor-pointer items-center gap-1 rounded px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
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
            )}
          </>
        )}
      </Card>

      {/* Record Sale Modal */}
      <Modal open={saleModalOpen} title="Catat Penjualan Produk" onClose={() => setSaleModalOpen(false)}>
        <form onSubmit={handleSaleSubmit} className="space-y-4">
          {saleErr && <InlineAlert tone="danger">{saleErr}</InlineAlert>}

          <div>
            <label htmlFor="sale-prod" className="block text-xs font-semibold text-slate-700">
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
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {usableProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({formatRp(p.sellingPriceRp)})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label htmlFor="sale-date" className="block text-xs font-semibold text-slate-700">
                Tanggal *
              </label>
              <input
                id="sale-date"
                type="date"
                value={saleDate}
                onChange={(e) => setSaleDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label htmlFor="sale-qty" className="block text-xs font-semibold text-slate-700">
                Qty Terjual *
              </label>
              <input
                id="sale-qty"
                type="number"
                min="1"
                step="1"
                value={saleQty}
                onChange={(e) => setSaleQty(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label htmlFor="sale-price" className="block text-xs font-semibold text-slate-700">
                Harga Jual (Rp)
              </label>
              <input
                id="sale-price"
                type="number"
                min="1"
                step="1"
                value={salePriceOverride}
                onChange={(e) => setSalePriceOverride(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
              />
            </div>
          </div>

          {/* Snapshot HPP Preview */}
          {salePreviewHpp && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              {salePreviewHpp.status === 'complete' ? (
                <p>
                  HPP Snapshot yang akan dikunci untuk tanggal {saleDate}:{' '}
                  <strong className="text-slate-900">
                    {formatRp(salePreviewHpp.hppPerPortionRp)}/porsi
                  </strong>{' '}
                  (tidak berubah bila harga bahan berubah di kemudian hari).
                </p>
              ) : (
                <div className="space-y-2">
                  <p className="font-semibold text-red-700">
                    HPP belum lengkap untuk tanggal {saleDate}: {salePreviewHpp.incompleteReasons[0]}
                  </p>
                  <label htmlFor="sale-manual-hpp" className="block font-medium text-slate-700">
                    Atau masukkan HPP Snapshot Manual (Rp/porsi) secara eksplisit:
                  </label>
                  <input
                    id="sale-manual-hpp"
                    type="number"
                    min="0"
                    step="1"
                    value={saleManualHpp}
                    onChange={(e) => setSaleManualHpp(e.target.value)}
                    placeholder="Contoh: 6500"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                  />
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="sale-pay" className="block text-xs font-semibold text-slate-700">
                Pembayaran Langsung
              </label>
              <select
                id="sale-pay"
                value={salePay}
                onChange={(e) => setSalePay(e.target.value as PaymentMethod)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="cash">Tunai</option>
                <option value="transfer">Transfer</option>
              </select>
            </div>
            <div>
              <label htmlFor="sale-note" className="block text-xs font-semibold text-slate-700">
                Catatan (opsional)
              </label>
              <input
                id="sale-note"
                type="text"
                value={saleNote}
                onChange={(e) => setSaleNote(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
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

      {/* Edit Sale Modal with explicit reason audit trail (F06.6, BR20) */}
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
                setEditErr('Harga jual wajib lebih besar dari Rp0.');
                return;
              }
              if (!Number.isFinite(hVal) || hVal < 0) {
                setEditErr('HPP snapshot wajib angka >= Rp0.');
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
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label htmlFor="corr-qty" className="block text-xs font-semibold text-slate-700">Qty</label>
                <input
                  id="corr-qty"
                  type="number"
                  min="1"
                  value={editQty}
                  onChange={(e) => setEditQty(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  required
                />
              </div>
              <div>
                <label htmlFor="corr-sell" className="block text-xs font-semibold text-slate-700">Harga Jual</label>
                <input
                  id="corr-sell"
                  type="number"
                  min="1"
                  value={editSell}
                  onChange={(e) => setEditSell(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  required
                />
              </div>
              <div>
                <label htmlFor="corr-hpp" className="block text-xs font-semibold text-slate-700">HPP Snapshot</label>
                <input
                  id="corr-hpp"
                  type="number"
                  min="0"
                  value={editHpp}
                  onChange={(e) => setEditHpp(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  required
                />
              </div>
            </div>
            <div>
              <label htmlFor="corr-reason" className="block text-xs font-semibold text-slate-700">Alasan Koreksi *</label>
              <input
                id="corr-reason"
                type="text"
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="Contoh: Salah ketik jumlah porsi terjual"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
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
      <Modal open={purModalOpen} title="Catat Pembelian Bahan Aktual" onClose={() => setPurModalOpen(false)}>
        <form onSubmit={handlePurchaseSubmit} className="space-y-4">
          {purErr && <InlineAlert tone="danger">{purErr}</InlineAlert>}
          <div>
            <label htmlFor="pur-ing" className="block text-xs font-semibold text-slate-700">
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
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {usableIngredients.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name} (basis {i.baseUnit})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label htmlFor="pur-qty" className="block text-xs font-semibold text-slate-700">
                Jumlah *
              </label>
              <input
                id="pur-qty"
                type="number"
                step="any"
                min="0.001"
                value={purQty}
                onChange={(e) => setPurQty(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label htmlFor="pur-unit" className="block text-xs font-semibold text-slate-700">
                Satuan *
              </label>
              <select
                id="pur-unit"
                value={purUnit}
                onChange={(e) => setPurUnit(e.target.value as Unit)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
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
            <div>
              <label htmlFor="pur-total" className="block text-xs font-semibold text-slate-700">
                Total (Rp) *
              </label>
              <input
                id="pur-total"
                type="number"
                min="1"
                value={purTotal}
                onChange={(e) => setPurTotal(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="pur-date" className="block text-xs font-semibold text-slate-700">
                Tanggal Belanja
              </label>
              <input
                id="pur-date"
                type="date"
                value={purDate}
                onChange={(e) => setPurDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="pur-pay" className="block text-xs font-semibold text-slate-700">
                Metode Bayar
              </label>
              <select
                id="pur-pay"
                value={purPay}
                onChange={(e) => setPurPay(e.target.value as PaymentMethod)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="cash">Tunai</option>
                <option value="transfer">Transfer</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <input
              aria-label="Pemasok"
              type="text"
              placeholder="Pemasok (opsional)"
              value={purSup}
              onChange={(e) => setPurSup(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              aria-label="Catatan pembelian"
              type="text"
              placeholder="Catatan (opsional)"
              value={purNote}
              onChange={(e) => setPurNote(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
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
      <Modal open={expModalOpen} title="Catat Biaya Pengeluaran" onClose={() => setExpModalOpen(false)}>
        <form onSubmit={handleExpenseSubmit} className="space-y-4">
          {expErr && <InlineAlert tone="danger">{expErr}</InlineAlert>}
          <div className="space-y-2 rounded-lg border border-slate-200 p-3 text-xs">
            <p className="font-semibold text-slate-800">Jenis Pengeluaran (mencegah double-counting)</p>
            <label className="flex items-start gap-2">
              <input
                type="radio"
                checked={expType === 'operating'}
                onChange={() => setExpType('operating')}
              />
              <span>
                <strong>Biaya Operasional Tambahan</strong> — belum masuk HPP (mis. sewa lapak, listrik, gaji harian). Mengurangi laba operasional dan kas.
              </span>
            </label>
            <label className="flex items-start gap-2">
              <input
                type="radio"
                checked={expType === 'productionCashPayment'}
                onChange={() => setExpType('productionCashPayment')}
              />
              <span>
                <strong>Pembayaran Kas Produksi (sudah dialokasikan di HPP)</strong> — mis. beli tabung gas yang sudah masuk Rp500/porsi di HPP. Mengurangi kas saja, tidak mengurangi laba dua kali.
              </span>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="exp-date" className="block text-xs font-semibold text-slate-700">
                Tanggal
              </label>
              <input
                id="exp-date"
                type="date"
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="exp-amt" className="block text-xs font-semibold text-slate-700">
                Nominal (Rp) *
              </label>
              <input
                id="exp-amt"
                type="number"
                min="1"
                value={expAmt}
                onChange={(e) => setExpAmt(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                required
              />
            </div>
          </div>

          <div>
            <label htmlFor="exp-cat" className="block text-xs font-semibold text-slate-700">
              Kategori *
            </label>
            <input
              id="exp-cat"
              type="text"
              value={expCat}
              onChange={(e) => setExpCat(e.target.value)}
              placeholder="Contoh: Sewa lapak, Listrik, Kebersihan"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              required
            />
          </div>

          <div>
            <label htmlFor="exp-note" className="block text-xs font-semibold text-slate-700">
              Catatan (opsional)
            </label>
            <input
              id="exp-note"
              type="text"
              value={expNote}
              onChange={(e) => setExpNote(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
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

      {/* Cash Adjustment Modal (Capital / Draw) */}
      <Modal
        open={adjModalOpen}
        title="Catat Modal Pemilik / Pengambilan Pribadi"
        onClose={() => setAdjModalOpen(false)}
      >
        <form onSubmit={handleAdjSubmit} className="space-y-4">
          <InlineAlert tone="info">
            Arus kas pemilik (setoran modal / prive) hanya memengaruhi kas bersih dan TIDAK dihitung sebagai omzet atau biaya operasional (BR09).
          </InlineAlert>
          {adjErr && <InlineAlert tone="danger">{adjErr}</InlineAlert>}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="adj-reason" className="block text-xs font-semibold text-slate-700">
                Jenis
              </label>
              <select
                id="adj-reason"
                value={adjReason}
                onChange={(e) => {
                  const r = e.target.value as 'capital' | 'draw' | 'other';
                  setAdjReason(r);
                  if (r === 'capital') setAdjDir('in');
                  if (r === 'draw') setAdjDir('out');
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="capital">Setoran Modal Pemilik (Kas Masuk)</option>
                <option value="draw">Pengambilan Pribadi / Prive (Kas Keluar)</option>
                <option value="other">Penyesuaian Kas Lain</option>
              </select>
            </div>
            <div>
              <label htmlFor="adj-dir" className="block text-xs font-semibold text-slate-700">
                Arah Kas
              </label>
              <select
                id="adj-dir"
                value={adjDir}
                onChange={(e) => setAdjDir(e.target.value as 'in' | 'out')}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="in">Kas Masuk (+)</option>
                <option value="out">Kas Keluar (−)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="adj-date" className="block text-xs font-semibold text-slate-700">
                Tanggal
              </label>
              <input
                id="adj-date"
                type="date"
                value={adjDate}
                onChange={(e) => setAdjDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="adj-amt" className="block text-xs font-semibold text-slate-700">
                Nominal (Rp) *
              </label>
              <input
                id="adj-amt"
                type="number"
                min="1"
                value={adjAmt}
                onChange={(e) => setAdjAmt(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                required
              />
            </div>
          </div>

          <input
            aria-label="Catatan penyesuaian kas"
            type="text"
            placeholder="Catatan (opsional)"
            value={adjNote}
            onChange={(e) => setAdjNote(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setAdjModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit">Simpan Arus Kas</Button>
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
            <p className="text-sm text-slate-700">
              Apakah Anda yakin ingin menghapus <strong>{deleteTarget.label}</strong>?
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
