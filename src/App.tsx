import { MotionConfig } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AdaptiveReportView } from './components/AdaptiveReportView';
import { AssessmentLoadingState } from './components/AssessmentLoadingState';
import { Header } from './components/Header';
import type { LearningStage } from './components/Header';
import { LearningSetup } from './components/LearningSetup';
import { QuizInterface } from './components/QuizInterface';
import { ResultsView } from './components/ResultsView';
import type { CloudSaveStatus } from './components/ResultsView';
import { useFirebase } from './context/FirebaseContext';
import { formatFirestoreQuotaNotice, isQuotaExceededError } from './lib/firebase';
import {
  ApiRequestError,
  fetchAssessmentById,
  generateAdaptiveAssessment,
  generateAssessment,
  submitAdaptiveAssessment,
  submitAssessment,
} from './services/api';
import {
  fetchSavedAssessmentFromFirestore,
  listAdaptiveReportsForAssessment,
  saveAdaptiveEvaluationReport,
  saveAssessmentEvaluation,
} from './services/firestore.service';
import type {
  AdaptiveEvaluationReport,
  ApiValidationDetail,
  AssessmentDifficulty,
  AssessmentEvaluation,
  LearningContext,
  PublicAdaptiveAssessment,
  PublicAssessment,
  ReferencePdfUpload,
} from './types/assessment';

function syncAssessmentIdInUrl(assessmentId: string | null) {
  try {
    const url = new URL(window.location.href);
    if (assessmentId) {
      url.searchParams.set('assessmentId', assessmentId);
    } else {
      url.searchParams.delete('assessmentId');
    }
    window.history.replaceState({}, '', url.toString());
  } catch {
    // Ignore history API restrictions in embedded preview contexts
  }
}

export default function App() {
  const {
    user,
    authReady,
    isSigningIn,
    authError,
    savedAssessments,
    savedAssessmentIds,
    isLoadingHistory,
    historyError,
    signInWithGoogle,
    signOutUser,
    deleteAssessmentFromHistory,
  } = useFirebase();

  const [stage, setStage] = useState<LearningStage>('setup');

  // Setup configuration state
  const [topic, setTopic] = useState('');
  const [difficulty, setDifficulty] = useState<AssessmentDifficulty>('intermediate');
  const [context, setContext] = useState<LearningContext>('University Examinations');
  const [referenceFiles, setReferenceFiles] = useState<ReferencePdfUpload[]>([]);

  // Diagnostic generation state
  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [validationDetails, setValidationDetails] = useState<ApiValidationDetail[]>([]);
  const generateAbortRef = useRef<AbortController | null>(null);

  // Reopen previous assessment state
  const [isReopening, setIsReopening] = useState(false);
  const [reopenError, setReopenError] = useState<string | null>(null);
  const pendingUrlAssessmentIdRef = useRef<string | null>(null);

  // Original assessment & evaluation state
  const [assessment, setAssessment] = useState<PublicAssessment | null>(null);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [evaluation, setEvaluation] = useState<AssessmentEvaluation | null>(null);

  // Firestore persistence status for active diagnostic & adaptive evaluations
  const [cloudSaveStatus, setCloudSaveStatus] = useState<CloudSaveStatus>('idle');
  const [cloudSaveError, setCloudSaveError] = useState<string | null>(null);
  const [adaptiveSaveStatus, setAdaptiveSaveStatus] = useState<CloudSaveStatus>('idle');
  const [adaptiveSaveError, setAdaptiveSaveError] = useState<string | null>(null);
  const [savedAdaptiveReports, setSavedAdaptiveReports] = useState<AdaptiveEvaluationReport[]>(
    [],
  );

  // Adaptive practice & improvement report state
  const [isGeneratingAdaptive, setIsGeneratingAdaptive] = useState(false);
  const [adaptiveError, setAdaptiveError] = useState<string | null>(null);
  const adaptiveAbortRef = useRef<AbortController | null>(null);
  const [adaptiveAssessment, setAdaptiveAssessment] =
    useState<PublicAdaptiveAssessment | null>(null);
  const [adaptiveAnswers, setAdaptiveAnswers] = useState<Record<string, number>>({});
  const [isSubmittingAdaptive, setIsSubmittingAdaptive] = useState(false);
  const [adaptiveSubmitError, setAdaptiveSubmitError] = useState<string | null>(null);
  const [adaptiveReport, setAdaptiveReport] = useState<AdaptiveEvaluationReport | null>(
    null,
  );

  const persistEvaluationToFirestore = useCallback(
    async (targetEvaluation: AssessmentEvaluation, uid: string) => {
      if (savedAssessmentIds.has(targetEvaluation.assessmentId)) {
        setCloudSaveStatus('saved');
        setCloudSaveError(null);
        return;
      }
      setCloudSaveStatus('saving');
      setCloudSaveError(null);
      try {
        await saveAssessmentEvaluation(targetEvaluation, uid);
        setCloudSaveStatus('saved');
      } catch (error) {
        setCloudSaveStatus('error');
        setCloudSaveError(
          isQuotaExceededError(error)
            ? formatFirestoreQuotaNotice(error)
            : 'Unable to save assessment to Firestore.',
        );
      }
    },
    [savedAssessmentIds],
  );

  const persistAdaptiveReportToFirestore = useCallback(
    async (
      targetReport: AdaptiveEvaluationReport,
      uid: string,
      parentEval: AssessmentEvaluation | null,
    ) => {
      setAdaptiveSaveStatus('saving');
      setAdaptiveSaveError(null);
      try {
        await saveAdaptiveEvaluationReport(
          targetReport,
          uid,
          parentEval,
          savedAssessmentIds,
        );
        setAdaptiveSaveStatus('saved');
        if (parentEval && parentEval.assessmentId === targetReport.originalAssessmentId) {
          setCloudSaveStatus('saved');
          setCloudSaveError(null);
        }
        setSavedAdaptiveReports((prev) => {
          if (prev.some((item) => item.adaptiveAssessmentId === targetReport.adaptiveAssessmentId)) {
            return prev;
          }
          return [targetReport, ...prev];
        });
      } catch (error) {
        setAdaptiveSaveStatus('error');
        setAdaptiveSaveError(
          isQuotaExceededError(error)
            ? formatFirestoreQuotaNotice(error)
            : 'Unable to save adaptive report to Firestore.',
        );
      }
    },
    [savedAssessmentIds],
  );

  // Load any saved adaptive practice reports from Firestore when inspecting a saved evaluation
  useEffect(() => {
    if (!user || !evaluation || !savedAssessmentIds.has(evaluation.assessmentId)) {
      setSavedAdaptiveReports([]);
      return;
    }

    let cancelled = false;
    void listAdaptiveReportsForAssessment(evaluation.assessmentId, user.uid)
      .then((reports) => {
        if (!cancelled) {
          setSavedAdaptiveReports(reports);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSavedAdaptiveReports([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [user, evaluation, savedAssessmentIds]);

  const openEvaluationView = useCallback(
    (loadedEvaluation: AssessmentEvaluation, alreadyInCloud: boolean) => {
      setEvaluation(loadedEvaluation);
      setTopic(loadedEvaluation.topic);
      setDifficulty(loadedEvaluation.difficulty);
      setAssessment(null);
      setAdaptiveAssessment(null);
      setAdaptiveReport(null);
      setAdaptiveError(null);
      setCloudSaveStatus(alreadyInCloud ? 'saved' : 'idle');
      setCloudSaveError(null);
      syncAssessmentIdInUrl(loadedEvaluation.assessmentId);
      setStage('results');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [],
  );

  const loadAssessmentById = useCallback(
    async (assessmentId: string) => {
      const cleanedId = assessmentId.trim();
      setIsReopening(true);
      setReopenError(null);
      setGenerateError(null);
      setValidationDetails([]);

      // Instant lookup if already synced in the signed-in user's Firestore history
      const cachedCloudEval = savedAssessments.find(
        (item) => item.assessmentId === cleanedId,
      );
      if (cachedCloudEval) {
        openEvaluationView(cachedCloudEval, true);
        setIsReopening(false);
        return;
      }

      try {
        const retrieved = await fetchAssessmentById(cleanedId);

        if (retrieved.submitted) {
          openEvaluationView(
            retrieved.evaluation,
            savedAssessmentIds.has(retrieved.evaluation.assessmentId),
          );
        } else {
          setAssessment(retrieved.assessment);
          setTopic(retrieved.assessment.topic);
          setDifficulty(retrieved.assessment.difficulty);
          setSelectedAnswers({});
          setEvaluation(null);
          setSubmitError(null);
          syncAssessmentIdInUrl(retrieved.assessment.assessmentId);
          setStage('quiz');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      } catch (error: unknown) {
        // Fallback to Cloud Firestore when signed in (covers server restarts / expired in-memory sessions)
        if (user) {
          try {
            const firestoreEval = await fetchSavedAssessmentFromFirestore(cleanedId);
            if (firestoreEval) {
              openEvaluationView(firestoreEval, true);
              setIsReopening(false);
              return;
            }
          } catch {
            // Fall through to standard reopen error handling
          }
        }

        const message =
          error instanceof Error
            ? error.message
            : 'Unable to retrieve the requested assessment.';
        setReopenError(message);
        syncAssessmentIdInUrl(null);
        setStage('setup');
      } finally {
        setIsReopening(false);
      }
    },
    [openEvaluationView, savedAssessmentIds, savedAssessments, user],
  );

  // Capture ?assessmentId=... from URL on initial mount and restore once auth state is resolved
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initialId = params.get('assessmentId')?.trim();
    if (initialId) {
      pendingUrlAssessmentIdRef.current = initialId;
    }
  }, []);

  useEffect(() => {
    if (!authReady) {
      return;
    }
    const pendingId = pendingUrlAssessmentIdRef.current;
    if (pendingId) {
      pendingUrlAssessmentIdRef.current = null;
      void loadAssessmentById(pendingId);
    }
  }, [authReady, loadAssessmentById]);

  async function handleGenerateAssessment() {
    generateAbortRef.current?.abort();
    const controller = new AbortController();
    generateAbortRef.current = controller;

    setIsGenerating(true);
    setGenerateError(null);
    setReopenError(null);
    setValidationDetails([]);

    try {
      const created = await generateAssessment(
        {
          topic,
          difficulty,
          context,
          ...(referenceFiles.length > 0
            ? {
                referenceFiles: referenceFiles.map((file) => ({
                  name: file.name,
                  mimeType: file.mimeType,
                  dataBase64: file.dataBase64,
                })),
              }
            : {}),
        },
        controller.signal,
      );

      if (controller.signal.aborted) {
        return;
      }

      setAssessment(created);
      setSelectedAnswers({});
      setEvaluation(null);
      setSubmitError(null);
      setCloudSaveStatus('idle');
      setCloudSaveError(null);
      setAdaptiveAssessment(null);
      setAdaptiveAnswers({});
      setAdaptiveReport(null);
      setAdaptiveError(null);
      setAdaptiveSaveStatus('idle');
      setAdaptiveSaveError(null);
      setSavedAdaptiveReports([]);
      syncAssessmentIdInUrl(created.assessmentId);
      setStage('quiz');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error: unknown) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }

      if (error instanceof ApiRequestError) {
        setGenerateError(error.message);
        setValidationDetails(error.details ?? []);
      } else if (error instanceof Error) {
        setGenerateError(error.message);
      } else {
        setGenerateError('An unexpected error occurred while generating the assessment.');
      }
    } finally {
      if (!controller.signal.aborted) {
        setIsGenerating(false);
      }
    }
  }

  function handleCancelGeneration() {
    generateAbortRef.current?.abort();
    setIsGenerating(false);
  }

  function handleSelectOption(questionId: string, optionIndex: number) {
    setSelectedAnswers((prev) => ({
      ...prev,
      [questionId]: optionIndex,
    }));
    if (submitError) {
      setSubmitError(null);
    }
  }

  async function handleConfirmSubmit() {
    if (!assessment) {
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const answers = assessment.questions.map((question) => ({
        questionId: question.id,
        selectedOptionIndex: selectedAnswers[question.id],
      }));

      const graded = await submitAssessment({
        assessmentId: assessment.assessmentId,
        answers,
      });

      setEvaluation(graded);
      setAdaptiveError(null);
      setCloudSaveStatus('idle');
      setCloudSaveError(null);
      syncAssessmentIdInUrl(graded.assessmentId);
      setStage('results');
      window.scrollTo({ top: 0, behavior: 'smooth' });

      if (user) {
        void persistEvaluationToFirestore(graded, user.uid);
      }
    } catch (error: unknown) {
      if (error instanceof Error) {
        setSubmitError(error.message);
      } else {
        setSubmitError('Unable to submit assessment. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleStartAdaptivePractice() {
    const originalId = evaluation?.assessmentId ?? adaptiveReport?.originalAssessmentId;
    if (!originalId) {
      return;
    }

    adaptiveAbortRef.current?.abort();
    const controller = new AbortController();
    adaptiveAbortRef.current = controller;

    setIsGeneratingAdaptive(true);
    setAdaptiveError(null);

    try {
      const createdAdaptive = await generateAdaptiveAssessment(
        originalId,
        controller.signal,
      );

      if (controller.signal.aborted) {
        return;
      }

      setAdaptiveAssessment(createdAdaptive);
      setAdaptiveAnswers({});
      setAdaptiveSubmitError(null);
      setAdaptiveReport(null);
      setAdaptiveSaveStatus('idle');
      setAdaptiveSaveError(null);
      setStage('adaptive-quiz');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error: unknown) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to generate adaptive practice questions. Please try again.';
      setAdaptiveError(message);
    } finally {
      if (!controller.signal.aborted) {
        setIsGeneratingAdaptive(false);
      }
    }
  }

  function handleCancelAdaptiveGeneration() {
    adaptiveAbortRef.current?.abort();
    setIsGeneratingAdaptive(false);
  }

  function handleSelectAdaptiveOption(questionId: string, optionIndex: number) {
    setAdaptiveAnswers((prev) => ({
      ...prev,
      [questionId]: optionIndex,
    }));
    if (adaptiveSubmitError) {
      setAdaptiveSubmitError(null);
    }
  }

  async function handleConfirmAdaptiveSubmit() {
    if (!adaptiveAssessment) {
      return;
    }

    setIsSubmittingAdaptive(true);
    setAdaptiveSubmitError(null);

    try {
      const answers = adaptiveAssessment.questions.map((question) => ({
        questionId: question.id,
        selectedOptionIndex: adaptiveAnswers[question.id],
      }));

      const report = await submitAdaptiveAssessment({
        adaptiveAssessmentId: adaptiveAssessment.adaptiveAssessmentId,
        answers,
      });

      setAdaptiveReport(report);
      setAdaptiveError(null);
      setAdaptiveSaveStatus('idle');
      setAdaptiveSaveError(null);
      setStage('adaptive-report');
      window.scrollTo({ top: 0, behavior: 'smooth' });

      if (user) {
        void persistAdaptiveReportToFirestore(report, user.uid, evaluation);
      }
    } catch (error: unknown) {
      if (error instanceof Error) {
        setAdaptiveSubmitError(error.message);
      } else {
        setAdaptiveSubmitError('Unable to submit adaptive practice. Please try again.');
      }
    } finally {
      setIsSubmittingAdaptive(false);
    }
  }

  async function handleSignInAndSaveActive() {
    const signedInUser = await signInWithGoogle();
    if (!signedInUser) {
      return;
    }

    if (stage === 'results' && evaluation) {
      void persistEvaluationToFirestore(evaluation, signedInUser.uid);
    } else if (stage === 'adaptive-report' && adaptiveReport) {
      void persistAdaptiveReportToFirestore(adaptiveReport, signedInUser.uid, evaluation);
    }
  }

  function handleStartNew(clearTopic = false) {
    generateAbortRef.current?.abort();
    adaptiveAbortRef.current?.abort();
    setIsGenerating(false);
    setIsGeneratingAdaptive(false);
    setIsSubmitting(false);
    setIsSubmittingAdaptive(false);
    setGenerateError(null);
    setReopenError(null);
    setValidationDetails([]);
    setSubmitError(null);
    setAdaptiveError(null);
    setAdaptiveSubmitError(null);
    setAssessment(null);
    setSelectedAnswers({});
    setEvaluation(null);
    setCloudSaveStatus('idle');
    setCloudSaveError(null);
    setAdaptiveAssessment(null);
    setAdaptiveAnswers({});
    setAdaptiveReport(null);
    setAdaptiveSaveStatus('idle');
    setAdaptiveSaveError(null);
    setSavedAdaptiveReports([]);
    syncAssessmentIdInUrl(null);
    if (clearTopic) {
      setTopic('');
      setReferenceFiles([]);
    }
    setStage('setup');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const isAnyBusy =
    isGenerating ||
    isSubmitting ||
    isReopening ||
    isGeneratingAdaptive ||
    isSubmittingAdaptive;

  const effectiveCloudSaveStatus: CloudSaveStatus =
    evaluation && savedAssessmentIds.has(evaluation.assessmentId)
      ? 'saved'
      : cloudSaveStatus;

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
        <Header
          stage={stage}
          isBusy={isAnyBusy}
          userDisplayName={user ? user.displayName || user.email || 'Account' : null}
          authReady={authReady}
          isSigningIn={isSigningIn}
          onSignIn={() => void handleSignInAndSaveActive()}
          onSignOut={() => void signOutUser()}
          onStartNew={() => handleStartNew(false)}
        />

        <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10 sm:py-14">
          {isGenerating && (
            <AssessmentLoadingState
              mode="diagnostic"
              topic={topic.trim() || 'Conceptual Assessment'}
              difficulty={difficulty}
              context={context}
              referenceFileNames={referenceFiles.map((file) => file.name)}
              onCancel={handleCancelGeneration}
            />
          )}

          {!isGenerating && isGeneratingAdaptive && (
            <AssessmentLoadingState
              mode="adaptive"
              topic={evaluation?.topic ?? adaptiveReport?.topic ?? topic}
              difficulty={evaluation?.difficulty ?? adaptiveReport?.difficulty ?? difficulty}
              context={evaluation?.context ?? adaptiveReport?.context ?? context}
              targetedConcepts={(evaluation?.learningPath ?? []).map(
                (item) => item.testedConcept,
              )}
              onCancel={handleCancelAdaptiveGeneration}
            />
          )}

          {!isGenerating && !isGeneratingAdaptive && stage === 'setup' && (
            <LearningSetup
              topic={topic}
              difficulty={difficulty}
              context={context}
              referenceFiles={referenceFiles}
              isGenerating={isGenerating}
              isReopening={isReopening}
              errorMessage={generateError}
              validationDetails={validationDetails}
              reopenError={reopenError}
              isSignedIn={Boolean(user)}
              authReady={authReady}
              isSigningIn={isSigningIn}
              authError={authError}
              savedAssessments={savedAssessments}
              isLoadingHistory={isLoadingHistory}
              historyError={historyError}
              onTopicChange={(value) => {
                setTopic(value);
                if (generateError) {
                  setGenerateError(null);
                  setValidationDetails([]);
                }
              }}
              onDifficultyChange={setDifficulty}
              onContextChange={setContext}
              onReferenceFilesChange={(files) => {
                setReferenceFiles(files);
                if (generateError) {
                  setGenerateError(null);
                  setValidationDetails([]);
                }
              }}
              onSubmit={() => void handleGenerateAssessment()}
              onReopenAssessment={(id) => void loadAssessmentById(id)}
              onSignIn={() => void signInWithGoogle()}
              onOpenSavedAssessment={(savedEval) => openEvaluationView(savedEval, true)}
              onDeleteSavedAssessment={(id) => void deleteAssessmentFromHistory(id)}
            />
          )}

          {!isGenerating && !isGeneratingAdaptive && stage === 'quiz' && assessment && (
            <QuizInterface
              mode="diagnostic"
              sessionKey={assessment.assessmentId}
              topic={assessment.topic}
              difficulty={assessment.difficulty}
              context={assessment.context}
              referenceFileNames={assessment.referenceFileNames}
              questions={assessment.questions}
              selectedAnswers={selectedAnswers}
              isSubmitting={isSubmitting}
              submitError={submitError}
              onSelectOption={handleSelectOption}
              onConfirmSubmit={() => void handleConfirmSubmit()}
              onResetToSetup={() => handleStartNew(false)}
            />
          )}

          {!isGenerating && !isGeneratingAdaptive && stage === 'results' && evaluation && (
            <ResultsView
              evaluation={evaluation}
              isStartingAdaptive={isGeneratingAdaptive}
              adaptiveError={adaptiveError}
              isSignedIn={Boolean(user)}
              isSigningIn={isSigningIn}
              cloudSaveStatus={effectiveCloudSaveStatus}
              cloudSaveError={cloudSaveError}
              savedAdaptiveReports={savedAdaptiveReports}
              onSignInToSave={() => void handleSignInAndSaveActive()}
              onRetryCloudSave={() => {
                if (user && evaluation) {
                  void persistEvaluationToFirestore(evaluation, user.uid);
                }
              }}
              onOpenSavedAdaptiveReport={(report) => {
                setAdaptiveReport(report);
                setAdaptiveSaveStatus('saved');
                setAdaptiveSaveError(null);
                setStage('adaptive-report');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onStartAdaptivePractice={() => void handleStartAdaptivePractice()}
              onPracticeSameTopic={() => handleStartNew(false)}
              onStartNewTopic={() => handleStartNew(true)}
            />
          )}

          {!isGenerating &&
            !isGeneratingAdaptive &&
            stage === 'adaptive-quiz' &&
            adaptiveAssessment && (
              <QuizInterface
                mode="adaptive"
                sessionKey={adaptiveAssessment.adaptiveAssessmentId}
                topic={adaptiveAssessment.topic}
                difficulty={adaptiveAssessment.difficulty}
                context={adaptiveAssessment.context}
                questions={adaptiveAssessment.questions}
                targetedConcepts={adaptiveAssessment.targetedConcepts}
                selectedAnswers={adaptiveAnswers}
                isSubmitting={isSubmittingAdaptive}
                submitError={adaptiveSubmitError}
                onSelectOption={handleSelectAdaptiveOption}
                onConfirmSubmit={() => void handleConfirmAdaptiveSubmit()}
                onResetToSetup={() => handleStartNew(false)}
              />
            )}

          {!isGenerating &&
            !isGeneratingAdaptive &&
            stage === 'adaptive-report' &&
            adaptiveReport && (
              <AdaptiveReportView
                report={adaptiveReport}
                isGeneratingAnother={isGeneratingAdaptive}
                adaptiveError={adaptiveError}
                isSignedIn={Boolean(user)}
                isSigningIn={isSigningIn}
                cloudSaveStatus={adaptiveSaveStatus}
                cloudSaveError={adaptiveSaveError}
                onSignInToSave={() => void handleSignInAndSaveActive()}
                onRetryCloudSave={() => {
                  if (user && adaptiveReport) {
                    void persistAdaptiveReportToFirestore(
                      adaptiveReport,
                      user.uid,
                      evaluation,
                    );
                  }
                }}
                onGenerateAnotherPractice={() => void handleStartAdaptivePractice()}
                onViewOriginalResults={() => {
                  if (evaluation) {
                    setStage('results');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  } else {
                    void loadAssessmentById(adaptiveReport.originalAssessmentId);
                  }
                }}
                onStartNewAssessment={() => handleStartNew(true)}
              />
            )}
        </main>

        <footer className="border-t border-slate-200 bg-white">
          <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-2 px-6 py-5 text-xs text-slate-500 sm:flex-row sm:items-center">
            <span>ConceptIQ</span>
            <span>Conceptual assessments &amp; adaptive practice</span>
          </div>
        </footer>
      </div>
    </MotionConfig>
  );
}
