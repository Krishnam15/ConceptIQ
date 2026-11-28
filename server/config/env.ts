import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_PORT = 3000;
const DEFAULT_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const DEFAULT_RATE_LIMIT_MAX_REQUESTS = 20;

function parsePositiveInt(
  rawValue: string | undefined,
  fallback: number,
  min = 1,
  max = Number.MAX_SAFE_INTEGER,
): number {
  if (!rawValue) {
    return fallback;
  }

  const parsed = Number.parseInt(rawValue, 10);
  if (Number.isNaN(parsed) || parsed < min || parsed > max) {
    return fallback;
  }

  return parsed;
}

function readSecret(name: string): string {
  const value = process.env[name];
  if (!value) {
    return '';
  }

  const trimmed = value.trim();
  // Treat placeholder template values as unconfigured
  if (trimmed === '' || trimmed.startsWith('MY_')) {
    return '';
  }

  return trimmed;
}

function hasFirebaseAppletConfig(): boolean {
  try {
    return fs.existsSync(path.resolve(process.cwd(), 'firebase-applet-config.json'));
  } catch {
    return false;
  }
}

export interface ServerConfig {
  readonly port: number;
  readonly nodeEnv: string;
  readonly isProduction: boolean;
  readonly appUrl: string;
  readonly rateLimit: {
    readonly windowMs: number;
    readonly maxRequests: number;
  };
  readonly firebaseConfigPresent: boolean;
  readonly secrets: {
    readonly geminiApiKey: string;
    readonly googleCloudProject: string;
    readonly firestoreDatabaseId: string;
  };
}

export const env: ServerConfig = Object.freeze({
  port: parsePositiveInt(process.env.PORT, DEFAULT_PORT, 1, 65535),
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  appUrl: process.env.APP_URL?.trim() || '',
  rateLimit: Object.freeze({
    windowMs: parsePositiveInt(
      process.env.RATE_LIMIT_WINDOW_MS,
      DEFAULT_RATE_LIMIT_WINDOW_MS,
      1_000,
      24 * 60 * 60 * 1000,
    ),
    maxRequests: parsePositiveInt(
      process.env.RATE_LIMIT_MAX_REQUESTS,
      DEFAULT_RATE_LIMIT_MAX_REQUESTS,
      1,
      10_000,
    ),
  }),
  firebaseConfigPresent: hasFirebaseAppletConfig(),
  secrets: Object.freeze({
    geminiApiKey: readSecret('GEMINI_API_KEY'),
    googleCloudProject:
      readSecret('GOOGLE_CLOUD_PROJECT') || readSecret('FIREBASE_PROJECT_ID'),
    firestoreDatabaseId: readSecret('FIRESTORE_DATABASE_ID'),
  }),
});

export interface PublicIntegrationReadiness {
  geminiConfigured: boolean;
  firestoreConfigured: boolean;
}

export interface PublicPersistenceStatus {
  mode: 'in-memory';
  sessionTtlMinutes: number;
  firestoreConfigPresent: boolean;
  firestoreConnected: boolean;
}

/**
 * Returns boolean-only readiness flags for server-side integrations.
 * Never exposes secret values, credentials, or key fragments.
 */
export function getIntegrationReadiness(): PublicIntegrationReadiness {
  return {
    geminiConfigured: env.secrets.geminiApiKey.length > 0,
    // Firestore Admin SDK persistence is not yet wired to the session store.
    firestoreConfigured: false,
  };
}

export function getPersistenceStatus(): PublicPersistenceStatus {
  return {
    mode: 'in-memory',
    sessionTtlMinutes: 120,
    firestoreConfigPresent: env.firebaseConfigPresent,
    firestoreConnected: false,
  };
}
