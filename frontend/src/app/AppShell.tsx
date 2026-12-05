import React, { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bot,
  Calculator,
  ChefHat,
  LayoutDashboard,
  MoreHorizontal,
  Package,
  RotateCcw,
  Settings,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from './AppProvider';
import { Button, StatusBadge } from '../components/ui';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'Ringkasan' | 'Operasional' | 'Analisis' | 'Pengaturan';
  badge?: number;
}

export function AppShell() {
  const {
    activeBusiness,
    state,
    unreadAlertsCount,
    selectBusiness,
    quarantinedNotice,
    dismissQuarantineNotice,
    storageConflictNotice,
    dismissStorageConflict,
    toasts,
    dismissToast,
  } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  if (!activeBusiness) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center shadow-xs">
          <h1 className="text-lg font-bold text-slate-900">Belum ada profil usaha aktif</h1>
          <p className="mt-2 text-sm text-slate-600">
            Pilih profil demo atau buat usaha baru untuk mulai menghitung HPP dan memantau risiko margin.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Button onClick={() => navigate('/onboarding')}>Setup Usaha Baru</Button>
            <Button variant="secondary" onClick={() => navigate('/')}>
              Ke Beranda / Demo
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const navItems: NavItem[] = [
    { to: '/app', label: 'Dashboard', icon: LayoutDashboard, group: 'Ringkasan' },
    { to: '/app/bahan', label: 'Bahan & Pembelian', icon: Package, group: 'Operasional' },
    { to: '/app/produk', label: 'Produk & Resep', icon: ChefHat, group: 'Operasional' },
    { to: '/app/keuangan', label: 'Keuangan', icon: Wallet, group: 'Operasional' },
    { to: '/app/pasar', label: 'Harga Pangan', icon: TrendingUp, group: 'Analisis' },
    {
      to: '/app/risiko',
      label: 'Profit Risk Radar',
      icon: AlertTriangle,
      group: 'Analisis',
      badge: unreadAlertsCount > 0 ? unreadAlertsCount : undefined,
    },
    { to: '/app/simulasi', label: 'Decision Simulator', icon: Calculator, group: 'Analisis' },
    { to: '/app/asisten', label: 'AI Analyst', icon: Bot, group: 'Analisis' },
    { to: '/app/pengaturan', label: 'Pengaturan', icon: Settings, group: 'Pengaturan' },
  ];

  const groups: NavItem['group'][] = ['Ringkasan', 'Operasional', 'Analisis', 'Pengaturan'];

  return (
    <div className="min-h-screen bg-slate-50 pb-20 lg:flex lg:pb-0">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-slate-200 lg:bg-white">
        <div className="border-b border-slate-200 p-4">
          <Link to="/" className="flex items-center gap-2 text-emerald-800">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-700 text-sm font-bold text-white">
              MG
            </span>
            <div>
              <p className="text-sm font-bold leading-tight">MarginGuard 2.0</p>
              <p className="text-[11px] text-slate-500">Proteksi Margin UMKM</p>
            </div>
          </Link>

          {/* Profile switcher */}
          <div className="mt-3">
            <label htmlFor="desktop-profile-switcher" className="block text-[11px] font-medium text-slate-500">
              Profil Usaha Aktif
            </label>
            <select
              id="desktop-profile-switcher"
              value={activeBusiness.id}
              onChange={(e) => {
                if (e.target.value === '__new__') {
                  navigate('/onboarding');
                  return;
                }
                selectBusiness(e.target.value);
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-800"
            >
              {state.businesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.mode === 'demo' && b.name.includes('(Demo)')
                    ? b.name
                    : `${b.name} ${b.mode === 'demo' ? '(Demo)' : '(Lokal)'}`}
                </option>
              ))}
              <option value="__new__">+ Buat Profil Usaha Baru...</option>
            </select>
          </div>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto p-3" aria-label="Navigasi utama">
          {groups.map((grp) => (
            <div key={grp}>
              <p className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {grp}
              </p>
              <ul className="mt-1.5 space-y-0.5">
                {navItems
                  .filter((item) => item.group === grp)
                  .map((item) => {
                    const Icon = item.icon;
                    return (
                      <li key={item.to}>
                        <NavLink
                          to={item.to}
                          end={item.to === '/app'}
                          className={({ isActive }) =>
                            `flex min-h-[40px] items-center justify-between rounded-lg px-2.5 py-2 text-sm font-medium transition-colors ${
                              isActive
                                ? 'bg-emerald-50 text-emerald-800'
                                : 'text-slate-700 hover:bg-slate-100'
                            }`
                          }
                        >
                          <span className="flex items-center gap-2.5">
                            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>{item.label}</span>
                          </span>
                          {item.badge !== undefined && (
                            <span
                              data-testid="sidebar-risk-badge"
                              className="rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white"
                            >
                              {item.badge}
                            </span>
                          )}
                        </NavLink>
                      </li>
                    );
                  })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="border-t border-slate-200 p-3 text-[11px] text-slate-500">
          Penyimpanan lokal browser. Data tidak tersinkron antar perangkat.
        </div>
      </aside>

      {/* Main content area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Persistent Demo Banner (F01.1) */}
        {activeBusiness.mode === 'demo' && (
          <div
            data-testid="demo-mode-banner"
            className="flex flex-wrap items-center justify-between gap-2 border-b border-violet-200 bg-violet-50 px-4 py-2 text-xs text-violet-900"
          >
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone="demo">Mode Demo — Data Simulasi</StatusBadge>
              <span>
                Anda sedang melihat profil <strong>{activeBusiness.name}</strong> (data sintetis, bukan transaksi nyata).
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Link
                to="/app/pengaturan"
                className="inline-flex items-center gap-1 font-medium text-violet-800 underline hover:text-violet-950"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset / Ganti Profil
              </Link>
            </div>
          </div>
        )}

        {/* Mobile Top Header */}
        <header className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5 lg:hidden">
          <Link to="/app" className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-emerald-700 text-xs font-bold text-white">
              MG
            </span>
            <span className="truncate text-sm font-bold text-slate-900">
              {activeBusiness.name}
            </span>
          </Link>
          <select
            aria-label="Ganti profil usaha"
            value={activeBusiness.id}
            onChange={(e) => {
              if (e.target.value === '__new__') {
                navigate('/onboarding');
                return;
              }
              selectBusiness(e.target.value);
            }}
            className="max-w-[160px] rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-medium text-slate-800"
          >
            {state.businesses.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
            <option value="__new__">+ Usaha Baru</option>
          </select>
        </header>

        {/* System notices (corrupt quarantine / multi-tab conflict) */}
        {quarantinedNotice && (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-2">
              <span>{quarantinedNotice}</span>
              <button
                type="button"
                onClick={dismissQuarantineNotice}
                className="font-semibold underline"
              >
                Tutup
              </button>
            </div>
          </div>
        )}

        {storageConflictNotice && (
          <div className="border-b border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-blue-900">
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-2">
              <span>{storageConflictNotice}</span>
              <button
                type="button"
                onClick={dismissStorageConflict}
                className="font-semibold underline"
              >
                Tutup
              </button>
            </div>
          </div>
        )}

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>

      {/* Mobile Bottom Navigation (max 5 items per PRD Section 5) */}
      <nav
        aria-label="Navigasi seluler"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-slate-200 bg-white lg:hidden"
      >
        <NavLink
          to="/app"
          end
          className={({ isActive }) =>
            `flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              isActive ? 'text-emerald-700' : 'text-slate-600'
            }`
          }
        >
          <LayoutDashboard className="h-5 w-5" aria-hidden="true" />
          <span>Dashboard</span>
        </NavLink>
        <NavLink
          to="/app/produk"
          className={({ isActive }) =>
            `flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              isActive || location.pathname === '/app/bahan' ? 'text-emerald-700' : 'text-slate-600'
            }`
          }
        >
          <ChefHat className="h-5 w-5" aria-hidden="true" />
          <span>Produk</span>
        </NavLink>
        <NavLink
          to="/app/risiko"
          className={({ isActive }) =>
            `relative flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              isActive ? 'text-emerald-700' : 'text-slate-600'
            }`
          }
        >
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          <span>Risiko</span>
          {unreadAlertsCount > 0 && (
            <span className="absolute right-3 top-1.5 rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white">
              {unreadAlertsCount}
            </span>
          )}
        </NavLink>
        <NavLink
          to="/app/keuangan"
          className={({ isActive }) =>
            `flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              isActive ? 'text-emerald-700' : 'text-slate-600'
            }`
          }
        >
          <Wallet className="h-5 w-5" aria-hidden="true" />
          <span>Keuangan</span>
        </NavLink>
        <button
          type="button"
          onClick={() => setMobileMoreOpen(true)}
          className="flex min-h-[56px] cursor-pointer flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-slate-600"
        >
          <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
          <span>Lainnya</span>
        </button>
      </nav>

      {/* Mobile "Lainnya" Sheet */}
      {mobileMoreOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end bg-slate-900/40 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu lainnya"
        >
          <div className="w-full rounded-t-2xl bg-white p-4 pb-6 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Menu Lainnya</h2>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                aria-label="Tutup menu"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[
                { to: '/app/bahan', label: 'Bahan & Pembelian', icon: Package },
                { to: '/app/pasar', label: 'Harga Pangan', icon: TrendingUp },
                { to: '/app/simulasi', label: 'Decision Simulator', icon: Calculator },
                { to: '/app/asisten', label: 'AI Analyst', icon: Bot },
                { to: '/app/pengaturan', label: 'Pengaturan', icon: Settings },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.to}
                    type="button"
                    onClick={() => {
                      setMobileMoreOpen(false);
                      navigate(item.to);
                    }}
                    className="flex min-h-[48px] items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-left text-sm font-medium text-slate-800 hover:bg-slate-50"
                  >
                    <Icon className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Toast Container (aria-live polite) */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed right-4 top-4 z-50 flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2"
      >
        {toasts.map((t) => {
          const toneCls = {
            success: 'border-emerald-300 bg-emerald-50 text-emerald-900',
            error: 'border-red-300 bg-red-50 text-red-900',
            warning: 'border-amber-300 bg-amber-50 text-amber-900',
            info: 'border-blue-300 bg-blue-50 text-blue-900',
          }[t.tone];
          return (
            <div
              key={t.id}
              className={`pointer-events-auto flex items-start justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-medium shadow-md ${toneCls}`}
            >
              <span>{t.message}</span>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                aria-label="Tutup notifikasi"
                className="shrink-0 opacity-70 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
