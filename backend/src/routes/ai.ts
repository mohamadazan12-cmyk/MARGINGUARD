import { Router } from 'express';
import type { AiProviderAdapter } from '../adapters/aiProvider.js';
import { AiAnalyzeRequestSchema } from '../schemas/ai.js';

export function createAiRouter(aiAdapter: AiProviderAdapter): Router {
  const router = Router();

  // Reports local/cached health state without wasting external AI quota (Section 17)
  router.get('/health', (_req, res) => {
    res.json(aiAdapter.getHealthStatus());
  });

  router.post('/analyze', async (req, res, next) => {
    const startMs = Date.now();
    try {
      const parsed = AiAnalyzeRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: {
            code: 'INVALID_AI_REQUEST',
            message:
              parsed.error.issues[0]?.message ??
              'Konteks analisis tidak valid atau melebihi batas field yang diizinkan.',
            retryable: false,
          },
        });
        return;
      }

      const result = await aiAdapter.analyze(parsed.data);
      const durationMs = Date.now() - startMs;

      // Non-sensitive observability only (kind, mode, provider, duration — NEVER keys/headers/question/context!)
      if (process.env.NODE_ENV !== 'test') {
        console.info(
          `[ai.analyze] kind=${parsed.data.kind} mode=${result.mode} provider=${result.provider ?? 'none'} durationMs=${durationMs}`
        );
      }

      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
