import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, RefreshCw, RotateCcw, Shield } from 'lucide-react';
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
import { AppearanceSettingsPanel } from '../components/AppearanceSettingsPanel';
import { AiTermsModal, PrivacyPolicyModal } from '../components/LegalModals';

function formatEndpointStatusId(raw?: string): string {
  switch (raw) {
    case 'ok':
    case 'ready':
    case 'live_fresh':
    case 'cached_fresh':
      return 'Tersedia';
    case 'stale':
    case 'degraded':
      return 'Terbatas';
    case 'error':
    case 'unavailable':
    case 'down':
      return 'Gangguan';
    default:
      return 'Siap';
  }
}

export function SettingsPage() {
  const {
    state,
    activeBusiness,
    selectBusiness,
    updateActiveBusiness,
    resetDemoProfile,
    aiExternalConsent,
    setAiExternalConsent,
    aiHistoryPersistEnabled,
    setAiHistoryPersistEnabled,
    pushToast,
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
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [aiTermsOpen, setAiTermsOpen] = useState(false);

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
    <div className="mg-page-enter space-y-5">
      <PageHeader
        title="Pengaturan & Tampilan"
        subtitle="Sesuaikan tema tampilan, profil usaha aktif, wilayah referensi harga, preferensi privasi AI, dan manajemen profil lokal."
      />

      {/* Appearance System (Phase 2 Sections 5 & 6 — Light/Dark/System + 10 Palettes) */}
      <AppearanceSettingsPanel onFeedback={(msg) => pushToast('success', msg)} />

      {/* Profile Settings */}
      <Card>
        <h2 className="text-base font-semibold text-[var(--foreground)]">Profil Usaha Aktif</h2>
        <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">
          Pengaturan ambang peringatan dan wilayah acuan pasar berlaku khusus untuk profil{' '}
          <strong className="text-[var(--foreground)]">{activeBusiness.name}</strong>.
        </p>

        <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="set-name"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Nama Usaha (1–80 karakter)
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
                htmlFor="set-loc"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
                Lokasi Usaha
              </label>
              <input
                id="set-loc"
                type="text"
                value={locationText}
                onChange={(e) => setLocationText(e.target.value)}
                className="mg-input mt-1.5 px-3 py-2"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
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
                onChange={(e) => {
                  const prov = e.target.value;
                  setSelectedProvinceName(prov);
                  setSelectedRegionKey(prov ? `province:${prov}` : '');
                }}
                className="mg-select mt-1.5 px-3 py-2"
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
                  <label
                    htmlFor="set-region-city"
                    className="block text-[11px] font-medium text-[var(--foreground-muted)]"
                  >
                    Kota/Kabupaten (opsional — jika tersedia)
                  </label>
                  <select
                    id="set-region-city"
                    value={selectedRegionKey}
                    onChange={(e) => setSelectedRegionKey(e.target.value)}
                    className="mg-select mt-1 px-2.5 py-1.5 text-xs"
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
            <div>
              <label
                htmlFor="set-thresh"
                className="block text-xs font-semibold text-[var(--foreground-secondary)]"
              >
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
                className="mg-input mt-1.5 px-3 py-2"
              />
            </div>
          </div>

          <div className="max-w-xs">
            <label
              htmlFor="set-stale"
              className="block text-xs font-semibold text-[var(--foreground-secondary)]"
            >
              Batas Hari Harga Manual &ldquo;Perlu Diperbarui&rdquo; (default 14 hari)
            </label>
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

          <Button type="submit">Simpan Pengaturan Profil</Button>
        </form>
      </Card>

      {/* Switch & Reset Demo Profiles */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[var(--foreground)]">
              Manajemen Profil &amp; Reset Demo
            </h2>
            <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">
              Setiap profil terisolasi penuh. Reset hanya mengembalikan profil demo yang dipilih;
              profil lain tetap aman.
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
              className="mg-pill-row flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 text-xs"
            >
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-[var(--foreground)]">{b.name}</span>
                  <StatusBadge tone={b.mode === 'demo' ? 'demo' : 'info'}>
                    {b.mode === 'demo' ? 'Mode Demo' : 'Profil Lokal'}
                  </StatusBadge>
                  {b.id === activeBusiness.id && <StatusBadge tone="accent">Aktif</StatusBadge>}
                </div>
                <p className="mt-1 text-[var(--foreground-muted)]">
                  {b.type} • Referensi: {b.referenceRegion?.name ?? 'Manual penuh'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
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

      {/* Separate Operational Diagnostics (No raw model name or credentials exposed!) */}
      <Card className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-[var(--foreground)]">
            Status Layanan &amp; Privasi AI
          </h2>
          <Button size="sm" variant="ghost" onClick={() => loadDiagnostics(true)}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Muat Ulang Status
          </Button>
        </div>

        {healthError && <InlineAlert tone="warning">{healthError}</InlineAlert>}

        <div className="grid gap-3 text-xs sm:grid-cols-2">
          <div className="rounded-[16px] border border-[var(--border)] bg-[var(--surface-muted)] p-4">
            <p className="font-semibold text-[var(--foreground)]">
              Sumber Harga Pangan (PIHPS)
            </p>
            <p className="mt-1 text-[var(--foreground-muted)]">
              Sumber data: Harga Pangan Pasar Tradisional (PIHPS)
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <StatusBadge tone="info">
                Katalog: {formatEndpointStatusId(health?.market.endpoints.catalog)}
              </StatusBadge>
              <StatusBadge tone="info">
                Harga Terbaru: {formatEndpointStatusId(health?.market.endpoints.latest)}
              </StatusBadge>
              <StatusBadge tone="info">
                Grafik Riwayat: {formatEndpointStatusId(health?.market.endpoints.history)}
              </StatusBadge>
            </div>
          </div>

          <div className="rounded-[16px] border border-[var(--border)] bg-[var(--surface-muted)] p-4">
            <p className="font-semibold text-[var(--foreground)]">
              Asisten AI MarginGuard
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
                  ? 'Aktif'
                  : aiHealth?.status === 'configured_unverified'
                    ? 'Siap Digunakan'
                    : 'Analisis Otomatis Aktif'}
              </StatusBadge>
            </div>
            <p className="mt-2 text-[var(--foreground-muted)]">
              {aiHealth?.message ??
                'Asisten AI sedang tidak tersedia. Anda masih dapat menggunakan analisis otomatis MarginGuard.'}
            </p>
            {aiHealth?.lastVerifiedAt && (
              <p className="mt-1 text-[11px] text-[var(--foreground-subtle)]">
                Pembaruan status terakhir: {new Date(aiHealth.lastVerifiedAt).toLocaleString('id-ID')}
              </p>
            )}
            <div className="mt-3 space-y-2 border-t border-[var(--border)] pt-2.5 text-[11px] text-[var(--foreground-secondary)]">
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={aiExternalConsent}
                  onChange={(e) => setAiExternalConsent(e.target.checked)}
                />
                <span>
                  Izinkan pengiriman ringkasan angka usaha profil lokal ke layanan AI eksternal
                  (nonaktif secara bawaan; seluruh fitur utama tetap bekerja penuh tanpa izin ini).
                </span>
              </label>
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={aiHistoryPersistEnabled}
                  onChange={(e) => setAiHistoryPersistEnabled(e.target.checked)}
                />
                <span>
                  Simpan riwayat percakapan Asisten AI di browser perangkat ini (terpisah per profil
                  usaha).
                </span>
              </label>
            </div>
          </div>
        </div>
      </Card>

      {/* Privacy Policy & AI Terms Access (REV-17) */}
      <Card className="space-y-3 text-xs leading-relaxed text-[var(--foreground-muted)]">
        <div className="flex items-start gap-3">
          <Shield
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary-text)]"
            aria-hidden="true"
          />
          <div className="space-y-1.5">
            <p className="font-semibold text-[var(--foreground)]">
              Privasi, Penyimpanan Lokal &amp; Ketentuan Penggunaan AI (Versi{' '}
              {health?.appVersion ?? '2.0.0'})
            </p>
            <p>
              Data usaha Anda disimpan secara lokal di browser perangkat ini (LocalStorage) dan
              belum tersinkron otomatis antar perangkat. Estimasi HPP memakai metode harga beli
              terakhir (bukan valuasi stok FIFO atau pembukuan pajak resmi). Baca rincian
              transparansi data dan ketentuan AI berikut sebelum menggunakan fitur AI.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setPrivacyOpen(true)}
                data-testid="btn-open-privacy-policy"
              >
                <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                Kebijakan Privasi
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setAiTermsOpen(true)}
                data-testid="btn-open-ai-terms"
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                Ketentuan Penggunaan AI
              </Button>
            </div>
          </div>
        </div>
      </Card>

      <PrivacyPolicyModal open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
      <AiTermsModal open={aiTermsOpen} onClose={() => setAiTermsOpen(false)} />

      {/* Confirm Reset Selected Demo Modal */}
      <Modal
        open={Boolean(resetModalKey)}
        title={`Konfirmasi Reset Demo ${resetModalKey === 'putra' ? 'Putra' : 'Bu Rani'}`}
        onClose={() => setResetModalKey(null)}
      >
        {resetModalKey && (
          <div className="space-y-4">
            <p className="text-sm leading-relaxed text-[var(--foreground-secondary)]">
              Hanya data profil demo{' '}
              <strong className="text-[var(--foreground)]">
                {resetModalKey === 'putra' ? 'Mi Ayam Putra' : 'Kedai Es Teh Bu Rani'}
              </strong>{' '}
              yang akan dikembalikan ke kondisi awal. Profil demo lain dan seluruh profil lokal
              buatan Anda TIDAK akan dihapus.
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
