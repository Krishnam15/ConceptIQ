import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Cloud,
  Compass,
  Loader2,
  MinusCircle,
  Printer,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import type {
  AdaptiveEvaluationReport,
  AdaptiveLearningStatus,
} from '../types/assessment';
import type { CloudSaveStatus } from './ResultsView';

interface AdaptiveReportViewProps {
  report: AdaptiveEvaluationReport;
  isGeneratingAnother: boolean;
  adaptiveError: string | null;
  isSignedIn: boolean;
  isSigningIn: boolean;
  cloudSaveStatus: CloudSaveStatus;
  cloudSaveError: string | null;
  onSignInToSave: () => void;
  onRetryCloudSave: () => void;
  onGenerateAnotherPractice: () => void;
  onViewOriginalResults: () => void;
  onStartNewAssessment: () => void;
}

type AdaptiveReviewFilter = 'all' | 'correct' | 'incorrect';

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

function formatDifficulty(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function getAccuracyBarScaleClass(percentage: number): string {
  if (percentage >= 100) return 'scale-x-100';
  if (percentage >= 75) return 'scale-x-75';
  if (percentage >= 50) return 'scale-x-50';
  if (percentage >= 25) return 'scale-x-25';
  if (percentage > 0) return 'scale-x-[10%]';
  return 'scale-x-0';
}

function getAdaptiveBarTone(status: AdaptiveLearningStatus): string {
  if (status === 'Demonstrated improvement') {
    return 'bg-emerald-600';
  }
  if (status === 'Insufficient evidence to assess improvement') {
    return 'bg-amber-500';
  }
  return 'bg-red-500';
}

function renderStatusIndicator(status: AdaptiveLearningStatus) {
  if (status === 'Demonstrated improvement') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
        <span>{status}</span>
      </span>
    );
  }
  if (status === 'Insufficient evidence to assess improvement') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800">
        <MinusCircle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
        <span>{status}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
      <AlertCircle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}

export function AdaptiveReportView({
  report,
  isGeneratingAnother,
  adaptiveError,
  isSignedIn,
  isSigningIn,
  cloudSaveStatus,
  cloudSaveError,
  onSignInToSave,
  onRetryCloudSave,
  onGenerateAnotherPractice,
  onViewOriginalResults,
  onStartNewAssessment,
}: AdaptiveReportViewProps) {
  const [filter, setFilter] = useState<AdaptiveReviewFilter>('all');
  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({});

  const hasRemainingDifficulty = report.conceptComparisons.some(
    (item) => item.learningStatus !== 'Demonstrated improvement',
  );

  const filteredResults = report.results.filter((item) => {
    if (filter === 'correct') return item.isCorrect;
    if (filter === 'incorrect') return !item.isCorrect;
    return true;
  });

  const allCollapsed =
    filteredResults.length > 0 &&
    filteredResults.every((item) => Boolean(collapsedIds[item.id]));

  function toggleCard(id: string) {
    setCollapsedIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  }

  function handleToggleExpandAll() {
    if (allCollapsed) {
      setCollapsedIds({});
      return;
    }
    const next: Record<string, boolean> = {};
    for (const item of filteredResults) {
      next[item.id] = true;
    }
    setCollapsedIds(next);
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="mx-auto max-w-4xl space-y-8"
    >
      {/* A. Adaptive Performance Summary */}
      <section
        aria-labelledby="adaptive-report-heading"
        className="overflow-hidden rounded-xl border border-slate-200 bg-white"
      >
        <div className="flex flex-col gap-4 border-b border-slate-200 px-6 py-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-sky-700">
              Learning Improvement Report
            </p>
            <h1
              id="adaptive-report-heading"
              className="mt-1 text-2xl font-bold tracking-tight text-slate-950"
            >
              {report.topic} — Adaptive Reassessment
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              <span>{formatDifficulty(report.difficulty)}</span>
              <span aria-hidden="true"> · </span>
              <span>{report.context}</span>
              <span aria-hidden="true"> · </span>
              <span>
                {report.conceptComparisons.length}{' '}
                {report.conceptComparisons.length === 1 ? 'concept' : 'concepts'} reassessed
              </span>
            </p>
          </div>

          <div className="print-hidden flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 whitespace-nowrap transition-colors duration-150 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
            >
              <Printer className="h-4 w-4 text-slate-500" aria-hidden="true" />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={onViewOriginalResults}
              className="inline-flex min-h-[40px] cursor-pointer items-center rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 whitespace-nowrap transition-colors duration-150 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
            >
              Original Results
            </button>
            <button
              type="button"
              onClick={onStartNewAssessment}
              className="inline-flex min-h-[40px] cursor-pointer items-center rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white whitespace-nowrap transition-colors duration-150 hover:bg-sky-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
            >
              New Assessment
            </button>
          </div>
        </div>

        {/* Adaptive Performance KPI Strip */}
        <div className="grid grid-cols-2 divide-y divide-slate-200 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="px-6 py-5">
            <p className="text-xs font-medium text-slate-500">Adaptive Score</p>
            <p className="mt-1.5 font-mono text-3xl font-bold tabular-nums text-slate-950">
              {report.correctCount}
              <span className="text-lg font-medium text-slate-400">
                /{report.totalQuestions}
              </span>
            </p>
          </div>

          <div className="border-l border-slate-200 px-6 py-5 sm:border-l-0">
            <p className="text-xs font-medium text-slate-500">Adaptive Accuracy</p>
            <p className="mt-1.5 font-mono text-3xl font-bold tabular-nums text-slate-950">
              {report.accuracyPercentage}%
            </p>
          </div>

          <div className="px-6 py-5">
            <p className="text-xs font-medium text-slate-500">Correct</p>
            <div className="mt-1.5 flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden="true" />
              <span className="font-mono text-2xl font-bold tabular-nums text-emerald-700">
                {report.correctCount}
              </span>
            </div>
          </div>

          <div className="border-l border-slate-200 px-6 py-5 sm:border-l-0">
            <p className="text-xs font-medium text-slate-500">Incorrect</p>
            <div className="mt-1.5 flex items-center gap-2">
              <XCircle className="h-5 w-5 text-red-600" aria-hidden="true" />
              <span className="font-mono text-2xl font-bold tabular-nums text-red-700">
                {report.incorrectCount}
              </span>
            </div>
          </div>
        </div>

        <div className="border-t border-slate-200 bg-slate-50/70 px-6 py-4">
          <p className="text-sm leading-relaxed text-slate-700">
            {report.overallSummary}
          </p>
          <div className="print-hidden mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200/80 pt-3 text-xs">
            {isSignedIn ? (
              cloudSaveStatus === 'saving' ? (
                <span className="inline-flex items-center gap-1.5 text-slate-600">
                  <Loader2 className="h-3 w-3 animate-spin text-sky-700" aria-hidden="true" />
                  <span>Saving adaptive report to Firestore...</span>
                </span>
              ) : cloudSaveStatus === 'saved' ? (
                <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                  <Cloud className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  <span>Adaptive report saved to Firestore</span>
                </span>
              ) : cloudSaveStatus === 'error' ? (
                <span className="inline-flex items-center gap-2 text-red-700">
                  <span>{cloudSaveError || 'Could not save report to Firestore'}</span>
                  <button
                    type="button"
                    onClick={onRetryCloudSave}
                    className="cursor-pointer font-semibold underline underline-offset-2 hover:text-red-900"
                  >
                    Retry
                  </button>
                </span>
              ) : null
            ) : (
              <button
                type="button"
                disabled={isSigningIn}
                onClick={onSignInToSave}
                className="inline-flex cursor-pointer items-center gap-1 font-medium text-sky-700 hover:text-sky-900 hover:underline underline-offset-2 disabled:opacity-50"
              >
                <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {isSigningIn
                    ? 'Signing in...'
                    : 'Sign in with Google to save this report to Firestore'}
                </span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* B & C. Before-and-After Concept Comparison + Visual Progress Bars */}
      <section
        aria-labelledby="comparison-heading"
        className="overflow-hidden rounded-xl border border-slate-200 bg-white"
      >
        <div className="border-b border-slate-200 px-6 py-5">
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-sky-700" aria-hidden="true" />
            <h2
              id="comparison-heading"
              className="text-lg font-bold tracking-tight text-slate-950"
            >
              Before-and-After Concept Comparison
            </h2>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            Compares your initial diagnostic response with two fresh adaptive scenarios per concept. Small question sets reflect observed directional progress rather than statistical proof or permanent mastery.
          </p>
        </div>

        <div className="divide-y divide-slate-200">
          {report.conceptComparisons.map((item) => (
            <div key={item.testedConcept} className="px-6 py-5">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-xs font-semibold tabular-nums text-sky-700">
                    Priority {String(item.priorityOrder).padStart(2, '0')}
                  </span>
                  <h3 className="text-base font-semibold text-slate-950">
                    {item.testedConcept}
                  </h3>
                </div>
                {renderStatusIndicator(item.learningStatus)}
              </div>

              {/* Clean side-by-side comparison separated by hairline divider (no nested card) */}
              <div className="mt-4 grid grid-cols-1 gap-5 rounded-lg bg-slate-50/80 p-4 sm:grid-cols-2">
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-xs font-medium text-slate-500">
                      Initial Diagnostic
                    </p>
                    <p className="font-mono text-sm font-bold tabular-nums text-slate-900">
                      {item.initialCorrectCount}/{item.initialTotalCount}{' '}
                      <span className="text-xs font-medium text-slate-500">
                        ({item.initialAccuracyPercentage}%)
                      </span>
                    </p>
                  </div>
                  <div
                    className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200"
                    aria-hidden="true"
                  >
                    <div
                      className={`h-full w-full origin-left bg-slate-500 transition-transform duration-200 ${getAccuracyBarScaleClass(
                        item.initialAccuracyPercentage,
                      )}`}
                    />
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-slate-600">
                    Initial likely misconception: {item.initialLikelyMisconception}
                  </p>
                </div>

                <div className="border-t border-slate-200 pt-4 sm:border-l sm:border-t-0 sm:pl-5 sm:pt-0">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-xs font-medium text-slate-500">
                      Adaptive Reassessment
                    </p>
                    <p className="font-mono text-sm font-bold tabular-nums text-slate-900">
                      {item.adaptiveCorrectCount}/{item.adaptiveTotalCount}{' '}
                      <span className="text-xs font-medium text-slate-500">
                        ({item.adaptiveAccuracyPercentage}%)
                      </span>
                    </p>
                  </div>
                  <div
                    className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200"
                    aria-hidden="true"
                  >
                    <div
                      className={`h-full w-full origin-left transition-transform duration-200 ${getAdaptiveBarTone(
                        item.learningStatus,
                      )} ${getAccuracyBarScaleClass(item.adaptiveAccuracyPercentage)}`}
                    />
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-slate-700">
                    {item.statusDetail}
                  </p>
                </div>
              </div>

              {/* D. Concept-Specific Next Recommendation */}
              <div className="mt-3.5 flex items-start gap-2 text-sm text-slate-700">
                <BookOpen
                  className="mt-0.5 h-4 w-4 shrink-0 text-sky-700"
                  aria-hidden="true"
                />
                <p className="leading-relaxed">
                  <span className="font-semibold text-slate-900">
                    Recommended Next Action:{' '}
                  </span>
                  {item.nextRecommendation}
                </p>
              </div>
            </div>
          ))}
        </div>

        {/* Optional Follow-Up Practice CTA */}
        {hasRemainingDifficulty && report.canGenerateAnotherPractice && (
          <div className="print-hidden border-t border-slate-200 bg-slate-50/80 px-6 py-5">
            {adaptiveError && (
              <div
                role="alert"
                className="mb-4 rounded-lg border border-red-200 bg-red-50/80 px-4 py-3 text-xs text-red-900"
              >
                {adaptiveError}
              </div>
            )}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-semibold text-slate-950">
                  Want another targeted practice round?
                </p>
                <p className="mt-0.5 text-xs text-slate-600">
                  Generate a fresh set of adaptive questions focused on the same priority concepts.
                </p>
              </div>
              <button
                type="button"
                disabled={isGeneratingAnother}
                onClick={onGenerateAnotherPractice}
                className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white whitespace-nowrap shrink-0 transition-colors duration-150 hover:bg-sky-800 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Generate Fresh Adaptive Set</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Adaptive Question-by-Question Review */}
      <section aria-label="Adaptive question review" className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-lg font-bold tracking-tight text-slate-950">
            Adaptive Question Review
          </h2>

          <div className="print-hidden flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
              {(
                [
                  { id: 'all', label: `All (${report.totalQuestions})` },
                  { id: 'correct', label: `Correct (${report.correctCount})` },
                  { id: 'incorrect', label: `Incorrect (${report.incorrectCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`min-h-[34px] cursor-pointer rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${
                    filter === tab.id
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {filteredResults.length > 0 && (
              <button
                type="button"
                onClick={handleToggleExpandAll}
                className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap transition-colors duration-150 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
              >
                <ChevronDown
                  className={`h-3.5 w-3.5 text-slate-500 transition-transform duration-150 ${
                    allCollapsed ? '' : 'rotate-180'
                  }`}
                  aria-hidden="true"
                />
                <span>{allCollapsed ? 'Expand All' : 'Collapse All'}</span>
              </button>
            )}
          </div>
        </div>

        {filteredResults.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white px-6 py-10 text-center">
            <p className="text-sm font-semibold text-slate-900">
              No adaptive questions match this filter.
            </p>
            <button
              type="button"
              onClick={() => setFilter('all')}
              className="mt-4 min-h-[38px] cursor-pointer rounded-lg border border-slate-200 bg-white px-4 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              Show All Questions
            </button>
          </div>
        ) : (
          filteredResults.map((item) => {
            const originalIndex = report.results.findIndex((r) => r.id === item.id);
            const questionNumber = String(originalIndex + 1).padStart(2, '0');
            const isCollapsed = Boolean(collapsedIds[item.id]);

            return (
              <article
                key={item.id}
                className="overflow-hidden rounded-xl border border-slate-200 bg-white"
              >
                <button
                  type="button"
                  onClick={() => toggleCard(item.id)}
                  aria-expanded={!isCollapsed}
                  className="flex w-full cursor-pointer flex-col gap-2 border-b border-slate-200 px-6 py-4 text-left transition-colors duration-150 hover:bg-slate-50/60 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-sky-600 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      <span className="font-mono font-semibold tabular-nums text-slate-800">
                        Adaptive Q{questionNumber}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Concept: {item.testedConcept}</span>
                    </div>
                    {isCollapsed && (
                      <p className="mt-1.5 truncate text-sm font-medium text-slate-800">
                        {item.question}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      {item.isCorrect ? (
                        <>
                          <CheckCircle2
                            className="h-4 w-4 text-emerald-600"
                            aria-hidden="true"
                          />
                          <span className="text-emerald-700">Correct</span>
                        </>
                      ) : (
                        <>
                          <XCircle
                            className="h-4 w-4 text-red-600"
                            aria-hidden="true"
                          />
                          <span className="text-red-700">Incorrect</span>
                        </>
                      )}
                    </div>
                    <ChevronDown
                      className={`print-hidden h-4 w-4 text-slate-400 transition-transform duration-150 ${
                        isCollapsed ? '' : 'rotate-180'
                      }`}
                      aria-hidden="true"
                    />
                  </div>
                </button>

                {!isCollapsed && (
                  <>
                    <div className="p-6">
                      <h3 className="text-base font-semibold leading-snug text-slate-950">
                        {item.question}
                      </h3>

                      <ul className="mt-4 space-y-2.5">
                        {item.options.map((optionText, optionIndex) => {
                          const isCorrectOption = optionIndex === item.correctAnswerIndex;
                          const isUserSelection = optionIndex === item.selectedOptionIndex;
                          const letter =
                            OPTION_LETTERS[optionIndex] ?? String(optionIndex + 1);

                          let rowStyles = 'border-slate-200 bg-white text-slate-700';
                          let letterStyles =
                            'border border-slate-300 bg-slate-50 text-slate-600';

                          if (isCorrectOption) {
                            rowStyles =
                              'border-emerald-300 bg-emerald-50/70 text-emerald-950';
                            letterStyles = 'bg-emerald-600 text-white';
                          } else if (isUserSelection && !isCorrectOption) {
                            rowStyles = 'border-red-300 bg-red-50/70 text-red-950';
                            letterStyles = 'bg-red-600 text-white';
                          }

                          return (
                            <li
                              key={`${item.id}-opt-${optionIndex}`}
                              className={`flex flex-col gap-2 rounded-lg border px-4 py-3 text-sm sm:flex-row sm:items-start sm:justify-between ${rowStyles}`}
                            >
                              <div className="flex items-start gap-3">
                                <span
                                  aria-hidden="true"
                                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-mono text-xs font-semibold ${letterStyles}`}
                                >
                                  {letter}
                                </span>
                                <span className="leading-relaxed">{optionText}</span>
                              </div>

                              {(isCorrectOption || isUserSelection) && (
                                <div className="flex items-center gap-1.5 pl-9 text-xs font-semibold whitespace-nowrap shrink-0 sm:pl-3">
                                  {isCorrectOption && isUserSelection && (
                                    <span className="text-emerald-800">
                                      Your Answer · Correct
                                    </span>
                                  )}
                                  {isCorrectOption && !isUserSelection && (
                                    <span className="text-emerald-800">
                                      Correct Answer
                                    </span>
                                  )}
                                  {!isCorrectOption && isUserSelection && (
                                    <span className="text-red-800">Your Answer</span>
                                  )}
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>

                    {!item.isCorrect && item.diagnosis && (
                      <div className="border-t border-red-200/80 bg-red-50/30 px-6 py-4">
                        <p className="text-xs font-semibold text-red-900">
                          Remaining Likely Misconception
                        </p>
                        <p className="mt-1 text-sm leading-relaxed text-slate-800">
                          {item.diagnosis.misconception}
                        </p>
                        <p className="mt-2.5 text-xs font-semibold text-emerald-900">
                          Conceptual Correction
                        </p>
                        <p className="mt-1 text-sm leading-relaxed text-slate-800">
                          {item.diagnosis.correction}
                        </p>
                      </div>
                    )}

                    <div className="border-t border-slate-200 bg-slate-50/80 px-6 py-4">
                      <p className="text-xs font-semibold text-slate-700">
                        Conceptual Explanation
                      </p>
                      <p className="mt-1 text-sm leading-relaxed text-slate-700">
                        {item.explanation}
                      </p>
                    </div>
                  </>
                )}
              </article>
            );
          })
        )}
      </section>
    </motion.div>
  );
}
