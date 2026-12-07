import { Router } from 'express';
import type { FoodPriceAdapter } from '../adapters/foodPriceAdapter.js';
import {
  HistoryQuerySchema,
  LatestQuerySchema,
  RegionsQuerySchema,
} from '../schemas/market.js';

export function createMarketRouter(adapter: FoodPriceAdapter): Router {
  const router = Router();

  router.get('/catalog', async (req, res, next) => {
    try {
      const forceRefresh = req.query.refresh === 'true';
      const envelope = await adapter.getCatalog(forceRefresh);
      const isUnavailable = envelope.meta.status === 'unavailable';
      res.setHeader(
        'Cache-Control',
        isUnavailable ? 'no-store' : 'public, max-age=60, stale-while-revalidate=300'
      );
      res.status(isUnavailable ? 503 : 200).json(envelope);
    } catch (err) {
      next(err);
    }
  });

  router.get('/regions', async (req, res, next) => {
    try {
      const parsed = RegionsQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        res.status(400).json({
          error: {
            code: 'INVALID_QUERY',
            message: 'Parameter wilayah tidak valid.',
            retryable: false,
          },
        });
        return;
      }

      const rawLevel = parsed.data.level;
      const level: 'province' | 'city' | undefined =
        rawLevel === 'province' || rawLevel === 'provinsi'
          ? 'province'
          : rawLevel === 'city' || rawLevel === 'kabupaten_kota'
            ? 'city'
            : undefined;

      const envelope = await adapter.getRegions({
        level,
        province: parsed.data.province,
        forceRefresh: parsed.data.refresh === 'true',
      });
      const isUnavailable = envelope.meta.status === 'unavailable';
      res.setHeader(
        'Cache-Control',
        isUnavailable ? 'no-store' : 'public, max-age=300, stale-while-revalidate=600'
      );
      res.status(isUnavailable ? 503 : 200).json(envelope);
    } catch (err) {
      next(err);
    }
  });

  router.get('/latest', async (req, res, next) => {
    try {
      const parsed = LatestQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        res.status(400).json({
          error: {
            code: 'INVALID_QUERY',
            message: parsed.error.issues[0]?.message ?? 'Parameter commodityId/regionKey tidak valid.',
            retryable: false,
          },
        });
        return;
      }

      const envelope = await adapter.getLatest(
        parsed.data.commodityId,
        parsed.data.regionKey,
        parsed.data.refresh === 'true'
      );
      // 200 when observation exists (live/cached/stale) or clean unavailable envelope for missing city
      // Return 503 only when upstream error left no fallback suggestion and no data
      const statusCode =
        envelope.meta.status === 'unavailable' && !envelope.meta.fallbackSuggestion ? 503 : 200;
      res.status(statusCode).json(envelope);
    } catch (err) {
      next(err);
    }
  });

  router.get('/history', async (req, res, next) => {
    try {
      const parsed = HistoryQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        res.status(400).json({
          error: {
            code: 'INVALID_QUERY',
            message: parsed.error.issues[0]?.message ?? 'Parameter riwayat tidak valid.',
            retryable: false,
          },
        });
        return;
      }

      const envelope = await adapter.getHistory(
        parsed.data.commodityId,
        parsed.data.regionKey,
        parsed.data.days as 7 | 30 | 90,
        parsed.data.refresh === 'true'
      );
      const statusCode =
        envelope.meta.status === 'unavailable' && !envelope.meta.fallbackSuggestion ? 503 : 200;
      res.status(statusCode).json(envelope);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
