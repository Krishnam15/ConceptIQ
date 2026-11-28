import { Router } from 'express';
import type { Request, Response } from 'express';
import {
  env,
  getIntegrationReadiness,
  getPersistenceStatus,
} from '../config/env.ts';

const healthRouter = Router();

healthRouter.get('/', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');

  res.status(200).json({
    status: 'ok',
    service: 'ConceptIQ API',
    message: 'Backend is operational',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    environment: env.nodeEnv,
    runtime: `Node.js ${process.version}`,
    integrations: getIntegrationReadiness(),
    persistence: getPersistenceStatus(),
  });
});

export { healthRouter };
