import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Info, MapPin, RefreshCw, Store, Target, X } from 'lucide-react';
import { useApp } from '../app/AppProvider';
import { fetchMarketRegions } from '../services/apiClient';
import type { ReferenceRegion, Region } from '../domain/types';
import { Button, Card, InlineAlert, PageHeader, StatusBadge } from '../components/ui';

export function BusinessProfilePage() {
  const { activeBusiness, cloudBusinessId, cloudSyncing, updateActiveBusiness } = useApp();

  const [name, setName] = useState(activeBusiness?.name ?? '');
  const [type, setType] = useState(activeBusiness?.type ?? '');
  const [locationText, setLocationText] = useState(activeBusiness?.locationText ?? '');
  const [targetMarginStr, setTargetMarginStr] = useState(
    activeBusiness?.targetMarginPct != null ? String(activeBusiness.targetMarginPct) : ''
  );
  const [alertThresholdStr, setAlertThresholdStr] = useState(
    String(activeBusiness?.priceAlertThresholdPct ?? 5)
  );
  const [staleDaysStr, setStaleDaysStr] = useState(
    String(activeBusiness?.manualPriceStaleDays ?? 14)
  );

  const [provinces, setProvinces] = useState<Region[]>([]);
  const [cities, setCities] = useState<Region[]>([]);
  const [loadingProvinces, setLoadingProvinces] = useState(false);
  const [loadingCities, setLoadingCities] = useState(false);
  const [regionsError, setRegionsError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [openInfoKey, setOpenInfoKey] = useState<'threshold' | 'stale' | null>(null);
  const infoGroupRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openInfoKey) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (infoGroupRef.current && !infoGroupRef.current.contains(e.target as Node)) {
        setOpenInfoKey(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenInfoKey(null);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [openInfoKey]);

  const [selectedProvinceName, setSelectedProvinceName] = useState(
    activeBusiness?.referenceRegion
      ? activeBusiness.referenceRegion.level === 'province'
        ? activeBusiness.referenceRegion.name
        : (activeBusiness.referenceRegion.parentProvince ?? '')
      : ''
  );
  const [selectedRegionKey, setSelectedRegionKey] = useState(
    activeBusiness?.referenceRegion?.key ?? ''
  );

  useEffect(() => {
    if (!activeBusiness) return;
    setName(activeBusiness.name);
    setType(activeBusiness.type ?? '');
    setLocationText(activeBusiness.locationText ?? '');
    setTargetMarginStr(
      activeBusiness.targetMarginPct != null ? String(activeBusiness.targetMarginPct) : ''
    );
    setAlertThresholdStr(String(activeBusiness.priceAlertThresholdPct));
    setStaleDaysStr(String(activeBusiness.manualPriceStaleDays));
    setSelectedProvinceName(
      activeBusiness.referenceRegion
        ? activeBusiness.referenceRegion.level === 'province'
          ? activeBusiness.referenceRegion.name
          : (activeBusiness.referenceRegion.parentProvince ?? '')
        : ''
    );
    setSelectedRegionKey(activeBusiness.referenceRegion?.key ?? '');
    setFormError(null);
  }, [activeBusiness]);

  const loadProvinces = useCallback((refresh = false, signal?: AbortSignal) => {
    setLoadingProvinces(true);
    setRegionsError(null);
    fetchMarketRegions({ level: 'province', refresh, signal })
      .then((res) => {
        if (signal?.aborted) return;
        setProvinces(res.data);
        if (res.meta.status === 'unavailable' || res.data.length === 0) {
          setRegionsError(
            res.meta.reason ??
              'Daftar provinsi referensi harga pangan belum tersedia saat ini. Anda dapat memuat ulang nanti.'
          );
        } else {
          setRegionsError(null);
        }
      })
      .catch(() => {
        if (!signal?.aborted) {
          setRegionsError(
            'Daftar provinsi referensi sedang tidak dapat dimuat. Klik Muat Ulang untuk mencoba lagi.'
          );
        }
      })
      .finally(() => {
        if (!signal?.aborted) setLoadingProvinces(false);
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadProvinces(false, controller.signal);
    return () => controller.abort();
  }, [loadProvinces]);

  useEffect(() => {
    if (!selectedProvinceName) {
      setCities([]);
      setLoadingCities(false);
      return;
    }
    const controller = new AbortController();
    setLoadingCities(true);
    fetchMarketRegions({
      level: 'city',
      province: selectedProvinceName,
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        setCities(res.data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setCities([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingCities(false);
      });
    return () => controller.abort();
  }, [selectedProvinceName]);

  if (!activeBusiness) return null;

  const isCloudBusiness =
    activeBusiness.mode !== 'demo' && activeBusiness.id === cloudBusinessId;

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    if (trimmedName.length < 1 || trimmedName.length > 80) {
      setFormError('Nama usaha wajib diisi (1–80 karakter).');
      return;
    }

    const trimmedType = type.trim();
    if (trimmedType.length < 1 || trimmedType.length > 60) {
      setFormError('Jenis usaha wajib diisi (1–60 karakter).');
      return;
    }

    let targetMarginPct: number | null = null;
    if (targetMarginStr.trim()) {
      const parsed = Number(targetMarginStr);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed >= 100) {
        setFormError('Target margin kotor harus berada di antara 0% sampai 99,99%.');
        return;
      }
      targetMarginPct = parsed;
    }

    const threshold = Number(alertThresholdStr);
    if (!Number.isFinite(threshold) || threshold < 1 || threshold > 100) {
      setFormError('Ambang sinyal naik harga harus antara 1% sampai 100%.');
      return;
    }

    const staleDays = Number(staleDaysStr);
    if (!Number.isInteger(staleDays) || staleDays < 1 || staleDays > 365) {
      setFormError('Batas hari harga manual harus berupa bilangan bulat antara 1 sampai 365 hari.');
      return;
    }

    let referenceRegion: ReferenceRegion | null = activeBusiness.referenceRegion ?? null;
    if (!selectedRegionKey) {
      referenceRegion = null;
    } else if (selectedRegionKey.startsWith('province:')) {
      const provName = selectedRegionKey.slice('province:'.length);
      referenceRegion = {
        key: selectedRegionKey,
        level: 'province',
        name: provName,
        parentProvince: null,
      };
    } else if (selectedRegionKey.startsWith('city:')) {
      const matchedCity = cities.find((c) => c.key === selectedRegionKey);
      if (matchedCity) {
        referenceRegion = {
          key: matchedCity.key,
          level: 'city',
          name: matchedCity.name,
          parentProvince: matchedCity.parentProvince,
        };
      } else if (selectedProvinceName) {
        referenceRegion = {
          key: `province:${selectedProvinceName}`,
          level: 'province',
          name: selectedProvinceName,
          parentProvince: null,
        };
      }
    }

    updateActiveBusiness({
      name: trimmedName,
      type: trimmedType,
      locationText: locationText.trim() || null,
      referenceRegion,
      targetMarginPct,
      targetMarginIsExample: false,
      priceAlertThresholdPct: threshold,
      manualPriceStaleDays: staleDays,
    });
  };

  return (
    <div className="mg-page-enter space-y-5" data-testid="business-profile-page">
      <PageHeader
        title="Profil Usaha"
        subtitle="Kelola identitas usaha, jenis kuliner, lokasi, wilayah referensi harga pangan PIHPS, serta target margin dan ambang peringatan."
      />

      {/* Business Summary Card */}
      <Card className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] border border-[var(--primary-soft-border)] bg-[var(--primary-soft)] text-[var(--primary-text)]">
            <Store className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-[var(--foreground)]">
                {activeBusiness.name}
              </h2>
              <StatusBadge
                tone={
                  activeBusiness.mode === 'demo'
                    ? 'demo'
                    : isCloudBusiness
                      ? 'success'
                      : 'info'
                }
              >
                {activeBusiness.mode === 'demo'
                  ? 'Mode Demo'
                  : isCloudBusiness
                    ? 'Usaha Saya (Cloud)'
                    : 'Profil Lokal'}
              </StatusBadge>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--foreground-muted)]">
              <span>{activeBusiness.type}</span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                {activeBusiness.referenceRegion
                  ? `Acuan Pasar: ${activeBusiness.referenceRegion.name}`
                  : 'Acuan Pasar: Manual penuh'}
              </span>
              <span className="inline-flex items-center gap-1">
                <Target className="h-3.5 w-3.5" aria-hidden="true" />
                {activeBusiness.targetMarginPct != null
                  ? `Target Margin: ${activeBusiness.targetMarginPct}%`
                  : 'Target Margin: Belum diatur'}
              </span>
            </div>
          </div>
        </div>
      </Card>

      {/* Edit Business Profile Form */}
      <Card>
        <h2 className="text-base font-semibold text-[var(--foreground)]">
          Edit Informasi &amp; Target Usaha
        </h2>
        <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">
          Perubahan profil, wilayah acuan harga pangan, dan ambang peringatan berlaku khusus untuk{' '}
          <strong className="text-[var(--foreground)]">{activeBusiness.name}</strong>.
        </p>

        <form
          onSubmit={handleSaveProfile}
          className="mt-4 space-y-4"
          data-testid="business-profile-form"
          noValidate
        >
          {formError && (
            <InlineAlert tone="danger" data-testid="business-profile-error">
              {formError}
            </InlineAlert>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="set-name"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Nama Usaha (1–80 karakter) <span className="text-[var(--danger-text)]">*</span>
              </label>
              <input
                id="set-name"
                type="text"
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mg-input mt-1.5 px-3 py-2"
                required
              />
            </div>

            <div>
              <label
                htmlFor="set-type"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Jenis Usaha <span className="text-[var(--danger-text)]">*</span>
              </label>
              <input
                id="set-type"
                type="text"
                maxLength={60}
                value={type}
                onChange={(e) => setType(e.target.value)}
                placeholder="Contoh: Warung Ayam Geprek, Kedai Kopi, Katering"
                className="mg-input mt-1.5 px-3 py-2"
                required
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="set-loc"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Lokasi Usaha
              </label>
              <input
                id="set-loc"
                type="text"
                maxLength={120}
                value={locationText}
                onChange={(e) => setLocationText(e.target.value)}
                placeholder="Contoh: Ciputat, Tangerang Selatan"
                className="mg-input mt-1.5 px-3 py-2"
              />
            </div>

            <div>
              <label
                htmlFor="set-target"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Target Margin Kotor (%)
              </label>
              <input
                id="set-target"
                type="number"
                min="0"
                max="99.99"
                step="0.5"
                value={targetMarginStr}
                onChange={(e) => setTargetMarginStr(e.target.value)}
                placeholder="Kosong = belum diatur"
                className="mg-input mt-1.5 px-3 py-2"
              />
            </div>
          </div>

          {/* Reference Region (PIHPS) */}
          <div className="space-y-3 rounded-[16px] border border-[var(--border)] bg-[var(--surface-muted)] p-4">
            <div>
              <p className="text-xs font-semibold text-[var(--foreground)]">
                Wilayah Referensi Harga Pangan (PIHPS)
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--foreground-muted)]">
                Daftar provinsi dan kabupaten/kota mengikuti wilayah yang tersedia pada API harga
                pangan PIHPS.
              </p>
            </div>

            {regionsError && (
              <InlineAlert
                tone="warning"
                action={
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => loadProvinces(true)}
                    data-testid="btn-profile-retry-provinces"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Muat Ulang Provinsi
                  </Button>
                }
              >
                {regionsError}
              </InlineAlert>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="set-region"
                  className="block text-xs font-semibold text-[var(--foreground-secondary)]"
                >
                  Provinsi Referensi Harga Pangan
                </label>
                <select
                  id="set-region"
                  value={selectedProvinceName}
                  disabled={loadingProvinces && provinces.length === 0}
                  onChange={(e) => {
                    const prov = e.target.value;
                    setSelectedProvinceName(prov);
                    setSelectedRegionKey(prov ? `province:${prov}` : '');
                  }}
                  className="mg-select mt-1.5 px-3 py-2"
                >
                  <option value="">
                    {loadingProvinces
                      ? 'Memuat daftar provinsi...'
                      : 'Tanpa referensi (Manual penuh)'}
                  </option>
                  {selectedProvinceName &&
                    !provinces.some((p) => p.name === selectedProvinceName) && (
                      <option value={selectedProvinceName}>
                        Provinsi {selectedProvinceName}
                      </option>
                    )}
                  {provinces.map((p) => (
                    <option key={p.key} value={p.name}>
                      Provinsi {p.name}
                    </option>
                  ))}
                </select>
              </div>

              {selectedProvinceName && (
                <div>
                  <label
                    htmlFor="set-region-city"
                    className="block text-xs font-semibold text-[var(--foreground-secondary)]"
                  >
                    Kota/Kabupaten (opsional — jika tersedia di PIHPS)
                  </label>
                  <select
                    id="set-region-city"
                    value={selectedRegionKey}
                    disabled={loadingCities}
                    onChange={(e) => setSelectedRegionKey(e.target.value)}
                    className="mg-select mt-1.5 px-3 py-2"
                  >
                    <option value={`province:${selectedProvinceName}`}>
                      {loadingCities
                        ? 'Memuat kabupaten/kota...'
                        : `Gunakan Tingkat Provinsi (${selectedProvinceName})`}
                    </option>
                    {cities.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>

          <div ref={infoGroupRef} className="grid gap-4 sm:grid-cols-2">
            <div className="relative">
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="set-thresh"
                  className="text-xs font-semibold text-[var(--foreground-secondary)]"
                >
                  Ambang Sinyal Naik Harga (%)
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setOpenInfoKey((prev) => (prev === 'threshold' ? null : 'threshold'))
                  }
                  aria-label="Penjelasan Ambang Sinyal Naik Harga"
                  aria-expanded={openInfoKey === 'threshold'}
                  aria-controls="info-popover-threshold"
                  data-testid="info-btn-threshold"
                  className={`inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] ${
                    openInfoKey === 'threshold'
                      ? 'bg-[var(--primary-soft)] text-[var(--primary-text)]'
                      : 'text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]'
                  }`}
                >
                  <Info className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              {openInfoKey === 'threshold' && (
                <div
                  id="info-popover-threshold"
                  role="region"
                  aria-label="Penjelasan Ambang Sinyal Naik Harga"
                  data-testid="info-popover-threshold"
                  className="absolute left-0 top-7 z-30 w-full max-w-sm rounded-[14px] border border-[var(--border-strong)] bg-[var(--surface-elevated)] p-3.5 text-xs leading-relaxed text-[var(--foreground-secondary)] shadow-[var(--shadow-md)]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-[var(--foreground)]">
                      Ambang Sinyal Naik Harga (%)
                    </p>
                    <button
                      type="button"
                      onClick={() => setOpenInfoKey(null)}
                      aria-label="Tutup penjelasan"
                      className="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--foreground-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)]"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <p className="mt-1.5">
                    Batas minimal kenaikan harga bahan (dari acuan pasar PIHPS maupun pembelian
                    terbaru) agar <strong>Radar Risiko</strong> otomatis memberi peringatan dampak
                    ke HPP dan laba produk Anda.
                  </p>
                  <p className="mt-1.5 text-[11px] text-[var(--foreground-muted)]">
                    Contoh: Jika diisi <strong>5%</strong>, kenaikan di bawah 5% dianggap fluktuasi
                    normal, sedangkan kenaikan <strong>≥ 5%</strong> akan memunculkan peringatan
                    risiko.
                  </p>
                </div>
              )}
              <input
                id="set-thresh"
                type="number"
                min="1"
                max="100"
                step="1"
                value={alertThresholdStr}
                onChange={(e) => setAlertThresholdStr(e.target.value)}
                className="mg-input mt-1.5 px-3 py-2"
              />
            </div>

            <div className="relative">
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="set-stale"
                  className="text-xs font-semibold text-[var(--foreground-secondary)]"
                >
                  Batas Hari Harga Manual &ldquo;Perlu Diperbarui&rdquo;
                </label>
                <button
                  type="button"
                  onClick={() => setOpenInfoKey((prev) => (prev === 'stale' ? null : 'stale'))}
                  aria-label="Penjelasan Batas Hari Harga Manual"
                  aria-expanded={openInfoKey === 'stale'}
                  aria-controls="info-popover-stale"
                  data-testid="info-btn-stale"
                  className={`inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] ${
                    openInfoKey === 'stale'
                      ? 'bg-[var(--primary-soft)] text-[var(--primary-text)]'
                      : 'text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]'
                  }`}
                >
                  <Info className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              {openInfoKey === 'stale' && (
                <div
                  id="info-popover-stale"
                  role="region"
                  aria-label="Penjelasan Batas Hari Harga Manual"
                  data-testid="info-popover-stale"
                  className="absolute left-0 top-7 z-30 w-full max-w-sm rounded-[14px] border border-[var(--border-strong)] bg-[var(--surface-elevated)] p-3.5 text-xs leading-relaxed text-[var(--foreground-secondary)] shadow-[var(--shadow-md)]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-[var(--foreground)]">
                      Batas Hari Harga Manual
                    </p>
                    <button
                      type="button"
                      onClick={() => setOpenInfoKey(null)}
                      aria-label="Tutup penjelasan"
                      className="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--foreground-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)]"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <p className="mt-1.5">
                    Batas umur catatan harga untuk bahan baku manual (yang tidak terhubung ke acuan
                    pasar PIHPS).
                  </p>
                  <p className="mt-1.5 text-[11px] text-[var(--foreground-muted)]">
                    Contoh: Jika diisi <strong>14 hari</strong>, bahan manual yang harganya belum
                    diperbarui lewat 14 hari akan ditandai <strong>&ldquo;Perlu Diperbarui&rdquo;</strong>{' '}
                    di Bahan, Produk, Dashboard, dan Radar Risiko agar HPP tetap akurat.
                  </p>
                </div>
              )}
              <input
                id="set-stale"
                type="number"
                min="1"
                max="365"
                value={staleDaysStr}
                onChange={(e) => setStaleDaysStr(e.target.value)}
                className="mg-input mt-1.5 px-3 py-2"
              />
            </div>
          </div>

          <div className="pt-1">
            <Button
              type="submit"
              disabled={cloudSyncing}
              data-testid="btn-save-business-profile"
            >
              {cloudSyncing ? 'Menyimpan...' : 'Simpan Pengaturan Profil'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
