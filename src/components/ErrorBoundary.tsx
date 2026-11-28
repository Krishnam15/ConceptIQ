import { AlertCircle, RotateCcw } from 'lucide-react';
import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

function extractReadableError(error: Error): string {
  try {
    const parsed = JSON.parse(error.message) as { error?: string; operationType?: string };
    if (parsed && typeof parsed.error === 'string') {
      if (/quota exceeded/i.test(parsed.error)) {
        return 'Firestore daily free-tier quota was exceeded. Please try again tomorrow.';
      }
      if (/permission[- ]denied|insufficient permissions/i.test(parsed.error)) {
        return 'You do not have permission to access the requested cloud assessment record. Please sign in with the account that created it.';
      }
      return parsed.error;
    }
  } catch {
    // Not a JSON-formatted FirestoreErrorInfo string
  }
  return error.message || 'An unexpected application error occurred.';
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      message: '',
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: extractReadableError(error),
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ConceptIQ ErrorBoundary]', error.message, info.componentStack);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-slate-50 px-6 py-12 text-slate-900">
          <section
            role="alert"
            className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-8"
          >
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
              <div className="min-w-0">
                <h1 className="text-lg font-bold tracking-tight text-slate-950">
                  Something went wrong
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {this.state.message}
                </p>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="mt-5 inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white transition-colors duration-150 hover:bg-sky-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Reload Application</span>
                </button>
              </div>
            </div>
          </section>
        </div>
      );
    }

    return this.props.children;
  }
}
