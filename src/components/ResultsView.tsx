import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Cloud,
  Compass,
  Copy,
  Link2,
  Loader2,
  Printer,
  RotateCcw,
  Target,
  XCircle,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import type {
  AdaptiveEvaluationReport,
  AssessmentEvaluation,
  ConceptInsightsSummary,
  PublicLearningPathItem,
} from '../types/assessment';

export type CloudSaveStatus = 'idle' | 'saving' | 'saved' | 'error';

interface ResultsViewProps {
  evaluation: AssessmentEvaluation;
  isStartingAdaptive: boolean;
  adaptiveError: string | null;
  isSignedIn: boolean;
  isSigningIn: boolean;
  cloudSaveStatus: CloudSaveStatus;
  cloudSaveError: string | null;
  savedAdaptiveReports: AdaptiveEvaluationReport[];
  onSignInToSave: () => void;
  onRetryCloudSave: () => void;
  onOpenSavedAdaptiveReport: (report: AdaptiveEvaluationReport) => void;
  onStartAdaptivePractice: () => void;
  onPracticeSameTopic: () => void;
  onStartNewTopic: () => void;
}

type ResultFilter = 'all' | 'correct' | 'incorrect';

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;
const RING_RADIUS = 26;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function formatDifficulty(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function getMasteryDescriptor(accuracy: number): {
  label: string;
  strokeClass: string;
  textClass: string;
} {
  if (accuracy >= 80) {
    return {
      label: 'Strong Mastery',
      strokeClass: 'stroke-emerald-600',
      textClass: 'text-emerald-700',
    };
  }
  if (accuracy >= 60) {
    return {
      label: 'Developing Mastery',
      strokeClass: 'stroke-sky-700',
      textClass: 'text-sky-800',
    };
  }
  return {
    label: 'Foundational Review',
    strokeClass: 'stroke-amber-600',
    textClass: 'text-amber-800',
  };
}

function resolveConceptInsights(evaluation: AssessmentEvaluation): ConceptInsightsSummary {
  if (evaluation.conceptInsights) {
    return evaluation.conceptInsights;
  }

  const demonstratedConcepts: string[] = [];
  const conceptsNeedingAttention: string[] = [];
  const revisionPriorities: ConceptInsightsSummary['revisionPriorities'] = [];

  for (const item of evaluation.results) {
    if (item.isCorrect) {
      demonstratedConcepts.push(item.testedConcept);
    } else {
      conceptsNeedingAttention.push(item.testedConcept);
      revisionPriorities.push({
        questionId: item.id,
        testedConcept: item.testedConcept,
        likelyMisconception:
          item.diagnosis?.misconception ||
          `Potential misunderstanding identified around ${item.testedConcept}.`,
        recommendedNextStep:
          item.diagnosis?.recommendedNextStep ||
          `Review ${item.testedConcept} and compare why the correct answer holds.`,
      });
    }
  }

  return {
    demonstratedConcepts,
    conceptsNeedingAttention,
    identifiedMisconceptionCount: revisionPriorities.length,
    revisionPriorities,
  };
}

function resolveLearningPath(evaluation: AssessmentEvaluation): PublicLearningPathItem[] {
  if (Array.isArray(evaluation.learningPath)) {
    return evaluation.learningPath;
  }

  return evaluation.results
    .filter((item) => !item.isCorrect)
    .slice(0, 3)
    .map((item, idx) => ({
      priorityOrder: idx + 1,
      questionId: item.id,
      testedConcept: item.testedConcept,
      identifiedMisconception:
        item.diagnosis?.misconception ||
        `Potential misunderstanding around ${item.testedConcept}.`,
      whyAttentionRequired:
        item.diagnosis?.reasoning ||
        `An incorrect response suggests a potential gap worth revisiting in ${item.testedConcept}.`,
      learningObjective:
        item.diagnosis?.recommendedNextStep ||
        `Reinforce conceptual reasoning for ${item.testedConcept} across new scenarios.`,
      severity: 'moderate',
    }));
}

export function ResultsView({
  evaluation,
  isStartingAdaptive,
  adaptiveError,
  isSignedIn,
  isSigningIn,
  cloudSaveStatus,
  cloudSaveError,
  savedAdaptiveReports,
  onSignInToSave,
  onRetryCloudSave,
  onOpenSavedAdaptiveReport,
  onStartAdaptivePractice,
  onPracticeSameTopic,
  onStartNewTopic,
}: ResultsViewProps) {
  const [filter, setFilter] = useState<ResultFilter>('all');
  const [copiedId, setCopiedId] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({});

  const insights = resolveConceptInsights(evaluation);
  const learningPath = resolveLearningPath(evaluation);
  const plannedAdaptiveQuestionCount = learningPath.length * 2;
  const mastery = getMasteryDescriptor(evaluation.accuracyPercentage);
  const ringDashOffset =
    RING_CIRCUMFERENCE * (1 - Math.max(0, Math.min(100, evaluation.accuracyPercentage)) / 100);

  const filteredResults = evaluation.results.filter((item) => {
    if (filter === 'correct') {
      return item.isCorrect;
    }
    if (filter === 'incorrect') {
      return !item.isCorrect;
    }
    return true;
  });

  const allCollapsed =
    filteredResults.length > 0 &&
    filteredResults.every((item) => Boolean(collapsedIds[item.id]));

  function toggleQuestionCard(questionId: string) {
    setCollapsedIds((prev) => ({
      ...prev,
      [questionId]: !prev[questionId],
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

  async function handleCopyAssessmentId() {
    if (!navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(evaluation.assessmentId);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      setCopiedId(false);
    }
  }

  async function handleCopySessionLink() {
    if (!navigator.clipboard) {
      return;
    }
    try {
      const shareUrl = new URL(window.location.href);
      shareUrl.searchParams.set('assessmentId', evaluation.assessmentId);
      await navigator.clipboard.writeText(shareUrl.toString());
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      setCopiedLink(false);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="mx-auto max-w-4xl space-y-8"
    >
      {/* Score Summary Panel */}
      <section
        aria-labelledby="results-summary-heading"
        className="overflow-hidden rounded-xl border border-slate-200 bg-white"
      >
        <div className="flex flex-col gap-5 border-b border-slate-200 px-6 py-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4 min-w-0">
            {/* Precision SVG Accuracy Ring */}
            <div className="relative flex h-16 w-16 shrink-0 items-center justify-center">
              <svg
                viewBox="0 0 64 64"
                className="h-16 w-16 -rotate-90"
                aria-hidden="true"
              >
                <circle
                  cx="32"
                  cy="32"
                  r={RING_RADIUS}
                  fill="none"
                  strokeWidth="5"
                  className="stroke-slate-100"
                />
                <circle
                  cx="32"
                  cy="32"
                  r={RING_RADIUS}
                  fill="none"
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={ringDashOffset}
                  className={mastery.strokeClass}
                />
              </svg>
              <span className="absolute font-mono text-sm font-bold tabular-nums text-slate-950">
                {evaluation.accuracyPercentage}%
              </span>
            </div>

            <div className="min-w-0">
              <p className="text-xs font-semibold text-sky-700">
                <span>Assessment Evaluation Complete</span>
                <span aria-hidden="true"> · </span>
                <span className={mastery.textClass}>{mastery.label}</span>
              </p>
              <h1
                id="results-summary-heading"
                className="mt-1 truncate text-2xl font-bold tracking-tight text-slate-950"
              >
                {evaluation.topic}
              </h1>
              <p className="mt-1 text-xs text-slate-500">
                <span>{formatDifficulty(evaluation.difficulty)}</span>
                <span aria-hidden="true"> · </span>
                <span>{evaluation.context}</span>
                {evaluation.referenceFileNames &&
                  evaluation.referenceFileNames.length > 0 && (
                    <>
                      <span aria-hidden="true"> · </span>
                      <span title={evaluation.referenceFileNames.join(', ')}>
                        {evaluation.referenceFileNames.length === 1
                          ? `PDF: ${evaluation.referenceFileNames[0]}`
                          : `${evaluation.referenceFileNames.length} reference PDFs`}
                      </span>
                    </>
                  )}
              </p>
            </div>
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
              onClick={onPracticeSameTopic}
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 whitespace-nowrap transition-colors duration-150 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
            >
              <RotateCcw className="h-4 w-4 text-slate-600" aria-hidden="true" />
              <span>Practice Same Topic</span>
            </button>
            <button
              type="button"
              onClick={onStartNewTopic}
              className="inline-flex min-h-[40px] cursor-pointer items-center rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white whitespace-nowrap transition-colors duration-150 hover:bg-sky-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
            >
              New Assessment
            </button>
          </div>
        </div>

        {/* Tabular KPI Strip */}
        <div className="grid grid-cols-2 divide-y divide-slate-200 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="px-6 py-5">
            <p className="text-xs font-medium text-slate-500">Total Score</p>
            <p className="mt-1.5 font-mono text-3xl font-bold tabular-nums text-slate-950">
              {evaluation.correctCount}
              <span className="text-lg font-medium text-slate-400">
                /{evaluation.totalQuestions}
              </span>
            </p>
          </div>

          <div className="border-l border-slate-200 px-6 py-5 sm:border-l-0">
            <p className="text-xs font-medium text-slate-500">Accuracy</p>
            <p className="mt-1.5 font-mono text-3xl font-bold tabular-nums text-slate-950">
              {evaluation.accuracyPercentage}%
            </p>
          </div>

          <div className="px-6 py-5">
            <p className="text-xs font-medium text-slate-500">Correct</p>
            <div className="mt-1.5 flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden="true" />
              <span className="font-mono text-2xl font-bold tabular-nums text-emerald-700">
                {evaluation.correctCount}
              </span>
            </div>
          </div>

          <div className="border-l border-slate-200 px-6 py-5 sm:border-l-0">
            <p className="text-xs font-medium text-slate-500">Incorrect</p>
            <div className="mt-1.5 flex items-center gap-2">
              <XCircle className="h-5 w-5 text-red-600" aria-hidden="true" />
              <span className="font-mono text-2xl font-bold tabular-nums text-red-700">
                {evaluation.incorrectCount}
              </span>
            </div>
          </div>
        </div>

        {/* Assessment Reference ID & Quick Jump Bar */}
        <div className="print-hidden flex flex-col gap-3 border-t border-slate-200 bg-slate-50/70 px-6 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span>Assessment ID:</span>
            <span className="font-mono text-slate-800">{evaluation.assessmentId}</span>
            <button
              type="button"
              onClick={() => void handleCopyAssessmentId()}
              className="inline-flex min-h-[28px] cursor-pointer items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-700 whitespace-nowrap transition-colors duration-150 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
            >
              {copiedId ? (
                <>
                  <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3 text-slate-500" aria-hidden="true" />
                  <span>Copy ID</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => void handleCopySessionLink()}
              className="inline-flex min-h-[28px] cursor-pointer items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-700 whitespace-nowrap transition-colors duration-150 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
            >
              {copiedLink ? (
                <>
                  <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                  <span>Link Copied</span>
                </>
              ) : (
                <>
                  <Link2 className="h-3 w-3 text-slate-500" aria-hidden="true" />
                  <span>Copy Link</span>
                </>
              )}
            </button>

            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>

            {isSignedIn ? (
              cloudSaveStatus === 'saving' ? (
                <span className="inline-flex items-center gap-1.5 text-slate-600">
                  <Loader2 className="h-3 w-3 animate-spin text-sky-700" aria-hidden="true" />
                  <span>Saving to Firestore...</span>
                </span>
              ) : cloudSaveStatus === 'saved' ? (
                <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                  <Cloud className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  <span>Saved to Firestore</span>
                </span>
              ) : cloudSaveStatus === 'error' ? (
                <span className="inline-flex items-center gap-2 text-red-700">
                  <span>{cloudSaveError || 'Could not save to Firestore'}</span>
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
                className="inline-flex min-h-[28px] cursor-pointer items-center gap-1 font-medium text-sky-700 hover:text-sky-900 hover:underline underline-offset-2 disabled:opacity-50"
              >
                <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isSigningIn ? 'Signing in...' : 'Sign in to save to Firestore'}</span>
              </button>
            )}
          </div>

          <nav aria-label="Jump to results section" className="flex items-center gap-4 text-xs font-medium text-slate-600">
            <a
              href="#question-review"
              className="whitespace-nowrap transition-colors hover:text-slate-950 hover:underline underline-offset-4"
            >
              Questions
            </a>
            <a
              href="#concept-insights-heading"
              className="whitespace-nowrap transition-colors hover:text-slate-950 hover:underline underline-offset-4"
            >
              Concept Summary
            </a>
            <a
              href="#learning-path-heading"
              className="whitespace-nowrap text-sky-700 transition-colors hover:text-sky-900 hover:underline underline-offset-4"
            >
              Learning Path
            </a>
          </nav>
        </div>
      </section>

      {/* Question-by-Question Review */}
      <section id="question-review" aria-label="Question review" className="space-y-5">
        <div className="print-hidden flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
            {(
              [
                { id: 'all', label: `All (${evaluation.totalQuestions})` },
                { id: 'correct', label: `Correct (${evaluation.correctCount})` },
                { id: 'incorrect', label: `Incorrect (${evaluation.incorrectCount})` },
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
              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap transition-colors duration-150 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 sm:self-auto"
            >
              <ChevronDown
                className={`h-3.5 w-3.5 text-slate-500 transition-transform duration-150 ${
                  allCollapsed ? '' : 'rotate-180'
                }`}
                aria-hidden="true"
              />
              <span>{allCollapsed ? 'Expand All Details' : 'Collapse All Details'}</span>
            </button>
          )}
        </div>

        {filteredResults.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white px-6 py-10 text-center">
            <p className="text-sm font-semibold text-slate-900">
              No questions match this filter.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Switch back to All to view every evaluated question and explanation.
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
            const originalIndex = evaluation.results.findIndex((r) => r.id === item.id);
            const questionNumber = String(originalIndex + 1).padStart(2, '0');
            const isCollapsed = Boolean(collapsedIds[item.id]);

            return (
              <article
                key={item.id}
                className="overflow-hidden rounded-xl border border-slate-200 bg-white"
              >
                {/* Header */}
                <button
                  type="button"
                  onClick={() => toggleQuestionCard(item.id)}
                  aria-expanded={!isCollapsed}
                  className="flex w-full cursor-pointer flex-col gap-2 border-b border-slate-200 px-6 py-4 text-left transition-colors duration-150 hover:bg-slate-50/60 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-sky-600 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      <span className="font-mono font-semibold tabular-nums text-slate-800">
                        Question {questionNumber}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Tested Concept: {item.testedConcept}</span>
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
                    {/* Stem & Options */}
                    <div className="p-6">
                      <h2 className="text-base font-semibold leading-snug text-slate-950 sm:text-lg">
                        {item.question}
                      </h2>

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
                              key={`${item.id}-review-${optionIndex}`}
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
                                    <>
                                      <CheckCircle2
                                        className="h-4 w-4 text-emerald-600"
                                        aria-hidden="true"
                                      />
                                      <span className="text-emerald-800">
                                        Your Answer · Correct
                                      </span>
                                    </>
                                  )}
                                  {isCorrectOption && !isUserSelection && (
                                    <>
                                      <CheckCircle2
                                        className="h-4 w-4 text-emerald-600"
                                        aria-hidden="true"
                                      />
                                      <span className="text-emerald-800">
                                        Correct Answer
                                      </span>
                                    </>
                                  )}
                                  {!isCorrectOption && isUserSelection && (
                                    <>
                                      <XCircle
                                        className="h-4 w-4 text-red-600"
                                        aria-hidden="true"
                                      />
                                      <span className="text-red-800">Your Answer</span>
                                    </>
                                  )}
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>

                    {/* Misconception Diagnosis Panel (Incorrect Responses Only) */}
                    {!item.isCorrect && (
                      <div className="border-t border-red-200/80 bg-red-50/30 px-6 py-5">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-red-200/70 pb-3.5">
                          <div className="flex items-center gap-2">
                            <AlertCircle
                              className="h-4 w-4 shrink-0 text-red-700"
                              aria-hidden="true"
                            />
                            <h3 className="text-sm font-semibold text-slate-950">
                              Potential Misconception Diagnosis
                            </h3>
                          </div>
                          <span className="text-xs text-slate-500">
                            Likely misconception · Based on Option{' '}
                            {OPTION_LETTERS[item.selectedOptionIndex] ??
                              item.selectedOptionIndex + 1}
                          </span>
                        </div>

                        {item.diagnosis ? (
                          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div>
                              <p className="text-xs font-semibold text-red-900">
                                Likely Misconception Identified
                              </p>
                              <p className="mt-1 text-sm leading-relaxed text-slate-800">
                                {item.diagnosis.misconception}
                              </p>
                            </div>

                            <div>
                              <p className="text-xs font-semibold text-slate-800">
                                Why This Answer May Have Seemed Correct
                              </p>
                              <p className="mt-1 text-sm leading-relaxed text-slate-700">
                                {item.diagnosis.reasoning}
                              </p>
                            </div>

                            <div className="border-t border-red-200/60 pt-4">
                              <p className="text-xs font-semibold text-emerald-900">
                                Conceptual Correction
                              </p>
                              <p className="mt-1 text-sm leading-relaxed text-slate-800">
                                {item.diagnosis.correction}
                              </p>
                            </div>

                            <div className="border-t border-red-200/60 pt-4">
                              <p className="text-xs font-semibold text-sky-900">
                                Recommended Next Step
                              </p>
                              <p className="mt-1 text-sm leading-relaxed text-slate-800">
                                {item.diagnosis.recommendedNextStep}
                              </p>
                            </div>
                          </div>
                        ) : (
                          <p className="mt-3 text-sm leading-relaxed text-slate-700">
                            Detailed distractor diagnosis was unavailable for this response. Review the conceptual explanation below for{' '}
                            <span className="font-medium text-slate-900">
                              {item.testedConcept}
                            </span>
                            .
                          </p>
                        )}
                      </div>
                    )}

                    {/* Canonical Conceptual Explanation */}
                    <div className="border-t border-slate-200 bg-slate-50/80 px-6 py-4">
                      <p className="text-xs font-semibold text-slate-700">
                        {item.isCorrect
                          ? 'Conceptual Explanation'
                          : 'Correct Answer Explanation'}
                      </p>
                      <p className="mt-1.5 text-sm leading-relaxed text-slate-700">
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

      {/* Concept-Level Learning Insights Summary */}
      <section
        aria-labelledby="concept-insights-heading"
        className="overflow-hidden rounded-xl border border-slate-200 bg-white"
      >
        <div className="border-b border-slate-200 px-6 py-5">
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-sky-700" aria-hidden="true" />
            <h2
              id="concept-insights-heading"
              className="scroll-mt-20 text-lg font-bold tracking-tight text-slate-950"
            >
              Concept-Level Learning Summary
            </h2>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            Single-item responses indicate likely misconceptions or potential learning gaps worth revisiting, rather than permanent knowledge deficits.
          </p>
        </div>

        <div className="grid grid-cols-1 divide-y divide-slate-200 border-b border-slate-200 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <div className="px-6 py-4">
            <p className="text-xs font-medium text-slate-500">
              Concepts Demonstrated
            </p>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-700">
              {insights.demonstratedConcepts.length}
            </p>
          </div>
          <div className="px-6 py-4">
            <p className="text-xs font-medium text-slate-500">
              Potential Gaps to Review
            </p>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-red-700">
              {insights.conceptsNeedingAttention.length}
            </p>
          </div>
          <div className="px-6 py-4">
            <p className="text-xs font-medium text-slate-500">
              Likely Misconceptions Identified
            </p>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-950">
              {insights.identifiedMisconceptionCount}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 divide-y divide-slate-200 md:grid-cols-2 md:divide-x md:divide-y-0">
          <div className="p-6">
            <h3 className="text-sm font-semibold text-slate-950">
              Concepts Demonstrated Successfully
            </h3>
            {insights.demonstratedConcepts.length > 0 ? (
              <ul className="mt-3 space-y-2.5">
                {insights.demonstratedConcepts.map((concept) => (
                  <li
                    key={`demo-${concept}`}
                    className="flex items-start gap-2.5 text-sm text-slate-700"
                  >
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
                      aria-hidden="true"
                    />
                    <span>{concept}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-slate-500">
                No concepts were confirmed in this attempt. Use the personalized learning path below to rebuild core intuition before retrying.
              </p>
            )}
          </div>

          <div className="p-6">
            <h3 className="text-sm font-semibold text-slate-950">
              Concepts Requiring Further Attention
            </h3>
            {insights.conceptsNeedingAttention.length > 0 ? (
              <ul className="mt-3 space-y-2.5">
                {insights.conceptsNeedingAttention.map((concept) => (
                  <li
                    key={`gap-${concept}`}
                    className="flex items-start gap-2.5 text-sm text-slate-700"
                  >
                    <AlertCircle
                      className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
                      aria-hidden="true"
                    />
                    <span>{concept}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-emerald-800">
                All tested concepts in this session were demonstrated accurately with no likely misconceptions detected.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Personalized Learning Path */}
      <section
        aria-labelledby="learning-path-heading"
        className="overflow-hidden rounded-xl border border-slate-200 bg-white"
      >
        <div className="border-b border-slate-200 px-6 py-5">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-sky-700" aria-hidden="true" />
            <h2
              id="learning-path-heading"
              className="scroll-mt-20 text-lg font-bold tracking-tight text-slate-950"
            >
              Your Personalized Learning Path
            </h2>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            Prioritized up to three concepts based on the likely misconceptions surfaced in this diagnostic. Inferred misconceptions represent potential areas to verify rather than confirmed gaps.
          </p>
        </div>

        {learningPath.length > 0 ? (
          <>
            <ol className="divide-y divide-slate-200">
              {learningPath.map((item) => (
                <li key={item.questionId} className="px-6 py-5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="flex items-baseline gap-2.5">
                      <span className="font-mono text-xs font-semibold tabular-nums text-sky-700">
                        Priority {String(item.priorityOrder).padStart(2, '0')}
                      </span>
                      <h3 className="text-base font-semibold text-slate-950">
                        {item.testedConcept}
                      </h3>
                    </div>
                    <span className="text-xs font-medium text-slate-500">
                      {item.severity === 'high'
                        ? 'Higher revision priority'
                        : 'Targeted review'}
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                    <div>
                      <p className="text-xs font-semibold text-slate-700">
                        Likely Misconception
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        {item.identifiedMisconception}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-slate-700">
                        Why This Requires Attention
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        {item.whyAttentionRequired}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-sky-900">
                        Recommended Learning Objective
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-700">
                        {item.learningObjective}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ol>

            <div className="print-hidden border-t border-slate-200 bg-slate-50/80 px-6 py-5">
              {adaptiveError && (
                <div
                  role="alert"
                  className="mb-4 rounded-lg border border-red-200 bg-red-50/80 px-4 py-3 text-xs text-red-900"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle
                      className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
                      aria-hidden="true"
                    />
                    <p>{adaptiveError}</p>
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-slate-950">
                    Ready to reinforce these {learningPath.length}{' '}
                    {learningPath.length === 1 ? 'concept' : 'concepts'}?
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Generates {plannedAdaptiveQuestionCount} brand-new conceptual scenarios (2 per priority concept) and compares your progress against this initial diagnostic.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={isStartingAdaptive}
                  onClick={onStartAdaptivePractice}
                  className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-lg bg-sky-700 px-5 py-2.5 text-sm font-semibold text-white whitespace-nowrap shrink-0 transition-colors duration-150 hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
                >
                  <span>Start Adaptive Practice</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="px-6 py-6">
            <div className="flex items-start gap-3">
              <BookOpen
                className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-semibold text-slate-950">
                  No targeted misconception practice is needed from this session
                </p>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">
                  You answered all five conceptual scenarios accurately, so no likely misconceptions were detected. To keep stretching your mental models, try testing this topic at a higher difficulty level or explore a related subject.
                </p>
              </div>
            </div>
          </div>
        )}

        {savedAdaptiveReports.length > 0 && (
          <div className="print-hidden border-t border-slate-200 px-6 py-5">
            <p className="text-xs font-semibold text-slate-700">
              Saved Adaptive Practice Reports ({savedAdaptiveReports.length})
            </p>
            <ul className="mt-2.5 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
              {savedAdaptiveReports.map((report, idx) => (
                <li
                  key={report.adaptiveAssessmentId}
                  className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900">
                      Adaptive Practice Attempt #{savedAdaptiveReports.length - idx}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      <span className="font-mono tabular-nums text-slate-700">
                        {report.correctCount}/{report.totalQuestions} ({report.accuracyPercentage}%)
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span>
                        {new Date(report.submittedAt).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenSavedAdaptiveReport(report)}
                    className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 whitespace-nowrap transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 sm:self-auto"
                  >
                    <span>View Report</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </motion.div>
  );
}
