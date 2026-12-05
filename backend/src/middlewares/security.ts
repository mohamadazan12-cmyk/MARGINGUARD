import type { NextFunction, Request, Response } from 'express';

export interface RateLimiterOptions {
  windowMs: number;
  maxPerIp: number;
  maxGlobal: number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Bounded in-memory rate limiter with per-IP + global quota cap (Section 21, T44).
 */
export function createRateLimiter(options: RateLimiterOptions) {
  const ipBuckets = new Map<string, Bucket>();
  let globalBucket: Bucket = { count: 0, resetAt: Date.now() + options.windowMs };

  const middleware = (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    if (now > globalBucket.resetAt) {
      globalBucket = { count: 0, resetAt: now + options.windowMs };
    }

    if (globalBucket.count >= options.maxGlobal) {
      const retryAfterSec = Math.max(1, Math.ceil((globalBucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: {
          code: 'GLOBAL_RATE_LIMIT',
          message: 'Kuota permintaan server sementara tercapai. Silakan coba beberapa saat lagi.',
          retryable: true,
        },
      });
      return;
    }

    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    let bucket = ipBuckets.get(ip);
    if (!bucket || now > bucket.resetAt) {
      if (ipBuckets.size >= 1000) {
        const oldest = ipBuckets.keys().next().value;
        if (oldest !== undefined) ipBuckets.delete(oldest);
      }
      bucket = { count: 0, resetAt: now + options.windowMs };
      ipBuckets.set(ip, bucket);
    }

    if (bucket.count >= options.maxPerIp) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Terlalu banyak permintaan dari perangkat Anda. Coba lagi sebentar lagi.',
          retryable: true,
        },
      });
      return;
    }

    bucket.count += 1;
    globalBucket.count += 1;
    next();
  };

  const reset = () => {
    ipBuckets.clear();
    globalBucket = { count: 0, resetAt: Date.now() + options.windowMs };
  };

  return Object.assign(middleware, { reset });
}

/**
 * Global in-flight concurrency limiter for expensive AI calls (Section 21).
 */
export function createConcurrencyLimiter(maxConcurrent: number) {
  let active = 0;

  const middleware = (req: Request, res: Response, next: NextFunction): void => {
    // Only bound POST analyze requests, never block lightweight GET /health
    if (req.method !== 'POST') {
      next();
      return;
    }

    if (active >= maxConcurrent) {
      res.setHeader('Retry-After', '5');
      res.status(429).json({
        error: {
          code: 'CONCURRENCY_LIMIT_EXCEEDED',
          message: 'Server sedang memproses beberapa permintaan analisis AI sekaligus. Coba lagi beberapa detik lagi.',
          retryable: true,
        },
      });
      return;
    }

    active += 1;
    let released = false;
    const release = () => {
      if (!released) {
        released = true;
        active = Math.max(0, active - 1);
      }
    };

    res.on('finish', release);
    res.on('close', release);
    next();
  };

  return Object.assign(middleware, {
    getActiveCount: () => active,
  });
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  const errObj = err as { type?: string; status?: number; statusCode?: number };

  if (errObj?.type === 'entity.too.large' || errObj?.status === 413 || errObj?.statusCode === 413) {
    res.status(413).json({
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Ukuran permintaan melebihi batas maksimum yang diizinkan (32 KB).',
        retryable: false,
      },
    });
    return;
  }

  if (errObj?.type === 'entity.parse.failed' || errObj?.status === 400) {
    res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Body permintaan bukan JSON yang valid.',
        retryable: false,
      },
    });
    return;
  }

  // Never leak stack traces, keys, headers, or raw user payloads
  res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Terjadi kesalahan internal pada server.',
      retryable: true,
    },
  });
}
