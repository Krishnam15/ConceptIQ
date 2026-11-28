export interface IntegrationReadiness {
  geminiConfigured: boolean;
  firestoreConfigured: boolean;
}

export interface PersistenceReadiness {
  mode: 'in-memory';
  sessionTtlMinutes: number;
  firestoreConfigPresent: boolean;
  firestoreConnected: boolean;
}

export interface HealthApiResponse {
  status: 'ok' | 'error';
  service: string;
  message: string;
  timestamp: string;
  uptimeSeconds: number;
  environment: string;
  runtime: string;
  integrations: IntegrationReadiness;
  persistence?: PersistenceReadiness;
}

export interface HealthCheckSnapshot {
  payload: HealthApiResponse;
  httpStatus: number;
  latencyMs: number;
  checkedAt: string;
}

export type ConnectionStatus = 'loading' | 'connected' | 'error';
