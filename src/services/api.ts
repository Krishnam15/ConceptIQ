import type {
  AdaptiveEvaluationReport,
  ApiValidationDetail,
  AssessmentEvaluation,
  GenerateAssessmentRequest,
  PublicAdaptiveAssessment,
  PublicAssessment,
  RetrievedAssessmentResponse,
  SubmitAdaptiveAssessmentRequest,
  SubmitAssessmentRequest,
} from '../types/assessment';
import type { HealthApiResponse, HealthCheckSnapshot } from '../types/health';

const GENERATE_TIMEOUT_MS = 95_000;
const SUBMIT_TIMEOUT_MS = 20_000;
const RETRIEVE_TIMEOUT_MS = 15_000;

export class ApiRequestError extends Error {
  readonly status?: number;
  readonly details?: ApiValidationDetail[];

  constructor(message: string, status?: number, details?: ApiValidationDetail[]) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.details = details;
  }
}

interface ApiErrorBody {
  status?: string;
  error?: string;
  message?: string;
  details?: ApiValidationDetail[];
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } catch (error: unknown) {
    if (timedOut) {
      throw new ApiRequestError(
        'The request timed out while waiting for the server. Please try again.',
        504,
      );
    }
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }
    throw new ApiRequestError(
      'Unable to reach the ConceptIQ backend server. Please check your connection and try again.',
    );
  } finally {
    window.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

async function parseJsonResponse<T>(response: Response, endpointLabel: string): Promise<T> {
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new ApiRequestError(
      `Unexpected response from ${endpointLabel} (HTTP ${response.status}).`,
      response.status,
    );
  }

  const data = (await response.json()) as T & ApiErrorBody;

  if (!response.ok) {
    throw new ApiRequestError(
      data.message || `Request to ${endpointLabel} failed (HTTP ${response.status}).`,
      response.status,
      Array.isArray(data.details) ? data.details : undefined,
    );
  }

  return data;
}

export async function fetchBackendHealth(
  signal?: AbortSignal,
): Promise<HealthCheckSnapshot> {
  const startedAt = performance.now();

  let response: Response;
  try {
    response = await fetch('/api/health', {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
      cache: 'no-store',
      signal,
    });
  } catch (error: unknown) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }
    throw new ApiRequestError(
      'Unable to reach the ConceptIQ backend server. Please verify the service is running and try again.',
    );
  }

  const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
  const data = await parseJsonResponse<Partial<HealthApiResponse>>(
    response,
    '/api/health',
  );

  if (data.status !== 'ok') {
    throw new ApiRequestError(
      'Health check returned an unexpected status.',
      response.status,
    );
  }

  return {
    payload: data as HealthApiResponse,
    httpStatus: response.status,
    latencyMs,
    checkedAt: new Date().toISOString(),
  };
}

export async function generateAssessment(
  input: GenerateAssessmentRequest,
  signal?: AbortSignal,
): Promise<PublicAssessment> {
  const response = await fetchWithTimeout(
    '/api/assessment/generate',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      cache: 'no-store',
      body: JSON.stringify({
        topic: input.topic.trim(),
        difficulty: input.difficulty,
        context: input.context.trim(),
        ...(input.referenceFiles && input.referenceFiles.length > 0
          ? { referenceFiles: input.referenceFiles }
          : {}),
      }),
    },
    GENERATE_TIMEOUT_MS,
    signal,
  );

  const data = await parseJsonResponse<{
    status: string;
    assessment?: PublicAssessment;
  }>(response, '/api/assessment/generate');

  if (data.status !== 'ok' || !data.assessment || !Array.isArray(data.assessment.questions)) {
    throw new ApiRequestError(
      'The server returned an incomplete assessment payload. Please try again.',
      502,
    );
  }

  return data.assessment;
}

export async function submitAssessment(
  input: SubmitAssessmentRequest,
  signal?: AbortSignal,
): Promise<AssessmentEvaluation> {
  const response = await fetchWithTimeout(
    '/api/assessment/submit',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      cache: 'no-store',
      body: JSON.stringify(input),
    },
    SUBMIT_TIMEOUT_MS,
    signal,
  );

  const data = await parseJsonResponse<{
    status: string;
    evaluation?: AssessmentEvaluation;
  }>(response, '/api/assessment/submit');

  if (data.status !== 'ok' || !data.evaluation || !Array.isArray(data.evaluation.results)) {
    throw new ApiRequestError(
      'The server returned an incomplete grading payload. Please try again.',
      502,
    );
  }

  return data.evaluation;
}

export async function fetchAssessmentById(
  assessmentId: string,
  signal?: AbortSignal,
): Promise<RetrievedAssessmentResponse> {
  const encodedId = encodeURIComponent(assessmentId.trim());
  const response = await fetchWithTimeout(
    `/api/assessment/${encodedId}`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
      cache: 'no-store',
    },
    RETRIEVE_TIMEOUT_MS,
    signal,
  );

  const data = await parseJsonResponse<{
    status: string;
    submitted?: boolean;
    assessment?: PublicAssessment;
    evaluation?: AssessmentEvaluation;
  }>(response, `/api/assessment/${encodedId}`);

  if (data.status !== 'ok') {
    throw new ApiRequestError('Unable to load assessment.', 502);
  }

  if (data.submitted && data.evaluation) {
    return { submitted: true, evaluation: data.evaluation };
  }

  if (!data.submitted && data.assessment) {
    return { submitted: false, assessment: data.assessment };
  }

  throw new ApiRequestError(
    'The server returned an unexpected assessment payload.',
    502,
  );
}

export async function generateAdaptiveAssessment(
  originalAssessmentId: string,
  signal?: AbortSignal,
): Promise<PublicAdaptiveAssessment> {
  const response = await fetchWithTimeout(
    '/api/adaptive/generate',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      cache: 'no-store',
      body: JSON.stringify({
        originalAssessmentId: originalAssessmentId.trim(),
      }),
    },
    GENERATE_TIMEOUT_MS,
    signal,
  );

  const data = await parseJsonResponse<{
    status: string;
    adaptiveAssessment?: PublicAdaptiveAssessment;
  }>(response, '/api/adaptive/generate');

  if (
    data.status !== 'ok' ||
    !data.adaptiveAssessment ||
    !Array.isArray(data.adaptiveAssessment.questions)
  ) {
    throw new ApiRequestError(
      'The server returned an incomplete adaptive assessment payload. Please try again.',
      502,
    );
  }

  return data.adaptiveAssessment;
}

export async function submitAdaptiveAssessment(
  input: SubmitAdaptiveAssessmentRequest,
  signal?: AbortSignal,
): Promise<AdaptiveEvaluationReport> {
  const response = await fetchWithTimeout(
    '/api/adaptive/submit',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      cache: 'no-store',
      body: JSON.stringify(input),
    },
    SUBMIT_TIMEOUT_MS,
    signal,
  );

  const data = await parseJsonResponse<{
    status: string;
    report?: AdaptiveEvaluationReport;
  }>(response, '/api/adaptive/submit');

  if (data.status !== 'ok' || !data.report || !Array.isArray(data.report.results)) {
    throw new ApiRequestError(
      'The server returned an incomplete adaptive evaluation report. Please try again.',
      502,
    );
  }

  return data.report;
}
