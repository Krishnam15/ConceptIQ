import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Compass,
  Flag,
  Loader2,
  Send,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useCallback, useEffect, useState } from 'react';
import type {
  PublicAssessmentQuestion,
  PublicLearningPathItem,
} from '../types/assessment';

interface QuizInterfaceProps {
  mode?: 'diagnostic' | 'adaptive';
  sessionKey: string;
  topic: string;
  difficulty: string;
  context: string;
  referenceFileNames?: string[];
  questions: PublicAssessmentQuestion[];
  targetedConcepts?: PublicLearningPathItem[];
  selectedAnswers: Record<string, number>;
  isSubmitting: boolean;
  submitError: string | null;
  onSelectOption: (questionId: string, optionIndex: number) => void;
  onConfirmSubmit: () => void;
  onResetToSetup: () => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

function formatDifficulty(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : '';
}

function getProgressScaleClass(answeredCount: number, totalQuestions: number): string {
  if (totalQuestions <= 0 || answeredCount <= 0) {
    return 'scale-x-0';
  }
  const pct = Math.round((answeredCount / totalQuestions) * 100);
  if (pct >= 100) return 'scale-x-100';
  if (pct >= 83) return 'scale-x-[83%]';
  if (pct >= 80) return 'scale-x-[80%]';
  if (pct >= 75) return 'scale-x-75';
  if (pct >= 66) return 'scale-x-[67%]';
  if (pct >= 60) return 'scale-x-[60%]';
  if (pct >= 50) return 'scale-x-50';
  if (pct >= 40) return 'scale-x-[40%]';
  if (pct >= 33) return 'scale-x-[33%]';
  if (pct >= 25) return 'scale-x-25';
  if (pct >= 20) return 'scale-x-[20%]';
  return 'scale-x-[17%]';
}

export function QuizInterface({
  mode = 'diagnostic',
  sessionKey,
  topic,
  difficulty,
  context,
  referenceFileNames,
  questions,
  targetedConcepts,
  selectedAnswers,
  isSubmitting,
  submitError,
  onSelectOption,
  onConfirmSubmit,
  onResetToSetup,
}: QuizInterfaceProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [flaggedIds, setFlaggedIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setCurrentIndex(0);
    setShowConfirmModal(false);
    setFlaggedIds({});
  }, [sessionKey]);

  const totalQuestions = questions.length;
  const currentQuestion = questions[currentIndex];
  const answeredCount = questions.reduce(
    (count, question) => (selectedAnswers[question.id] !== undefined ? count + 1 : count),
    0,
  );
  const firstUnansweredIndex = questions.findIndex(
    (question) => selectedAnswers[question.id] === undefined,
  );
  const flaggedIndices = questions
    .map((question, idx) => (flaggedIds[question.id] ? idx : -1))
    .filter((idx) => idx >= 0);

  const allAnswered = totalQuestions > 0 && answeredCount === totalQuestions;
  const isFirstQuestion = currentIndex === 0;
  const isLastQuestion = currentIndex === totalQuestions - 1;
  const isAdaptive = mode === 'adaptive';

  const toggleFlagCurrent = useCallback(() => {
    if (!currentQuestion) {
      return;
    }
    setFlaggedIds((prev) => ({
      ...prev,
      [currentQuestion.id]: !prev[currentQuestion.id],
    }));
  }, [currentQuestion]);

  // Keyboard shortcuts: A-D / 1-4 select option, Left/Right navigate, F flags, Escape closes modal
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (isSubmitting) {
        return;
      }

      const target = event.target as HTMLElement | null;
      const tagName = target?.tagName?.toLowerCase();
      if (tagName === 'input' || tagName === 'textarea' || target?.isContentEditable) {
        return;
      }

      if (showConfirmModal) {
        if (event.key === 'Escape') {
          event.preventDefault();
          setShowConfirmModal(false);
        }
        return;
      }

      if (!currentQuestion || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }

      const key = event.key.toLowerCase();
      const optionKeyMap: Record<string, number> = {
        a: 0,
        b: 1,
        c: 2,
        d: 3,
        '1': 0,
        '2': 1,
        '3': 2,
        '4': 3,
      };

      if (key in optionKeyMap) {
        const idx = optionKeyMap[key];
        if (idx < currentQuestion.options.length) {
          event.preventDefault();
          onSelectOption(currentQuestion.id, idx);
        }
        return;
      }

      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        setCurrentIndex((prev) => Math.max(0, prev - 1));
        return;
      }

      if (event.key === 'ArrowRight') {
        event.preventDefault();
        setCurrentIndex((prev) => Math.min(totalQuestions - 1, prev + 1));
        return;
      }

      if (key === 'f') {
        event.preventDefault();
        toggleFlagCurrent();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    currentQuestion,
    isSubmitting,
    onSelectOption,
    showConfirmModal,
    toggleFlagCurrent,
    totalQuestions,
  ]);

  if (!currentQuestion) {
    return (
      <section className="mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white p-8 text-center">
        <p className="text-base font-semibold text-slate-900">
          No assessment questions are available.
        </p>
        <p className="mt-1 text-sm text-slate-600">
          Return to setup to generate a fresh conceptual assessment.
        </p>
        <button
          type="button"
          onClick={onResetToSetup}
          className="mt-5 inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-lg bg-sky-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-sky-800"
        >
          Back to Setup
        </button>
      </section>
    );
  }

  const selectedForCurrent = selectedAnswers[currentQuestion.id];
  const isCurrentFlagged = Boolean(flaggedIds[currentQuestion.id]);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Adaptive Practice Personalized Introduction */}
      {isAdaptive && targetedConcepts && targetedConcepts.length > 0 && (
        <section
          aria-labelledby="adaptive-intro-heading"
          className="rounded-xl border border-slate-200 bg-white px-6 py-5"
        >
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-sky-700" aria-hidden="true" />
            <p
              id="adaptive-intro-heading"
              className="text-xs font-semibold tracking-wide text-sky-700"
            >
              Personalized Adaptive Practice · 2 Fresh Scenarios Per Concept
            </p>
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
            These questions target the concepts flagged in your initial diagnostic using new scenarios and edge cases to test conceptual transfer.
          </p>
          <ul className="mt-4 divide-y divide-slate-200 border-t border-slate-200">
            {targetedConcepts.map((item) => (
              <li key={item.testedConcept} className="py-3 first:pt-3 last:pb-0">
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-xs font-semibold tabular-nums text-sky-700">
                    {String(item.priorityOrder).padStart(2, '0')}.
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">
                      {item.testedConcept}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                      Objective: {item.learningObjective}
                    </p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Assessment Context & Progress Bar */}
      <section
        aria-label="Assessment progress"
        className="rounded-xl border border-slate-200 bg-white px-6 py-5"
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold tracking-tight text-slate-950">
              {isAdaptive ? `${topic} — Adaptive Practice` : topic}
            </h1>
            <p className="mt-0.5 text-xs text-slate-500">
              <span>{formatDifficulty(difficulty)}</span>
              <span aria-hidden="true"> · </span>
              <span>{context}</span>
              {referenceFileNames && referenceFileNames.length > 0 && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span title={referenceFileNames.join(', ')}>
                    {referenceFileNames.length === 1
                      ? `PDF: ${referenceFileNames[0]}`
                      : `${referenceFileNames.length} reference PDFs`}
                  </span>
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-slate-600 shrink-0">
            <span className="font-mono tabular-nums text-slate-900">
              Question {currentIndex + 1} of {totalQuestions}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {answeredCount}/{totalQuestions} answered
            </span>
            {flaggedIndices.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-amber-700">
                  {flaggedIndices.length} flagged
                </span>
              </>
            )}
          </div>
        </div>

        {/* Compositor-friendly Progress Bar */}
        <div
          className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-slate-100"
          role="progressbar"
          aria-valuenow={answeredCount}
          aria-valuemin={0}
          aria-valuemax={totalQuestions}
          aria-label="Answered questions progress"
        >
          <div
            className={`h-full w-full origin-left bg-sky-700 transition-transform duration-200 ease-out ${getProgressScaleClass(
              answeredCount,
              totalQuestions,
            )}`}
          />
        </div>

        {/* Question Step Selector */}
        <div
          className="mt-4 flex flex-wrap items-center gap-2"
          role="navigation"
          aria-label="Question navigator"
        >
          {questions.map((question, index) => {
            const isCurrent = index === currentIndex;
            const isAnswered = selectedAnswers[question.id] !== undefined;
            const isFlagged = Boolean(flaggedIds[question.id]);

            return (
              <button
                key={question.id}
                type="button"
                disabled={isSubmitting}
                onClick={() => setCurrentIndex(index)}
                aria-current={isCurrent ? 'step' : undefined}
                aria-label={`Question ${index + 1}${isAnswered ? ', answered' : ', unanswered'}${isFlagged ? ', flagged for review' : ''}`}
                className={`inline-flex h-10 min-w-[44px] cursor-pointer items-center justify-center gap-1 rounded-lg border px-2.5 font-mono text-xs font-semibold tabular-nums transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 disabled:cursor-not-allowed ${
                  isCurrent
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : isFlagged
                      ? 'border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100'
                      : isAnswered
                        ? 'border-sky-600 bg-sky-50 text-sky-900 hover:bg-sky-100'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                <span>{index + 1}</span>
                {isFlagged ? (
                  <Flag
                    className={`h-3 w-3 ${isCurrent ? 'text-amber-300' : 'text-amber-600'}`}
                    aria-hidden="true"
                  />
                ) : (
                  isAnswered &&
                  !isCurrent && (
                    <Check className="h-3 w-3 text-sky-700" aria-hidden="true" />
                  )
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Active Question Panel */}
      <motion.section
        key={currentQuestion.id}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        aria-labelledby="active-question-stem"
        className="rounded-xl border border-slate-200 bg-white"
      >
        <div className="border-b border-slate-200 px-6 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
              <span className="font-mono font-semibold tabular-nums text-sky-700">
                {isAdaptive ? 'Adaptive Q' : 'Question '}
                {String(currentIndex + 1).padStart(2, '0')}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {isAdaptive ? 'Practicing Concept: ' : 'Concept: '}
                <strong className="font-medium text-slate-700">
                  {currentQuestion.testedConcept}
                </strong>
              </span>
            </div>

            <button
              type="button"
              disabled={isSubmitting}
              aria-pressed={isCurrentFlagged}
              onClick={toggleFlagCurrent}
              className={`inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 disabled:cursor-not-allowed ${
                isCurrentFlagged
                  ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              <Flag
                className={`h-3.5 w-3.5 ${
                  isCurrentFlagged ? 'text-amber-600' : 'text-slate-400'
                }`}
                aria-hidden="true"
              />
              <span>{isCurrentFlagged ? 'Flagged' : 'Flag for review'}</span>
            </button>
          </div>

          <h2
            id="active-question-stem"
            className="mt-3 text-lg font-semibold leading-snug text-slate-950 sm:text-xl"
          >
            {currentQuestion.question}
          </h2>
        </div>

        {/* Selectable Options */}
        <div
          role="radiogroup"
          aria-labelledby="active-question-stem"
          className="space-y-3 p-6"
        >
          {currentQuestion.options.map((optionText, optionIndex) => {
            const isSelected = selectedForCurrent === optionIndex;
            const letter = OPTION_LETTERS[optionIndex] ?? String(optionIndex + 1);

            return (
              <button
                key={`${currentQuestion.id}-opt-${optionIndex}`}
                type="button"
                role="radio"
                aria-checked={isSelected}
                disabled={isSubmitting}
                onClick={() => onSelectOption(currentQuestion.id, optionIndex)}
                className={`flex min-h-[56px] w-full cursor-pointer items-start gap-3.5 rounded-lg border p-4 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 disabled:cursor-not-allowed ${
                  isSelected
                    ? 'border-sky-700 bg-sky-50/75 text-slate-950'
                    : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50/80'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-mono text-xs font-semibold transition-colors duration-150 ${
                    isSelected
                      ? 'bg-sky-700 text-white'
                      : 'border border-slate-300 bg-slate-50 text-slate-700'
                  }`}
                >
                  {letter}
                </span>
                <span className="flex-1 text-sm leading-relaxed sm:text-[15px]">
                  {optionText}
                </span>
                {isSelected && (
                  <span className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-sky-800 shrink-0">
                    <Check className="h-4 w-4" aria-hidden="true" />
                    <span className="hidden sm:inline">Selected</span>
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Submission Error Banner */}
        {submitError && !showConfirmModal && (
          <div className="border-t border-red-200 bg-red-50/80 px-6 py-4" role="alert">
            <div className="flex items-start gap-2.5 text-sm text-red-900">
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold">Submission failed</p>
                <p className="mt-0.5 text-xs text-red-800">{submitError}</p>
              </div>
            </div>
          </div>
        )}

        {/* Navigation Footer */}
        <div className="flex flex-col gap-3 border-t border-slate-200 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            disabled={isFirstQuestion || isSubmitting}
            onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
            className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 whitespace-nowrap transition-colors duration-150 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Previous</span>
          </button>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
            {!allAnswered && isLastQuestion && firstUnansweredIndex >= 0 && (
              <button
                type="button"
                onClick={() => setCurrentIndex(firstUnansweredIndex)}
                className="min-h-[40px] cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium text-sky-700 whitespace-nowrap transition-colors duration-150 hover:bg-sky-50 hover:text-sky-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
              >
                Jump to unanswered (Q{String(firstUnansweredIndex + 1).padStart(2, '0')})
              </button>
            )}

            {!isLastQuestion ? (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() =>
                  setCurrentIndex((prev) => Math.min(totalQuestions - 1, prev + 1))
                }
                className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-lg bg-slate-900 px-5 py-2 text-sm font-semibold text-white whitespace-nowrap transition-colors duration-150 hover:bg-slate-800 disabled:opacity-55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
              >
                <span>Next Question</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                disabled={!allAnswered || isSubmitting}
                onClick={() => setShowConfirmModal(true)}
                className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-lg bg-sky-700 px-5 py-2 text-sm font-semibold text-white whitespace-nowrap transition-colors duration-150 hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isAdaptive ? 'Submit Adaptive Practice' : 'Submit Assessment'}
                </span>
              </button>
            )}
          </div>
        </div>
      </motion.section>

      {/* Quiet Keyboard Shortcuts Legend */}
      <p className="hidden text-center text-xs text-slate-400 sm:block">
        Keyboard shortcuts: <span className="font-mono text-slate-500">A–D</span> select option
        <span aria-hidden="true"> · </span>
        <span className="font-mono text-slate-500">← →</span> navigate
        <span aria-hidden="true"> · </span>
        <span className="font-mono text-slate-500">F</span> flag for review
      </p>

      {/* Quick Submit Shortcut when all questions are answered while reviewing earlier items */}
      {allAnswered && !isLastQuestion && (
        <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white px-6 py-4 sm:flex-row sm:items-center">
          <p className="text-sm text-slate-700">
            All {totalQuestions} questions are answered. Review your choices or submit now for server-side evaluation.
          </p>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => setShowConfirmModal(true)}
            className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white whitespace-nowrap shrink-0 transition-colors duration-150 hover:bg-sky-800 disabled:opacity-55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            <span>
              {isAdaptive ? 'Submit Adaptive Practice' : 'Submit Assessment'}
            </span>
          </button>
        </div>
      )}

      {/* Submission Confirmation Modal */}
      {showConfirmModal && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/45 px-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-submit-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-lg"
          >
            <h2
              id="confirm-submit-title"
              className="text-lg font-bold tracking-tight text-slate-950"
            >
              {isAdaptive
                ? 'Submit Adaptive Practice for Evaluation?'
                : 'Submit Assessment for Grading?'}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              You have answered all {totalQuestions} questions for{' '}
              <span className="font-medium text-slate-900">{topic}</span>. Once submitted, your selections are locked and evaluated on the server
              {isAdaptive
                ? ' to generate your before-and-after learning improvement report.'
                : ' to reveal your score, misconception diagnoses, and personalized learning path.'}
            </p>

            {flaggedIndices.length > 0 && (
              <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-3 text-xs text-amber-950">
                <div className="flex items-start gap-2">
                  <Flag
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-semibold">
                      {flaggedIndices.length}{' '}
                      {flaggedIndices.length === 1 ? 'question' : 'questions'} flagged for review
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-2">
                      {flaggedIndices.map((idx) => (
                        <button
                          key={`jump-flag-${idx}`}
                          type="button"
                          onClick={() => {
                            setCurrentIndex(idx);
                            setShowConfirmModal(false);
                          }}
                          className="cursor-pointer font-mono font-semibold text-amber-900 underline decoration-amber-400 underline-offset-2 hover:text-amber-950"
                        >
                          Review Q{String(idx + 1).padStart(2, '0')}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {submitError && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-red-200 bg-red-50/80 px-3.5 py-3 text-xs text-red-900"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-semibold">Could not submit</p>
                    <p className="mt-0.5 text-red-800">{submitError}</p>
                  </div>
                </div>
              </div>
            )}

            <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setShowConfirmModal(false)}
                className="min-h-[42px] cursor-pointer rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 whitespace-nowrap transition-colors duration-150 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
              >
                Review Answers
              </button>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={onConfirmSubmit}
                className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-lg bg-sky-700 px-5 py-2 text-sm font-semibold text-white whitespace-nowrap transition-colors duration-150 hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Evaluating...</span>
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" aria-hidden="true" />
                    <span>Confirm &amp; Submit</span>
                  </>
                )}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}
