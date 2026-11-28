import express from 'express';
import type { Express, NextFunction, Request, Response } from 'express';
import { env } from './config/env.ts';
import { apiErrorHandler, apiNotFoundHandler } from './middleware/errorHandler.ts';
import { createRateLimiter } from './middleware/rateLimit.ts';
import { adaptiveRouter } from './routes/adaptive.routes.ts';
import { assessmentRouter } from './routes/assessment.routes.ts';
import { healthRouter } from './routes/health.ts';

export function createExpressApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  // Trust the first proxy hop (Google Cloud Run / GCP Load Balancer) for accurate client IP & protocol.
  app.set('trust proxy', 1);

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (env.isProduction) {
      res.setHeader(
        'Strict-Transport-Security',
        'max-age=31536000; includeSubDomains',
      );
    }
    next();
  });

  const geminiGenerateRateLimiter = createRateLimiter({
    windowMs: env.rateLimit.windowMs,
    maxRequests: env.rateLimit.maxRequests,
  });

  // Protect public Gemini generation routes without throttling read/submission traffic.
  // Allow larger JSON payloads strictly on /api/assessment/generate for optional PDF reference uploads
  // (up to 10 MB total raw PDF bytes ≈ 13.4 MB base64 + JSON metadata).
  app.post(
    '/api/assessment/generate',
    geminiGenerateRateLimiter,
    express.json({ limit: '16mb' }),
  );
  app.post('/api/adaptive/generate', geminiGenerateRateLimiter);

  // Strict 100kb JSON payload cap for all remaining routes
  app.use(express.json({ limit: '100kb' }));

  // REST API routes
  app.use('/api/health', healthRouter);
  app.use('/api/assessment', assessmentRouter);
  app.use('/api/adaptive', adaptiveRouter);

  // Scoped 404 and error handling for all /api/* routes
  app.use('/api', apiNotFoundHandler);
  app.use('/api', apiErrorHandler);

  return app;
}
