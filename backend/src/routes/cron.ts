import crypto from 'node:crypto';
import { Router, type Request } from 'express';
import type { FoodPriceAdapter } from '../adapters/foodPriceAdapter.js';
import type { NotificationStore } from '../services/notificationRepository.js';
import type { WebPushDispatcher } from '../services/pushService.js';
import { runScheduledPriceAlertJob } from '../services/priceAlertWorker.js';

export interface CreateCronRouterOptions {
  cronSecret: string;
  store: NotificationStore;
  foodPriceAdapter: FoodPriceAdapter;
  pushDispatcher: WebPushDispatcher;
  nowFn?: () => number;
}

function timingSafeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function extractCronToken(req: Request): string | null {
  const headerToken = req.header('x-cron-secret')?.trim();
  if (headerToken) return headerToken;
  const auth = req.header('authorization')?.trim();
  if (auth && /^Bearer\s+.+$/i.test(auth)) {
    return auth.replace(/^Bearer\s+/i, '').trim();
  }
  return null;
}

export function createCronRouter(options: CreateCronRouterOptions): Router {
  const router = Router();
  let running = false;

  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, private');
    next();
  });

  router.post('/price-alerts', async (req, res, next) => {
    try {
      // Fail-closed: reject all invocations unless CRON_SECRET (>= 16 chars) is configured
      if (!options.cronSecret || options.cronSecret.length < 16) {
        res.status(503).json({
          error: {
            code: 'CRON_NOT_CONFIGURED',
            message: 'Endpoint cron internal belum dikonfigurasi (CRON_SECRET belum aktif).',
            retryable: false,
          },
        });
        return;
      }

      const provided = extractCronToken(req);
      if (!provided || !timingSafeEquals(provided, options.cronSecret)) {
        res.status(401).json({
          error: {
            code: 'CRON_UNAUTHORIZED',
            message: 'Kredensial cron internal tidak valid.',
            retryable: false,
          },
        });
        return;
      }

      if (running) {
        res.status(409).json({
          error: {
            code: 'CRON_ALREADY_RUNNING',
            message: 'Pekerjaan pemantauan harga sedang berjalan.',
            retryable: true,
          },
        });
        return;
      }

      running = true;
      try {
        const summary = await runScheduledPriceAlertJob({
          store: options.store,
          foodPriceAdapter: options.foodPriceAdapter,
          pushDispatcher: options.pushDispatcher,
          nowFn: options.nowFn,
        });
        res.status(200).json({ ok: true, summary });
      } finally {
        running = false;
      }
    } catch (err) {
      next(err);
    }
  });

  return router;
}
