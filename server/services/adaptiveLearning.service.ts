import type {
  AdaptiveConceptTarget,
  AdaptiveEvaluationReport,
  AdaptiveLearningStatus,
  ConceptProgressComparison,
  GeneratedAdaptiveAssessmentRecord,
  GeneratedAssessmentQuestion,
  GradedQuestionResult,
  LearningPathSeverity,
  PublicLearningPathItem,
  QuestionMisconceptionDiagnosis,
} from '../types/assessment.ts';

export const MAX_ADAPTIVE_CONCEPTS = 3;
export const QUESTIONS_PER_ADAPTIVE_CONCEPT = 2;
export const MAX_ADAPTIVE_SESSIONS_PER_ORIGINAL = 3;

const HIGH_SEVERITY_KEYWORDS = [
  'fundamental',
  'core',
  'conflat',
  'revers',
  'invert',
  'opposite',
  'deadlock',
  'race',
  'consistency',
  'invariant',
  'caus',
  'guarantee',
  'always',
  'never',
];

/**
 * Resolves the misconception diagnosis exclusively for the learner's selected
 * incorrect option using pre-generated server-side diagnostic metadata.
 * Falls back gracefully if metadata is unexpectedly incomplete.
 */
export function resolveSelectedOptionDiagnosis(
  question: GeneratedAssessmentQuestion,
  selectedOptionIndex: number,
): QuestionMisconceptionDiagnosis {
  const diagnostics = Array.isArray(question.optionDiagnostics)
    ? question.optionDiagnostics
    : [];

  const matched = diagnostics.find(
    (entry) =>
      entry &&
      entry.optionIndex === selectedOptionIndex &&
      entry.optionIndex !== question.correctAnswerIndex,
  );

  const misconception =
    matched?.misconception?.trim() ||
    `A likely conceptual misunderstanding around how ${question.testedConcept} behaves in this scenario.`;
  const reasoning =
    matched?.reasoning?.trim() ||
    `The selected option shares familiar terminology with ${question.testedConcept}, which can make it seem plausible before tracing the underlying mechanism.`;
  const correction = matched?.correction?.trim() || question.explanation;
  const recommendedNextStep =
    matched?.recommendedNextStep?.trim() ||
    `Review ${question.testedConcept} and trace the conditions that determine the correct outcome.`;

  return {
    questionId: question.id,
    testedConcept: question.testedConcept,
    selectedOptionIndex,
    misconception,
    reasoning,
    correction,
    recommendedNextStep,
  };
}

function scoreMisconceptionSeverity(
  result: GradedQuestionResult,
  originalOrder: number,
): { score: number; severity: LearningPathSeverity } {
  const diagnosisText = (
    (result.diagnosis?.misconception ?? '') +
    ' ' +
    (result.diagnosis?.reasoning ?? '')
  ).toLowerCase();

  let keywordHits = 0;
  for (const keyword of HIGH_SEVERITY_KEYWORDS) {
    if (diagnosisText.includes(keyword)) {
      keywordHits += 1;
    }
  }

  // Foundational concepts tend to appear earlier; combine diagnostic richness with position.
  const difficultyWeight =
    result.difficulty === 'advanced' ? 3 : result.difficulty === 'intermediate' ? 2 : 1;
  const diagnosticScore = Math.min(4, keywordHits) * 2 + difficultyWeight;
  const positionTieBreaker = Math.max(0, 5 - originalOrder) * 0.25;
  const totalScore = diagnosticScore + positionTieBreaker;

  return {
    score: totalScore,
    severity: totalScore >= 5 ? 'high' : 'moderate',
  };
}

function buildWhyAttentionRequired(
  result: GradedQuestionResult,
  severity: LearningPathSeverity,
): string {
  const reasoning = result.diagnosis?.reasoning?.trim();
  if (reasoning) {
    return severity === 'high'
      ? `This response suggests a high-leverage mental-model snag in ${result.testedConcept}: ${reasoning}`
      : `This response indicates a likely nuance worth clarifying in ${result.testedConcept}: ${reasoning}`;
  }

  return `An incorrect response on ${result.testedConcept} suggests a potential conceptual gap worth reinforcing through fresh scenarios.`;
}

function buildLearningObjective(result: GradedQuestionResult): string {
  const correction = result.diagnosis?.correction?.trim();
  const nextStep = result.diagnosis?.recommendedNextStep?.trim();

  if (nextStep && nextStep.length >= 15) {
    return nextStep;
  }
  if (correction) {
    return `Accurately apply ${result.testedConcept} by distinguishing why the underlying mechanism holds in new scenarios.`;
  }
  return `Build reliable conceptual reasoning for ${result.testedConcept} across varied problem contexts.`;
}

/**
 * Derives up to three prioritized concepts requiring attention from server-graded
 * original assessment results. Kept strictly on the backend so client input is
 * never treated as authoritative for adaptive path planning.
 */
export function buildAdaptiveConceptTargets(
  gradedResults: GradedQuestionResult[],
): AdaptiveConceptTarget[] {
  const incorrectWithIndex = gradedResults
    .map((result, index) => ({ result, originalOrder: index }))
    .filter(({ result }) => !result.isCorrect);

  if (incorrectWithIndex.length === 0) {
    return [];
  }

  const ranked = incorrectWithIndex
    .map(({ result, originalOrder }) => {
      const { score, severity } = scoreMisconceptionSeverity(result, originalOrder);
      return { result, originalOrder, score, severity };
    })
    .sort((a, b) => b.score - a.score || a.originalOrder - b.originalOrder);

  const seenConcepts = new Set<string>();
  const targets: AdaptiveConceptTarget[] = [];

  for (const entry of ranked) {
    if (targets.length >= MAX_ADAPTIVE_CONCEPTS) {
      break;
    }

    const conceptKey = entry.result.testedConcept.trim().toLowerCase();
    if (seenConcepts.has(conceptKey)) {
      continue;
    }
    seenConcepts.add(conceptKey);

    const selectedText =
      entry.result.options[entry.result.selectedOptionIndex] ?? '';
    const correctText =
      entry.result.options[entry.result.correctAnswerIndex] ?? '';

    targets.push({
      priorityOrder: targets.length + 1,
      questionId: entry.result.id,
      testedConcept: entry.result.testedConcept,
      identifiedMisconception:
        entry.result.diagnosis?.misconception ??
        `Potential misunderstanding around ${entry.result.testedConcept}.`,
      whyAttentionRequired: buildWhyAttentionRequired(entry.result, entry.severity),
      learningObjective: buildLearningObjective(entry.result),
      severity: entry.severity,
      originalQuestion: entry.result.question,
      selectedIncorrectOptionText: selectedText,
      correctOptionText: correctText,
      correctExplanation: entry.result.explanation,
    });
  }

  return targets;
}

export function toPublicLearningPath(
  targets: AdaptiveConceptTarget[],
): PublicLearningPathItem[] {
  return targets.map((target) => ({
    priorityOrder: target.priorityOrder,
    questionId: target.questionId,
    testedConcept: target.testedConcept,
    identifiedMisconception: target.identifiedMisconception,
    whyAttentionRequired: target.whyAttentionRequired,
    learningObjective: target.learningObjective,
    severity: target.severity,
  }));
}

function classifyConceptLearningStatus(
  adaptiveCorrect: number,
  adaptiveTotal: number,
  testedConcept: string,
  remainingMisconceptions: string[],
  learningObjective: string,
): {
  status: AdaptiveLearningStatus;
  detail: string;
  nextRecommendation: string;
} {
  if (adaptiveTotal < 2) {
    return {
      status: 'Insufficient evidence to assess improvement',
      detail: `Only ${adaptiveTotal} adaptive question was evaluated for ${testedConcept}, which is too limited to infer clear conceptual progress.`,
      nextRecommendation: `Complete a focused two-question check on ${testedConcept} after reviewing the core mechanism.`,
    };
  }

  if (adaptiveCorrect === adaptiveTotal) {
    return {
      status: 'Demonstrated improvement',
      detail: `Answered all ${adaptiveTotal} adaptive scenarios accurately after missing the initial question. This points to observed progress on ${testedConcept}, though spaced review is still helpful for durable retention.`,
      nextRecommendation: `Revisit ${testedConcept} in a future session or test it at a higher difficulty level to confirm lasting transfer.`,
    };
  }

  if (adaptiveCorrect > 0) {
    const remainingNote =
      remainingMisconceptions[0] ||
      `a subtle edge case within ${testedConcept}`;
    return {
      status: 'Insufficient evidence to assess improvement',
      detail: `Answered ${adaptiveCorrect} of ${adaptiveTotal} adaptive scenarios accurately. Mixed results across two questions suggest partial progress, but not yet consistent evidence of improvement.`,
      nextRecommendation: `Re-read the correction for ${remainingNote.toLowerCase().startsWith('a ') ? remainingNote : `the missed scenario (${remainingNote})`} and try one more short targeted practice set.`,
    };
  }

  return {
    status: 'Further reinforcement recommended',
    detail: `Answered 0 of ${adaptiveTotal} adaptive scenarios accurately for ${testedConcept}. Continued difficulty across fresh contexts indicates the underlying misconception likely still needs attention.`,
    nextRecommendation: `Pause to review a foundational explanation of ${testedConcept} focused on: ${learningObjective}`,
  };
}

/**
 * Grades an adaptive assessment submission strictly against server-held answer keys
 * and produces a before-and-after learning improvement report.
 */
export function evaluateAdaptiveSubmission(
  adaptiveAssessment: GeneratedAdaptiveAssessmentRecord,
  answerMap: Map<string, number>,
  submittedAt: string,
  canGenerateAnotherPractice: boolean,
): AdaptiveEvaluationReport {
  let correctCount = 0;
  let remainingMisconceptionCount = 0;

  const results: GradedQuestionResult[] = adaptiveAssessment.questions.map((question) => {
    const selectedOptionIndex = answerMap.get(question.id)!;
    const isCorrect = selectedOptionIndex === question.correctAnswerIndex;

    let diagnosis: QuestionMisconceptionDiagnosis | null = null;
    if (isCorrect) {
      correctCount += 1;
    } else {
      diagnosis = resolveSelectedOptionDiagnosis(question, selectedOptionIndex);
      remainingMisconceptionCount += 1;
    }

    return {
      id: question.id,
      question: question.question,
      options: question.options,
      difficulty: question.difficulty,
      testedConcept: question.testedConcept,
      selectedOptionIndex,
      correctAnswerIndex: question.correctAnswerIndex,
      isCorrect,
      explanation: question.explanation,
      diagnosis,
    };
  });

  const conceptComparisons: ConceptProgressComparison[] = adaptiveAssessment.targets.map(
    (target) => {
      const conceptResults = results.filter(
        (item) =>
          item.testedConcept.trim().toLowerCase() ===
          target.testedConcept.trim().toLowerCase(),
      );
      const adaptiveTotalCount = conceptResults.length;
      const adaptiveCorrectCount = conceptResults.filter((item) => item.isCorrect).length;
      const adaptiveAccuracyPercentage =
        adaptiveTotalCount > 0
          ? Math.round((adaptiveCorrectCount / adaptiveTotalCount) * 100)
          : 0;

      const remainingMisconceptions = conceptResults
        .filter((item) => !item.isCorrect && item.diagnosis?.misconception)
        .map((item) => item.diagnosis!.misconception);

      const { status, detail, nextRecommendation } = classifyConceptLearningStatus(
        adaptiveCorrectCount,
        adaptiveTotalCount,
        target.testedConcept,
        remainingMisconceptions,
        target.learningObjective,
      );

      return {
        priorityOrder: target.priorityOrder,
        testedConcept: target.testedConcept,
        learningObjective: target.learningObjective,
        initialCorrectCount: 0,
        initialTotalCount: 1,
        initialAccuracyPercentage: 0,
        initialLikelyMisconception: target.identifiedMisconception,
        adaptiveCorrectCount,
        adaptiveTotalCount,
        adaptiveAccuracyPercentage,
        learningStatus: status,
        statusDetail: detail,
        remainingMisconceptions,
        nextRecommendation,
      };
    },
  );

  const totalQuestions = results.length;
  const incorrectCount = totalQuestions - correctCount;
  const accuracyPercentage =
    totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

  const improvedCount = conceptComparisons.filter(
    (item) => item.learningStatus === 'Demonstrated improvement',
  ).length;

  let overallSummary: string;
  if (correctCount === totalQuestions) {
    overallSummary = `You answered all ${totalQuestions} adaptive practice questions accurately across ${conceptComparisons.length} targeted ${conceptComparisons.length === 1 ? 'concept' : 'concepts'}. While a short reassessment cannot prove permanent mastery, these results show encouraging immediate progress.`;
  } else if (improvedCount > 0) {
    overallSummary = `You showed observed improvement on ${improvedCount} of ${conceptComparisons.length} reassessed ${conceptComparisons.length === 1 ? 'concept' : 'concepts'} (${correctCount}/${totalQuestions} correct overall). Review the remaining explanations below to address ongoing conceptual friction.`;
  } else {
    overallSummary = `You answered ${correctCount} of ${totalQuestions} adaptive questions accurately. Continued difficulty on these targeted concepts indicates that reviewing the core explanations before practicing again will be most valuable.`;
  }

  return {
    adaptiveAssessmentId: adaptiveAssessment.adaptiveAssessmentId,
    originalAssessmentId: adaptiveAssessment.originalAssessmentId,
    topic: adaptiveAssessment.topic,
    difficulty: adaptiveAssessment.difficulty,
    context: adaptiveAssessment.context,
    totalQuestions,
    correctCount,
    incorrectCount,
    accuracyPercentage,
    submittedAt,
    results,
    conceptComparisons,
    remainingMisconceptionCount,
    overallSummary,
    canGenerateAnotherPractice,
  };
}
