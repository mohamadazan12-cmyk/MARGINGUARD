import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Loader2, RefreshCw, Upload } from 'lucide-react';
import { useOptionalAuth } from '../auth/AuthProvider';
import { useApp } from '../app/AppProvider';
import { fetchMarketRegions } from '../services/apiClient';
import {
  detectLegacyLocalBusinesses,
  type LegacyLocalBusinessCandidate,
} from '../repositories/legacyMigration';
import type { ReferenceRegion, Region } from '../domain/types';
import { BrandMark, Button, Card, InlineAlert, PageHeader } from '../components/ui';

export function OnboardingPage() {
  const {
    createLocalBusiness,
    createCloudBusiness,
    importLegacyLocalToCloud,
    selectDemoProfile,
    cloudBusinessId,
    cloudLoading,
    cloudError,
    cloudResolvedForUserId,
    cloudSyncing,
    refreshCloudData,
  } = useApp();
  const auth = useOptionalAuth();
  const navigate = useNavigate();

  const isCloudUser = Boolean(auth?.isAuthenticated && auth.isSupabaseConfigured);
  const isCloudCheckPending = Boolean(
    auth?.isSupabaseConfigured &&
      (auth.loading ||
        (auth.isAuthenticated &&
          auth.user &&
          (cloudLoading || cloudResolvedForUserId !== auth.user.id)))
  );
  const [legacyCandidates, setLegacyCandidates] = useState<LegacyLocalBusinessCandidate[]>(() =>
    detectLegacyLocalBusinesses()
  );
  const [selectedLegacyId, setSelectedLegacyId] = useState<string>(
    () => legacyCandidates[0]?.business.id ?? ''
  );
  const [confirmLegacyOwnership, setConfirmLegacyOwnership] = useState(false);
  const [removeLocalAfterImport, setRemoveLocalAfterImport] = useState(true);
  const [importingLegacy, setImportingLegacy] = useState(false);
  const [legacyNotice, setLegacyNotice] = useState<string | null>(null);

  // Returning authenticated users with an existing cloud business skip onboarding (no duplicate businesses!)
  useEffect(() => {
    if (!isCloudCheckPending && isCloudUser && cloudBusinessId) {
      navigate('/app', { replace: true });
    }
  }, [isCloudCheckPending, isCloudUser, cloudBusinessId, navigate]);

  const selectedLegacy = useMemo(
    () => legacyCandidates.find((c) => c.business.id === selectedLegacyId) ?? null,
    [legacyCandidates, selectedLegacyId]
  );

  const [name, setName] = useState('');
  const [type, setType] = useState('');
  const [locationText, setLocationText] = useState('');
  const [regionMode, setRegionMode] = useState<'none' | 'province' | 'city'>('province');
  const [provinces, setProvinces] = useState<Region[]>([]);
  const [cities, setCities] = useState<Region[]>([]);
  const [selectedProvince, setSelectedProvince] = useState('');
  const [selectedCityKey, setSelectedCityKey] = useState('');
  const [regionsError, setRegionsError] = useState<string | null>(null);
  const [loadingRegions, setLoadingRegions] = useState(false);
  const [loadingCities, setLoadingCities] = useState(false);

  const [useTargetMargin, setUseTargetMargin] = useState(false);
  const [targetMarginInput, setTargetMarginInput] = useState('40');
  const [targetIsExample, setTargetIsExample] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  const loadProvinces = useCallback((refresh = false, signal?: AbortSignal) => {
    setLoadingRegions(true);
    setRegionsError(null);
    fetchMarketRegions({ level: 'province', refresh, signal })
      .then((res) => {
        if (signal?.aborted) return;
        setProvinces(res.data);
        if (res.meta.status === 'unavailable' || res.data.length === 0) {
          setRegionsError(
            res.meta.reason ??
              'Daftar provinsi referensi belum tersedia saat ini. Anda dapat memuat ulang atau lanjut tanpa wilayah referensi.'
          );
        } else {
          setRegionsError(null);
        }
      })
      .catch(() => {
        if (!signal?.aborted) {
          setRegionsError(
            'Daftar wilayah referensi sedang tidak dapat dimuat. Klik Muat Ulang atau lanjutkan tanpa wilayah referensi.'
          );
        }
      })
      .finally(() => {
        if (!signal?.aborted) setLoadingRegions(false);
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadProvinces(false, controller.signal);
    return () => controller.abort();
  }, [loadProvinces]);

  useEffect(() => {
    if (!selectedProvince || regionMode !== 'city') {
      setCities([]);
      setSelectedCityKey('');
      setLoadingCities(false);
      return;
    }
    const controller = new AbortController();
    setLoadingCities(true);
    fetchMarketRegions({ level: 'city', province: selectedProvince, signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return;
        setCities(res.data);
        setSelectedCityKey('');
      })
      .catch(() => {
        if (!controller.signal.aborted) setCities([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingCities(false);
      });
    return () => controller.abort();
  }, [selectedProvince, regionMode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 80) {
      setFormError('Nama usaha wajib diisi (1–80 karakter).');
      return;
    }

    let targetMarginPct: number | null = null;
    if (useTargetMargin) {
      const parsed = Number(targetMarginInput);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed >= 100) {
        setFormError('Target margin harus di antara 0% sampai 99,99%.');
        return;
      }
      targetMarginPct = parsed;
    }

    let referenceRegion: ReferenceRegion | null = null;
    if (regionMode === 'province' && selectedProvince) {
      referenceRegion = {
        key: `province:${selectedProvince}`,
        level: 'province',
        name: selectedProvince,
        parentProvince: null,
      };
    } else if (regionMode === 'city' && selectedCityKey) {
      const city = cities.find((c) => c.key === selectedCityKey);
      if (city) {
        referenceRegion = {
          key: city.key,
          level: 'city',
          name: city.name,
          parentProvince: city.parentProvince,
        };
      }
    } else if (regionMode === 'city' && selectedProvince && !selectedCityKey) {
      referenceRegion = {
        key: `province:${selectedProvince}`,
        level: 'province',
        name: selectedProvince,
        parentProvince: null,
      };
    }

    const trimmedType = type.trim();
    if (trimmedType.length > 60) {
      setFormError('Jenis usaha maksimal 60 karakter.');
      return;
    }

    const inputPayload = {
      name: trimmed,
      type: trimmedType || 'Kuliner Lainnya',
      locationText: locationText.trim() || null,
      referenceRegion,
      targetMarginPct,
      targetMarginIsExample: useTargetMargin ? targetIsExample : false,
    };

    if (isCloudUser) {
      let saveErr: string | null = null;
      const created = await createCloudBusiness({
        ...inputPayload,
        onError: (msg) => {
          saveErr = msg;
        },
      });
      if (created) {
        navigate('/app', { replace: true });
      } else {
        setFormError(
          saveErr ??
            'Gagal menyimpan profil usaha ke database cloud. Periksa koneksi internet Anda lalu coba lagi.'
        );
      }
      return;
    }

    const created = createLocalBusiness(inputPayload);
    if (created) {
      navigate('/app');
    } else {
      setFormError('Gagal membuat profil usaha lokal. Periksa kembali data yang dimasukkan.');
    }
  };

  if (isCloudCheckPending) {
    return (
      <div
        className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-sm text-[var(--foreground-muted)]"
        role="status"
        aria-live="polite"
      >
        <Loader2 className="h-5 w-5 animate-spin text-[var(--primary-text)]" aria-hidden="true" />
        <span>Memeriksa status profil usaha Anda...</span>
      </div>
    );
  }

  if (auth?.isSupabaseConfigured && !auth.isAuthenticated) {
    return <Navigate to="/masuk?next=%2Fonboarding" replace />;
  }

  if (isCloudUser && cloudBusinessId) {
    return <Navigate to="/app" replace />;
  }

  if (isCloudUser && cloudError && !cloudBusinessId) {
    return (
      <div className="flex min-h-dvh items-center justify-center px-4 py-10">
        <Card className="w-full max-w-md space-y-4">
          <h1 className="text-base font-semibold text-[var(--foreground)]">
            Gagal Memeriksa Data Usaha Anda
          </h1>
          <InlineAlert tone="danger">{cloudError}</InlineAlert>
          <p className="text-xs text-[var(--foreground-muted)]">
            Untuk mencegah duplikasi profil usaha, muat ulang koneksi database terlebih dahulu
            sebelum melanjutkan onboarding.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void refreshCloudData({ preferActivate: true })}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Coba Muat Ulang
            </Button>
            <Button variant="secondary" onClick={() => navigate('/')}>
              Kembali ke Beranda
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  const handleImportLegacy = async () => {
    if (!selectedLegacy || !confirmLegacyOwnership) return;
    setImportingLegacy(true);
    setLegacyNotice(null);
    const res = await importLegacyLocalToCloud(selectedLegacy, removeLocalAfterImport);
    setImportingLegacy(false);
    if (res.ok) {
      setLegacyCandidates(detectLegacyLocalBusinesses());
      navigate('/app', { replace: true });
    } else {
      setLegacyNotice(res.message);
    }
  };

  return (
    <div className="min-h-dvh bg-transparent text-[var(--foreground)]">
      <header className="border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-md">
        <div className="mx-auto flex h-15 max-w-2xl items-center justify-between gap-3 px-4">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex cursor-pointer items-center gap-2.5 text-left"
          >
            <BrandMark size="sm" />
            <div>
              <p className="text-sm font-semibold tracking-tight text-[var(--foreground)]">
                MarginGuard
              </p>
              <p className="text-[11px] text-[var(--foreground-muted)]">Jaga Untung Usaha</p>
            </div>
          </button>
          <Button variant="secondary" size="sm" onClick={() => navigate('/')}>
            Kembali
          </Button>
        </div>
      </header>

      <main className="mg-page-enter px-4 py-8">
        <div className="mx-auto max-w-2xl space-y-5">
          <PageHeader
            title={isCloudUser ? 'Siapkan Profil Usaha Anda' : 'Setup Profil Usaha Baru'}
            subtitle={
              isCloudUser
                ? 'Usaha baru dimulai dalam keadaan kosong tanpa data demo dan tersimpan aman pada akun cloud Anda.'
                : 'Profil lokal dimulai kosong tanpa data simulasi. Seluruh data tersimpan lokal di browser perangkat ini.'
            }
          />

          {/* Optional Idempotent Legacy LocalStorage Migration Card (Phase 3.6) */}
          {isCloudUser && legacyCandidates.length > 0 && selectedLegacy && (
            <Card className="space-y-3 border-[var(--primary-soft-border)] bg-[var(--primary-soft)]/30" data-testid="legacy-migration-card">
              <div className="flex items-start gap-2.5">
                <Upload className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary-text)]" aria-hidden="true" />
                <div className="space-y-1 text-xs">
                  <p className="font-semibold text-[var(--foreground)]">
                    Ditemukan Data Usaha Lama di Perangkat Ini (Opsional)
                  </p>
                  <p className="text-[var(--foreground-secondary)]">
                    Anda dapat mengimpor data usaha lokal berikut ke akun cloud Anda (data demo
                    tidak pernah diimpor otomatis). Jika ingin mulai dari awal, cukup isi formulir di
                    bawah.
                  </p>
                </div>
              </div>

              {legacyCandidates.length > 1 && (
                <select
                  aria-label="Pilih data usaha lokal untuk diimpor"
                  value={selectedLegacyId}
                  onChange={(e) => setSelectedLegacyId(e.target.value)}
                  className="mg-select px-3 py-2 text-xs"
                >
                  {legacyCandidates.map((c) => (
                    <option key={c.business.id} value={c.business.id}>
                      {c.business.name} ({c.counts.products} produk, {c.counts.sales} penjualan)
                    </option>
                  ))}
                </select>
              )}

              <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-3 text-xs text-[var(--foreground-secondary)]">
                <p className="font-semibold text-[var(--foreground)]">
                  Ringkasan data &ldquo;{selectedLegacy.business.name}&rdquo;:
                </p>
                <p className="mt-1 tabular-nums">
                  {selectedLegacy.counts.ingredients} bahan • {selectedLegacy.counts.purchases}{' '}
                  pembelian • {selectedLegacy.counts.products} produk •{' '}
                  {selectedLegacy.counts.sales} penjualan • {selectedLegacy.counts.expenses}{' '}
                  pengeluaran • {selectedLegacy.counts.cashAdjustments} modal/pribadi •{' '}
                  {selectedLegacy.counts.scenarios} simulasi
                </p>
              </div>

              {legacyNotice && <InlineAlert tone="danger">{legacyNotice}</InlineAlert>}

              <div className="space-y-2 text-xs text-[var(--foreground-secondary)]">
                <label className="flex cursor-pointer items-start gap-2">
                  <input
                    type="checkbox"
                    checked={confirmLegacyOwnership}
                    onChange={(e) => setConfirmLegacyOwnership(e.target.checked)}
                    data-testid="legacy-ownership-checkbox"
                  />
                  <span>
                    Saya mengonfirmasi bahwa data lokal di perangkat ini adalah milik saya sendiri
                    dan setuju mengimpornya ke akun cloud saya.
                  </span>
                </label>
                <label className="flex cursor-pointer items-start gap-2">
                  <input
                    type="checkbox"
                    checked={removeLocalAfterImport}
                    onChange={(e) => setRemoveLocalAfterImport(e.target.checked)}
                  />
                  <span>
                    Hapus salinan lokal usaha ini dari browser setelah impor ke cloud terverifikasi
                    berhasil.
                  </span>
                </label>
              </div>

              <Button
                size="sm"
                disabled={!confirmLegacyOwnership || importingLegacy || cloudSyncing}
                onClick={() => void handleImportLegacy()}
                data-testid="btn-import-legacy-business"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                {importingLegacy ? 'Mengimpor ke Cloud...' : 'Impor Data Lokal ke Akun Saya'}
              </Button>
            </Card>
          )}

        <Card>
          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            {formError && (
              <InlineAlert tone="danger" data-testid="onboarding-error">
                {formError}
              </InlineAlert>
            )}

            <div>
              <label
                htmlFor="biz-name"
                className="block text-sm font-medium text-[var(--foreground)]"
              >
                Nama Usaha <span className="text-[var(--danger-text)]">*</span>
              </label>
              <input
                id="biz-name"
                type="text"
                maxLength={80}
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Warung Ayam Geprek Barokah"
                className="mg-input mt-1.5 px-3 py-2.5"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="biz-type"
                  className="block text-sm font-medium text-[var(--foreground)]"
                >
                  Jenis Usaha
                </label>
                <input
                  id="biz-type"
                  type="text"
                  maxLength={60}
                  value={type}
                  onChange={(e) => setType(e.target.value)}
                  placeholder="Contoh: Warung Ayam Geprek, Kedai Kopi, Katering"
                  className="mg-input mt-1.5 px-3 py-2.5"
                />
              </div>
              <div>
                <label
                  htmlFor="biz-location"
                  className="block text-sm font-medium text-[var(--foreground)]"
                >
                  Lokasi Usaha (opsional)
                </label>
                <input
                  id="biz-location"
                  type="text"
                  maxLength={120}
                  value={locationText}
                  onChange={(e) => setLocationText(e.target.value)}
                  placeholder="Contoh: Ciputat, Tangerang Selatan"
                  className="mg-input mt-1.5 px-3 py-2.5"
                />
                <p className="mt-1 text-xs text-[var(--foreground-muted)]">
                  Lokasi usaha dapat berbeda dari wilayah referensi harga belanja.
                </p>
              </div>
            </div>

            {/* Reference Region */}
            <fieldset className="space-y-3 rounded-[16px] border border-[var(--border)] bg-[var(--surface-muted)] p-4">
              <legend className="px-1 text-sm font-semibold text-[var(--foreground)]">
                Wilayah Referensi Harga Pasar (PIHPS)
              </legend>
              <div className="flex flex-wrap gap-3.5 text-sm text-[var(--foreground-secondary)]">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="radio"
                    name="regionMode"
                    checked={regionMode === 'province'}
                    onChange={() => setRegionMode('province')}
                  />
                  Referensi Provinsi
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="radio"
                    name="regionMode"
                    checked={regionMode === 'city'}
                    onChange={() => setRegionMode('city')}
                  />
                  Kabupaten / Kota
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="radio"
                    name="regionMode"
                    checked={regionMode === 'none'}
                    onChange={() => setRegionMode('none')}
                  />
                  Tanpa Referensi Pasar (Manual penuh)
                </label>
              </div>

              {regionsError && (
                <InlineAlert
                  tone="warning"
                  action={
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => loadProvinces(true)}
                      data-testid="btn-retry-provinces"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Muat Ulang Provinsi
                    </Button>
                  }
                >
                  {regionsError}
                </InlineAlert>
              )}

              {regionMode !== 'none' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="ref-province"
                      className="block text-xs font-medium text-[var(--foreground-secondary)]"
                    >
                      Provinsi
                    </label>
                    <select
                      id="ref-province"
                      value={selectedProvince}
                      disabled={loadingRegions && provinces.length === 0}
                      onChange={(e) => setSelectedProvince(e.target.value)}
                      className="mg-select mt-1 px-3 py-2"
                    >
                      <option value="">
                        {loadingRegions
                          ? 'Memuat daftar provinsi...'
                          : provinces.length > 0
                            ? '-- Pilih Provinsi --'
                            : '-- Daftar provinsi belum termuat --'}
                      </option>
                      {provinces.map((p) => (
                        <option key={p.key} value={p.name}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {regionMode === 'city' && (
                    <div>
                      <label
                        htmlFor="ref-city"
                        className="block text-xs font-medium text-[var(--foreground-secondary)]"
                      >
                        Kabupaten / Kota (yang tersedia di PIHPS)
                      </label>
                      <select
                        id="ref-city"
                        value={selectedCityKey}
                        disabled={!selectedProvince || loadingCities}
                        onChange={(e) => setSelectedCityKey(e.target.value)}
                        className="mg-select mt-1 px-3 py-2"
                      >
                        <option value="">
                          {!selectedProvince
                            ? '-- Pilih provinsi dahulu --'
                            : loadingCities
                              ? 'Memuat kabupaten/kota...'
                              : '-- Kota tidak ada? Gunakan Provinsi --'}
                        </option>
                        {cities.map((c) => (
                          <option key={c.key} value={c.key}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                      {selectedProvince && !selectedCityKey && (
                        <p className="mt-1 text-xs text-[var(--warning-text)]">
                          Jika kota Anda tidak ada di daftar (mis. Tangerang Selatan), profil akan
                          menggunakan referensi tingkat provinsi ({selectedProvince}) secara
                          eksplisit.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </fieldset>

            {/* Optional Target Margin */}
            <fieldset className="space-y-3 rounded-[16px] border border-[var(--border)] bg-[var(--surface-muted)] p-4">
              <legend className="px-1 text-sm font-semibold text-[var(--foreground)]">
                Target Margin Kotor (opsional)
              </legend>
              <label className="flex cursor-pointer items-center gap-2 text-sm text-[var(--foreground-secondary)]">
                <input
                  type="checkbox"
                  checked={useTargetMargin}
                  onChange={(e) => setUseTargetMargin(e.target.checked)}
                />
                Tetapkan target margin kotor profil
              </label>

              {useTargetMargin && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      aria-label="Target margin persen"
                      type="number"
                      min={0}
                      max={99.99}
                      step={0.5}
                      value={targetMarginInput}
                      onChange={(e) => {
                        setTargetMarginInput(e.target.value);
                        setTargetIsExample(false);
                      }}
                      className="mg-input w-28 px-3 py-2"
                    />
                    <span className="text-sm font-medium text-[var(--foreground-secondary)]">%</span>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setTargetMarginInput('40');
                        setTargetIsExample(true);
                      }}
                    >
                      Pakai Angka Contoh (40%)
                    </Button>
                  </div>
                  <p className="text-xs text-[var(--foreground-muted)]">
                    {targetIsExample
                      ? 'Status: Angka contoh 40% (bukan standar industri — sesuaikan dengan usaha Anda).'
                      : 'Status: Ditetapkan oleh pengguna.'}
                  </p>
                </div>
              )}
            </fieldset>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <Button type="submit" disabled={cloudSyncing} data-testid="submit-onboarding">
                {cloudSyncing ? 'Menyimpan...' : 'Buat Profil Usaha'}
              </Button>
              {!isCloudUser && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    selectDemoProfile('putra');
                    navigate('/app');
                  }}
                >
                  Atau Coba Demo Putra
                </Button>
              )}
            </div>
          </form>
        </Card>
        </div>
      </main>
    </div>
  );
}
