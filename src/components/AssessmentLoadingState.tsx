import { Check, FileText, Loader2 } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';

interface AssessmentLoadingStateProps {
  mode: 'diagnostic' | 'adaptive';
  topic: string;
  difficulty: string;
  context?: string;
  referenceFileNames?: string[];
  targetedConcepts?: string[];
  onCancel?: () => void;
}

interface LoadingStep {
  title: string;
  detail: string;
}

function formatDifficulty(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : '';
}

function formatElapsed(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function getProgressScaleClass(stepIndex: number, totalSteps: number): string {
  if (totalSteps <= 1) return 'scale-x-100';
  const ratio = (stepIndex + 1) / totalSteps;
  if (ratio >= 0.95) return 'scale-x-[92%]';
  if (ratio >= 0.7) return 'scale-x-75';
  if (ratio >= 0.45) return 'scale-x-50';
  return 'scale-x-25';
}

function buildLoadingSteps(
  mode: 'diagnostic' | 'adaptive',
  topic: string,
  difficulty: string,
  hasReferencePdfs: boolean,
): LoadingStep[] {
  const difficultyLabel = difficulty ? difficulty.toLowerCase() : 'selected';
  const topicLabel = topic.trim() || 'your topic';

  if (mode === 'adaptive') {
    return [
      {
        title: 'Reviewing what to practice',
        detail: 'Focusing on the concepts that tripped you up in your first assessment.',
      },
      {
        title: 'Writing fresh practice questions',
        detail: 'Creating new scenarios so you can apply those ideas from a fresh angle.',
      },
      {
        title: 'Preparing helpful explanations',
        detail: 'Adding clear takeaways so you can see where your understanding grows.',
      },
      {
        title: 'Getting your practice ready',
        detail: 'Setting up your personalized practice session now.',
      },
    ];
  }

  if (hasReferencePdfs) {
    return [
      {
        title: 'Reading your study materials',
        detail: 'Scanning your uploaded PDFs so questions match your exact notes and terms.',
      },
      {
        title: 'Writing questions from your notes',
        detail: `Creating five ${difficultyLabel}-level scenarios grounded in your materials.`,
      },
      {
        title: 'Preparing tailored explanations',
        detail: 'Adding clear guidance and common pitfalls to help you learn from every answer.',
      },
      {
        title: 'Getting your assessment ready',
        detail: 'Putting the finishing touches on your questions.',
      },
    ];
  }

  return [
    {
      title: 'Understanding your topic',
      detail: `Mapping out the core ideas in ${topicLabel} at a ${difficultyLabel} level.`,
    },
    {
      title: 'Writing real-world questions',
      detail: 'Creating five scenarios that test genuine understanding instead of memorization.',
    },
    {
      title: 'Preparing helpful explanations',
      detail: 'Adding clear feedback and common misconceptions to guide your review.',
    },
    {
      title: 'Getting your assessment ready',
      detail: 'Putting the finishing touches on your personalized quiz.',
    },
  ];
}

export function AssessmentLoadingState({
  mode,
  topic,
  difficulty,
  context,
  referenceFileNames,
  targetedConcepts,
  onCancel,
}: AssessmentLoadingStateProps) {
  const hasReferencePdfs =
    mode === 'diagnostic' && Boolean(referenceFileNames && referenceFileNames.length > 0);
  const steps = buildLoadingSteps(mode, topic, difficulty, hasReferencePdfs);
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    setActiveStepIndex(0);
    setElapsedSeconds(0);

    const stepInterval = window.setInterval(() => {
      setActiveStepIndex((prev) => (prev < steps.length - 1 ? prev + 1 : prev));
    }, 3400);

    const clockInterval = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);

    return () => {
      window.clearInterval(stepInterval);
      window.clearInterval(clockInterval);
    };
  }, [steps.length, mode]);

  const activeStep = steps[activeStepIndex] ?? steps[0];

  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      aria-live="polite"
      className="mx-auto max-w-2xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs"
    >
      {/* Top Header Strip */}
      <div className="border-b border-slate-200 px-6 py-6 sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Loader2
              className="h-4 w-4 animate-spin text-sky-700 shrink-0"
              aria-hidden="true"
            />
            <p className="text-xs font-semibold text-sky-700">
              {mode === 'adaptive'
                ? 'Building Your Practice Set'
                : 'Creating Your Assessment'}
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-slate-500">
            {formatElapsed(elapsedSeconds)}
          </span>
        </div>

        <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-950 text-balance">
          {topic}
        </h1>

        <p className="mt-1.5 text-xs text-slate-500">
          <span>{formatDifficulty(difficulty)}</span>
          {context && (
            <>
              <span aria-hidden="true"> · </span>
              <span>{context}</span>
            </>
          )}
          <span aria-hidden="true"> · </span>
          <span>
            {mode === 'adaptive'
              ? `${(targetedConcepts?.length ?? 0) * 2 || 'Fresh'} practice questions`
              : '5 questions'}
          </span>
          {hasReferencePdfs && referenceFileNames && (
            <>
              <span aria-hidden="true"> · </span>
              <span>
                {referenceFileNames.length}{' '}
                {referenceFileNames.length === 1 ? 'PDF attached' : 'PDFs attached'}
              </span>
            </>
          )}
        </p>

        {/* Smooth Progress Indicator */}
        <div
          className="mt-5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100"
          aria-hidden="true"
        >
          <div
            className={`h-full w-full origin-left bg-sky-700 transition-transform duration-500 ease-out ${getProgressScaleClass(
              activeStepIndex,
              steps.length,
            )}`}
          />
        </div>
      </div>

      {/* Step Progression Checklist */}
      <div className="px-6 py-6 sm:px-8">
        <motion.p
          key={activeStep.detail}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="text-sm font-medium leading-relaxed text-slate-800"
        >
          {activeStep.detail}
        </motion.p>

        <ol className="mt-6 divide-y divide-slate-100 border-y border-slate-200">
          {steps.map((step, index) => {
            const isCompleted = index < activeStepIndex;
            const isCurrent = index === activeStepIndex;

            return (
              <li
                key={step.title}
                className="flex items-center justify-between gap-4 py-3.5 text-sm"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    aria-hidden="true"
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-mono text-xs font-semibold transition-colors duration-150 ${
                      isCompleted
                        ? 'bg-emerald-50 text-emerald-700'
                        : isCurrent
                          ? 'bg-sky-700 text-white'
                          : 'bg-slate-100 text-slate-400'
                    }`}
                  >
                    {isCompleted ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      String(index + 1).padStart(2, '0')
                    )}
                  </span>
                  <span
                    className={`truncate transition-colors duration-150 ${
                      isCurrent
                        ? 'font-semibold text-slate-950'
                        : isCompleted
                          ? 'font-medium text-slate-700'
                          : 'text-slate-400'
                    }`}
                  >
                    {step.title}
                  </span>
                </div>

                <span className="shrink-0 text-xs font-medium">
                  {isCompleted ? (
                    <span className="text-emerald-700">Done</span>
                  ) : isCurrent ? (
                    <span className="text-sky-700">Working...</span>
                  ) : (
                    <span className="text-slate-400">Up next</span>
                  )}
                </span>
              </li>
            );
          })}
        </ol>

        {hasReferencePdfs && referenceFileNames && (
          <div className="mt-6">
            <p className="text-xs font-semibold text-slate-600">
              Using your study materials
            </p>
            <ul className="mt-2.5 space-y-1.5 text-sm text-slate-800">
              {referenceFileNames.map((fileName) => (
                <li key={fileName} className="flex items-center gap-2 min-w-0">
                  <FileText
                    className="h-3.5 w-3.5 shrink-0 text-sky-700"
                    aria-hidden="true"
                  />
                  <span className="truncate">{fileName}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {mode === 'adaptive' && targetedConcepts && targetedConcepts.length > 0 && (
          <div className="mt-6">
            <p className="text-xs font-semibold text-slate-600">
              Concepts in this practice set
            </p>
            <ul className="mt-2.5 space-y-1.5 text-sm text-slate-800">
              {targetedConcepts.map((concept, idx) => (
                <li key={concept} className="flex items-baseline gap-2.5">
                  <span className="font-mono text-xs font-semibold tabular-nums text-sky-700">
                    {String(idx + 1).padStart(2, '0')}.
                  </span>
                  <span>{concept}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {onCancel && (
        <div className="flex items-center justify-between gap-4 border-t border-slate-200 bg-slate-50/70 px-6 py-4 sm:px-8">
          <p className="text-xs text-slate-500">
            {hasReferencePdfs
              ? 'Reading your PDFs usually takes about 15–35 seconds.'
              : 'This usually takes about 10–25 seconds.'}
          </p>
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[40px] cursor-pointer rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 whitespace-nowrap shrink-0 transition-colors duration-150 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
          >
            Cancel
          </button>
        </div>
      )}
    </motion.section>
  );
}
