import type { NextFunction, Request, Response } from 'express';

interface HttpError extends Error {
  status?: number;
  statusCode?: number;
  type?: string;
  expose?: boolean;
}

function getErrorLabel(statusCode: number): string {
  switch (statusCode) {
    case 400:
      return 'Bad Request';
    case 404:
      return 'Not Found';
    case 413:
      return 'Payload Too Large';
    case 429:
      return 'Too Many Requests';
    case 502:
      return 'Bad Gateway';
    case 503:
      return 'Service Unavailable';
    case 504:
      return 'Gateway Timeout';
    default:
      return statusCode >= 500 ? 'Internal Server Error' : 'Request Error';
  }
}

export function apiNotFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({
    status: 'error',
    error: 'Not Found',
    message: 'The requested API endpoint does not exist.',
  });
}

export function apiErrorHandler(
  err: HttpError,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400)) {
    res.status(400).json({
      status: 'error',
      error: 'Bad Request',
      message: 'Request body contains malformed JSON.',
    });
    return;
  }

  if (err.type === 'entity.too.large') {
    res.status(413).json({
      status: 'error',
      error: 'Payload Too Large',
      message:
        'Request payload exceeds the maximum allowed size. Please keep attached PDF files within the 10 MB total limit.',
    });
    return;
  }

  const statusCode =
    typeof err.statusCode === 'number' && err.statusCode >= 400 && err.statusCode < 600
      ? err.statusCode
      : typeof err.status === 'number' && err.status >= 400 && err.status < 600
        ? err.status
        : 500;

  if (statusCode >= 500 && !err.expose) {
    console.error('[ConceptIQ API Error]', err.name || 'Error');
  }

  const clientMessage =
    err.expose === true || statusCode < 500
      ? err.message || 'The request could not be processed.'
      : 'An unexpected server error occurred.';

  res.status(statusCode).json({
    status: 'error',
    error: getErrorLabel(statusCode),
    message: clientMessage,
  });
}
