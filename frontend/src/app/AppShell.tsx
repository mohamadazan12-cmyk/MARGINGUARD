import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bot,
  Calculator,
  ChefHat,
  LayoutDashboard,
  MoreHorizontal,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Settings,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from './AppProvider';
import { InlineAlert, StatusBadge } from '../components/ui';

interface NavItem {
  to: string;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  section: 'primary' | 'operational' | 'footer';
}

const NAV_ITEMS: NavItem[] = [
  { to: '/app', label: 'Dashboard', shortLabel: 'Dashboard', icon: LayoutDashboard, section: 'primary' },
  { to: '/app/risiko', label: 'Profit Risk Radar', shortLabel: 'Risiko', icon: AlertTriangle, section: 'primary' },
  { to: '/app/simulasi', label: 'Decision Simulator', shortLabel: 'Simulasi', icon: Calculator, section: 'primary' },
  { to: '/app/asisten', label: 'MarginGuard AI', shortLabel: 'AI', icon: Bot, section: 'primary' },
  { to: '/app/bahan', label: 'Bahan & Pembelian', shortLabel: 'Bahan', icon: Package, section: 'operational' },
  { to: '/app/produk', label: 'Produk & Resep', shortLabel: 'Produk', icon: ChefHat, section: 'operational' },
  { to: '/app/keuangan', label: 'Keuangan', shortLabel: 'Keuangan', icon: Wallet, section: 'operational' },
  { to: '/app/pasar', label: 'Harga Pangan', shortLabel: 'Pasar', icon: TrendingUp, section: 'operational' },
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

function formatBusinessOptionLabel(name: string, mode: 'demo' | 'local'): string {
  if (mode === 'demo') {
    return name.toLowerCase().includes('(demo)') ? name : `${name} (Demo)`;
  }
  return `${name} (Lokal)`;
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
    toasts,
    dismissToast,
    quarantinedNotice,
    dismissQuarantineNotice,
    storageConflictNotice,
    dismissStorageConflict,
  } = useApp();
  const [moreOpen, setMoreOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(readSidebarCollapsed);
  const navigate = useNavigate();
  const location = useLocation();

  const unreadAlertCount = activeAlerts.filter((a) => a.status === 'unread').length;

  useEffect(() => {
    setMoreOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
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
            `relative flex min-h-[38px] items-center rounded-[10px] text-[13.5px] transition-colors duration-150 ${
              sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-3'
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
            <span className="rounded-full bg-[var(--danger)] px-1.5 py-0.5 text-[10.5px] font-semibold text-white tabular-nums">
              {unreadAlertCount}
            </span>
          )}
          {sidebarCollapsed && showBadge && (
            <span
              aria-label={`${unreadAlertCount} risiko baru`}
              className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[var(--danger)]"
            />
          )}
        </NavLink>
      </li>
    );
  };

  return (
    <div className="flex min-h-dvh flex-col bg-transparent text-[var(--foreground)] lg:flex-row">
      {/* Compact Editorial Desktop Sidebar (Master Reference Proportions: 232px / 68px) */}
      <aside
        aria-label="Navigasi utama"
        data-collapsed={sidebarCollapsed ? 'true' : 'false'}
        className={`hidden shrink-0 flex-col border-r border-[var(--border)] bg-[var(--sidebar-bg)] transition-[width] duration-200 lg:sticky lg:top-0 lg:flex lg:h-dvh ${
          sidebarCollapsed ? 'w-[68px]' : 'w-[232px]'
        }`}
      >
        {/* Brand Masthead */}
        <div
          className={`flex h-15 items-center ${
            sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <button
            type="button"
            onClick={() => navigate('/')}
            title="MarginGuard 2.0 — Beranda"
            className="flex min-w-0 cursor-pointer items-center gap-2.5 text-left"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-[var(--primary)] text-xs font-bold tracking-tight text-[var(--primary-foreground)] shadow-[var(--shadow-xs)]">
              MG
            </span>
            {!sidebarCollapsed && (
              <span className="truncate text-[15px] font-semibold tracking-[-0.02em] text-[var(--foreground)]">
                MarginGuard
              </span>
            )}
          </button>

          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label="Ciutkan sidebar"
              title="Ciutkan sidebar"
              data-testid="btn-toggle-sidebar"
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[8px] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
            >
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Expand button when collapsed */}
        {sidebarCollapsed && (
          <div className="flex justify-center pb-2">
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label="Perluas sidebar"
              title="Perluas sidebar"
              data-testid="btn-toggle-sidebar"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-[8px] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
            >
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Primary & Operational Navigation */}
        <nav
          className={`flex-1 overflow-y-auto py-2 ${
            sidebarCollapsed ? 'space-y-3 px-2' : 'space-y-5 px-3'
          }`}
        >
          <ul className="space-y-1">
            {NAV_ITEMS.filter((n) => n.section === 'primary').map(renderDesktopNavLink)}
          </ul>

          <div>
            {!sidebarCollapsed && (
              <p className="mb-1.5 px-3 text-[11px] font-medium tracking-wide text-[var(--foreground-subtle)]">
                Operasional
              </p>
            )}
            <ul className="space-y-1">
              {NAV_ITEMS.filter((n) => n.section === 'operational').map(renderDesktopNavLink)}
            </ul>
          </div>
        </nav>

        {/* Bottom-Docked Utility & Active Profile Switcher (Master Reference Footer Anchor) */}
        <div className="border-t border-[var(--border-subtle)] p-3">
          <ul className="space-y-1">
            {NAV_ITEMS.filter((n) => n.section === 'footer').map(renderDesktopNavLink)}
          </ul>

          {!sidebarCollapsed ? (
            <div className="mt-3 rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-2.5 shadow-[var(--shadow-xs)]">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--primary-soft)] text-[11px] font-semibold text-[var(--primary-text)]">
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
                        {formatBusinessOptionLabel(b.name, b.mode)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <p className="mt-1.5 truncate border-t border-[var(--border-subtle)] pt-1.5 text-[10.5px] text-[var(--foreground-subtle)]">
                {activeBusiness.type} • Tersimpan lokal
              </p>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => navigate('/app/pengaturan')}
              title={`Profil aktif: ${activeBusiness.name}`}
              aria-label={`Profil aktif: ${activeBusiness.name}`}
              className="mx-auto mt-2.5 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[11px] font-semibold text-[var(--primary-text)] shadow-[var(--shadow-xs)]"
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
            <button
              type="button"
              onClick={() => navigate('/app/pengaturan')}
              className="inline-flex cursor-pointer items-center gap-1 font-semibold underline decoration-current/50 underline-offset-2 hover:opacity-80"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset / Ganti Profil
            </button>
          </div>
        )}

        {/* Compact Mobile Top Header */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-3.5 lg:hidden">
          <button
            type="button"
            onClick={() => navigate('/')}
            aria-label="Ke halaman beranda MarginGuard"
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-[9px] bg-[var(--primary)] text-xs font-bold text-[var(--primary-foreground)]"
          >
            MG
          </button>
          <select
            aria-label="Ganti profil usaha"
            value={activeBusiness.id}
            onChange={(e) => selectBusiness(e.target.value)}
            className="mg-select min-h-[38px] max-w-[240px] flex-1 px-2.5 py-1.5 text-xs font-medium"
          >
            {state.businesses.map((b) => (
              <option key={b.id} value={b.id}>
                {formatBusinessOptionLabel(b.name, b.mode)}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => navigate('/app/pengaturan')}
            aria-label="Buka Pengaturan dan Tampilan"
            className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-[9px] text-[var(--foreground-secondary)] hover:bg-[var(--surface-muted)]"
          >
            <Settings className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>
        </header>

        {/* Relocated Toast Stack (Desktop bottom-right, Mobile above bottom nav) */}
        {toasts.length > 0 && (
          <div
            aria-live="polite"
            data-testid="app-toast-stack"
            className="pointer-events-none fixed bottom-20 left-3.5 right-3.5 z-50 flex flex-col gap-2 sm:left-auto sm:right-5 sm:w-full sm:max-w-md lg:bottom-5"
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
              return (
                <div
                  key={t.id}
                  role="status"
                  data-testid="app-toast"
                  className={`pointer-events-auto flex items-center justify-between gap-3 rounded-[12px] border border-[var(--border-strong)] border-l-[4px] bg-[var(--surface-elevated)] px-4 py-3 text-sm text-[var(--foreground)] shadow-[var(--shadow-md)] ${toneBorder}`}
                >
                  <span className="leading-snug">{t.message}</span>
                  <button
                    type="button"
                    onClick={() => dismissToast(t.id)}
                    aria-label="Tutup notifikasi"
                    className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[var(--foreground-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Full-Width Proportional Workspace Container */}
        <main className="mx-auto w-full max-w-[1680px] flex-1 space-y-5 px-4 py-5 pb-24 sm:px-6 lg:px-7 lg:py-6 lg:pb-10 xl:px-9">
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
        className="mg-safe-bottom fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-[var(--border)] bg-[var(--surface)] lg:hidden"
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
                `relative flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 py-1.5 text-[11px] font-medium transition-colors ${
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
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  <span className="truncate">{item.shortLabel}</span>
                  {showDot && (
                    <span className="absolute right-3 top-2 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--danger)] px-1 text-[10px] font-bold text-white tabular-nums">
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
          className={`flex min-h-[56px] cursor-pointer flex-col items-center justify-center gap-1 px-1 py-1.5 text-[11px] font-medium ${
            moreOpen ? 'font-semibold text-[var(--primary-text)]' : 'text-[var(--foreground-muted)]'
          }`}
        >
          <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
          <span>Lainnya</span>
        </button>
      </nav>

      {/* Mobile "Lainnya" Bottom Sheet */}
      {moreOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-[var(--backdrop)] lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu navigasi lainnya"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMoreOpen(false);
          }}
        >
          <div className="mg-safe-bottom w-full rounded-t-[18px] border-t border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-modal)]">
            <div className="mb-3 flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5">
              <p className="text-sm font-semibold text-[var(--foreground)]">Menu MarginGuard</p>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Tutup menu"
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-[9px] text-[var(--foreground-muted)] hover:bg-[var(--surface-muted)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <ul className="space-y-1">
              {[NAV_ITEMS[4]!, NAV_ITEMS[7]!, NAV_ITEMS[2]!, NAV_ITEMS[3]!, NAV_ITEMS[8]!].map(
                (item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.to}>
                      <button
                        type="button"
                        onClick={() => {
                          setMoreOpen(false);
                          navigate(item.to);
                        }}
                        className="flex min-h-[44px] w-full cursor-pointer items-center gap-3 rounded-[10px] px-3 py-2 text-left text-sm font-medium text-[var(--foreground)] hover:bg-[var(--surface-muted)]"
                      >
                        <Icon
                          className="h-4 w-4 text-[var(--foreground-muted)]"
                          aria-hidden="true"
                        />
                        <span>{item.label}</span>
                      </button>
                    </li>
                  );
                }
              )}
              <li className="border-t border-[var(--border-subtle)] pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    navigate('/onboarding');
                  }}
                  className="flex min-h-[44px] w-full cursor-pointer items-center gap-3 rounded-[10px] px-3 py-2 text-left text-sm font-semibold text-[var(--primary-text)] hover:bg-[var(--primary-soft)]"
                >
                  + Buat Profil Usaha Baru
                </button>
              </li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
