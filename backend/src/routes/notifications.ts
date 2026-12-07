import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  extractBearerToken,
  type SupabaseBackendService,
  type VerifiedAuthUser,
} from '../services/supabaseAuth.js';
import type { NotificationStore } from '../services/notificationRepository.js';
import {
  hashPushEndpoint,
  validatePushEndpointUrl,
  type WebPushDispatcher,
} from '../services/pushService.js';

export interface CreateNotificationsRouterOptions {
  supabaseService: SupabaseBackendService;
  store: NotificationStore;
  pushDispatcher: WebPushDispatcher;
  verifyUserOverride?: (token: string) => Promise<VerifiedAuthUser | null>;
  verifyBusinessOwnershipOverride?: (userId: string, businessId: string) => Promise<boolean>;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PreferencesBodySchema = z.object({
  businessId: z.string().regex(UUID_REGEX, 'ID usaha tidak valid.'),
  pushEnabled: z.boolean().optional(),
  priceAlertEnabled: z.boolean().optional(),
  hppRiskEnabled: z.boolean().optional(),
  marginRiskEnabled: z.boolean().optional(),
  cooldownHours: z.number().int().min(1).max(168).optional(),
});

const SubscribeBodySchema = z.object({
  businessId: z.string().regex(UUID_REGEX, 'ID usaha tidak valid.'),
  subscription: z.object({
    endpoint: z.string().min(20).max(2048),
    keys: z.object({
      p256dh: z.string().min(20).max(256),
      auth: z.string().min(12).max(128),
    }),
  }),
  platform: z.enum(['android', 'ios', 'desktop', 'unknown']).optional().default('unknown'),
});

const UnsubscribeBodySchema = z.object({
  endpoint: z.string().min(20).max(2048).optional(),
  allDevices: z.boolean().optional().default(false),
});

const MarkReadBodySchema = z.object({
  notificationId: z.string().regex(UUID_REGEX, 'ID notifikasi tidak valid.'),
});

const MarkAllReadBodySchema = z.object({
  businessId: z.string().regex(UUID_REGEX, 'ID usaha tidak valid.'),
});

const TestNotificationBodySchema = z.object({
  businessId: z.string().regex(UUID_REGEX, 'ID usaha tidak valid.'),
});

export function createNotificationsRouter(options: CreateNotificationsRouterOptions): Router {
  const router = Router();
  const { supabaseService, store, pushDispatcher } = options;

  // Never allow public/shared caching of user notification endpoints (Section 11)
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, private');
    next();
  });

  async function requireAuthUser(req: Request, res: Response): Promise<VerifiedAuthUser | null> {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({
        error: {
          code: 'UNAUTHORIZED',
          message: 'Sesi masuk diperlukan untuk mengelola notifikasi usaha.',
          retryable: false,
        },
      });
      return null;
    }

    const user = options.verifyUserOverride
      ? await options.verifyUserOverride(token)
      : await supabaseService.verifyAccessToken(token);

    if (!user?.id) {
      res.status(401).json({
        error: {
          code: 'INVALID_SESSION',
          message: 'Sesi masuk tidak valid atau sudah kedaluwarsa.',
          retryable: false,
        },
      });
      return null;
    }
    return user;
  }

  async function requireBusinessOwner(
    userId: string,
    businessId: string,
    res: Response
  ): Promise<boolean> {
    const owns = options.verifyBusinessOwnershipOverride
      ? await options.verifyBusinessOwnershipOverride(userId, businessId)
      : await supabaseService.verifyBusinessOwnership(userId, businessId);
    if (!owns) {
      res.status(403).json({
        error: {
          code: 'FORBIDDEN_BUSINESS_ACCESS',
          message: 'Akses ditolak: usaha yang diminta bukan milik akun Anda.',
          retryable: false,
        },
      });
      return false;
    }
    return true;
  }

  // Public VAPID configuration (exposes ONLY public key, never private key!)
  router.get('/config', (_req, res) => {
    res.json({
      pushConfigured: pushDispatcher.configured,
      vapidPublicKey: pushDispatcher.publicKey || null,
    });
  });

  // List notifications, unread count, preferences, and active device count
  router.get('/', async (req, res, next) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user) return;
      const businessId = typeof req.query.businessId === 'string' ? req.query.businessId.trim() : '';
      if (!UUID_REGEX.test(businessId)) {
        res.status(400).json({
          error: {
            code: 'INVALID_BUSINESS_ID',
            message: 'Parameter businessId tidak valid.',
            retryable: false,
          },
        });
        return;
      }
      if (!(await requireBusinessOwner(user.id, businessId, res))) return;

      const [notifList, preferences, subs] = await Promise.all([
        store.listNotifications(user.id, businessId, 30),
        store.getPreferences(user.id, businessId),
        store.listActiveSubscriptions(user.id, businessId),
      ]);

      res.json({
        items: notifList.items,
        unreadCount: notifList.unreadCount,
        preferences,
        activeDeviceCount: subs.length,
        pushConfigured: pushDispatcher.configured,
      });
    } catch (err) {
      next(err);
    }
  });

  // Update notification preferences
  router.put('/preferences', async (req, res, next) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user) return;
      const parsed = PreferencesBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: {
            code: 'INVALID_PREFERENCES',
            message: parsed.error.issues[0]?.message ?? 'Pengaturan notifikasi tidak valid.',
            retryable: false,
          },
        });
        return;
      }
      if (!(await requireBusinessOwner(user.id, parsed.data.businessId, res))) return;

      const preferences = await store.upsertPreferences(user.id, parsed.data.businessId, {
        pushEnabled: parsed.data.pushEnabled,
        priceAlertEnabled: parsed.data.priceAlertEnabled,
        hppRiskEnabled: parsed.data.hppRiskEnabled,
        marginRiskEnabled: parsed.data.marginRiskEnabled,
        cooldownHours: parsed.data.cooldownHours,
      });
      res.json({ ok: true, preferences });
    } catch (err) {
      next(err);
    }
  });

  // Register/refresh Web Push subscription for current device (with SSRF protection!)
  router.post('/subscriptions', async (req, res, next) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user) return;
      const parsed = SubscribeBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: {
            code: 'INVALID_SUBSCRIPTION',
            message: parsed.error.issues[0]?.message ?? 'Data langganan push tidak valid.',
            retryable: false,
          },
        });
        return;
      }
      if (!(await requireBusinessOwner(user.id, parsed.data.businessId, res))) return;

      const endpointCheck = validatePushEndpointUrl(parsed.data.subscription.endpoint);
      if (!endpointCheck.ok) {
        res.status(400).json({
          error: {
            code: 'INVALID_PUSH_ENDPOINT',
            message: endpointCheck.reason,
            retryable: false,
          },
        });
        return;
      }

      const ua = req.header('user-agent')?.slice(0, 200) ?? null;
      const saved = await store.upsertSubscription({
        userId: user.id,
        businessId: parsed.data.businessId,
        endpoint: endpointCheck.url,
        endpointHash: endpointCheck.endpointHash,
        p256dh: parsed.data.subscription.keys.p256dh,
        authSecret: parsed.data.subscription.keys.auth,
        userAgent: ua,
        platform: parsed.data.platform,
      });

      await store.upsertPreferences(user.id, parsed.data.businessId, { pushEnabled: true });

      res.status(201).json({
        ok: true,
        subscriptionId: saved.id,
        platform: saved.platform,
      });
    } catch (err) {
      next(err);
    }
  });

  // Unsubscribe device (also invoked on logout so previous user never receives push on shared device)
  router.delete('/subscriptions', async (req, res, next) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user) return;
      const parsed = UnsubscribeBodySchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({
          error: {
            code: 'INVALID_UNSUBSCRIBE',
            message: 'Permintaan nonaktifkan notifikasi tidak valid.',
            retryable: false,
          },
        });
        return;
      }

      let deactivated = 0;
      if (parsed.data.allDevices) {
        deactivated = await store.deactivateAllForUser(user.id);
      } else if (parsed.data.endpoint) {
        deactivated = await store.deactivateSubscription(
          user.id,
          hashPushEndpoint(parsed.data.endpoint.trim())
        );
      }
      res.json({ ok: true, deactivated });
    } catch (err) {
      next(err);
    }
  });

  // Mark single notification read
  router.post('/read', async (req, res, next) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user) return;
      const parsed = MarkReadBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: {
            code: 'INVALID_NOTIFICATION_ID',
            message: 'ID notifikasi tidak valid.',
            retryable: false,
          },
        });
        return;
      }
      const ok = await store.markRead(user.id, parsed.data.notificationId);
      res.json({ ok });
    } catch (err) {
      next(err);
    }
  });

  // Mark all notifications read for user's business
  router.post('/read-all', async (req, res, next) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user) return;
      const parsed = MarkAllReadBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: {
            code: 'INVALID_BUSINESS_ID',
            message: 'ID usaha tidak valid.',
            retryable: false,
          },
        });
        return;
      }
      if (!(await requireBusinessOwner(user.id, parsed.data.businessId, res))) return;
      const marked = await store.markAllRead(user.id, parsed.data.businessId);
      res.json({ ok: true, marked });
    } catch (err) {
      next(err);
    }
  });

  // Send privacy-safe test notification to active user's registered devices
  router.post('/test', async (req, res, next) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user) return;
      const parsed = TestNotificationBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: {
            code: 'INVALID_BUSINESS_ID',
            message: 'ID usaha tidak valid.',
            retryable: false,
          },
        });
        return;
      }
      if (!(await requireBusinessOwner(user.id, parsed.data.businessId, res))) return;

      const { notification } = await store.createNotificationIdempotent({
        userId: user.id,
        businessId: parsed.data.businessId,
        category: 'test',
        severity: 'info',
        title: 'MarginGuard — Notifikasi Percobaan',
        body: 'Perangkat Anda sudah terhubung dengan peringatan perubahan harga bahan dan risiko margin.',
        targetUrl: '/app/risiko',
        dedupKey: `test:${parsed.data.businessId}:${Date.now()}`,
        cooldownUntil: null,
        metadata: { kind: 'manual_test' },
      });

      const activeSubs = await store.listActiveSubscriptions(user.id, parsed.data.businessId);
      let sent = 0;
      let expired = 0;
      let failed = 0;

      if (pushDispatcher.configured && activeSubs.length > 0) {
        for (const sub of activeSubs) {
          const result = await pushDispatcher.send(
            {
              id: sub.id,
              endpoint: sub.endpoint,
              p256dh: sub.p256dh,
              authSecret: sub.authSecret,
            },
            {
              title: notification.title,
              body: notification.body,
              url: notification.targetUrl,
              tag: 'marginguard-test',
              category: 'test',
            }
          );

          await store.recordDeliveryAttempt({
            notificationId: notification.id,
            subscriptionId: sub.id,
            userId: user.id,
            status: result.status,
            httpStatus: result.httpStatus,
            errorCode: result.errorCode,
          });

          if (result.status === 'sent') {
            sent++;
            await store.recordSubscriptionSuccess(sub.id);
          } else if (result.status === 'expired') {
            expired++;
            await store.markSubscriptionExpired(sub.id, result.errorCode ?? 'EXPIRED');
          } else if (result.status === 'failed') {
            failed++;
            await store.recordSubscriptionFailure(sub.id, result.errorCode ?? 'PUSH_FAILED');
          }
        }
      }

      res.json({
        ok: true,
        notification,
        delivery: {
          pushConfigured: pushDispatcher.configured,
          activeDevices: activeSubs.length,
          sent,
          expired,
          failed,
        },
        message: !pushDispatcher.configured
          ? 'Notifikasi tercatat di Pusat Notifikasi aplikasi. Kunci VAPID backend belum dikonfigurasi sehingga push perangkat belum dikirim.'
          : activeSubs.length === 0
            ? 'Notifikasi tercatat di aplikasi, tetapi belum ada perangkat aktif yang berlangganan push.'
            : sent > 0
              ? `Notifikasi percobaan berhasil dikirim ke ${sent} perangkat aktif.`
              : 'Notifikasi percobaan gagal terkirim ke perangkat. Coba aktifkan ulang notifikasi perangkat.',
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
