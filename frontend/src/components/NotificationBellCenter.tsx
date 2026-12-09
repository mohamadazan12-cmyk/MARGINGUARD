import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, ChevronRight, X } from 'lucide-react';
import { useOptionalAuth } from '../auth/AuthProvider';
import { useApp } from '../app/AppProvider';
import {
  fetchNotificationsFeed,
  markAllNotificationsReadApi,
  markNotificationReadApi,
  type NotificationItemDto,
} from '../services/apiClient';
import { DEMO_NOTIF_SIMULATE_EVENT } from './NotificationSettingsCard';
import { StatusBadge } from './ui';

function categoryLabel(cat: NotificationItemDto['category'], isSim?: boolean): string {
  if (isSim) return 'Simulasi';
  switch (cat) {
    case 'ingredient_price':
      return 'Harga Bahan';
    case 'hpp_risk':
      return 'Risiko HPP';
    case 'margin_risk':
      return 'Risiko Margin';
    case 'test':
      return 'Percobaan';
    default:
      return 'Sistem';
  }
}

export function NotificationBellCenter() {
  const { activeBusiness, cloudBusinessId, pushToast } = useApp();
  const auth = useOptionalAuth();
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [cloudItems, setCloudItems] = useState<NotificationItemDto[]>([]);
  const [cloudUnread, setCloudUnread] = useState(0);
  const [demoItems, setDemoItems] = useState<NotificationItemDto[]>([]);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const isCloudBusiness = Boolean(
    auth?.isAuthenticated &&
      activeBusiness &&
      activeBusiness.mode !== 'demo' &&
      activeBusiness.id === cloudBusinessId
  );

  const refreshCloud = useCallback(async () => {
    if (!isCloudBusiness || !activeBusiness) {
      setCloudItems([]);
      setCloudUnread(0);
      return;
    }
    try {
      const feed = await fetchNotificationsFeed(activeBusiness.id);
      setCloudItems(feed.items);
      setCloudUnread(feed.unreadCount);
    } catch {
      // Keep UI quiet when offline or migration 0005 not yet applied
    }
  }, [activeBusiness, isCloudBusiness]);

  useEffect(() => {
    void refreshCloud();
  }, [refreshCloud]);

  useEffect(() => {
    const onUpdated = () => {
      void refreshCloud();
    };
    const onDemoSim = () => {
      const nowIso = new Date().toISOString();
      const simItem: NotificationItemDto = {
        id: `demo-sim-${Date.now()}`,
        userId: 'demo',
        businessId: activeBusiness?.id ?? 'demo-putra',
        category: 'ingredient_price',
        severity: 'warning',
        title: 'MarginGuard — Peringatan Harga Bahan (Simulasi)',
        body: 'Harga acuan salah satu bahan usaha simulasi meningkat. Periksa potensi dampaknya di Radar Risiko.',
        targetUrl: '/app/risiko',
        isRead: false,
        readAt: null,
        createdAt: nowIso,
        isSimulation: true,
      };
      setDemoItems((prev) => [simItem, ...prev].slice(0, 15));
    };
    window.addEventListener('marginguard:notifications-updated', onUpdated);
    window.addEventListener(DEMO_NOTIF_SIMULATE_EVENT, onDemoSim);
    return () => {
      window.removeEventListener('marginguard:notifications-updated', onUpdated);
      window.removeEventListener(DEMO_NOTIF_SIMULATE_EVENT, onDemoSim);
    };
  }, [activeBusiness?.id, refreshCloud]);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!activeBusiness) return null;

  const items = isCloudBusiness ? cloudItems : demoItems;
  const unreadCount = isCloudBusiness
    ? cloudUnread
    : demoItems.filter((item) => !item.isRead).length;

  const handleOpenItem = async (item: NotificationItemDto) => {
    setOpen(false);
    if (!item.isRead) {
      if (isCloudBusiness) {
        setCloudItems((prev) =>
          prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n))
        );
        setCloudUnread((c) => Math.max(0, c - 1));
        void markNotificationReadApi(item.id).catch(() => {});
      } else {
        setDemoItems((prev) =>
          prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n))
        );
      }
    }
    const target = item.targetUrl.startsWith('/app') ? item.targetUrl : '/app/risiko';
    navigate(target);
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0) return;
    if (isCloudBusiness) {
      setCloudItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setCloudUnread(0);
      try {
        await markAllNotificationsReadApi(activeBusiness.id);
        pushToast('info', 'Semua notifikasi ditandai sudah dibaca.');
      } catch {
        pushToast('error', 'Gagal memperbarui status notifikasi di server.');
        void refreshCloud();
      }
    } else {
      setDemoItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      pushToast('info', 'Semua notifikasi ditandai sudah dibaca.');
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((prev) => {
            const next = !prev;
            if (next && isCloudBusiness) void refreshCloud();
            return next;
          });
        }}
        aria-label="Pusat Notifikasi"
        aria-expanded={open}
        data-testid="btn-notification-bell"
        className="relative flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--foreground-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
      >
        <Bell className="h-[17px] w-[17px]" aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            data-testid="notification-bell-badge"
            className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--danger)] px-1 text-[10px] font-bold text-white tabular-nums"
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Pusat Notifikasi MarginGuard"
          data-testid="notification-center-popover"
          className="fixed left-3 right-3 top-16 z-50 max-h-[75dvh] overflow-hidden rounded-[18px] border border-[var(--border-strong)] bg-[var(--surface-elevated)] shadow-[var(--shadow-modal)] sm:absolute sm:left-auto sm:right-0 sm:top-11 sm:w-[360px]"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
            <div>
              <p className="text-sm font-semibold text-[var(--foreground)]">Notifikasi</p>
              <p className="text-[11px] text-[var(--foreground-muted)]">
                {unreadCount > 0 ? `${unreadCount} belum dibaca` : 'Semua notifikasi sudah dibaca'}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void handleMarkAllRead()}
                  data-testid="btn-mark-all-notifications-read"
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[var(--surface-muted)] px-2.5 py-1 text-[11px] font-semibold text-[var(--primary-text)] hover:bg-[var(--surface-hover)]"
                >
                  <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Tandai semua dibaca
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Tutup panel notifikasi"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[var(--foreground-muted)] hover:bg-[var(--surface-muted)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="max-h-[55dvh] overflow-y-auto divide-y divide-[var(--border-subtle)]">
            {items.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-[var(--foreground-muted)]">
                <p className="font-medium text-[var(--foreground-secondary)]">
                  Belum ada notifikasi baru
                </p>
                <p className="mt-1">
                  Atur peringatan harga bahan dan notifikasi perangkat melalui menu Pengaturan.
                </p>
              </div>
            ) : (
              items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void handleOpenItem(item)}
                  className={`flex w-full cursor-pointer items-start justify-between gap-2.5 px-4 py-3 text-left transition-colors hover:bg-[var(--surface-hover)] ${
                    !item.isRead ? 'bg-[var(--primary-soft)]/30' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {!item.isRead && (
                        <span
                          aria-label="Belum dibaca"
                          className="h-2 w-2 shrink-0 rounded-full bg-[var(--primary)]"
                        />
                      )}
                      <StatusBadge
                        tone={
                          item.isSimulation
                            ? 'demo'
                            : item.severity === 'critical'
                              ? 'danger'
                              : item.severity === 'warning'
                                ? 'warning'
                                : 'info'
                        }
                      >
                        {categoryLabel(item.category, item.isSimulation)}
                      </StatusBadge>
                      <span className="text-[10.5px] text-[var(--foreground-subtle)]">
                        {new Date(item.createdAt).toLocaleTimeString('id-ID', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-[var(--foreground)]">{item.title}</p>
                    <p className="text-[11.5px] leading-relaxed text-[var(--foreground-secondary)]">
                      {item.body}
                    </p>
                  </div>
                  <ChevronRight
                    className="mt-1 h-4 w-4 shrink-0 text-[var(--foreground-subtle)]"
                    aria-hidden="true"
                  />
                </button>
              ))
            )}
          </div>

          <div className="border-t border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 py-2 text-right">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigate('/app/pengaturan');
              }}
              className="cursor-pointer text-[11px] font-semibold text-[var(--primary-text)] hover:underline"
            >
              Kelola Pengaturan Notifikasi →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
