import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../app/AppProvider';
import { fetchMarketRegions } from '../services/apiClient';
import type { ReferenceRegion, Region } from '../domain/types';
import { Button, Card, InlineAlert, PageHeader } from '../components/ui';

const BUSINESS_TYPES = [
  'Mi Ayam / Bakso',
  'Ayam Geprek / Pecel Lele',
  'Warung Nasi / Warteg',
  'Kedai Minuman / Es Teh',
  'Masakan Rumahan / Katering',
  'Kuliner Lainnya',
];

export function OnboardingPage() {
  const { createLocalBusiness, selectDemoProfile } = useApp();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [type, setType] = useState(BUSINESS_TYPES[0]!);
  const [locationText, setLocationText] = useState('');
  const [regionMode, setRegionMode] = useState<'none' | 'province' | 'city'>('province');
  const [provinces, setProvinces] = useState<Region[]>([]);
  const [cities, setCities] = useState<Region[]>([]);
  const [selectedProvince, setSelectedProvince] = useState('');
  const [selectedCityKey, setSelectedCityKey] = useState('');
  const [regionsError, setRegionsError] = useState<string | null>(null);
  const [loadingRegions, setLoadingRegions] = useState(false);

  const [useTargetMargin, setUseTargetMargin] = useState(false);
  const [targetMarginInput, setTargetMarginInput] = useState('40');
  const [targetIsExample, setTargetIsExample] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoadingRegions(true);
    fetchMarketRegions({ level: 'province', signal: controller.signal })
      .then((res) => {
        setProvinces(res.data);
        setRegionsError(res.meta.status === 'unavailable' ? res.meta.reason ?? null : null);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setRegionsError(
            'Daftar wilayah referensi sedang tidak dapat dimuat. Anda tetap dapat membuat usaha tanpa wilayah referensi.'
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingRegions(false);
      });

    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!selectedProvince || regionMode !== 'city') {
      setCities([]);
      setSelectedCityKey('');
      return;
    }
    const controller = new AbortController();
    fetchMarketRegions({ level: 'city', province: selectedProvince, signal: controller.signal })
      .then((res) => {
        setCities(res.data);
        setSelectedCityKey('');
      })
      .catch(() => {
        if (!controller.signal.aborted) setCities([]);
      });
    return () => controller.abort();
  }, [selectedProvince, regionMode]);

  const handleSubmit = (e: React.FormEvent) => {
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
      // Explicit province fallback if user did not find their city
      referenceRegion = {
        key: `province:${selectedProvince}`,
        level: 'province',
        name: selectedProvince,
        parentProvince: null,
      };
    }

    const created = createLocalBusiness({
      name: trimmed,
      type,
      locationText: locationText.trim() || null,
      referenceRegion,
      targetMarginPct,
      targetMarginIsExample: useTargetMargin ? targetIsExample : false,
    });

    if (created) {
      navigate('/app');
    }
  };

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="mx-auto max-w-2xl space-y-5">
        <PageHeader
          title="Setup Profil Usaha Baru"
          subtitle="Profil lokal dimulai kosong tanpa data simulasi. Seluruh data tersimpan di browser perangkat ini."
          actions={
            <Button variant="secondary" size="sm" onClick={() => navigate('/')}>
              Kembali
            </Button>
          }
        />

        <Card>
          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            {formError && <InlineAlert tone="danger">{formError}</InlineAlert>}

            <div>
              <label htmlFor="biz-name" className="block text-sm font-medium text-slate-800">
                Nama Usaha <span className="text-red-600">*</span>
              </label>
              <input
                id="biz-name"
                type="text"
                maxLength={80}
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Warung Ayam Geprek Barokah"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="biz-type" className="block text-sm font-medium text-slate-800">
                  Jenis Usaha
                </label>
                <select
                  id="biz-type"
                  value={type}
                  onChange={(e) => setType(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm"
                >
                  {BUSINESS_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="biz-location" className="block text-sm font-medium text-slate-800">
                  Lokasi Usaha (opsional)
                </label>
                <input
                  id="biz-location"
                  type="text"
                  maxLength={120}
                  value={locationText}
                  onChange={(e) => setLocationText(e.target.value)}
                  placeholder="Contoh: Ciputat, Tangerang Selatan"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
                />
                <p className="mt-1 text-xs text-slate-500">
                  Lokasi usaha dapat berbeda dari wilayah referensi harga belanja.
                </p>
              </div>
            </div>

            {/* Reference Region (F01.3) */}
            <fieldset className="space-y-3 rounded-lg border border-slate-200 p-4">
              <legend className="px-1 text-sm font-semibold text-slate-900">
                Wilayah Referensi Harga Pasar (PIHPS)
              </legend>
              <div className="flex flex-wrap gap-3 text-sm">
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="regionMode"
                    checked={regionMode === 'province'}
                    onChange={() => setRegionMode('province')}
                  />
                  Referensi Provinsi
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="regionMode"
                    checked={regionMode === 'city'}
                    onChange={() => setRegionMode('city')}
                  />
                  Kabupaten / Kota
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="regionMode"
                    checked={regionMode === 'none'}
                    onChange={() => setRegionMode('none')}
                  />
                  Tanpa Referensi Pasar (Manual penuh)
                </label>
              </div>

              {regionsError && <InlineAlert tone="warning">{regionsError}</InlineAlert>}

              {regionMode !== 'none' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="ref-province" className="block text-xs font-medium text-slate-700">
                      Provinsi
                    </label>
                    <select
                      id="ref-province"
                      value={selectedProvince}
                      disabled={loadingRegions}
                      onChange={(e) => setSelectedProvince(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="">
                        {loadingRegions ? 'Memuat provinsi...' : '-- Pilih Provinsi --'}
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
                      <label htmlFor="ref-city" className="block text-xs font-medium text-slate-700">
                        Kabupaten / Kota (yang tersedia di PIHPS)
                      </label>
                      <select
                        id="ref-city"
                        value={selectedCityKey}
                        disabled={!selectedProvince}
                        onChange={(e) => setSelectedCityKey(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        <option value="">
                          {selectedProvince
                            ? '-- Kota tidak ada? Gunakan Provinsi --'
                            : '-- Pilih provinsi dahulu --'}
                        </option>
                        {cities.map((c) => (
                          <option key={c.key} value={c.key}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                      {selectedProvince && !selectedCityKey && (
                        <p className="mt-1 text-xs text-amber-700">
                          Jika kota Anda tidak ada di daftar (mis. Tangerang Selatan), profil akan menggunakan referensi tingkat provinsi ({selectedProvince}) secara eksplisit.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </fieldset>

            {/* Optional Target Margin (F01.2) */}
            <fieldset className="space-y-3 rounded-lg border border-slate-200 p-4">
              <legend className="px-1 text-sm font-semibold text-slate-900">
                Target Margin Kotor (opsional)
              </legend>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={useTargetMargin}
                  onChange={(e) => setUseTargetMargin(e.target.checked)}
                />
                Tetapkan target margin kotor profil
              </label>

              {useTargetMargin && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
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
                      className="w-32 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    <span className="text-sm font-medium text-slate-700">%</span>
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
                  <p className="text-xs text-slate-500">
                    {targetIsExample
                      ? 'Status: Angka contoh 40% (bukan standar industri — sesuaikan dengan usaha Anda).'
                      : 'Status: Ditetapkan oleh pengguna.'}
                  </p>
                </div>
              )}
            </fieldset>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <Button type="submit" data-testid="submit-onboarding">
                Buat Profil Usaha
              </Button>
              <div className="flex flex-wrap gap-2">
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
              </div>
            </div>
          </form>
        </Card>
      </div>
    </main>
  );
}
