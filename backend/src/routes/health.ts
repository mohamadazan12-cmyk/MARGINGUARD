import { Router } from 'express';
import { APP_VERSION } from '../config/env.js';
import type { FoodPriceAdapter } from '../adapters/foodPriceAdapter.js';
import type { AiProviderAdapter } from '../adapters/aiProvider.js';

export function createHealthRouter(
  foodPriceAdapter: FoodPriceAdapter,
  aiAdapter: AiProviderAdapter
): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    const aiHealth = aiAdapter.getHealthStatus();
    const marketStatus = foodPriceAdapter.getEndpointStatuses();

    res.json({
      status: 'ok',
      ready: true,
      appVersion: APP_VERSION,
      timestamp: new Date().toISOString(),
      market: {
        provider: 'pihps_aggregator',
        configured: Boolean(marketStatus.baseUrl),
        endpoints: {
          catalog: marketStatus.catalog,
          latest: marketStatus.latest,
          history: marketStatus.history,
        },
      },
      ai: {
        enabled: aiHealth.enabled,
        configured: aiHealth.configured,
        providerMode: aiHealth.providerMode,
        status: aiHealth.status,
        model: aiHealth.model,
        lastVerifiedAt: aiHealth.lastVerifiedAt,
        lastLatencyMs: aiHealth.lastLatencyMs,
      },
    });
  });

  return router;
}
