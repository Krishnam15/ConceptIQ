import { Check, Loader2, LogIn, LogOut, RotateCcw } from 'lucide-react';

export type LearningStage =
  | 'setup'
  | 'quiz'
  | 'results'
  | 'adaptive-quiz'
  | 'adaptive-report';

interface HeaderProps {
  stage: LearningStage;
  isBusy: boolean;
  userDisplayName: string | null;
  authReady: boolean;
  isSigningIn: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onStartNew: () => void;
}

const STAGE_ITEMS: { id: LearningStage; label: string }[] = [
  { id: 'setup', label: 'Choose Topic' },
  { id: 'quiz', label: 'Diagnostic' },
  { id: 'results', label: 'Results' },
  { id: 'adaptive-quiz', label: 'Practice' },
  { id: 'adaptive-report', label: 'Progress' },
];

export function Header({
  stage,
  isBusy,
  userDisplayName,
  authReady,
  isSigningIn,
  onSignIn,
  onSignOut,
  onStartNew,
}: HeaderProps) {
  const activeStageIndex = STAGE_ITEMS.findIndex((item) => item.id === stage);
  const activeStageItem = STAGE_ITEMS[activeStageIndex] ?? STAGE_ITEMS[0];

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200/90 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-6 sm:gap-8">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={onStartNew}
          disabled={isBusy}
          className="cursor-pointer font-display text-lg font-bold tracking-tight text-slate-950 whitespace-nowrap shrink-0 transition-opacity duration-150 hover:opacity-80 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-600"
        >
          ConceptIQ
        </button>

        {/* Zone 2: Workflow progression (desktop 5-step bar, compact mobile step indicator) */}
        <nav
          aria-label="Assessment workflow"
          className="flex min-w-0 items-center justify-center"
        >
          <ol className="hidden items-center gap-6 text-sm lg:flex">
            {STAGE_ITEMS.map((item, idx) => {
              const isActive = item.id === stage;
              const isCompleted = idx < activeStageIndex;

              return (
                <li
                  key={item.id}
                  aria-current={isActive ? 'step' : undefined}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors duration-150 ${
                    isActive
                      ? 'font-semibold text-slate-950 underline decoration-sky-700 decoration-2 underline-offset-8'
                      : isCompleted
                        ? 'font-medium text-slate-700'
                        : 'font-medium text-slate-400'
                  }`}
                >
                  {isCompleted && (
                    <Check
                      className="h-3.5 w-3.5 text-emerald-600 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span>{item.label}</span>
                </li>
              );
            })}
          </ol>

          <span className="truncate text-xs font-medium text-slate-600 lg:hidden">
            <span className="font-mono tabular-nums text-slate-900">
              {activeStageIndex + 1}/{STAGE_ITEMS.length}
            </span>
            <span aria-hidden="true"> · </span>
            <span>{activeStageItem.label}</span>
          </span>
        </nav>

        {/* Zone 3: Primary action & account control */}
        <div className="flex items-center gap-2.5 shrink-0">
          {stage !== 'setup' && (
            <button
              type="button"
              onClick={onStartNew}
              disabled={isBusy}
              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-800 whitespace-nowrap shrink-0 transition-colors duration-150 hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
            >
              <RotateCcw className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
              <span className="hidden sm:inline">New Assessment</span>
              <span className="sm:hidden">New</span>
            </button>
          )}

          {authReady &&
            (userDisplayName ? (
              <button
                type="button"
                onClick={onSignOut}
                disabled={isBusy}
                title={`Signed in as ${userDisplayName}`}
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 transition-colors duration-150 hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
              >
                <LogOut className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                <span>Sign out</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                disabled={isBusy || isSigningIn}
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors duration-150 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
              >
                {isSigningIn ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <>
                    <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sign in</span>
                  </>
                )}
              </button>
            ))}
        </div>
      </div>
    </header>
  );
}
