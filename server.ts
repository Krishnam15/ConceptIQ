import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createExpressApp } from './server/app.ts';
import { env } from './server/config/env.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot =
  path.basename(__dirname) === 'dist-server'
    ? path.resolve(__dirname, '..')
    : __dirname;
const SHUTDOWN_TIMEOUT_MS = 10_000;

function validateProductionStartup(distIndexPath: string): void {
  const missing: string[] = [];

  if (!fs.existsSync(distIndexPath)) {
    missing.push(
      `Frontend build artifact missing at ${distIndexPath}. Run "npm run build" before starting in production.`,
    );
  }

  if (!env.secrets.geminiApiKey) {
    missing.push(
      'GEMINI_API_KEY is required in production. Inject it via Cloud Run Secret Manager or environment variables.',
    );
  }

  if (missing.length > 0) {
    throw new Error(`Production startup check failed:\n- ${missing.join('\n- ')}`);
  }
}

async function startServer(): Promise<void> {
  const app = createExpressApp();
  let viteServer: { close: () => Promise<void> } | null = null;

  if (!env.isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    viteServer = vite;
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(projectRoot, 'dist');
    const indexHtmlPath = path.join(distDir, 'index.html');
    validateProductionStartup(indexHtmlPath);

    app.use(
      express.static(distDir, {
        index: false,
        setHeaders(res, filePath) {
          const normalizedPath = filePath.replace(/\\/g, '/');
          if (normalizedPath.includes('/assets/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      }),
    );

    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(indexHtmlPath);
    });
  }

  const server = app.listen(env.port, '0.0.0.0', () => {
    console.log(
      `ConceptIQ server running at http://0.0.0.0:${env.port} (${env.nodeEnv})`,
    );
  });

  // Keep-alive slightly above Cloud Run / GCP Load Balancer 60s idle timeout to prevent 502 races.
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  let shuttingDown = false;
  const shutdown = (signal: NodeJS.Signals): void => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    console.log(`Received ${signal}. Gracefully shutting down ConceptIQ server...`);

    const forceTimer = setTimeout(() => {
      console.error('Forced shutdown after graceful close timeout.');
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    forceTimer.unref();

    server.close(async (closeError?: Error) => {
      if (viteServer) {
        try {
          await viteServer.close();
        } catch {
          // Ignore dev middleware close errors during shutdown
        }
      }

      clearTimeout(forceTimer);
      if (closeError) {
        console.error('Error while closing HTTP server:', closeError.message);
        process.exit(1);
      }

      console.log('ConceptIQ server stopped cleanly.');
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error('Failed to start ConceptIQ server:', message);
  process.exit(1);
});
