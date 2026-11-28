import type { NextFunction, Request, Response } from 'express';

interface RateLimitBucket {
  count: number;
  resetAtMs: number;
}

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  maxTrackedClients?: number;
  message?: string;
}

const DEFAULT_MAX_TRACKED_CLIENTS = 5_000;

function resolveClientKey(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

/**
 * Dependency-free bounded in-memory fixed-window rate limiter.
 * Intended to protect public AI generation endpoints per Cloud Run instance.
 * For multi-instance deployments, complement with Cloud Armor or shared-store rate limiting.
 */
export function createRateLimiter(options: RateLimiterOptions) {
  const {
    windowMs,
    maxRequests,
    maxTrackedClients = DEFAULT_MAX_TRACKED_CLIENTS,
    message = 'Too many assessment generation requests. Please wait a moment and try again.',
  } = options;

  const buckets = new Map<string, RateLimitBucket>();

  const pruneExpired = (nowMs: number): void => {
    for (const [key, bucket] of buckets.entries()) {
      if (bucket.resetAtMs <= nowMs) {
        buckets.delete(key);
      }
    }
  };

  return (req: Request, res: Response, next: NextFunction): void => {
    const nowMs = Date.now();
    const key = resolveClientKey(req);

    if (buckets.size >= maxTrackedClients) {
      pruneExpired(nowMs);
      while (buckets.size >= maxTrackedClients) {
        const oldestKey = buckets.keys().next().value;
        if (!oldestKey) {
          break;
        }
        buckets.delete(oldestKey);
      }
    }

    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAtMs <= nowMs) {
      bucket = {
        count: 0,
        resetAtMs: nowMs + windowMs,
      };
      buckets.set(key, bucket);
    }

    bucket.count += 1;

    const remaining = Math.max(0, maxRequests - bucket.count);
    const resetSeconds = Math.max(1, Math.ceil((bucket.resetAtMs - nowMs) / 1000));

    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(bucket.resetAtMs / 1000)));

    if (bucket.count > maxRequests) {
      res.setHeader('Retry-After', String(resetSeconds));
      res.status(429).json({
        status: 'error',
        error: 'Too Many Requests',
        message,
      });
      return;
    }

    next();
  };
}
