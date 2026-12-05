import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RefreshCw, RotateCcw, Shield } from 'lucide-react';
import { useApp } from '../app/AppProvider';
import {
  fetchAiHealth,
  fetchBackendHealth,
  fetchMarketRegions,
  type AiHealthStatus,
  type BackendHealthStatus,
} from '../services/apiClient';
import type { DemoKey, ReferenceRegion, Region } from '../domain/types';
import {
  Button,
  Card,
  InlineAlert,
  Modal,
  PageHeader,
  StatusBadge,
} from '../components/ui';

export function SettingsPage() {
  const {
    state,
    activeBusiness,
    selectBusiness,
    updateActiveBusiness,
    resetDemoProfile,
    aiExternalConsent,
    setAiExternalConsent,
  } = useApp();
  const navigate = useNavigate();

  const [name, setName] = useState(activeBusiness?.name ?? '');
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

  const [health, setHealth] = useState<BackendHealthStatus | null>(null);
  const [aiHealth, setAiHealth] = useState<AiHealthStatus | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [resetModalKey, setResetModalKey] = useState<DemoKey | null>(null);

  useEffect(() => {
    if (!activeBusiness) return;
    setName(activeBusiness.name);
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
  }, [activeBusiness]);

  useEffect(() => {
    if (!selectedProvinceName) {
      setCities([]);
      return;
    }
    const controller = new AbortController();
    fetchMarketRegions({
      level: 'city',
      province: selectedProvinceName,
      signal: controller.signal,
    })
      .then((res) => setCities(res.data))
      .catch(() => {
        if (!controller.signal.aborted) setCities([]);
      });
    return () => controller.abort();
  }, [selectedProvinceName]);

  const loadDiagnostics = (bypassCache = false) => {
    setHealthError(null);
    Promise.all([fetchBackendHealth(), fetchAiHealth(undefined, { bypassCache })])
      .then(([h, a]) => {
        setHealth(h);
        setAiHealth(a);
      })
      .catch(() => {
        setHealthError('Server API backend sedang tidak terjangkau. Perhitungan lokal tetap berjalan.');
      });
  };

  useEffect(() => {
    loadDiagnostics();
    fetchMarketRegions({ level: 'province' })
      .then((res) => setProvinces(res.data))
      .catch(() => setProvinces([]));
  }, []);

  if (!activeBusiness) return null;

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const targetMarginPct = targetMarginStr.trim() ? Number(targetMarginStr) : null;
    const threshold = Number(alertThresholdStr);
    const staleDays = Number(staleDaysStr);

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
      }
    }

    updateActiveBusiness({
      name,
      locationText: locationText.trim() || null,
      referenceRegion,
      targetMarginPct,
      targetMarginIsExample: false,
      priceAlertThresholdPct: Number.isFinite(threshold) && threshold > 0 ? threshold : 5,
      manualPriceStaleDays: Number.isInteger(staleDays) && staleDays >= 1 ? staleDays : 14,
    });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Pengaturan & Status Sistem"
        subtitle="Kelola profil usaha, wilayah referensi, ambang risiko, reset demo terisolasi, serta status layanan API."
      />

      {/* Profile Settings */}
      <Card>
        <h2 className="text-base font-bold text-slate-900">Profil Usaha Aktif</h2>
        <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="set-name" className="block text-xs font-semibold text-slate-700">
                Nama Usaha (1–80 karakter)
              </label>
              <input
                id="set-name"
                type="text"
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label htmlFor="set-loc" className="block text-xs font-semibold text-slate-700">
                Lokasi Usaha
              </label>
              <input
                id="set-loc"
                type="text"
                value={locationText}
                onChange={(e) => setLocationText(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="set-region" className="block text-xs font-semibold text-slate-700">
                Provinsi Referensi PIHPS
              </label>
              <select
                id="set-region"
                value={selectedProvinceName}
                onChange={(e) => {
                  const prov = e.target.value;
                  setSelectedProvinceName(prov);
                  setSelectedRegionKey(prov ? `province:${prov}` : '');
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Tanpa referensi (Manual penuh)</option>
                {provinces.map((p) => (
                  <option key={p.key} value={p.name}>
                    Provinsi {p.name}
                  </option>
                ))}
              </select>
              {selectedProvinceName && (
                <div className="mt-2">
                  <label htmlFor="set-region-city" className="block text-[11px] font-medium text-slate-600">
                    Kota/Kabupaten (opsional — jika tersedia)
                  </label>
                  <select
                    id="set-region-city"
                    value={selectedRegionKey}
                    onChange={(e) => setSelectedRegionKey(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  >
                    <option value={`province:${selectedProvinceName}`}>
                      Gunakan Tingkat Provinsi ({selectedProvinceName})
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
            <div>
              <label htmlFor="set-target" className="block text-xs font-semibold text-slate-700">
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
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="set-thresh" className="block text-xs font-semibold text-slate-700">
                Ambang Sinyal Naik Harga (%)
              </label>
              <input
                id="set-thresh"
                type="number"
                min="1"
                max="100"
                step="1"
                value={alertThresholdStr}
                onChange={(e) => setAlertThresholdStr(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="max-w-xs">
            <label htmlFor="set-stale" className="block text-xs font-semibold text-slate-700">
              Batas Hari Harga Manual "Perlu Diperbarui" (default 14 hari)
            </label>
            <input
              id="set-stale"
              type="number"
              min="1"
              max="365"
              value={staleDaysStr}
              onChange={(e) => setStaleDaysStr(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <Button type="submit">Simpan Pengaturan Profil</Button>
        </form>
      </Card>

      {/* Switch & Reset Demo Profiles (F01.4, F01.5, T03) */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">Manajemen Profil & Reset Demo</h2>
            <p className="text-xs text-slate-600">
              Setiap profil terisolasi penuh. Reset hanya mengembalikan profil demo yang dipilih; profil lain tetap aman.
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={() => navigate('/onboarding')}>
            + Buat Profil Lokal Baru
          </Button>
        </div>

        <div className="space-y-2">
          {state.businesses.map((b) => (
            <div
              key={b.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-xs"
            >
              <div>
                <span className="font-bold text-slate-900">{b.name}</span>{' '}
                <StatusBadge tone={b.mode === 'demo' ? 'demo' : 'info'}>
                  {b.mode === 'demo' ? 'Mode Demo' : 'Profil Lokal'}
                </StatusBadge>
                {b.id === activeBusiness.id && (
                  <StatusBadge tone="success" className="ml-1.5">
                    Aktif
                  </StatusBadge>
                )}
                <p className="mt-0.5 text-slate-500">
                  {b.type} • Referensi: {b.referenceRegion?.name ?? 'Manual penuh'}
                </p>
              </div>
              <div className="flex gap-2">
                {b.id !== activeBusiness.id && (
                  <Button size="sm" variant="secondary" onClick={() => selectBusiness(b.id)}>
                    Pilih Profil
                  </Button>
                )}
                {b.mode === 'demo' && b.demoKey && (
                  <Button
                    size="sm"
                    variant="danger"
                    data-testid={`btn-reset-demo-${b.demoKey}`}
                    onClick={() => setResetModalKey(b.demoKey!)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Reset Demo {b.demoKey === 'putra' ? 'Putra' : 'Bu Rani'}
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Separate Operational Diagnostics for Market API and Gemini AI (F10.4) */}
      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">Status Layanan Backend (Terpisah)</h2>
          <Button size="sm" variant="ghost" onClick={() => loadDiagnostics(true)}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Muat Ulang Status
          </Button>
        </div>

        {healthError && <InlineAlert tone="warning">{healthError}</InlineAlert>}

        <div className="grid gap-3 sm:grid-cols-2 text-xs">
          <div className="rounded-lg border border-slate-200 p-3.5">
            <p className="font-bold text-slate-900">API Harga Pangan (PIHPS Agregator)</p>
            <p className="mt-1 text-slate-600">
              Provider: {health?.market.provider ?? 'pihps_aggregator'}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <StatusBadge tone="info">Katalog: {health?.market.endpoints.catalog ?? 'unchecked'}</StatusBadge>
              <StatusBadge tone="info">Latest: {health?.market.endpoints.latest ?? 'unchecked'}</StatusBadge>
              <StatusBadge tone="info">Historis: {health?.market.endpoints.history ?? 'unchecked'}</StatusBadge>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 p-3.5">
            <p className="font-bold text-slate-900">
              AI Business Analyst ({aiHealth?.providerLabel ?? 'Provider AI'})
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <StatusBadge
                tone={
                  aiHealth?.status === 'available'
                    ? 'success'
                    : aiHealth?.status === 'configured_unverified'
                      ? 'info'
                      : 'warning'
                }
              >
                {aiHealth?.status === 'available'
                  ? 'Koneksi AI Terakhir Berhasil Diverifikasi'
                  : aiHealth?.status === 'configured_unverified'
                    ? 'Konfigurasi AI Tersedia (Belum Diverifikasi)'
                    : aiHealth?.status === 'disabled'
                      ? 'Dinonaktifkan (Fallback Aturan)'
                      : aiHealth?.status === 'missing_config'
                        ? 'Konfigurasi Belum Lengkap'
                        : 'Fallback Berbasis Aturan Aktif'}
              </StatusBadge>
              {aiHealth?.model && (
                <StatusBadge tone="neutral">Model: {aiHealth.model}</StatusBadge>
              )}
            </div>
            <p className="mt-2 text-slate-600">
              {aiHealth?.message ?? 'Status layanan AI belum tersedia.'}
            </p>
            {aiHealth?.lastVerifiedAt && (
              <p className="mt-1 text-[11px] text-slate-500">
                Verifikasi live terakhir: {new Date(aiHealth.lastVerifiedAt).toLocaleString('id-ID')}
                {aiHealth.lastLatencyMs ? ` (${aiHealth.lastLatencyMs} ms)` : ''}
              </p>
            )}
            <label className="mt-2.5 flex items-start gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-700">
              <input
                type="checkbox"
                checked={aiExternalConsent}
                onChange={(e) => setAiExternalConsent(e.target.checked)}
              />
              <span>
                Izinkan pengiriman ringkasan metrik profil lokal ke penyedia AI eksternal (profil non-AI tetap bekerja penuh tanpa izin ini).
              </span>
            </label>
          </div>
        </div>
      </Card>

      {/* Privacy & Disclaimer */}
      <Card className="text-xs leading-relaxed text-slate-600">
        <div className="flex items-start gap-2.5">
          <Shield className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-bold text-slate-900">
              Privasi, Penyimpanan Lokal & Disclaimer Estimasi (Versi {health?.appVersion ?? '2.0.0'})
            </p>
            <p>
              Data usaha disimpan secara lokal di browser perangkat ini (LocalStorage) dan tidak tersinkron antar perangkat. Jangan memasukkan data pribadi/rekening sensitif pada tautan demo publik. Estimasi HPP memakai metode harga beli terakhir (bukan valuasi persediaan FIFO atau pembukuan pajak resmi).
            </p>
          </div>
        </div>
      </Card>

      {/* Confirm Reset Selected Demo Modal (F01.5) */}
      <Modal
        open={Boolean(resetModalKey)}
        title={`Konfirmasi Reset Demo ${resetModalKey === 'putra' ? 'Putra' : 'Bu Rani'}`}
        onClose={() => setResetModalKey(null)}
      >
        {resetModalKey && (
          <div className="space-y-4">
            <p className="text-sm text-slate-700">
              Hanya data profil demo{' '}
              <strong>{resetModalKey === 'putra' ? 'Mi Ayam Putra' : 'Kedai Es Teh Bu Rani'}</strong>{' '}
              yang akan dikembalikan ke kondisi awal. Profil demo lain dan seluruh profil lokal buatan Anda TIDAK akan dihapus.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setResetModalKey(null)}>
                Batal
              </Button>
              <Button
                variant="danger"
                data-testid="confirm-reset-demo-btn"
                onClick={() => {
                  resetDemoProfile(resetModalKey);
                  setResetModalKey(null);
                }}
              >
                Ya, Reset Demo Ini
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
