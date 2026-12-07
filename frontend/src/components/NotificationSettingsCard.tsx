import { useCallback, useEffect, useState } from 'react';
import { Bell, BellOff, BellRing, Send } from 'lucide-react';
import { useOptionalAuth } from '../auth/AuthProvider';
import { useApp } from '../app/AppProvider';
import {
  getActiveSwRegistration,
  getPwaState,
  urlBase64ToUint8Array,
} from '../lib/pwa';
import {
  fetchNotificationConfig,
  fetchNotificationsFeed,
  registerPushSubscriptionApi,
  sendTestNotificationApi,
  unregisterPushSubscriptionApi,
  updateNotificationPreferencesApi,
  type NotificationPreferenceDto,
} from '../services/apiClient';
import { Button, Card, InlineAlert, StatusBadge } from './ui';

export const DEMO_NOTIF_SIMULATE_EVENT = 'marginguard:demo-notification-simulate';

function detectSubscriptionPlatform(): 'android' | 'ios' | 'desktop' | 'unknown' {
  const { isAndroid, isIos } = getPwaState();
  if (isIos) return 'ios';
  if (isAndroid) return 'android';
  if (typeof navigator !== 'undefined' && /Windows|Macintosh|Linux/i.test(navigator.userAgent)) {
    return 'desktop';
  }
  return 'unknown';
}

export function NotificationSettingsCard({
  onFeedback,
}: {
  onFeedback?: (tone: 'success' | 'error' | 'info' | 'warning', message: string) => void;
}) {
  const { activeBusiness, cloudBusinessId } = useApp();
  const auth = useOptionalAuth();
  const pwa = getPwaState();

  const isCloudBusiness = Boolean(
    auth?.isAuthenticated &&
      activeBusiness &&
      activeBusiness.mode !== 'demo' &&
      activeBusiness.id === cloudBusinessId
  );

  const pushApiSupported =
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window;

  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );
  const [pushConfigured, setPushConfigured] = useState(false);
  const [vapidPublicKey, setVapidPublicKey] = useState<string | null>(null);
  const [deviceSubscribed, setDeviceSubscribed] = useState(false);
  const [activeDeviceCount, setActiveDeviceCount] = useState(0);
  const [prefs, setPrefs] = useState<NotificationPreferenceDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const loadNotificationState = useCallback(async () => {
    setStatusError(null);
    const cfg = await fetchNotificationConfig().catch(() => ({
      pushConfigured: false,
      vapidPublicKey: null,
    }));
    setPushConfigured(cfg.pushConfigured);
    setVapidPublicKey(cfg.vapidPublicKey);

    if (pushApiSupported) {
      setPermission(Notification.permission);
      try {
        const reg = await navigator.serviceWorker.getRegistration('/');
        const existingSub = await reg?.pushManager?.getSubscription();
        setDeviceSubscribed(Boolean(existingSub));
      } catch {
        setDeviceSubscribed(false);
      }
    }

    if (isCloudBusiness && activeBusiness) {
      try {
        const feed = await fetchNotificationsFeed(activeBusiness.id);
        setPrefs(feed.preferences);
        setActiveDeviceCount(feed.activeDeviceCount);
        setPushConfigured(feed.pushConfigured);
      } catch {
        // Non-fatal if migration 0005 not yet applied or backend offline
      }
    }
  }, [activeBusiness, isCloudBusiness, pushApiSupported]);

  useEffect(() => {
    void loadNotificationState();
  }, [loadNotificationState]);

  const handleActivatePush = async () => {
    if (!activeBusiness || !isCloudBusiness) return;
    setStatusError(null);

    if (pwa.isIos && !pwa.isStandalone) {
      setStatusError(
        'Di iOS (iPhone/iPad), pasang MarginGuard ke Layar Utama lewat Safari terlebih dahulu sebelum mengaktifkan notifikasi perangkat.'
      );
      return;
    }

    if (!pushApiSupported) {
      setStatusError('Browser perangkat ini belum mendukung Web Push Notification.');
      return;
    }

    if (!pushConfigured || !vapidPublicKey) {
      setStatusError(
        'Layanan push perangkat belum diaktifkan di server (kunci VAPID belum dikonfigurasi). Anda tetap dapat melihat peringatan di Radar Risiko.'
      );
      return;
    }

    setBusy(true);
    try {
      // Permission is requested ONLY after explicit user button click (Section 6)
      const perm = await Notification.requestPermission();
      setPermission(perm);

      if (perm !== 'granted') {
        setStatusError(
          perm === 'denied'
            ? 'Izin notifikasi ditolak di browser. Aktifkan kembali lewat pengaturan situs browser untuk menerima peringatan.'
            : 'Izin notifikasi belum diberikan. Tekan tombol aktifkan kembali kapan saja.'
        );
        return;
      }

      const reg = await getActiveSwRegistration();
      if (!reg) {
        setStatusError('Service Worker belum siap pada browser ini. Muat ulang halaman lalu coba lagi.');
        return;
      }

      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        });
      }

      const json = sub.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        setStatusError('Data langganan push browser tidak lengkap. Coba nonaktifkan lalu aktifkan ulang.');
        return;
      }

      await registerPushSubscriptionApi({
        businessId: activeBusiness.id,
        subscription: {
          endpoint: json.endpoint,
          keys: {
            p256dh: json.keys.p256dh,
            auth: json.keys.auth,
          },
        },
        platform: detectSubscriptionPlatform(),
      });

      setDeviceSubscribed(true);
      await loadNotificationState();
      onFeedback?.('success', 'Notifikasi perangkat berhasil diaktifkan untuk usaha Anda.');
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : 'Gagal mengaktifkan notifikasi perangkat.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDeactivatePush = async () => {
    if (!activeBusiness || !isCloudBusiness) return;
    setBusy(true);
    setStatusError(null);
    try {
      if (pushApiSupported) {
        const reg = await navigator.serviceWorker.getRegistration('/');
        const sub = await reg?.pushManager?.getSubscription();
        if (sub) {
          await unregisterPushSubscriptionApi({ endpoint: sub.endpoint });
          await sub.unsubscribe().catch(() => {});
        }
      }
      await updateNotificationPreferencesApi({
        businessId: activeBusiness.id,
        pushEnabled: false,
      });
      setDeviceSubscribed(false);
      await loadNotificationState();
      onFeedback?.('info', 'Notifikasi perangkat dinonaktifkan untuk perangkat ini.');
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : 'Gagal menonaktifkan notifikasi perangkat.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePref = async (
    key: 'priceAlertEnabled' | 'hppRiskEnabled' | 'marginRiskEnabled',
    value: boolean
  ) => {
    if (!activeBusiness || !isCloudBusiness) return;
    const prev = prefs;
    setPrefs((curr) => (curr ? { ...curr, [key]: value } : curr));
    try {
      const updated = await updateNotificationPreferencesApi({
        businessId: activeBusiness.id,
        [key]: value,
      });
      setPrefs(updated);
      onFeedback?.('success', 'Preferensi notifikasi berhasil disimpan.');
    } catch (err) {
      setPrefs(prev);
      onFeedback?.(
        'error',
        err instanceof Error ? err.message : 'Gagal menyimpan preferensi notifikasi.'
      );
    }
  };

  const handleSendTest = async () => {
    if (!activeBusiness || !isCloudBusiness) return;
    setTesting(true);
    setStatusError(null);
    try {
      const res = await sendTestNotificationApi(activeBusiness.id);
      window.dispatchEvent(new CustomEvent('marginguard:notifications-updated'));
      onFeedback?.(
        res.delivery && res.delivery.sent > 0 ? 'success' : 'info',
        res.message
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengirim notifikasi percobaan.';
      setStatusError(msg);
      onFeedback?.('error', msg);
    } finally {
      setTesting(false);
    }
  };

  const handleDemoSimulation = () => {
    window.dispatchEvent(new CustomEvent(DEMO_NOTIF_SIMULATE_EVENT));
    onFeedback?.(
      'info',
      'Simulasi: Notifikasi peringatan harga bahan ditambahkan ke lonceng notifikasi (khusus Mode Demo, tidak mengirim push usaha asli).'
    );
  };

  if (!activeBusiness) return null;

  const isIosNeedsHomeScreen = pwa.isIos && !pwa.isStandalone;

  return (
    <Card className="space-y-4" data-testid="notification-settings-card">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-[var(--primary-soft-border)] bg-[var(--primary-soft)] text-[var(--primary-text)]">
            <Bell className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-[var(--foreground)]">
              Notifikasi Peringatan Harga &amp; Margin
            </h2>
            <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">
              Terima peringatan saat harga bahan acuan naik signifikan atau berpotensi menekan HPP
              dan margin produk Anda (tanpa menampilkan angka omzet/laba sensitif di layar kunci).
            </p>
          </div>
        </div>
        {!isCloudBusiness ? (
          <StatusBadge tone="demo">Mode Demo — Simulasi</StatusBadge>
        ) : deviceSubscribed && prefs?.pushEnabled ? (
          <StatusBadge tone="success">Aktif ({activeDeviceCount} perangkat)</StatusBadge>
        ) : permission === 'denied' ? (
          <StatusBadge tone="danger">Izin Ditolak</StatusBadge>
        ) : (
          <StatusBadge tone="neutral">Nonaktif</StatusBadge>
        )}
      </div>

      {!isCloudBusiness ? (
        <div className="space-y-3 rounded-[14px] border border-[var(--border)] bg-[var(--surface-muted)] p-3.5 text-xs">
          <p className="text-[var(--foreground-secondary)]">
            Notifikasi perangkat (Web Push) hanya aktif untuk akun <strong>Usaha Saya</strong> yang
            masuk dengan Google agar tidak pernah mencampur data simulasi dengan usaha asli.
          </p>
          <Button
            size="sm"
            variant="secondary"
            onClick={handleDemoSimulation}
            data-testid="btn-demo-simulate-notification"
          >
            <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
            Simulasi Notifikasi dalam Aplikasi (Simulasi)
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          {isIosNeedsHomeScreen && (
            <InlineAlert tone="warning" title="Khusus iPhone / iPad (iOS)">
              Untuk menerima notifikasi di iOS 16.4+, pasang MarginGuard ke{' '}
              <strong>Layar Utama (Add to Home Screen)</strong> melalui Safari terlebih dahulu, lalu
              buka dari ikon tersebut.
            </InlineAlert>
          )}

          {!pushApiSupported && !isIosNeedsHomeScreen && (
            <InlineAlert tone="warning">
              Browser ini belum mendukung Web Push Notification. Peringatan tetap tersedia di ikon
              lonceng aplikasi dan halaman Radar Risiko.
            </InlineAlert>
          )}

          {permission === 'denied' && (
            <InlineAlert tone="danger" title="Izin Notifikasi Browser Diblokir">
              Anda sebelumnya menolak izin notifikasi. Buka ikon gembok / pengaturan situs di bilah
              alamat browser, ubah izin <strong>Notifikasi</strong> menjadi{' '}
              <strong>Izinkan</strong>, lalu muat ulang halaman.
            </InlineAlert>
          )}

          {!pushConfigured && pushApiSupported && !isIosNeedsHomeScreen && (
            <InlineAlert tone="info">
              Kunci VAPID Web Push belum dikonfigurasi pada server backend. Pusat notifikasi dalam
              aplikasi tetap siap digunakan.
            </InlineAlert>
          )}

          {statusError && (
            <InlineAlert tone="danger" data-testid="notification-settings-error">
              {statusError}
            </InlineAlert>
          )}

          {/* Primary Device Activation Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {deviceSubscribed && prefs?.pushEnabled ? (
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => void handleDeactivatePush()}
                data-testid="btn-disable-push"
              >
                <BellOff className="h-3.5 w-3.5" aria-hidden="true" />
                {busy ? 'Memproses...' : 'Nonaktifkan Notifikasi Perangkat'}
              </Button>
            ) : (
              <Button
                size="sm"
                disabled={busy || !pushApiSupported || isIosNeedsHomeScreen}
                onClick={() => void handleActivatePush()}
                data-testid="btn-enable-push"
              >
                <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
                {busy ? 'Mengaktifkan...' : 'Aktifkan Notifikasi Perangkat'}
              </Button>
            )}

            <Button
              size="sm"
              variant="secondary"
              disabled={testing}
              onClick={() => void handleSendTest()}
              data-testid="btn-send-test-notification"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {testing ? 'Mengirim...' : 'Kirim Notifikasi Percobaan'}
            </Button>
          </div>

          {/* Category Preferences */}
          <div className="space-y-2.5 rounded-[14px] border border-[var(--border)] bg-[var(--surface-muted)] p-3.5 text-xs text-[var(--foreground-secondary)]">
            <p className="font-semibold text-[var(--foreground)]">Jenis Peringatan Aktif</p>
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={prefs?.priceAlertEnabled ?? true}
                onChange={(e) => void handleTogglePref('priceAlertEnabled', e.target.checked)}
                data-testid="toggle-pref-price"
              />
              <span>
                <strong className="text-[var(--foreground)]">Peringatan Harga Bahan</strong> —
                memberi tahu saat harga acuan pasar (PIHPS) bahan usaha Anda meningkat signifikan.
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={prefs?.hppRiskEnabled ?? true}
                onChange={(e) => void handleTogglePref('hppRiskEnabled', e.target.checked)}
                data-testid="toggle-pref-hpp"
              />
              <span>
                <strong className="text-[var(--foreground)]">Peringatan Risiko HPP</strong> —
                memproyeksikan potensi kenaikan biaya produksi resep tanpa mengubah HPP aktual
                secara otomatis.
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={prefs?.marginRiskEnabled ?? true}
                onChange={(e) => void handleTogglePref('marginRiskEnabled', e.target.checked)}
                data-testid="toggle-pref-margin"
              />
              <span>
                <strong className="text-[var(--foreground)]">Peringatan Margin</strong> — mendeteksi
                produk yang proyeksi marginnya berpotensi tertekan atau turun di bawah target.
              </span>
            </label>
          </div>
        </div>
      )}
    </Card>
  );
}
