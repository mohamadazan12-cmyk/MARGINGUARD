import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FileText,
  LogOut,
  RefreshCw,
  RotateCcw,
  Shield,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react';
import { GoogleLogo } from '../components/GoogleAuthButton';
import { useOptionalAuth } from '../auth/AuthProvider';
import { useApp } from '../app/AppProvider';
import {
  detectLegacyLocalBusinesses,
  type LegacyLocalBusinessCandidate,
} from '../repositories/legacyMigration';
import {
  fetchAiHealth,
  fetchBackendHealth,
  type AiHealthStatus,
  type BackendHealthStatus,
} from '../services/apiClient';
import type { DemoKey } from '../domain/types';
import {
  Button,
  Card,
  InlineAlert,
  Modal,
  PageHeader,
  StatusBadge,
} from '../components/ui';
import { AppearanceSettingsPanel } from '../components/AppearanceSettingsPanel';
import { PwaInstallCard } from '../components/PwaInstallCard';
import { NotificationSettingsCard } from '../components/NotificationSettingsCard';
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
    cloudBusinessId,
    cloudSyncing,
    privacyConsents,
    selectBusiness,
    resetDemoProfile,
    importLegacyLocalToCloud,
    aiExternalConsent,
    setAiExternalConsent,
    aiHistoryPersistEnabled,
    setAiHistoryPersistEnabled,
    pushToast,
  } = useApp();
  const auth = useOptionalAuth();
  const navigate = useNavigate();

  const [health, setHealth] = useState<BackendHealthStatus | null>(null);
  const [aiHealth, setAiHealth] = useState<AiHealthStatus | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [resetModalKey, setResetModalKey] = useState<DemoKey | null>(null);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [aiTermsOpen, setAiTermsOpen] = useState(false);

  // Account management state (Phase 3.3 — Google OAuth passwordless)
  const [displayName, setDisplayName] = useState(auth?.user?.fullName ?? '');
  const [savingName, setSavingName] = useState(false);

  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);
  const [deleteConfirmEmail, setDeleteConfirmEmail] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteAccountErr, setDeleteAccountErr] = useState<string | null>(null);
  const [deletingAccount, setDeletingAccount] = useState(false);

  const [legacyCandidates, setLegacyCandidates] = useState<LegacyLocalBusinessCandidate[]>(() =>
    detectLegacyLocalBusinesses()
  );
  const [legacyConfirmOwn, setLegacyConfirmOwn] = useState(false);
  const [importingLegacy, setImportingLegacy] = useState(false);

  useEffect(() => {
    setDisplayName(auth?.user?.fullName ?? '');
  }, [auth?.user?.fullName]);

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
  }, []);

  if (!activeBusiness) return null;

  const handleSaveDisplayName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth) return;
    setSavingName(true);
    const res = await auth.updateDisplayName(displayName);
    setSavingName(false);
    pushToast(res.ok ? 'success' : 'error', res.message);
  };

  const handleLogout = async () => {
    if (!auth) return;
    await auth.signOut();
    pushToast('info', 'Anda telah keluar dari akun.');
    navigate('/', { replace: true });
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth?.user) return;
    setDeleteAccountErr(null);
    const enteredEmail = deleteConfirmEmail.trim().toLowerCase();
    if (!enteredEmail || enteredEmail !== auth.user.email.trim().toLowerCase()) {
      setDeleteAccountErr('Masukkan alamat email akun Google Anda yang aktif persis sesuai profil.');
      return;
    }
    if (deleteConfirmText.trim().toUpperCase() !== 'HAPUS AKUN SAYA') {
      setDeleteAccountErr('Ketik persis "HAPUS AKUN SAYA" untuk melanjutkan.');
      return;
    }
    setDeletingAccount(true);
    const res = await auth.deleteAccount({
      confirmEmail: deleteConfirmEmail.trim(),
      confirmationText: deleteConfirmText.trim(),
    });
    setDeletingAccount(false);
    if (!res.ok) {
      setDeleteAccountErr(res.message);
      return;
    }
    setDeleteAccountOpen(false);
    pushToast('info', res.message);
    navigate('/', { replace: true });
  };

  const isCloudAccount = Boolean(auth?.isAuthenticated);
  const canDeleteAccount = Boolean(health?.supabase?.adminConfigured);

  return (
    <div className="mg-page-enter space-y-5">
      <PageHeader
        title="Pengaturan & Tampilan"
        subtitle="Kelola akun Google, tema tampilan, preferensi privasi AI, status layanan, dan konfigurasi aplikasi."
      />

      {/* Account & Security Section (Phase 3.3) */}
      <Card className="space-y-4" data-testid="settings-account-card">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[var(--foreground)]">Akun &amp; Keamanan</h2>
            <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">
              {isCloudAccount
                ? 'Data Usaha Saya tersimpan di akun cloud Anda dan dapat diakses lintas perangkat.'
                : 'Anda sedang mengakses aplikasi tanpa login (Mode Demo / penyimpanan lokal perangkat).'}
            </p>
          </div>
          {isCloudAccount ? (
            <StatusBadge tone="success">
              <UserCheck className="mr-1 inline h-3 w-3" aria-hidden="true" />
              Akun Google Terverifikasi
            </StatusBadge>
          ) : (
            <StatusBadge tone="demo">Tanpa Login</StatusBadge>
          )}
        </div>

        {isCloudAccount && auth?.user ? (
          <div className="space-y-4">
            <form onSubmit={handleSaveDisplayName} className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="acct-fullname"
                  className="block text-xs font-semibold text-[var(--foreground-secondary)]"
                >
                  Nama Pemilik Usaha
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    id="acct-fullname"
                    type="text"
                    maxLength={80}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="mg-input px-3 py-2"
                  />
                  <Button type="submit" size="sm" variant="secondary" disabled={savingName}>
                    {savingName ? 'Menyimpan...' : 'Simpan'}
                  </Button>
                </div>
              </div>
              <div>
                <label
                  htmlFor="acct-email"
                  className="block text-xs font-semibold text-[var(--foreground-secondary)]"
                >
                  Email Akun
                </label>
                <input
                  id="acct-email"
                  type="email"
                  readOnly
                  value={auth.user.email}
                  className="mg-input mt-1.5 bg-[var(--surface-muted)] px-3 py-2 text-[var(--foreground-muted)]"
                />
              </div>
            </form>

            <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
              <Button
                size="sm"
                variant="secondary"
                data-testid="btn-logout"
                onClick={() => void handleLogout()}
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Keluar (Logout)
              </Button>
              {canDeleteAccount && (
                <Button
                  size="sm"
                  variant="danger"
                  data-testid="btn-open-delete-account"
                  onClick={() => {
                    setDeleteAccountErr(null);
                    setDeleteConfirmEmail('');
                    setDeleteConfirmText('');
                    setDeleteAccountOpen(true);
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Hapus Akun &amp; Data
                </Button>
              )}
            </div>
            {!canDeleteAccount && (
              <p className="text-[11px] text-[var(--foreground-muted)]">
                Penghapusan akun otomatis aktif apabila administrator server mengaktifkan kunci
                layanan akun pada backend.
              </p>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[var(--border)] bg-[var(--surface-muted)] p-3.5 text-xs">
            <p className="text-[var(--foreground-secondary)]">
              Masuk atau buat akun dengan Google agar data usaha Anda tersimpan aman di cloud dan
              tidak hilang saat ganti perangkat. Tidak perlu membuat kata sandi baru.
            </p>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => navigate('/masuk')}
              data-testid="settings-login-btn"
              className="bg-[var(--surface)]"
            >
              <GoogleLogo className="h-3.5 w-3.5" />
              Lanjutkan dengan Google
            </Button>
          </div>
        )}
      </Card>

      {/* Optional Legacy LocalStorage Import Card for Authenticated Cloud Users (Phase 3.6) */}
      {isCloudAccount && legacyCandidates.length > 0 && (
        <Card className="space-y-3 border-[var(--primary-soft-border)] bg-[var(--primary-soft)]/30">
          <div className="flex items-start gap-2.5 text-xs">
            <Upload className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary-text)]" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-semibold text-[var(--foreground)]">
                Impor Data Lokal Lama ke Akun Cloud ({legacyCandidates[0]!.business.name})
              </p>
              <p className="text-[var(--foreground-secondary)]">
                Ditemukan {legacyCandidates[0]!.counts.ingredients} bahan,{' '}
                {legacyCandidates[0]!.counts.products} produk, {legacyCandidates[0]!.counts.sales}{' '}
                penjualan, dan {legacyCandidates[0]!.counts.purchases} pembelian dari versi lokal
                sebelumnya.
              </p>
            </div>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--foreground-secondary)]">
            <input
              type="checkbox"
              checked={legacyConfirmOwn}
              onChange={(e) => setLegacyConfirmOwn(e.target.checked)}
            />
            <span>Saya konfirmasi data lokal ini milik saya dan ingin mengimpornya ke akun cloud.</span>
          </label>
          <Button
            size="sm"
            disabled={!legacyConfirmOwn || importingLegacy || cloudSyncing}
            onClick={async () => {
              setImportingLegacy(true);
              const res = await importLegacyLocalToCloud(legacyCandidates[0]!, true);
              setImportingLegacy(false);
              if (res.ok) setLegacyCandidates(detectLegacyLocalBusinesses());
            }}
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            {importingLegacy ? 'Mengimpor...' : 'Impor ke Akun Cloud'}
          </Button>
        </Card>
      )}

      {/* Appearance System (Phase 2 Sections 5 & 6 — Light/Dark/System + 10 Palettes) */}
      <AppearanceSettingsPanel onFeedback={(msg) => pushToast('success', msg)} />

      {/* Phase 3.1: Installable PWA & Device Guide */}
      <PwaInstallCard onFeedback={(tone, msg) => pushToast(tone, msg)} />

      {/* Phase 3.1: Smart Web Push Notification Settings */}
      <NotificationSettingsCard onFeedback={(tone, msg) => pushToast(tone, msg)} />

      {/* Switch & Reset Demo Profiles — shown only outside single-business authenticated cloud mode */}
      {(!isCloudAccount || activeBusiness.mode === 'demo') && (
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
                      {b.mode === 'demo'
                        ? 'Mode Demo'
                        : b.id === cloudBusinessId
                          ? 'Usaha Saya (Cloud)'
                          : 'Profil Lokal'}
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
      )}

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
                  Izinkan pengiriman ringkasan angka usaha ke layanan AI eksternal (nonaktif secara
                  bawaan; tetap dibatasi kebijakan privasi server selama paket uji coba gratis).
                  {privacyConsents?.ai_external_processing.grantedAt && aiExternalConsent && (
                    <span className="ml-1 text-[var(--foreground-muted)]">
                      • Disetujui{' '}
                      {new Date(privacyConsents.ai_external_processing.grantedAt).toLocaleDateString(
                        'id-ID'
                      )}
                    </span>
                  )}
                </span>
              </label>
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={aiHistoryPersistEnabled}
                  onChange={(e) => setAiHistoryPersistEnabled(e.target.checked)}
                />
                <span>
                  {isCloudAccount
                    ? 'Simpan riwayat percakapan Asisten AI ke akun Anda (menonaktifkan opsi ini menghentikan penyimpanan pesan baru tanpa menghapus riwayat lama secara otomatis).'
                    : 'Simpan riwayat percakapan Asisten AI di akun demo ini (terpisah per profil usaha).'}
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
              Privasi, Penyimpanan Data &amp; Ketentuan Penggunaan AI (Versi{' '}
              {health?.appVersion ?? '2.0.0'})
            </p>
            <p>
              {isCloudAccount
                ? 'Data Usaha Saya tersimpan di database cloud Supabase dengan isolasi akses per akun (RLS), sedangkan Mode Demo dan preferensi tampilan disimpan lokal di browser. '
                : 'Mode Demo dan profil tanpa login disimpan secara lokal di browser perangkat ini (LocalStorage). Masuk dengan akun untuk menyimpan data usaha di cloud. '}
              Estimasi HPP memakai metode harga beli terakhir (bukan valuasi stok FIFO atau
              pembukuan pajak resmi). Penghapusan riwayat di aplikasi tidak otomatis menghapus data
              yang sebelumnya telah diproses oleh layanan AI eksternal.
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

      {/* Strong Confirmation Delete Account Modal (Phase 3.3 — Google OAuth) */}
      <Modal
        open={deleteAccountOpen}
        title="Hapus Akun & Seluruh Data Permanen"
        onClose={() => setDeleteAccountOpen(false)}
      >
        <form onSubmit={handleDeleteAccount} className="space-y-4">
          <InlineAlert tone="danger" title="Tindakan ini tidak dapat dibatalkan">
            Menghapus akun akan menghapus permanen profil usaha, bahan baku, resep, riwayat
            pembelian, catatan penjualan, pengeluaran, simulasi, persetujuan privasi, dan riwayat
            percakapan AI Anda dari database MarginGuard.
          </InlineAlert>
          {deleteAccountErr && <InlineAlert tone="danger">{deleteAccountErr}</InlineAlert>}
          <div>
            <label
              htmlFor="del-acct-email"
              className="block text-xs font-semibold text-[var(--foreground-secondary)]"
            >
              Konfirmasi Alamat Email Akun Google ({auth?.user?.email}) *
            </label>
            <input
              id="del-acct-email"
              type="email"
              required
              placeholder={auth?.user?.email ?? 'nama@gmail.com'}
              value={deleteConfirmEmail}
              onChange={(e) => setDeleteConfirmEmail(e.target.value)}
              className="mg-input mt-1.5 px-3 py-2"
            />
          </div>
          <div>
            <label
              htmlFor="del-acct-confirm"
              className="block text-xs font-semibold text-[var(--foreground-secondary)]"
            >
              Ketik <strong className="text-[var(--foreground)]">HAPUS AKUN SAYA</strong> untuk
              konfirmasi *
            </label>
            <input
              id="del-acct-confirm"
              type="text"
              required
              placeholder="HAPUS AKUN SAYA"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              className="mg-input mt-1.5 px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDeleteAccountOpen(false)}>
              Batal
            </Button>
            <Button
              type="submit"
              variant="danger"
              disabled={deletingAccount}
              data-testid="confirm-delete-account-btn"
            >
              {deletingAccount ? 'Menghapus Akun...' : 'Hapus Permanen'}
            </Button>
          </div>
        </form>
      </Modal>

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
