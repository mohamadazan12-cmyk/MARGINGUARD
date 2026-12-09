import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  Bot,
  Calculator,
  CheckCircle2,
  ChefHat,
  ChevronRight,
  Info,
  LayoutDashboard,
  MoreHorizontal,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Settings,
  Store,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { useOptionalAuth } from '../auth/AuthProvider';
import { useApp } from './AppProvider';
import { BrandMark, InlineAlert, StatusBadge } from '../components/ui';
import { NotificationBellCenter } from '../components/NotificationBellCenter';
import { applyPwaUpdate, getPwaState, subscribePwaState, type PwaState } from '../lib/pwa';

interface NavItem {
  to: string;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  section: 'primary' | 'operational' | 'footer';
}

const NAV_ITEMS: NavItem[] = [
  { to: '/app', label: 'Ringkasan Usaha', shortLabel: 'Ringkasan', icon: LayoutDashboard, section: 'primary' },
  { to: '/app/risiko', label: 'Radar Risiko', shortLabel: 'Risiko', icon: AlertTriangle, section: 'primary' },
  { to: '/app/simulasi', label: 'Simulasi Bisnis', shortLabel: 'Simulasi', icon: Calculator, section: 'primary' },
  { to: '/app/asisten', label: 'Asisten AI', shortLabel: 'AI', icon: Bot, section: 'primary' },
  { to: '/app/bahan', label: 'Bahan & Pembelian', shortLabel: 'Bahan', icon: Package, section: 'operational' },
  { to: '/app/produk', label: 'Produk & Resep', shortLabel: 'Produk', icon: ChefHat, section: 'operational' },
  { to: '/app/keuangan', label: 'Keuangan', shortLabel: 'Keuangan', icon: Wallet, section: 'operational' },
  { to: '/app/pasar', label: 'Harga Pangan', shortLabel: 'Pasar', icon: TrendingUp, section: 'operational' },
  { to: '/app/profil-usaha', label: 'Profil Usaha', shortLabel: 'Profil', icon: Store, section: 'footer' },
  { to: '/app/pengaturan', label: 'Pengaturan', shortLabel: 'Pengaturan', icon: Settings, section: 'footer' },
];

// Max 5 bottom navigation items on mobile
const MOBILE_PRIMARY_TABS = [
  NAV_ITEMS[0]!, // Dashboard
  NAV_ITEMS[5]!, // Produk
  NAV_ITEMS[1]!, // Risiko
  NAV_ITEMS[6]!, // Keuangan
];

const SIDEBAR_STORAGE_KEY = 'marginguard:v2:sidebar_collapsed';

function readSidebarCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function formatBusinessOptionLabel(
  name: string,
  mode: 'demo' | 'local',
  isCloudBusiness: boolean
): string {
  if (mode === 'demo') {
    return name.toLowerCase().includes('(demo)') ? name : `${name} (Demo)`;
  }
  return isCloudBusiness ? `${name} (Usaha Saya)` : `${name} (Lokal)`;
}

function getInitials(name: string): string {
  const words = name
    .replace(/\(demo\)/i, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'MG';
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0]}${words[1]![0]}`.toUpperCase();
}

export function AppShell() {
  const {
    state,
    activeBusiness,
    activeAlerts,
    selectBusiness,
    cloudBusinessId,
    cloudSyncing,
    toasts,
    dismissToast,
    quarantinedNotice,
    dismissQuarantineNotice,
    storageConflictNotice,
    dismissStorageConflict,
  } = useApp();
  const auth = useOptionalAuth();
  const [moreOpen, setMoreOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(readSidebarCollapsed);
  const [pwaState, setPwaState] = useState<PwaState>(() => getPwaState());
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => subscribePwaState(setPwaState), []);

  const unreadAlertCount = activeAlerts.filter((a) => a.status === 'unread').length;

  useEffect(() => {
    setMoreOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMoreOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moreOpen]);

  useEffect(() => {
    if (!moreOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [moreOpen]);

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage error
      }
      return next;
    });
  };

  if (!activeBusiness) {
    return null;
  }

  const isSingleCloudBusinessMode = Boolean(
    auth?.isAuthenticated && activeBusiness.mode !== 'demo'
  );

  const renderDesktopNavLink = (item: NavItem) => {
    const Icon = item.icon;
    const showBadge = item.to === '/app/risiko' && unreadAlertCount > 0;
    return (
      <li key={item.to}>
        <NavLink
          to={item.to}
          end={item.to === '/app'}
          title={sidebarCollapsed ? item.label : undefined}
          aria-label={sidebarCollapsed ? item.label : undefined}
          className={({ isActive }) =>
            `relative flex items-center text-[13.5px] transition-all duration-150 ${
              sidebarCollapsed
                ? 'mx-auto h-10 w-10 justify-center rounded-full'
                : 'min-h-[40px] justify-between rounded-full px-3.5'
            } ${
              isActive
                ? 'bg-[var(--nav-active-bg)] font-semibold text-[var(--nav-active-fg)] shadow-[var(--shadow-xs)]'
                : 'font-medium text-[var(--foreground-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]'
            }`
          }
        >
          <span className="flex min-w-0 items-center gap-2.5">
            <Icon className="h-[17px] w-[17px] shrink-0 opacity-90" aria-hidden="true" />
            {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
          </span>
          {!sidebarCollapsed && showBadge && (
            <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[var(--brand-mark)] px-1.5 text-[10.5px] font-bold text-[#18181b] tabular-nums">
              {unreadAlertCount}
            </span>
          )}
          {sidebarCollapsed && showBadge && (
            <span
              aria-label={`${unreadAlertCount} risiko baru`}
              className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-[var(--danger)] ring-2 ring-[var(--surface)]"
            />
          )}
        </NavLink>
      </li>
    );
  };

  return (
    <div className="flex min-h-dvh flex-col bg-transparent text-[var(--foreground)] lg:flex-row">
      {/* Hybrid Editorial + Floating Icon-Rail Desktop Sidebar (236px expanded / 76px collapsed) */}
      <aside
        aria-label="Navigasi utama"
        data-collapsed={sidebarCollapsed ? 'true' : 'false'}
        className={`hidden shrink-0 flex-col transition-[width] duration-200 lg:sticky lg:top-0 lg:flex lg:h-dvh ${
          sidebarCollapsed
            ? 'w-[76px] items-center gap-3 bg-transparent px-2.5 py-4'
            : 'w-[236px] border-r border-[var(--border)] bg-[var(--sidebar-bg)]'
        }`}
      >
        {/* Brand Masthead */}
        <div
          className={`flex items-center ${
            sidebarCollapsed ? 'w-full justify-center pb-1' : 'justify-between px-4 pb-2 pt-4'
          }`}
        >
          <button
            type="button"
            onClick={() => navigate(auth?.isAuthenticated ? '/app' : '/')}
            title={auth?.isAuthenticated ? 'MarginGuard — Ringkasan Usaha' : 'MarginGuard — Beranda'}
            className="flex min-w-0 cursor-pointer items-center gap-2.5 text-left"
          >
            <BrandMark size="sm" />
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <span className="block truncate text-[15px] font-semibold tracking-[-0.02em] text-[var(--foreground)]">
                  MarginGuard
                </span>
                <span className="block truncate text-[10.5px] text-[var(--foreground-subtle)]">
                  Jaga Untung Usaha
                </span>
              </div>
            )}
          </button>

          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label="Ciutkan sidebar"
              title="Ciutkan sidebar"
              data-testid="btn-toggle-sidebar"
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
            >
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Expand button when collapsed */}
        {sidebarCollapsed && (
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label="Perluas sidebar"
            title="Perluas sidebar"
            data-testid="btn-toggle-sidebar"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-muted)] shadow-[var(--shadow-xs)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
          >
            <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
          </button>
        )}

        {/* Primary & Operational Navigation — Floating Capsule Rail when Collapsed (Oritics) */}
        <nav
          className={`mg-scrollbar-none flex-1 overflow-x-hidden overflow-y-auto ${
            sidebarCollapsed
              ? 'mg-floating-rail flex w-full flex-col items-center justify-start gap-2 px-1.5 py-2.5'
              : 'space-y-5 px-3 py-3'
          }`}
        >
          <ul className={sidebarCollapsed ? 'space-y-1.5' : 'space-y-1'}>
            {NAV_ITEMS.filter((n) => n.section === 'primary').map(renderDesktopNavLink)}
          </ul>

          <div className={sidebarCollapsed ? 'w-full border-t border-[var(--border-subtle)] pt-2' : ''}>
            {!sidebarCollapsed && (
              <p className="mb-1.5 px-3.5 text-[10.5px] font-semibold tracking-[0.06em] text-[var(--foreground-subtle)] uppercase">
                Operasional
              </p>
            )}
            <ul className={sidebarCollapsed ? 'space-y-1.5' : 'space-y-1'}>
              {NAV_ITEMS.filter((n) => n.section === 'operational').map(renderDesktopNavLink)}
            </ul>
          </div>
        </nav>

        {/* Bottom-Docked Utility & Active Profile Switcher */}
        <div
          className={
            sidebarCollapsed
              ? 'mg-floating-rail flex w-full flex-col items-center gap-2 p-2'
              : 'border-t border-[var(--border-subtle)] p-3'
          }
        >
          <ul className="w-full space-y-1">
            {NAV_ITEMS.filter((n) => n.section === 'footer').map(renderDesktopNavLink)}
          </ul>

          {!sidebarCollapsed ? (
            isSingleCloudBusinessMode ? (
              <button
                type="button"
                onClick={() => navigate('/app/profil-usaha')}
                data-testid="desktop-cloud-profile-card"
                className="mt-2.5 w-full cursor-pointer rounded-[16px] border border-[var(--border)] bg-[var(--surface)] p-3 text-left shadow-[var(--shadow-xs)] transition hover:bg-[var(--surface-hover)]"
              >
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--primary-soft)] text-[11px] font-semibold text-[var(--primary-text)]">
                    {getInitials(activeBusiness.name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <span className="block text-[10.5px] font-medium text-[var(--foreground-muted)]">
                      Profil Usaha
                    </span>
                    <span className="mt-0.5 block truncate text-xs font-semibold text-[var(--foreground)]">
                      {activeBusiness.name}
                    </span>
                  </div>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
                  <span className="truncate text-[10.5px] text-[var(--foreground-subtle)]">
                    {activeBusiness.type}
                  </span>
                </div>
              </button>
            ) : (
              <div className="mt-2.5 rounded-[16px] border border-[var(--border)] bg-[var(--surface)] p-3 shadow-[var(--shadow-xs)]">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--primary-soft)] text-[11px] font-semibold text-[var(--primary-text)]">
                    {getInitials(activeBusiness.name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <label
                      htmlFor="desktop-profile-switcher"
                      className="block text-[10.5px] font-medium text-[var(--foreground-muted)]"
                    >
                      Profil Usaha Aktif
                    </label>
                    <select
                      id="desktop-profile-switcher"
                      value={activeBusiness.id}
                      onChange={(e) => selectBusiness(e.target.value)}
                      className="mt-0.5 w-full cursor-pointer truncate bg-transparent text-xs font-semibold text-[var(--foreground)] focus:outline-none"
                    >
                      {state.businesses.map((b) => (
                        <option
                          key={b.id}
                          value={b.id}
                          className="bg-[var(--surface)] text-[var(--foreground)]"
                        >
                          {formatBusinessOptionLabel(b.name, b.mode, b.id === cloudBusinessId)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
                  <span className="truncate text-[10.5px] text-[var(--foreground-subtle)]">
                    {activeBusiness.type}
                  </span>
                  {activeBusiness.id !== cloudBusinessId && (
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        activeBusiness.mode === 'demo'
                          ? 'bg-[var(--warning-bg)] text-[var(--warning-text)]'
                          : 'bg-[var(--primary-soft)] text-[var(--primary-text)]'
                      }`}
                    >
                      {activeBusiness.mode === 'demo' ? 'Mode Simulasi' : 'Lokal'}
                    </span>
                  )}
                </div>
              </div>
            )
          ) : (
            <button
              type="button"
              onClick={() => navigate('/app/profil-usaha')}
              title={`Profil aktif: ${activeBusiness.name}`}
              aria-label={`Profil aktif: ${activeBusiness.name}`}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[var(--border)] bg-[var(--primary-soft)] text-[11px] font-semibold text-[var(--primary-text)]"
            >
              {getInitials(activeBusiness.name)}
            </button>
          )}
        </div>
      </aside>

      {/* Main Column — Full-Width Responsive Utilization */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact Demo Mode Banner */}
        {activeBusiness.mode === 'demo' && (
          <div
            data-testid="demo-mode-banner"
            className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--demo-border)] bg-[var(--demo-bg)] px-4 py-2 text-xs text-[var(--demo-text)] sm:px-6 lg:px-8"
          >
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone="demo">Mode Demo — Data Simulasi</StatusBadge>
              <span className="hidden sm:inline">
                Profil aktif: <strong>{activeBusiness.name}</strong> (data sintetis, bukan transaksi
                nyata).
              </span>
              <span className="sm:hidden">
                Data sintetis <strong>{activeBusiness.name}</strong>.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {auth?.isAuthenticated && cloudBusinessId && (
                <button
                  type="button"
                  data-testid="btn-return-my-business"
                  onClick={() => {
                    if (selectBusiness(cloudBusinessId)) {
                      navigate('/app');
                    }
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-current/30 bg-[var(--surface)]/80 px-2.5 py-0.5 font-semibold text-[var(--foreground)] hover:opacity-90"
                >
                  Kembali ke Usaha Saya
                </button>
              )}
              <button
                type="button"
                onClick={() => navigate('/app/pengaturan')}
                className="inline-flex cursor-pointer items-center gap-1 font-semibold underline decoration-current/50 underline-offset-2 hover:opacity-80"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset / Ganti Profil
              </button>
            </div>
          </div>
        )}

        {cloudSyncing && (
          <div
            role="status"
            aria-live="polite"
            className="border-b border-[var(--border-subtle)] bg-[var(--primary-soft)]/50 px-4 py-1 text-center text-[11px] font-medium text-[var(--primary-text)]"
          >
            Menyimpan perubahan ke akun cloud Anda...
          </div>
        )}

        {pwaState.updateAvailable && (
          <div
            role="status"
            data-testid="pwa-update-banner"
            className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--primary-soft-border)] bg-[var(--primary-soft)] px-4 py-2 text-xs text-[var(--foreground)] sm:px-6 lg:px-8"
          >
            <span>Versi terbaru MarginGuard tersedia. Muat ulang aman untuk memperbarui.</span>
            <button
              type="button"
              onClick={applyPwaUpdate}
              data-testid="btn-shell-pwa-update"
              className="cursor-pointer rounded-full bg-[var(--primary)] px-3 py-1 text-xs font-semibold text-white hover:opacity-90"
            >
              Perbarui Aplikasi
            </button>
          </div>
        )}

        {/* Compact Mobile Top Header (Design 1 Signature Chrome) */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)]/92 px-3.5 backdrop-blur-md lg:hidden">
          <button
            type="button"
            onClick={() => navigate(auth?.isAuthenticated ? '/app' : '/')}
            aria-label={
              auth?.isAuthenticated
                ? 'Ke halaman ringkasan usaha MarginGuard'
                : 'Ke halaman beranda MarginGuard'
            }
            className="cursor-pointer"
          >
            <BrandMark size="sm" />
          </button>
          {isSingleCloudBusinessMode ? (
            <button
              type="button"
              onClick={() => navigate('/app/profil-usaha')}
              data-testid="mobile-cloud-profile-pill"
              className="min-h-[38px] max-w-[240px] flex-1 cursor-pointer truncate rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-1.5 text-center text-xs font-semibold text-[var(--foreground)]"
            >
              {activeBusiness.name}
            </button>
          ) : (
            <select
              aria-label="Ganti profil usaha"
              value={activeBusiness.id}
              onChange={(e) => selectBusiness(e.target.value)}
              className="mg-select min-h-[38px] max-w-[240px] flex-1 rounded-full bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-semibold"
            >
              {state.businesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {formatBusinessOptionLabel(b.name, b.mode, b.id === cloudBusinessId)}
                </option>
              ))}
            </select>
          )}
          <div className="flex shrink-0 items-center gap-1.5">
            <NotificationBellCenter />
            <button
              type="button"
              onClick={() => navigate('/app/pengaturan')}
              aria-label="Buka Pengaturan dan Tampilan"
              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-hover)]"
            >
              <Settings className="h-[17px] w-[17px]" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Subtle Desktop Top-Right Notification Utility Strip */}
        <div className="mx-auto hidden w-full max-w-[1680px] items-center justify-end px-7 pt-4 lg:flex xl:px-9">
          <NotificationBellCenter />
        </div>

        {/* Relocated Toast Stack (Desktop bottom-right, Mobile above bottom nav) */}
        {toasts.length > 0 && (
          <div
            aria-live="polite"
            data-testid="app-toast-stack"
            className="pointer-events-none fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] left-3.5 right-3.5 z-50 flex flex-col gap-2 sm:left-auto sm:right-5 sm:w-full sm:max-w-md lg:bottom-5"
          >
            {toasts.map((t) => {
              const toneBorder =
                t.tone === 'error'
                  ? 'border-l-[var(--danger)]'
                  : t.tone === 'warning'
                    ? 'border-l-[var(--warning)]'
                    : t.tone === 'success'
                      ? 'border-l-[var(--success)]'
                      : 'border-l-[var(--primary)]';
              const ToneIcon =
                t.tone === 'error'
                  ? AlertCircle
                  : t.tone === 'warning'
                    ? AlertTriangle
                    : t.tone === 'success'
                      ? CheckCircle2
                      : Info;
              const toneIconColor =
                t.tone === 'error'
                  ? 'text-[var(--danger-text)]'
                  : t.tone === 'warning'
                    ? 'text-[var(--warning-text)]'
                    : t.tone === 'success'
                      ? 'text-[var(--success-text)]'
                      : 'text-[var(--primary-text)]';
              return (
                <div
                  key={t.id}
                  role="status"
                  data-testid="app-toast"
                  data-tone={t.tone}
                  className={`pointer-events-auto flex items-center justify-between gap-2.5 rounded-[14px] border border-[var(--border-strong)] border-l-[4px] bg-[var(--surface-elevated)] px-3.5 py-3 text-[13px] text-[var(--foreground)] shadow-[var(--shadow-md)] sm:px-4 sm:text-sm ${toneBorder}`}
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <ToneIcon
                      className={`mt-0.5 h-4 w-4 shrink-0 ${toneIconColor}`}
                      aria-hidden="true"
                    />
                    <span className="leading-snug">{t.message}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => dismissToast(t.id)}
                    aria-label="Tutup notifikasi"
                    className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--foreground-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Full-Width Proportional Workspace Container */}
        <main className="mx-auto w-full max-w-[1680px] flex-1 space-y-4 px-3.5 py-4 pb-[calc(5.75rem+env(safe-area-inset-bottom,0px))] sm:space-y-5 sm:px-6 sm:py-5 lg:px-7 lg:py-6 lg:pb-10 xl:px-9">
          {quarantinedNotice && (
            <InlineAlert
              tone="warning"
              title="Pemulihan Penyimpanan Lokal"
              action={
                <button
                  type="button"
                  onClick={dismissQuarantineNotice}
                  className="cursor-pointer text-xs font-semibold underline"
                >
                  Tutup
                </button>
              }
            >
              {quarantinedNotice}
            </InlineAlert>
          )}
          {storageConflictNotice && (
            <InlineAlert
              tone="info"
              title="Pembaruan dari Tab Lain"
              action={
                <button
                  type="button"
                  onClick={dismissStorageConflict}
                  className="cursor-pointer text-xs font-semibold underline"
                >
                  Tutup
                </button>
              }
            >
              {storageConflictNotice}
            </InlineAlert>
          )}
          <Outlet />
        </main>
      </div>

      {/* Mobile Bottom Navigation — max 5 items with safe-area padding */}
      <nav
        aria-label="Navigasi bawah mobile"
        className="mg-safe-bottom fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-md lg:hidden"
      >
        {MOBILE_PRIMARY_TABS.map((item) => {
          const Icon = item.icon;
          const showDot = item.to === '/app/risiko' && unreadAlertCount > 0;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/app'}
              className={({ isActive }) =>
                `relative flex min-h-[58px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[10.5px] font-medium transition-transform active:scale-95 ${
                  isActive
                    ? 'font-semibold text-[var(--primary-text)]'
                    : 'text-[var(--foreground-muted)]'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-4 top-0 h-[2.5px] rounded-full bg-[var(--primary)]"
                    />
                  )}
                  <span
                    className={`flex h-7 w-11 items-center justify-center rounded-full transition-colors ${
                      isActive ? 'bg-[var(--primary-soft)]' : ''
                    }`}
                  >
                    <Icon className="h-[19px] w-[19px]" aria-hidden="true" />
                  </span>
                  <span className="truncate">{item.shortLabel}</span>
                  {showDot && (
                    <span className="absolute right-3 top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--danger)] px-1 text-[10px] font-bold text-white tabular-nums">
                      {unreadAlertCount}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          aria-expanded={moreOpen}
          aria-label="Menu navigasi lainnya"
          className={`flex min-h-[58px] cursor-pointer flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[10.5px] font-medium transition-transform active:scale-95 ${
            moreOpen ? 'font-semibold text-[var(--primary-text)]' : 'text-[var(--foreground-muted)]'
          }`}
        >
          <span
            className={`flex h-7 w-11 items-center justify-center rounded-full transition-colors ${
              moreOpen ? 'bg-[var(--primary-soft)]' : ''
            }`}
          >
            <MoreHorizontal className="h-[19px] w-[19px]" aria-hidden="true" />
          </span>
          <span>Lainnya</span>
        </button>
      </nav>

      {/* Mobile "Lainnya" Bottom Sheet (Portaled for Full-Viewport Backdrop) */}
      {moreOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-testid="mobile-more-backdrop"
            className="fixed inset-0 z-[100] flex h-dvh w-screen items-end bg-[var(--backdrop)] lg:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Menu navigasi lainnya"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setMoreOpen(false);
            }}
          >
            <div className="mg-safe-bottom mg-scrollbar-none max-h-[85dvh] w-full overflow-y-auto rounded-t-[22px] border-t border-[var(--border)] bg-[var(--surface)] px-4 pb-4 pt-2.5 shadow-[var(--shadow-modal)]">
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--border-strong)]" aria-hidden="true" />
              <div className="mb-3 flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5">
                <p className="text-sm font-semibold text-[var(--foreground)]">Menu MarginGuard</p>
                <button
                  type="button"
                  onClick={() => setMoreOpen(false)}
                  aria-label="Tutup menu"
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-[var(--surface-muted)] text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <ul className="space-y-1">
                {[
                  NAV_ITEMS[4]!,
                  NAV_ITEMS[7]!,
                  NAV_ITEMS[2]!,
                  NAV_ITEMS[3]!,
                  NAV_ITEMS[8]!,
                  NAV_ITEMS[9]!,
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.to}>
                      <button
                        type="button"
                        onClick={() => {
                          setMoreOpen(false);
                          navigate(item.to);
                        }}
                        className="flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-3 rounded-[12px] px-3 py-2 text-left text-sm font-medium text-[var(--foreground)] hover:bg-[var(--surface-muted)]"
                      >
                        <span className="flex items-center gap-3">
                          <Icon
                            className="h-4 w-4 text-[var(--foreground-muted)]"
                            aria-hidden="true"
                          />
                          <span>{item.label}</span>
                        </span>
                        <ChevronRight className="h-4 w-4 text-[var(--foreground-subtle)]" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
                {!isSingleCloudBusinessMode && (
                  <li className="border-t border-[var(--border-subtle)] pt-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        navigate('/onboarding');
                      }}
                      className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-[12px] bg-[var(--primary-soft)] px-3 py-2 text-sm font-semibold text-[var(--primary-text)] hover:opacity-90"
                    >
                      + Buat Profil Usaha Baru
                    </button>
                  </li>
                )}
              </ul>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
