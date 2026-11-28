export type AssessmentDifficulty = 'beginner' | 'intermediate' | 'advanced';

export type LearningContext =
  | 'University Examinations'
  | 'Technical Interviews'
  | 'Self-learning';

export interface ReferencePdfPayload {
  name: string;
  mimeType: 'application/pdf';
  dataBase64: string;
}

export interface ReferencePdfUpload extends ReferencePdfPayload {
  id: string;
  sizeBytes: number;
}

export interface GenerateAssessmentRequest {
  topic: string;
  difficulty: AssessmentDifficulty;
  context: LearningContext | string;
  referenceFiles?: ReferencePdfPayload[];
}

export interface PublicAssessmentQuestion {
  id: string;
  question: string;
  options: [string, string, string, string];
  difficulty: AssessmentDifficulty;
  testedConcept: string;
}

export interface PublicAssessment {
  assessmentId: string;
  topic: string;
  difficulty: AssessmentDifficulty;
  context: string;
  referenceFileNames?: string[];
  questionCount: number;
  generatedAt: string;
  questions: PublicAssessmentQuestion[];
}

export interface SubmittedAnswer {
  questionId: string;
  selectedOptionIndex: number;
}

export interface SubmitAssessmentRequest {
  assessmentId: string;
  answers: SubmittedAnswer[];
}

export interface QuestionMisconceptionDiagnosis {
  questionId: string;
  testedConcept: string;
  selectedOptionIndex: number;
  misconception: string;
  reasoning: string;
  correction: string;
  recommendedNextStep: string;
}

export interface GradedQuestionResult {
  id: string;
  question: string;
  options: [string, string, string, string];
  difficulty: AssessmentDifficulty;
  testedConcept: string;
  selectedOptionIndex: number;
  correctAnswerIndex: number;
  isCorrect: boolean;
  explanation: string;
  diagnosis: QuestionMisconceptionDiagnosis | null;
}

export interface RevisionPriority {
  questionId: string;
  testedConcept: string;
  likelyMisconception: string;
  recommendedNextStep: string;
}

export interface ConceptInsightsSummary {
  demonstratedConcepts: string[];
  conceptsNeedingAttention: string[];
  identifiedMisconceptionCount: number;
  revisionPriorities: RevisionPriority[];
}

export type LearningPathSeverity = 'high' | 'moderate';

export interface PublicLearningPathItem {
  priorityOrder: number;
  questionId: string;
  testedConcept: string;
  identifiedMisconception: string;
  whyAttentionRequired: string;
  learningObjective: string;
  severity: LearningPathSeverity;
}

export interface AssessmentEvaluation {
  assessmentId: string;
  topic: string;
  difficulty: AssessmentDifficulty;
  context: string;
  referenceFileNames?: string[];
  totalQuestions: number;
  correctCount: number;
  incorrectCount: number;
  accuracyPercentage: number;
  submittedAt: string;
  results: GradedQuestionResult[];
  conceptInsights?: ConceptInsightsSummary;
  learningPath?: PublicLearningPathItem[];
}

export type RetrievedAssessmentResponse =
  | { submitted: true; evaluation: AssessmentEvaluation }
  | { submitted: false; assessment: PublicAssessment };

export interface PublicAdaptiveAssessment {
  adaptiveAssessmentId: string;
  originalAssessmentId: string;
  topic: string;
  difficulty: AssessmentDifficulty;
  context: string;
  questionCount: number;
  generatedAt: string;
  targetedConcepts: PublicLearningPathItem[];
  questions: PublicAssessmentQuestion[];
}

export interface SubmitAdaptiveAssessmentRequest {
  adaptiveAssessmentId: string;
  answers: SubmittedAnswer[];
}

export type AdaptiveLearningStatus =
  | 'Demonstrated improvement'
  | 'Insufficient evidence to assess improvement'
  | 'Further reinforcement recommended';

export interface ConceptProgressComparison {
  priorityOrder: number;
  testedConcept: string;
  learningObjective: string;
  initialCorrectCount: number;
  initialTotalCount: number;
  initialAccuracyPercentage: number;
  initialLikelyMisconception: string;
  adaptiveCorrectCount: number;
  adaptiveTotalCount: number;
  adaptiveAccuracyPercentage: number;
  learningStatus: AdaptiveLearningStatus;
  statusDetail: string;
  remainingMisconceptions: string[];
  nextRecommendation: string;
}

export interface AdaptiveEvaluationReport {
  adaptiveAssessmentId: string;
  originalAssessmentId: string;
  topic: string;
  difficulty: AssessmentDifficulty;
  context: string;
  totalQuestions: number;
  correctCount: number;
  incorrectCount: number;
  accuracyPercentage: number;
  submittedAt: string;
  results: GradedQuestionResult[];
  conceptComparisons: ConceptProgressComparison[];
  remainingMisconceptionCount: number;
  overallSummary: string;
  canGenerateAnotherPractice: boolean;
}

export interface ApiValidationDetail {
  field: string;
  message: string;
}
