import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RefreshCw, Search, Table2, TrendingUp } from 'lucide-react';
import { useApp } from '../app/AppProvider';
import { fetchMarketHistory, type ApiMarketMeta } from '../services/apiClient';
import type { Observation } from '../domain/types';
import { formatDateId, formatRp } from '../lib/format';
import {
  Button,
  Card,
  EmptyState,
  InlineAlert,
  PageHeader,
  Skeleton,
  StatusBadge,
} from '../components/ui';

const MarketHistoryChart = lazy(() =>
  import('../components/charts/MarketHistoryChart').then((m) => ({
    default: m.MarketHistoryChart,
  }))
);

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
  const [commodityQuery, setCommodityQuery] = useState('');
  const [selectedCommodityId, setSelectedCommodityId] = useState<string>('');
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [historyReloadTick, setHistoryReloadTick] = useState(0);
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
    const base =
      filterScope === 'all' || mappedCommodityIds.size === 0
        ? state.catalogCache
        : state.catalogCache.filter((c) => mappedCommodityIds.has(c.externalId));
    const q = commodityQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.externalId.toLowerCase().includes(q)
    );
  }, [filterScope, mappedCommodityIds, state.catalogCache, commodityQuery]);

  const effectiveCommodityId =
    selectedCommodityId && displayedCatalog.some((c) => c.externalId === selectedCommodityId)
      ? selectedCommodityId
      : displayedCatalog[0]?.externalId ?? 'com_7';

  const selectedCommodity = state.catalogCache.find((c) => c.externalId === effectiveCommodityId);

  const regionKey = activeBusiness?.referenceRegion?.key ?? null;

  useEffect(() => {
    if (!regionKey || !effectiveCommodityId) {
      setLiveHistory([]);
      setHistoryMeta(null);
      setLoadingHist(false);
      return;
    }

    const controller = new AbortController();
    setLoadingHist(true);
    setHistError(null);

    fetchMarketHistory({
      commodityId: effectiveCommodityId,
      regionKey,
      days,
      refresh: historyReloadTick > 0,
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        const sorted = [...res.data].sort((a, b) => a.observedDate.localeCompare(b.observedDate));
        setLiveHistory(sorted);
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
  }, [regionKey, effectiveCommodityId, days, historyReloadTick]);

  if (!activeBusiness) return null;

  const demoSeriesForSelected = activeObservations
    .filter((o) => o.commodityId === effectiveCommodityId && o.provenance === 'demo_simulation')
    .sort((a, b) => a.observedDate.localeCompare(b.observedDate));

  const hasDemoSeries = activeBusiness.mode === 'demo' && demoSeriesForSelected.length > 0;
  const hasLiveSeries = liveHistory.length > 0;

  // Prefer real PIHPS API series whenever available across all commodities;
  // fall back to explicit demo simulation series only when offline/unavailable on a demo profile.
  const isShowingDemoSeries = hasDemoSeries && !hasLiveSeries && !loadingHist;

  const chartSeries = isShowingDemoSeries ? demoSeriesForSelected : liveHistory;
  const latestPoint = chartSeries.length > 0 ? chartSeries[chartSeries.length - 1] : null;
  const earliestPoint = chartSeries.length > 1 ? chartSeries[0] : null;
  const periodChangePct =
    latestPoint && earliestPoint && earliestPoint.priceRp > 0
      ? ((latestPoint.priceRp - earliestPoint.priceRp) / earliestPoint.priceRp) * 100
      : null;

  return (
    <div className="mg-page-enter space-y-5">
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
                  const targetCom = activeBusiness.demoKey === 'rani' ? 'com_21' : 'com_7';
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
              onClick={() => {
                setHistoryReloadTick((n) => n + 1);
                void syncMarketForActiveProfile(true);
              }}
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
            <p className="text-[var(--foreground-muted)]">
              Wilayah Referensi Aktif:{' '}
              <strong className="text-[var(--foreground)]">
                {activeBusiness.referenceRegion
                  ? `${activeBusiness.referenceRegion.name} (${activeBusiness.referenceRegion.level === 'province' ? 'Tingkat Provinsi' : 'Tingkat Kota/Kabupaten'})`
                  : 'Belum diatur (Mode manual penuh)'}
              </strong>
            </p>
            <p className="text-[var(--foreground-muted)]">
              Cakupan katalog acuan pasar: 21 komoditas pangan strategis. Bahan di luar katalog
              (mis. sawi, mi basah, kemasan) tetap dicatat manual.
              {marketSync.lastSyncedAt && (
                <>
                  {' '}
                  • Pembaruan terakhir:{' '}
                  <strong className="text-[var(--foreground-secondary)]">
                    {new Date(marketSync.lastSyncedAt).toLocaleTimeString('id-ID', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}{' '}
                    WIB
                  </strong>
                </>
              )}
            </p>
          </div>
          <Button size="sm" variant="ghost" onClick={() => navigate('/app/profil-usaha')}>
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
          description="Pilih provinsi atau kabupaten/kota di Profil Usaha untuk menampilkan referensi harga PIHPS. Perhitungan HPP manual tetap berjalan normal tanpa data pasar."
          action={
            <Button onClick={() => navigate('/app/profil-usaha')}>Atur Wilayah Referensi</Button>
          }
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-3">
          {/* Commodity List + Search */}
          <Card className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[var(--foreground)]">Komoditas</h2>
              <div className="flex rounded-full border border-[var(--border)] bg-[var(--surface-muted)] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setFilterScope('mapped')}
                  className={`cursor-pointer rounded-full px-3 py-1 font-medium transition-colors ${
                    filterScope === 'mapped'
                      ? 'bg-[var(--nav-active-bg)] text-[var(--nav-active-fg)] shadow-[var(--shadow-xs)]'
                      : 'text-[var(--foreground-muted)]'
                  }`}
                >
                  Terkait ({mappedCommodityIds.size})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterScope('all')}
                  className={`cursor-pointer rounded-full px-3 py-1 font-medium transition-colors ${
                    filterScope === 'all'
                      ? 'bg-[var(--nav-active-bg)] text-[var(--nav-active-fg)] shadow-[var(--shadow-xs)]'
                      : 'text-[var(--foreground-muted)]'
                  }`}
                >
                  Semua ({state.catalogCache.length})
                </button>
              </div>
            </div>

            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--foreground-subtle)]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={commodityQuery}
                onChange={(e) => setCommodityQuery(e.target.value)}
                placeholder="Cari komoditas pangan..."
                aria-label="Cari komoditas pangan"
                className="mg-input py-1.5 pl-8 pr-3 text-xs"
              />
            </div>

            {displayedCatalog.length === 0 ? (
              <p className="rounded-[8px] border border-dashed border-[var(--border)] p-3 text-xs text-[var(--foreground-muted)]">
                Komoditas tidak ditemukan pada katalog PIHPS.
              </p>
            ) : (
              <ul className="max-h-[360px] space-y-1 overflow-y-auto pr-0.5">
                {displayedCatalog.map((com) => {
                  const active = com.externalId === effectiveCommodityId;
                  const isLinked = mappedCommodityIds.has(com.externalId);
                  return (
                    <li key={com.externalId}>
                      <button
                        type="button"
                        onClick={() => setSelectedCommodityId(com.externalId)}
                        className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-[12px] border px-3 py-2.5 text-left text-xs transition-colors ${
                          active
                            ? 'border-[var(--primary-soft-border)] bg-[var(--primary-soft)] font-semibold text-[var(--primary-text)]'
                            : 'border-transparent text-[var(--foreground-secondary)] hover:bg-[var(--surface-muted)]'
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block truncate">{com.label}</span>
                          <span className="block truncate text-[11px] font-normal text-[var(--foreground-muted)]">
                            {com.category} • Satuan: {com.referenceUnit}
                          </span>
                        </span>
                        {isLinked && <StatusBadge tone="success">Terhubung</StatusBadge>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {/* Chart & Observation Metadata */}
          <Card className="min-w-0 space-y-4 lg:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
              <div>
                <h2 className="text-base font-semibold text-[var(--foreground)]">
                  {selectedCommodity?.label ?? effectiveCommodityId}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">
                  Harga pasar (acuan terbaru) • Pasar Tradisional • Satuan:{' '}
                  {latestPoint?.unit ?? selectedCommodity?.referenceUnit ?? 'kg'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isShowingDemoSeries ? (
                  <StatusBadge tone="demo">Simulasi Eksplisit (Demo)</StatusBadge>
                ) : historyMeta?.status === 'live_fresh' ? (
                  <StatusBadge tone="success">Data Terbaru</StatusBadge>
                ) : historyMeta?.status === 'cached_fresh' ? (
                  <StatusBadge tone="info">Data Tersimpan (Baru)</StatusBadge>
                ) : historyMeta?.status === 'stale' ? (
                  <StatusBadge tone="warning">Data Belum Terbaru</StatusBadge>
                ) : loadingHist ? (
                  <StatusBadge tone="neutral">Memuat data...</StatusBadge>
                ) : (
                  <StatusBadge tone="danger">Sumber harga belum tersedia</StatusBadge>
                )}
              </div>
            </div>

            {/* Days selector (Full-Pill Segmented Control) */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                role="group"
                aria-label="Rentang periode grafik harga pangan"
                className="inline-flex gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] p-1"
              >
                {([7, 30, 90] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={days === d}
                    data-testid={`market-days-${d}`}
                    onClick={() => setDays(d)}
                    className={`min-h-[32px] cursor-pointer rounded-full px-3.5 text-xs font-medium transition-colors ${
                      days === d
                        ? 'bg-[var(--nav-active-bg)] text-[var(--nav-active-fg)]'
                        : 'text-[var(--foreground-secondary)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    {d} Hari
                  </button>
                ))}
              </div>

              <Button size="sm" variant="ghost" onClick={() => setShowTable((v) => !v)}>
                <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
                {showTable ? 'Sembunyikan Tabel' : 'Tabel Data'}
              </Button>
            </div>

            {histError && !isShowingDemoSeries && (
              <InlineAlert
                tone="warning"
                action={
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setHistoryReloadTick((n) => n + 1)}
                    data-testid="market-retry-chart-btn"
                  >
                    Muat Ulang Grafik
                  </Button>
                }
              >
                {histError}
              </InlineAlert>
            )}
            {historyMeta?.reason && !isShowingDemoSeries && (
              <InlineAlert tone={historyMeta.status === 'stale' ? 'warning' : 'info'}>
                {historyMeta.reason}
              </InlineAlert>
            )}

            {loadingHist && !isShowingDemoSeries ? (
              <div className="space-y-3" data-testid="market-chart-loading">
                <div className="grid gap-3 sm:grid-cols-3">
                  <Skeleton className="h-16" />
                  <Skeleton className="h-16" />
                  <Skeleton className="h-16" />
                </div>
                <Skeleton className="h-[260px] w-full" />
              </div>
            ) : chartSeries.length === 0 ? (
              <EmptyState
                title="Belum ada data observasi untuk seri ini"
                description="Sumber harga belum menyediakan data untuk kombinasi komoditas dan wilayah ini. Coba ganti periode, pilih wilayah tingkat provinsi, atau tetap gunakan harga beli manual Anda."
                action={
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setHistoryReloadTick((n) => n + 1)}
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Coba Muat Ulang
                  </Button>
                }
              />
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3.5">
                    <p className="text-xs text-[var(--foreground-muted)]">Harga Acuan Terakhir</p>
                    <p className="mg-kpi-num mt-1.5 text-[1.45rem] font-normal text-[var(--foreground)]">
                      {latestPoint
                        ? `${formatRp(latestPoint.priceRp)}/${latestPoint.unit}`
                        : 'Belum dapat dihitung'}
                    </p>
                    {periodChangePct !== null && (
                      <p
                        className={`mt-1 text-[11px] font-medium tabular-nums ${
                          periodChangePct > 0
                            ? 'text-[var(--danger-text)]'
                            : periodChangePct < 0
                              ? 'text-[var(--success-text)]'
                              : 'text-[var(--foreground-muted)]'
                        }`}
                      >
                        {periodChangePct > 0 ? '+' : ''}
                        {periodChangePct.toFixed(1).replace('.', ',')}% dalam seri ({chartSeries.length} hari data)
                      </p>
                    )}
                  </div>
                  <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3.5">
                    <p className="text-xs text-[var(--foreground-muted)]">Tanggal Observasi</p>
                    <p className="mt-1.5 text-sm font-semibold text-[var(--foreground)]">
                      {formatDateId(latestPoint?.observedDate)}
                    </p>
                    {earliestPoint && latestPoint && (
                      <p className="mt-1 text-[11px] text-[var(--foreground-muted)]">
                        Rentang: {formatDateId(earliestPoint.observedDate)} – {formatDateId(latestPoint.observedDate)}
                      </p>
                    )}
                  </div>
                  <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3.5">
                    <p className="text-xs text-[var(--foreground-muted)]">Sumber &amp; Waktu Ambil</p>
                    <p className="mt-0.5 text-xs font-medium text-[var(--foreground)]">
                      {isShowingDemoSeries
                        ? 'Simulasi Demo Sintetis'
                        : historyMeta?.source ?? 'PIHPS Bank Indonesia'}
                    </p>
                    <p className="text-[11px] text-[var(--foreground-muted)]">
                      Diambil:{' '}
                      {latestPoint ? new Date(latestPoint.fetchedAt).toLocaleString('id-ID') : '—'}
                    </p>
                  </div>
                </div>

                <Suspense fallback={<Skeleton className="h-[260px] w-full" />}>
                  <MarketHistoryChart data={chartSeries} />
                </Suspense>

                {!isShowingDemoSeries && chartSeries.length > 1 && chartSeries.length < days && (
                  <p className="text-[11px] leading-relaxed text-[var(--foreground-muted)]">
                    Menampilkan {chartSeries.length} hari rilis resmi dalam rentang {days} hari
                    kalender terakhir. Sumber PIHPS Bank Indonesia hanya menerbitkan harga pada hari
                    kerja (tidak termasuk akhir pekan dan hari libur nasional).
                  </p>
                )}

                {showTable && (
                  <div className="overflow-x-auto border-t border-[var(--border-subtle)] pt-3">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--border)] text-[var(--foreground-muted)]">
                        <tr>
                          <th className="py-2 pr-3 font-medium">Tanggal Observasi</th>
                          <th className="py-2 pr-3 font-medium">Harga</th>
                          <th className="py-2 pr-3 font-medium">Satuan</th>
                          <th className="py-2 font-medium">Status Data</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums text-[var(--foreground)]">
                        {chartSeries.map((pt) => (
                          <tr key={pt.id}>
                            <td className="py-2 pr-3">{formatDateId(pt.observedDate)}</td>
                            <td className="py-2 pr-3 font-medium">{formatRp(pt.priceRp)}</td>
                            <td className="py-2 pr-3">{pt.unit}</td>
                            <td className="py-2 text-[var(--foreground-muted)]">
                              {pt.provenance === 'demo_simulation'
                                ? 'Simulasi Demo'
                                : pt.provenance === 'live'
                                  ? 'Data Terbaru'
                                  : pt.provenance === 'cached'
                                    ? 'Data Tersimpan'
                                    : 'Data Belum Terbaru'}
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
        </div>
      )}
    </div>
  );
}
