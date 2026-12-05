import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RefreshCw, TrendingUp } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../app/AppProvider';
import {
  fetchMarketHistory,
  type ApiMarketMeta,
} from '../services/apiClient';
import type { Observation } from '../domain/types';
import { formatDateId, formatRp } from '../lib/format';
import {
  Button,
  Card,
  EmptyState,
  InlineAlert,
  PageHeader,
  StatusBadge,
} from '../components/ui';

export function MarketPage() {
  const {
    state,
    activeBusiness,
    activeIngredients,
    activeObservations,
    marketSync,
    syncMarketForActiveProfile,
    simulateDemoShock,
    updateActiveBusiness,
  } = useApp();
  const navigate = useNavigate();

  const [filterScope, setFilterScope] = useState<'mapped' | 'all'>('mapped');
  const [selectedCommodityId, setSelectedCommodityId] = useState<string>('');
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [liveHistory, setLiveHistory] = useState<Observation[]>([]);
  const [historyMeta, setHistoryMeta] = useState<ApiMarketMeta | null>(null);
  const [loadingHist, setLoadingHist] = useState(false);
  const [histError, setHistError] = useState<string | null>(null);
  const [showTable, setShowTable] = useState(false);

  const mappedCommodityIds = useMemo(() => {
    if (!activeBusiness) return new Set<string>();
    return new Set(
      activeIngredients
        .filter((i) => !i.archivedAt && i.confirmedAt && i.commodityId)
        .map((i) => i.commodityId!)
    );
  }, [activeBusiness, activeIngredients]);

  const displayedCatalog = useMemo(() => {
    if (filterScope === 'all' || mappedCommodityIds.size === 0) {
      return state.catalogCache;
    }
    return state.catalogCache.filter((c) => mappedCommodityIds.has(c.externalId));
  }, [filterScope, mappedCommodityIds, state.catalogCache]);

  const effectiveCommodityId =
    selectedCommodityId && displayedCatalog.some((c) => c.externalId === selectedCommodityId)
      ? selectedCommodityId
      : displayedCatalog[0]?.externalId ?? 'com_7';

  const selectedCommodity = state.catalogCache.find((c) => c.externalId === effectiveCommodityId);

  // Fetch live history for selected commodity when region configured & viewing live/catalog
  useEffect(() => {
    if (!activeBusiness?.referenceRegion || !effectiveCommodityId) {
      setLiveHistory([]);
      setHistoryMeta(null);
      return;
    }

    const controller = new AbortController();
    setLoadingHist(true);
    setHistError(null);

    fetchMarketHistory({
      commodityId: effectiveCommodityId,
      regionKey: activeBusiness.referenceRegion.key,
      days,
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        setLiveHistory(res.data);
        setHistoryMeta(res.meta);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setLiveHistory([]);
        setHistoryMeta(null);
        setHistError(
          err instanceof Error
            ? err.message
            : 'Sumber harga belum tersedia saat ini. HPP manual tetap berfungsi.'
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingHist(false);
      });

    return () => controller.abort();
  }, [activeBusiness?.referenceRegion, effectiveCommodityId, days]);

  if (!activeBusiness) return null;

  const demoSeriesForSelected = activeObservations
    .filter((o) => o.commodityId === effectiveCommodityId && o.provenance === 'demo_simulation')
    .sort((a, b) => a.observedDate.localeCompare(b.observedDate));

  // In demo mode, show demo simulation series when present for mapped commodity; otherwise live series if fetched
  const isShowingDemoSeries =
    activeBusiness.mode === 'demo' && demoSeriesForSelected.length > 0;
  const chartSeries = isShowingDemoSeries ? demoSeriesForSelected : liveHistory;
  const latestPoint = chartSeries.length > 0 ? chartSeries[chartSeries.length - 1] : null;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Harga Pangan (Acuan Pasar)"
        subtitle="Harga acuan pasar tradisional (PIHPS Bank Indonesia) — digunakan sebagai patokan pemantauan, bukan harga beli pemasok Anda."
        actions={
          <>
            {activeBusiness.mode === 'demo' && (
              <Button
                size="sm"
                data-testid="market-simulate-shock-btn"
                onClick={() => {
                  const targetCom =
                    activeBusiness.demoKey === 'rani' ? 'com_21' : 'com_7';
                  simulateDemoShock(targetCom, 20);
                  navigate('/app/risiko');
                }}
              >
                <TrendingUp className="h-4 w-4" aria-hidden="true" />
                Simulasikan Kenaikan +20% (Demo)
              </Button>
            )}
            <Button
              size="sm"
              variant="secondary"
              disabled={marketSync.syncing}
              onClick={() => void syncMarketForActiveProfile(true)}
              data-testid="btn-sync-market"
            >
              <RefreshCw
                className={`h-4 w-4 ${marketSync.syncing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {marketSync.syncing ? 'Menyinkronkan...' : 'Sinkronkan Referensi'}
            </Button>
          </>
        }
      />

      {/* Region & Provenance Disclosure */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="space-y-1">
            <p className="text-slate-600">
              Wilayah Referensi Aktif:{' '}
              <strong className="text-slate-900">
                {activeBusiness.referenceRegion
                  ? `${activeBusiness.referenceRegion.name} (${activeBusiness.referenceRegion.level === 'province' ? 'Tingkat Provinsi' : 'Tingkat Kota/Kabupaten'})`
                  : 'Belum diatur (Mode manual penuh)'}
              </strong>
            </p>
            <p className="text-slate-500">
              Cakupan katalog acuan pasar: 21 komoditas pangan strategis. Bahan di luar katalog (mis. sawi, mi basah, kemasan) tetap dicatat manual.
              {marketSync.lastSyncedAt && (
                <> • Pembaruan terakhir: <strong>{new Date(marketSync.lastSyncedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} WIB</strong></>
              )}
            </p>
          </div>
          <Button size="sm" variant="ghost" onClick={() => navigate('/app/pengaturan')}>
            Ubah Wilayah
          </Button>
        </div>
      </Card>

      {marketSync.failedCommodities.length > 0 && (
        <InlineAlert
          tone="warning"
          title={
            marketSync.partialFailure
              ? 'Sebagian komoditas gagal diperbarui'
              : 'Gagal memperbarui data harga pasar'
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

      {historyMeta?.fallbackSuggestion && (
        <InlineAlert
          tone="warning"
          title="Data tingkat kota tidak tersedia di sumber PIHPS"
          action={
            <Button
              size="sm"
              onClick={() =>
                updateActiveBusiness({
                  referenceRegion: {
                    key: historyMeta.fallbackSuggestion!.regionKey,
                    level: 'province',
                    name: historyMeta.fallbackSuggestion!.regionName,
                    parentProvince: null,
                  },
                })
              }
            >
              Gunakan Provinsi {historyMeta.fallbackSuggestion.regionName}
            </Button>
          }
        >
          {historyMeta.fallbackSuggestion.message}
        </InlineAlert>
      )}

      {!activeBusiness.referenceRegion ? (
        <EmptyState
          title="Wilayah referensi pasar belum dipilih"
          description="Pilih provinsi atau kabupaten/kota di Pengaturan untuk menampilkan referensi harga PIHPS. Perhitungan HPP manual tetap berjalan normal tanpa data pasar."
          action={
            <Button onClick={() => navigate('/app/pengaturan')}>Atur Wilayah Referensi</Button>
          }
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-3">
          {/* Commodity List */}
          <Card className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">Komoditas</h2>
              <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setFilterScope('mapped')}
                  className={`cursor-pointer rounded-md px-2 py-1 font-medium ${
                    filterScope === 'mapped' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Terkait ({mappedCommodityIds.size})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterScope('all')}
                  className={`cursor-pointer rounded-md px-2 py-1 font-medium ${
                    filterScope === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Semua ({state.catalogCache.length})
                </button>
              </div>
            </div>

            <ul className="max-h-[380px] space-y-1 overflow-y-auto">
              {displayedCatalog.map((com) => {
                const active = com.externalId === effectiveCommodityId;
                const isLinked = mappedCommodityIds.has(com.externalId);
                return (
                  <li key={com.externalId}>
                    <button
                      type="button"
                      onClick={() => setSelectedCommodityId(com.externalId)}
                      className={`flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                        active
                          ? 'bg-emerald-50 font-semibold text-emerald-900 ring-1 ring-emerald-200'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span>
                        {com.label}
                        <span className="block text-[11px] font-normal text-slate-500">
                          {com.category} • Satuan: {com.referenceUnit} • {com.externalId}
                        </span>
                      </span>
                      {isLinked && <StatusBadge tone="success">Terhubung</StatusBadge>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </Card>

          {/* Chart & Observation Metadata */}
          <Card className="space-y-4 lg:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {selectedCommodity?.label ?? effectiveCommodityId}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Harga pasar (referensi terbaru) • Pasar Tradisional • Satuan:{' '}
                  {latestPoint?.unit ?? selectedCommodity?.referenceUnit ?? 'kg'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isShowingDemoSeries ? (
                  <StatusBadge tone="demo">Simulasi Eksplisit (Demo)</StatusBadge>
                ) : historyMeta?.status === 'live_fresh' ? (
                  <StatusBadge tone="success">Live / Fresh</StatusBadge>
                ) : historyMeta?.status === 'cached_fresh' ? (
                  <StatusBadge tone="info">Cached / Fresh</StatusBadge>
                ) : historyMeta?.status === 'stale' ? (
                  <StatusBadge tone="warning">Stale (Cache Terakhir)</StatusBadge>
                ) : (
                  <StatusBadge tone="danger">Sumber harga belum tersedia</StatusBadge>
                )}
              </div>
            </div>

            {/* Days selector */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1.5">
                {([7, 30, 90] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDays(d)}
                    className={`min-h-[34px] cursor-pointer rounded-lg px-3 text-xs font-medium ${
                      days === d
                        ? 'bg-emerald-700 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {d} Hari
                  </button>
                ))}
              </div>
              <Button size="sm" variant="ghost" onClick={() => setShowTable((v) => !v)}>
                {showTable ? 'Sembunyikan Tabel' : 'Tabel Data'}
              </Button>
            </div>

            {histError && !isShowingDemoSeries && (
              <InlineAlert tone="warning">{histError}</InlineAlert>
            )}
            {historyMeta?.reason && !isShowingDemoSeries && (
              <InlineAlert tone={historyMeta.status === 'stale' ? 'warning' : 'info'}>
                {historyMeta.reason}
              </InlineAlert>
            )}

            {loadingHist && !isShowingDemoSeries ? (
              <div className="rounded-lg bg-slate-50 p-8 text-center text-sm text-slate-500">
                Memuat riwayat observasi harga pangan...
              </div>
            ) : chartSeries.length === 0 ? (
              <EmptyState
                title="Belum ada data observasi untuk seri ini"
                description="Sumber harga belum menyediakan data untuk kombinasi komoditas dan wilayah ini. Kalkulasi HPP manual Anda tetap berjalan normal."
              />
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">Observasi Terakhir</p>
                    <p className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">
                      {latestPoint ? `${formatRp(latestPoint.priceRp)}/${latestPoint.unit}` : 'N/A'}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">Tanggal Observasi</p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {formatDateId(latestPoint?.observedDate)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">Sumber & Waktu Ambil</p>
                    <p className="mt-0.5 text-xs font-medium text-slate-800">
                      {isShowingDemoSeries
                        ? 'Simulasi Demo Sintetis'
                        : historyMeta?.source ?? 'PIHPS Bank Indonesia'}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Diambil: {latestPoint ? new Date(latestPoint.fetchedAt).toLocaleString('id-ID') : '—'}
                    </p>
                  </div>
                </div>

                <div className="h-64 w-full" aria-label="Grafik riwayat referensi harga komoditas">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartSeries} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="observedDate" tick={{ fontSize: 11 }} tickFormatter={(d: string) => d.slice(5)} />
                      <YAxis tick={{ fontSize: 11 }} tickFormatter={(v: number) => `${Math.round(v / 1000)}rb`} />
                      <Tooltip formatter={(v: number) => formatRp(v)} />
                      <Line
                        type="monotone"
                        dataKey="priceRp"
                        name="Harga Referensi (Rp)"
                        stroke="#047857"
                        strokeWidth={2}
                        dot={{ r: 3 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>

                {showTable && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="py-1.5 pr-3">Tanggal Observasi</th>
                          <th className="py-1.5 pr-3">Harga</th>
                          <th className="py-1.5 pr-3">Satuan</th>
                          <th className="py-1.5">Provenance</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 tabular-nums">
                        {chartSeries.map((pt) => (
                          <tr key={pt.id}>
                            <td className="py-1.5 pr-3">{pt.observedDate}</td>
                            <td className="py-1.5 pr-3 font-medium">{formatRp(pt.priceRp)}</td>
                            <td className="py-1.5 pr-3">{pt.unit}</td>
                            <td className="py-1.5">{pt.provenance}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
