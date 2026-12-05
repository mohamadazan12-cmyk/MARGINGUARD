import React, { useMemo, useState } from 'react';
import { Archive, History, Plus, RefreshCw, Search, ShoppingCart } from 'lucide-react';
import { useApp } from '../app/AppProvider';
import { searchCommodityCatalog } from '../domain/catalogSearch';
import { getIngredientPriceHistory, getJakartaToday, getLatestPriceEntry, isManualPriceStale } from '../domain/pricing';
import { areUnitsCompatible, getBaseUnitFor, normalizeExternalUnit } from '../domain/units';
import type { Commodity, Ingredient, MappingType, PaymentMethod, Unit } from '../domain/types';
import { formatDateId, formatNumberId, formatRp } from '../lib/format';
import {
  Button,
  Card,
  EmptyState,
  InlineAlert,
  Modal,
  PageHeader,
  StatusBadge,
} from '../components/ui';

const UNITS: Unit[] = ['kg', 'g', 'l', 'ml', 'pcs', 'unit'];

export function IngredientsPage() {
  const {
    state,
    activeBusiness,
    activeIngredients,
    activePriceEntries,
    addIngredient,
    updateIngredientMapping,
    archiveOrDeleteIngredient,
    recordPriceQuote,
    recordPurchase,
  } = useApp();

  const today = getJakartaToday();
  const [searchFilter, setSearchFilter] = useState('');
  const [showArchived, setShowArchived] = useState(false);

  // Add ingredient form state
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

  // Purchase / Quote modal state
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

  // History & Mapping Edit modal state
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

  if (!activeBusiness) return null;

  const filteredIngredients = activeIngredients.filter((ing) => {
    if (!showArchived && ing.archivedAt) return false;
    if (!searchFilter.trim()) return true;
    const q = searchFilter.toLowerCase();
    return (
      ing.name.toLowerCase().includes(q) ||
      (ing.commodityLabel?.toLowerCase().includes(q) ?? false)
    );
  });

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
    const qty = Number(qtyStr);
    const totalRp = totalRpStr.trim() === '' ? NaN : Number(totalRpStr);

    if (!ingName.trim()) {
      setAddError('Nama bahan wajib diisi.');
      return;
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      setAddError('Jumlah beli wajib angka valid > 0.');
      return;
    }
    if (!Number.isFinite(totalRp) || totalRp < 0) {
      setAddError('Nominal total wajib diisi (kolom kosong tidak dianggap Rp0).');
      return;
    }
    if (totalRp === 0 && !isExplicitFree) {
      setAddError('Harga Rp0 hanya valid jika bahan ditandai gratis secara eksplisit.');
      return;
    }
    if (mappingType !== 'manual' && (!selectedCommodity || !mappingConfirmed)) {
      setAddError('Centang konfirmasi pemetaan komoditas sebelum menyimpan (F02.2).');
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
    <div className="space-y-5">
      <PageHeader
        title="Bahan Baku & Pembelian"
        subtitle="Hybrid Ingredient Intelligence — kelola bahan terhubung pasar maupun manual, pisahkan penawaran harga dari kas pembelian aktual."
        actions={
          <Button
            onClick={() => {
              resetAddForm();
              setAddOpen(true);
            }}
            data-testid="btn-add-ingredient"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Tambah Bahan Baru
          </Button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            placeholder="Cari bahan atau komoditas..."
            aria-label="Cari daftar bahan"
            className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm"
          />
        </div>
        <label className="flex items-center gap-2 text-xs text-slate-600">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
          />
          Tampilkan bahan diarsipkan
        </label>
      </div>

      {filteredIngredients.length === 0 ? (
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
        <div className="grid gap-3 md:grid-cols-2">
          {filteredIngredients.map((ing) => {
            const latest = getLatestPriceEntry(activePriceEntries, ing.id, activeBusiness.id);
            const staleInfo = isManualPriceStale(
              ing,
              latest,
              today,
              activeBusiness.manualPriceStaleDays
            );

            return (
              <Card
                key={ing.id}
                className={ing.archivedAt ? 'opacity-65' : ''}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">{ing.name}</h2>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {ing.mappingType === 'direct' && (
                        <StatusBadge tone="success">
                          Terhubung Langsung: {ing.commodityLabel} ({ing.commodityId})
                        </StatusBadge>
                      )}
                      {ing.mappingType === 'proxy' && (
                        <StatusBadge tone="warning">
                          Proxy Tren: {ing.commodityLabel} (butuh konfirmasi)
                        </StatusBadge>
                      )}
                      {ing.mappingType === 'manual' && (
                        <StatusBadge tone="neutral">Manual (Di luar katalog pasar)</StatusBadge>
                      )}
                      {staleInfo.isStale && (
                        <StatusBadge tone="warning">
                          Perlu diperbarui ({staleInfo.ageDays ?? '>14'} hari)
                        </StatusBadge>
                      )}
                      {ing.archivedAt && <StatusBadge tone="neutral">Diarsipkan</StatusBadge>}
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="text-xs text-slate-500">Harga beli kamu</p>
                    <p className="text-base font-bold text-slate-900">
                      {latest ? `${formatRp(latest.unitPricePerBaseRp)}/${ing.baseUnit}` : 'Belum ada'}
                    </p>
                  </div>
                </div>

                {latest && (
                  <p className="mt-2 text-xs text-slate-600">
                    Terakhir diperbarui: <strong>{formatDateId(latest.actualDate)}</strong> •{' '}
                    {formatNumberId(latest.quantity)} {latest.purchaseUnit} ={' '}
                    {formatRp(latest.totalPriceRp)} ({latest.kind === 'purchase' ? 'Pembelian aktual' : latest.kind === 'quote' ? 'Penawaran/Referensi' : 'Harga awal'})
                    {latest.supplier ? ` • ${latest.supplier}` : ''}
                  </p>
                )}

                {!ing.archivedAt && (
                  <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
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
                      Update Penawaran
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
                      Mapping
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Arsipkan atau hapus ${ing.name}`}
                      onClick={() => archiveOrDeleteIngredient(ing.id)}
                    >
                      <Archive className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                    </Button>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Add Ingredient Modal (F02.1–F02.5) */}
      <Modal open={addOpen} title="Tambah Bahan Baku Baru" onClose={() => setAddOpen(false)}>
        <form onSubmit={handleAddSubmit} className="space-y-4">
          {addError && <InlineAlert tone="danger">{addError}</InlineAlert>}

          <div>
            <label htmlFor="new-ing-name" className="block text-xs font-semibold text-slate-700">
              Nama Bahan Baku (ketik untuk saran katalog lokal) *
            </label>
            <input
              id="new-ing-name"
              type="text"
              value={ingName}
              onChange={(e) => setIngName(e.target.value)}
              placeholder="Contoh: Daging ayam ras, Mi basah, Telur, Bawang merah"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              required
            />

            {/* Local Fuse.js autocomplete suggestions (F02.1 — zero API per keystroke) */}
            {catalogSuggestions.length > 0 && (
              <div
                data-testid="catalog-suggestions"
                className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-2"
              >
                <p className="mb-1.5 text-[11px] font-medium text-slate-500">
                  Kandidat katalog pasar PIHPS (opsional, pilih jika cocok):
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
                          const compat = extUnit ? areUnitsCompatible(getBaseUnitFor(unit), extUnit) : false;
                          setMappingType(compat ? 'direct' : 'proxy');
                          setMappingConfirmed(false);
                        }}
                        className={`flex w-full cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs ${
                          isSelected
                            ? 'bg-emerald-100 text-emerald-900 font-semibold'
                            : 'bg-white text-slate-800 hover:bg-slate-100'
                        }`}
                      >
                        <span>
                          {hit.commodity.label}{' '}
                          <span className="text-slate-500">
                            ({hit.commodity.category} • {hit.commodity.referenceUnit} • ID: {hit.commodity.externalId})
                          </span>
                        </span>
                        <span className="text-[10px] uppercase text-slate-500">{hit.matchType}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Quantity, Unit, Total Rp */}
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label htmlFor="new-ing-qty" className="block text-xs font-semibold text-slate-700">
                Jumlah Beli *
              </label>
              <input
                id="new-ing-qty"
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
              <label htmlFor="new-ing-unit" className="block text-xs font-semibold text-slate-700">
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
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="new-ing-price" className="block text-xs font-semibold text-slate-700">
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
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                required
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={isExplicitFree}
              onChange={(e) => setIsExplicitFree(e.target.checked)}
            />
            Bahan benar-benar gratis (izinkan harga Rp0 secara eksplisit)
          </label>

          {/* Explicit Mapping Mode & Confirmation (F02.2) */}
          <div className="space-y-2 rounded-lg border border-slate-200 p-3 text-xs">
            <p className="font-semibold text-slate-800">Mode Pemetaan Referensi Pasar</p>
            <div className="flex flex-wrap gap-3">
              <label className="flex items-center gap-1.5">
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
                Manual (tidak dipetakan)
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name="addMapType"
                  disabled={!selectedCommodity || !selectedUnitCompatibleWithCommodity}
                  checked={mappingType === 'direct'}
                  onChange={() => setMappingType('direct')}
                />
                Direct Match (jenis & satuan sepadan)
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name="addMapType"
                  disabled={!selectedCommodity}
                  checked={mappingType === 'proxy'}
                  onChange={() => setMappingType('proxy')}
                />
                Proxy (indikasi tren saja)
              </label>
            </div>

            {selectedCommodity && !selectedUnitCompatibleWithCommodity && (
              <p className="text-amber-800">
                Catatan BR02: satuan bahan ({getBaseUnitFor(unit)}) berbeda dimensi dengan katalog ({selectedCommodity.referenceUnit}). Direct match dinonaktifkan agar tidak terjadi konversi massa-volume otomatis; gunakan Proxy atau Manual.
              </p>
            )}

            {mappingType !== 'manual' && selectedCommodity && (
              <label className="flex items-start gap-2 rounded bg-emerald-50 p-2 text-emerald-900">
                <input
                  type="checkbox"
                  checked={mappingConfirmed}
                  onChange={(e) => setMappingConfirmed(e.target.checked)}
                />
                <span>
                  Saya mengonfirmasi pemetaan ke <strong>{selectedCommodity.label}</strong> ({selectedCommodity.externalId}, satuan {selectedCommodity.referenceUnit}) sebagai{' '}
                  <strong>{mappingType === 'direct' ? 'Direct Match' : 'Proxy Tren Saja'}</strong>.
                </span>
              </label>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="new-ing-date" className="block text-xs font-semibold text-slate-700">
                Tanggal Harga / Belanja
              </label>
              <input
                id="new-ing-date"
                type="date"
                value={actualDate}
                onChange={(e) => setActualDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="new-ing-supplier" className="block text-xs font-semibold text-slate-700">
                Pemasok (opsional)
              </label>
              <input
                id="new-ing-supplier"
                type="text"
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                placeholder="Pasar Ciputat"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {/* F02.5: Explicit separation of reference opening vs actual cash purchase */}
          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
            <p className="font-semibold text-slate-800">Pencatatan Arus Kas</p>
            <label className="flex items-start gap-2">
              <input
                type="radio"
                name="cashChoice"
                checked={!recordAsCashPurchase}
                onChange={() => setRecordAsCashPurchase(false)}
              />
              <span>
                <strong>Referensi harga awal saja</strong> — tidak mengurangi arus kas periode (cocok untuk input awal resep).
              </span>
            </label>
            <label className="flex items-start gap-2">
              <input
                type="radio"
                name="cashChoice"
                checked={recordAsCashPurchase}
                onChange={() => setRecordAsCashPurchase(true)}
              />
              <span>
                <strong>Catat sebagai pembelian aktual</strong> — mencatat 1 transaksi kas keluar hari ini.
              </span>
            </label>
            {recordAsCashPurchase && (
              <select
                aria-label="Metode pembayaran"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="mt-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="cash">Tunai</option>
                <option value="transfer">Transfer</option>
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

      {/* Purchase / Quote Modal (F02.5 & F05.6) */}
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

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label htmlFor="act-qty" className="block text-xs font-semibold text-slate-700">
                  Jumlah *
                </label>
                <input
                  id="act-qty"
                  type="number"
                  step="any"
                  min="0.001"
                  value={actQty}
                  onChange={(e) => setActQty(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  required
                />
              </div>
              <div>
                <label htmlFor="act-unit" className="block text-xs font-semibold text-slate-700">
                  Satuan *
                </label>
                <select
                  id="act-unit"
                  value={actUnit}
                  onChange={(e) => setActUnit(e.target.value as Unit)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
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
              <div>
                <label htmlFor="act-total" className="block text-xs font-semibold text-slate-700">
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
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  required
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={actExplicitFree}
                onChange={(e) => setActExplicitFree(e.target.checked)}
              />
              Bahan gratis (Rp0 eksplisit)
            </label>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="act-date" className="block text-xs font-semibold text-slate-700">
                  Tanggal Aktual
                </label>
                <input
                  id="act-date"
                  type="date"
                  value={actDate}
                  onChange={(e) => setActDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="act-supplier" className="block text-xs font-semibold text-slate-700">
                  Pemasok
                </label>
                <input
                  id="act-supplier"
                  type="text"
                  value={actSupplier}
                  onChange={(e) => setActSupplier(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            {actionModal.mode === 'purchase' && (
              <div>
                <label htmlFor="act-pay" className="block text-xs font-semibold text-slate-700">
                  Pembayaran Langsung
                </label>
                <select
                  id="act-pay"
                  value={actPayment}
                  onChange={(e) => setActPayment(e.target.value as PaymentMethod)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="cash">Tunai</option>
                  <option value="transfer">Transfer</option>
                </select>
              </div>
            )}

            <div>
              <label htmlFor="act-note" className="block text-xs font-semibold text-slate-700">
                Catatan (opsional)
              </label>
              <input
                id="act-note"
                type="text"
                value={actNote}
                onChange={(e) => setActNote(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setActionModal(null)}>
                Batal
              </Button>
              <Button type="submit" data-testid="submit-price-action">
                {actionModal.mode === 'purchase' ? 'Simpan Pembelian Aktual' : 'Simpan Referensi Harga'}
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
          <div className="space-y-2">
            {getIngredientPriceHistory(activePriceEntries, historyIng.id, activeBusiness.id).map(
              (entry, idx) => (
                <div
                  key={entry.id}
                  className="rounded-lg border border-slate-200 p-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">
                      {formatRp(entry.unitPricePerBaseRp)}/{historyIng.baseUnit}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {idx === 0 && <StatusBadge tone="success">Harga Aktif Terbaru</StatusBadge>}
                      <StatusBadge tone="neutral">{entry.kind}</StatusBadge>
                    </div>
                  </div>
                  <p className="mt-1 text-slate-600">
                    Tanggal: {formatDateId(entry.actualDate)} • {formatNumberId(entry.quantity)}{' '}
                    {entry.purchaseUnit} = {formatRp(entry.totalPriceRp)}
                    {entry.supplier ? ` • ${entry.supplier}` : ''}
                  </p>
                  {entry.note && <p className="mt-0.5 text-slate-500">{entry.note}</p>}
                </div>
              )
            )}
          </div>
        )}
      </Modal>

      {/* Edit Mapping Modal */}
      <Modal
        open={Boolean(editMapIng)}
        title={`Edit Pemetaan Pasar — ${editMapIng?.name ?? ''}`}
        onClose={() => setEditMapIng(null)}
      >
        {editMapIng && (() => {
          const editExtUnit = editMapCommodity
            ? normalizeExternalUnit(editMapCommodity.referenceUnit)
            : null;
          const editUnitCompatible = editExtUnit
            ? areUnitsCompatible(editMapIng.baseUnit, editExtUnit)
            : false;

          return (
          <div className="space-y-4 text-xs">
            {editMapError && <InlineAlert tone="danger">{editMapError}</InlineAlert>}
            <div>
              <label htmlFor="edit-map-search" className="block font-semibold text-slate-700">
                Cari Komoditas PIHPS
              </label>
              <input
                id="edit-map-search"
                type="text"
                value={editMapSearch}
                onChange={(e) => setEditMapSearch(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              {editMapSuggestions.length > 0 && (
                <div className="mt-2 space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-2">
                  {editMapSuggestions.map((hit) => (
                    <button
                      key={hit.commodity.externalId}
                      type="button"
                      onClick={() => {
                        setEditMapError(null);
                        setEditMapCommodity(hit.commodity);
                        const ext = normalizeExternalUnit(hit.commodity.referenceUnit);
                        const ok = ext ? areUnitsCompatible(editMapIng.baseUnit, ext) : false;
                        setEditMapType(ok ? 'direct' : 'proxy');
                        setEditMapConfirmed(false);
                      }}
                      className={`block w-full cursor-pointer rounded px-2 py-1.5 text-left ${
                        editMapCommodity?.externalId === hit.commodity.externalId
                          ? 'bg-emerald-100 font-semibold text-emerald-900'
                          : 'bg-white hover:bg-slate-100'
                      }`}
                    >
                      {hit.commodity.label} ({hit.commodity.referenceUnit} • {hit.commodity.externalId})
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-3">
              <label className="flex items-center gap-1.5">
                <input
                  type="radio"
                  checked={editMapType === 'manual'}
                  onChange={() => {
                    setEditMapError(null);
                    setEditMapType('manual');
                    setEditMapCommodity(null);
                  }}
                />
                Manual
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="radio"
                  disabled={!editMapCommodity || !editUnitCompatible}
                  checked={editMapType === 'direct'}
                  onChange={() => {
                    setEditMapError(null);
                    setEditMapType('direct');
                  }}
                />
                Direct Match
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="radio"
                  disabled={!editMapCommodity}
                  checked={editMapType === 'proxy'}
                  onChange={() => {
                    setEditMapError(null);
                    setEditMapType('proxy');
                  }}
                />
                Proxy Tren
              </label>
            </div>

            {editMapCommodity && !editUnitCompatible && (
              <p className="text-amber-800">
                Catatan BR02: satuan dasar bahan ({editMapIng.baseUnit}) berbeda dimensi dengan katalog ({editMapCommodity.referenceUnit}). Direct Match dinonaktifkan; gunakan Proxy Tren atau Manual.
              </p>
            )}

            {editMapType !== 'manual' && editMapCommodity && (
              <label className="flex items-start gap-2 rounded bg-emerald-50 p-2 text-emerald-900">
                <input
                  type="checkbox"
                  checked={editMapConfirmed}
                  onChange={(e) => setEditMapConfirmed(e.target.checked)}
                />
                <span>
                  Konfirmasi pemetaan ke {editMapCommodity.label} ({editMapCommodity.externalId}).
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
                    setEditMapError('Centang konfirmasi pemetaan komoditas sebelum menyimpan (F02.2).');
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
                Simpan Mapping
              </Button>
            </div>
          </div>
          );
        })()}
      </Modal>
    </div>
  );
}
