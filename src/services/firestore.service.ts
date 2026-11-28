import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import type { Unsubscribe } from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../lib/firebase';
import type {
  AdaptiveEvaluationReport,
  AssessmentDifficulty,
  AssessmentEvaluation,
  ConceptInsightsSummary,
  PublicLearningPathItem,
} from '../types/assessment';

// Synchronized verbatim with firebase-blueprint.json & firestore.rules
const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
const MAX_ID_LENGTH = 128;
const MAX_TOPIC_LENGTH = 120;
const MAX_CONTEXT_LENGTH = 160;
const MAX_SUBMITTED_AT_LENGTH = 64;
const MAX_SUMMARY_LENGTH = 1200;
const MAX_REF_FILES = 3;
const MAX_REF_FILENAME_LENGTH = 120;
const MAX_RESULTS_COUNT = 10;
const MAX_LEARNING_PATH_COUNT = 5;
const MAX_CONCEPT_COMPARISONS_COUNT = 5;
const MAX_CONCEPT_LABEL_LENGTH = 200;

const ALLOWED_DIFFICULTIES: readonly AssessmentDifficulty[] = [
  'beginner',
  'intermediate',
  'advanced',
];

function clampString(
  value: string,
  maxLength: number,
  fallback = '',
  minLength = 1,
): string {
  const trimmed = value.trim();
  if (trimmed.length < minLength) {
    return fallback;
  }
  return trimmed.slice(0, maxLength);
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }

  if (value !== null && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (entry !== undefined) {
        result[key] = stripUndefinedDeep(entry);
      }
    }
    return result as T;
  }

  return value;
}

function assertValidId(value: string, label: string): string {
  const cleaned = value.trim();
  if (
    cleaned.length < 1 ||
    cleaned.length > MAX_ID_LENGTH ||
    !ID_PATTERN.test(cleaned)
  ) {
    throw new Error(`Invalid ${label} format for Firestore persistence.`);
  }
  return cleaned;
}

function normalizeDifficulty(value: string): AssessmentDifficulty {
  return (ALLOWED_DIFFICULTIES as readonly string[]).includes(value)
    ? (value as AssessmentDifficulty)
    : 'intermediate';
}

function buildConceptInsights(evaluation: AssessmentEvaluation): ConceptInsightsSummary {
  if (evaluation.conceptInsights) {
    return stripUndefinedDeep({
      demonstratedConcepts: evaluation.conceptInsights.demonstratedConcepts
        .slice(0, MAX_RESULTS_COUNT)
        .map((c) => clampString(c, MAX_CONCEPT_LABEL_LENGTH, 'Concept')),
      conceptsNeedingAttention: evaluation.conceptInsights.conceptsNeedingAttention
        .slice(0, MAX_RESULTS_COUNT)
        .map((c) => clampString(c, MAX_CONCEPT_LABEL_LENGTH, 'Concept')),
      identifiedMisconceptionCount: Math.max(
        0,
        Math.min(MAX_RESULTS_COUNT, Math.trunc(evaluation.conceptInsights.identifiedMisconceptionCount)),
      ),
      revisionPriorities: evaluation.conceptInsights.revisionPriorities.slice(0, MAX_RESULTS_COUNT),
    });
  }

  const demonstratedConcepts: string[] = [];
  const conceptsNeedingAttention: string[] = [];
  const revisionPriorities: ConceptInsightsSummary['revisionPriorities'] = [];

  for (const item of evaluation.results.slice(0, MAX_RESULTS_COUNT)) {
    const label = clampString(item.testedConcept, MAX_CONCEPT_LABEL_LENGTH, 'Concept');
    if (item.isCorrect) {
      demonstratedConcepts.push(label);
    } else {
      conceptsNeedingAttention.push(label);
      revisionPriorities.push({
        questionId: item.id,
        testedConcept: label,
        likelyMisconception:
          item.diagnosis?.misconception || `Potential misunderstanding around ${label}.`,
        recommendedNextStep:
          item.diagnosis?.recommendedNextStep || `Review ${label} and compare core principles.`,
      });
    }
  }

  return stripUndefinedDeep({
    demonstratedConcepts,
    conceptsNeedingAttention,
    identifiedMisconceptionCount: revisionPriorities.length,
    revisionPriorities,
  });
}

function buildLearningPath(evaluation: AssessmentEvaluation): PublicLearningPathItem[] {
  if (Array.isArray(evaluation.learningPath)) {
    return stripUndefinedDeep(evaluation.learningPath.slice(0, MAX_LEARNING_PATH_COUNT));
  }
  return [];
}

function buildAssessmentFirestorePayload(
  evaluation: AssessmentEvaluation,
  ownerId: string,
): Record<string, unknown> {
  const assessmentId = assertValidId(evaluation.assessmentId, 'assessmentId');
  const safeOwnerId = assertValidId(ownerId, 'ownerId');
  const results = stripUndefinedDeep(evaluation.results.slice(0, MAX_RESULTS_COUNT));
  const totalQuestions = Math.max(1, Math.min(MAX_RESULTS_COUNT, results.length));
  const correctCount = Math.max(
    0,
    Math.min(totalQuestions, Math.trunc(evaluation.correctCount)),
  );
  const incorrectCount = totalQuestions - correctCount;
  const accuracyPercentage = Math.max(
    0,
    Math.min(100, Math.round((correctCount / totalQuestions) * 100)),
  );

  const sanitizedReferenceNames = Array.isArray(evaluation.referenceFileNames)
    ? evaluation.referenceFileNames
        .map((name) => clampString(String(name), MAX_REF_FILENAME_LENGTH))
        .filter((name) => name.length > 0)
        .slice(0, MAX_REF_FILES)
    : [];

  const payload: Record<string, unknown> = {
    assessmentId,
    ownerId: safeOwnerId,
    topic: clampString(evaluation.topic, MAX_TOPIC_LENGTH, 'Untitled Topic', 2),
    difficulty: normalizeDifficulty(evaluation.difficulty),
    context: clampString(evaluation.context, MAX_CONTEXT_LENGTH, 'Self-learning', 2),
    totalQuestions,
    correctCount,
    incorrectCount,
    accuracyPercentage,
    submittedAt: clampString(
      evaluation.submittedAt || new Date().toISOString(),
      MAX_SUBMITTED_AT_LENGTH,
      new Date().toISOString(),
    ),
    createdAt: serverTimestamp(),
    status: 'submitted',
    results,
    conceptInsights: buildConceptInsights(evaluation),
    learningPath: buildLearningPath(evaluation),
  };

  if (sanitizedReferenceNames.length > 0) {
    payload.referenceFileNames = sanitizedReferenceNames;
  }

  return payload;
}

function buildAdaptiveReportFirestorePayload(
  report: AdaptiveEvaluationReport,
  ownerId: string,
): Record<string, unknown> {
  const adaptiveAssessmentId = assertValidId(
    report.adaptiveAssessmentId,
    'adaptiveAssessmentId',
  );
  const originalAssessmentId = assertValidId(
    report.originalAssessmentId,
    'originalAssessmentId',
  );
  const safeOwnerId = assertValidId(ownerId, 'ownerId');
  const results = stripUndefinedDeep(report.results.slice(0, MAX_RESULTS_COUNT));
  const totalQuestions = Math.max(1, Math.min(MAX_RESULTS_COUNT, results.length));
  const correctCount = Math.max(
    0,
    Math.min(totalQuestions, Math.trunc(report.correctCount)),
  );
  const incorrectCount = totalQuestions - correctCount;
  const accuracyPercentage = Math.max(
    0,
    Math.min(100, Math.round((correctCount / totalQuestions) * 100)),
  );

  const rawComparisons = Array.isArray(report.conceptComparisons)
    ? report.conceptComparisons.slice(0, MAX_CONCEPT_COMPARISONS_COUNT)
    : [];
  const conceptComparisons = stripUndefinedDeep(
    rawComparisons.length > 0
      ? rawComparisons
      : [
          {
            concept: clampString(report.topic, MAX_CONCEPT_LABEL_LENGTH, 'Target Concept'),
            previousStatus: 'needs_revision',
            currentStatus: correctCount === totalQuestions ? 'improved' : 'still_needs_work',
            previousMisconception: 'Previous concept gap identified.',
            currentOutcome: clampString(
              report.overallSummary,
              MAX_SUMMARY_LENGTH,
              'Adaptive practice session completed.',
            ),
            recommendedNextStep: 'Continue reviewing targeted explanations.',
          },
        ],
  );

  return {
    adaptiveAssessmentId,
    originalAssessmentId,
    ownerId: safeOwnerId,
    topic: clampString(report.topic, MAX_TOPIC_LENGTH, 'Untitled Topic', 2),
    difficulty: normalizeDifficulty(report.difficulty),
    context: clampString(report.context, MAX_CONTEXT_LENGTH, 'Self-learning', 2),
    totalQuestions,
    correctCount,
    incorrectCount,
    accuracyPercentage,
    submittedAt: clampString(
      report.submittedAt || new Date().toISOString(),
      MAX_SUBMITTED_AT_LENGTH,
      new Date().toISOString(),
    ),
    createdAt: serverTimestamp(),
    status: 'submitted',
    results,
    conceptComparisons,
    remainingMisconceptionCount: Math.max(
      0,
      Math.min(MAX_RESULTS_COUNT, Math.trunc(report.remainingMisconceptionCount)),
    ),
    overallSummary: clampString(
      report.overallSummary,
      MAX_SUMMARY_LENGTH,
      'Adaptive practice session completed.',
    ),
    canGenerateAnotherPractice: Boolean(report.canGenerateAnotherPractice),
  };
}

function mapDocToAssessmentEvaluation(data: Record<string, unknown>): AssessmentEvaluation {
  const referenceFileNames = Array.isArray(data.referenceFileNames)
    ? data.referenceFileNames.filter((item): item is string => typeof item === 'string')
    : undefined;

  return {
    assessmentId: String(data.assessmentId ?? ''),
    topic: String(data.topic ?? ''),
    difficulty: normalizeDifficulty(String(data.difficulty ?? 'intermediate')),
    context: String(data.context ?? ''),
    ...(referenceFileNames && referenceFileNames.length > 0 ? { referenceFileNames } : {}),
    totalQuestions: Number(data.totalQuestions ?? 0),
    correctCount: Number(data.correctCount ?? 0),
    incorrectCount: Number(data.incorrectCount ?? 0),
    accuracyPercentage: Number(data.accuracyPercentage ?? 0),
    submittedAt: String(data.submittedAt ?? ''),
    results: Array.isArray(data.results) ? (data.results as AssessmentEvaluation['results']) : [],
    conceptInsights: data.conceptInsights as ConceptInsightsSummary | undefined,
    learningPath: Array.isArray(data.learningPath)
      ? (data.learningPath as PublicLearningPathItem[])
      : [],
  };
}

function mapDocToAdaptiveReport(data: Record<string, unknown>): AdaptiveEvaluationReport {
  return {
    adaptiveAssessmentId: String(data.adaptiveAssessmentId ?? ''),
    originalAssessmentId: String(data.originalAssessmentId ?? ''),
    topic: String(data.topic ?? ''),
    difficulty: normalizeDifficulty(String(data.difficulty ?? 'intermediate')),
    context: String(data.context ?? ''),
    totalQuestions: Number(data.totalQuestions ?? 0),
    correctCount: Number(data.correctCount ?? 0),
    incorrectCount: Number(data.incorrectCount ?? 0),
    accuracyPercentage: Number(data.accuracyPercentage ?? 0),
    submittedAt: String(data.submittedAt ?? ''),
    results: Array.isArray(data.results)
      ? (data.results as AdaptiveEvaluationReport['results'])
      : [],
    conceptComparisons: Array.isArray(data.conceptComparisons)
      ? (data.conceptComparisons as AdaptiveEvaluationReport['conceptComparisons'])
      : [],
    remainingMisconceptionCount: Number(data.remainingMisconceptionCount ?? 0),
    overallSummary: String(data.overallSummary ?? ''),
    canGenerateAnotherPractice: Boolean(data.canGenerateAnotherPractice),
  };
}

export async function saveAssessmentEvaluation(
  evaluation: AssessmentEvaluation,
  ownerId: string,
): Promise<void> {
  const path = `assessments/${evaluation.assessmentId}`;
  try {
    const payload = buildAssessmentFirestorePayload(evaluation, ownerId);
    await setDoc(doc(db, 'assessments', evaluation.assessmentId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveAdaptiveEvaluationReport(
  report: AdaptiveEvaluationReport,
  ownerId: string,
  parentEvaluation: AssessmentEvaluation | null,
  alreadySavedAssessmentIds: ReadonlySet<string>,
): Promise<void> {
  if (
    parentEvaluation &&
    parentEvaluation.assessmentId === report.originalAssessmentId &&
    !alreadySavedAssessmentIds.has(report.originalAssessmentId)
  ) {
    await saveAssessmentEvaluation(parentEvaluation, ownerId);
  }

  const path = `assessments/${report.originalAssessmentId}/adaptiveReports/${report.adaptiveAssessmentId}`;
  try {
    const payload = buildAdaptiveReportFirestorePayload(report, ownerId);
    await setDoc(
      doc(
        db,
        'assessments',
        report.originalAssessmentId,
        'adaptiveReports',
        report.adaptiveAssessmentId,
      ),
      payload,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeToUserAssessments(
  ownerId: string,
  onData: (assessments: AssessmentEvaluation[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const collectionPath = 'assessments';
  const assessmentsQuery = query(
    collection(db, collectionPath),
    where('ownerId', '==', ownerId),
    limit(50),
  );

  return onSnapshot(
    assessmentsQuery,
    (snapshot) => {
      const items = snapshot.docs
        .map((docSnap) => mapDocToAssessmentEvaluation(docSnap.data()))
        .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, collectionPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function fetchSavedAssessmentFromFirestore(
  assessmentId: string,
): Promise<AssessmentEvaluation | null> {
  const cleanedId = assessmentId.trim();
  if (!ID_PATTERN.test(cleanedId) || cleanedId.length > MAX_ID_LENGTH) {
    return null;
  }

  const path = `assessments/${cleanedId}`;
  try {
    const snap = await getDoc(doc(db, 'assessments', cleanedId));
    if (!snap.exists()) {
      return null;
    }
    return mapDocToAssessmentEvaluation(snap.data());
  } catch (error) {
    // Non-existent docs also evaluate to permission-denied under strict owner-only rules
    // (preventing existence probing). Return null for permission-denied lookups unless needed.
    const message = error instanceof Error ? error.message : String(error);
    if (/permission[- ]denied|insufficient permissions/i.test(message)) {
      return null;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function listAdaptiveReportsForAssessment(
  assessmentId: string,
  ownerId: string,
): Promise<AdaptiveEvaluationReport[]> {
  const cleanedId = assertValidId(assessmentId, 'assessmentId');
  const path = `assessments/${cleanedId}/adaptiveReports`;
  try {
    const reportsQuery = query(
      collection(db, 'assessments', cleanedId, 'adaptiveReports'),
      where('ownerId', '==', ownerId),
      limit(20),
    );
    const snapshot = await getDocs(reportsQuery);
    return snapshot.docs
      .map((docSnap) => mapDocToAdaptiveReport(docSnap.data()))
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteSavedAssessmentWithReports(
  assessmentId: string,
  ownerId: string,
): Promise<void> {
  const cleanedId = assertValidId(assessmentId, 'assessmentId');
  const childPath = `assessments/${cleanedId}/adaptiveReports`;

  // Delete child adaptive reports first while the parent document still exists
  // so Master Gate ownership validation succeeds cleanly.
  try {
    const childQuery = query(
      collection(db, 'assessments', cleanedId, 'adaptiveReports'),
      where('ownerId', '==', ownerId),
      limit(20),
    );
    const childSnap = await getDocs(childQuery);
    for (const childDoc of childSnap.docs) {
      await deleteDoc(childDoc.ref);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, childPath);
  }

  const parentPath = `assessments/${cleanedId}`;
  try {
    await deleteDoc(doc(db, 'assessments', cleanedId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, parentPath);
  }
}
