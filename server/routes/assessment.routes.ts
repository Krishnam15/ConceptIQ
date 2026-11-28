import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import {
  buildAdaptiveConceptTargets,
  resolveSelectedOptionDiagnosis,
  toPublicLearningPath,
} from '../services/adaptiveLearning.service.ts';
import { assessmentSessionStore } from '../services/assessmentSession.store.ts';
import {
  generateConceptualAssessment,
  toPublicAssessmentQuestions,
} from '../services/gemini.service.ts';
import { ALLOWED_DIFFICULTIES } from '../types/assessment.ts';
import type {
  AssessmentDifficulty,
  AssessmentEvaluationResult,
  ConceptInsightsSummary,
  GenerateAssessmentInput,
  GradedQuestionResult,
  PublicAssessmentPayload,
  QuestionMisconceptionDiagnosis,
  ReferencePdfDocument,
  RevisionPriority,
  SubmitAssessmentInput,
  SubmittedAnswerInput,
} from '../types/assessment.ts';

const MIN_TOPIC_LENGTH = 2;
const MAX_TOPIC_LENGTH = 120;
const MIN_CONTEXT_LENGTH = 2;
const MAX_CONTEXT_LENGTH = 160;
const MIN_OPTION_INDEX = 0;
const MAX_OPTION_INDEX = 3;
const MAX_REFERENCE_PDF_COUNT = 3;
const MAX_REFERENCE_PDF_BYTES = 5 * 1024 * 1024; // 5 MB per PDF
const MAX_TOTAL_REFERENCE_PDF_BYTES = 10 * 1024 * 1024; // 10 MB total across all PDFs
const MAX_REFERENCE_BASE64_LENGTH = Math.ceil((MAX_REFERENCE_PDF_BYTES * 4) / 3) + 4;
const MAX_FILENAME_LENGTH = 120;
const PDF_MAGIC_HEADER = '%PDF-';
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface ValidationFieldError {
  field: string;
  message: string;
}

type ValidationResult<T> =
  | { valid: true; data: T }
  | { valid: false; errors: ValidationFieldError[] };

function isAllowedDifficulty(value: string): value is AssessmentDifficulty {
  return (ALLOWED_DIFFICULTIES as readonly string[]).includes(value);
}

function sanitizePdfFilename(rawName: string): string {
  const withoutControls = Array.from(rawName)
    .filter((char) => {
      const code = char.charCodeAt(0);
      return code >= 0x20 && code !== 0x7f;
    })
    .join('');

  return withoutControls
    .replace(/[/\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_FILENAME_LENGTH);
}

function validateGenerateRequest(body: unknown): ValidationResult<GenerateAssessmentInput> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      valid: false,
      errors: [
        {
          field: 'body',
          message: 'Request body must be a JSON object with topic, difficulty, and context.',
        },
      ],
    };
  }

  const record = body as Record<string, unknown>;
  const errors: ValidationFieldError[] = [];

  let topic = '';
  if (typeof record.topic !== 'string') {
    errors.push({
      field: 'topic',
      message: 'topic is required and must be a string.',
    });
  } else {
    topic = record.topic.trim();
    if (topic.length < MIN_TOPIC_LENGTH || topic.length > MAX_TOPIC_LENGTH) {
      errors.push({
        field: 'topic',
        message: `topic must be between ${MIN_TOPIC_LENGTH} and ${MAX_TOPIC_LENGTH} characters.`,
      });
    }
  }

  let difficulty: AssessmentDifficulty = 'intermediate';
  if (typeof record.difficulty !== 'string') {
    errors.push({
      field: 'difficulty',
      message: `difficulty is required and must be one of: ${ALLOWED_DIFFICULTIES.join(', ')}.`,
    });
  } else {
    const normalizedDifficulty = record.difficulty.trim().toLowerCase();
    if (!isAllowedDifficulty(normalizedDifficulty)) {
      errors.push({
        field: 'difficulty',
        message: `difficulty must be one of: ${ALLOWED_DIFFICULTIES.join(', ')}.`,
      });
    } else {
      difficulty = normalizedDifficulty;
    }
  }

  let context = '';
  if (typeof record.context !== 'string') {
    errors.push({
      field: 'context',
      message: 'context is required and must be a string.',
    });
  } else {
    context = record.context.trim();
    if (context.length < MIN_CONTEXT_LENGTH || context.length > MAX_CONTEXT_LENGTH) {
      errors.push({
        field: 'context',
        message: `context must be between ${MIN_CONTEXT_LENGTH} and ${MAX_CONTEXT_LENGTH} characters.`,
      });
    }
  }

  const validatedDocuments: ReferencePdfDocument[] = [];
  if (record.referenceFiles !== undefined) {
    if (!Array.isArray(record.referenceFiles)) {
      errors.push({
        field: 'referenceFiles',
        message: 'referenceFiles must be an array of PDF file objects.',
      });
    } else if (record.referenceFiles.length > MAX_REFERENCE_PDF_COUNT) {
      errors.push({
        field: 'referenceFiles',
        message: `You can attach up to ${MAX_REFERENCE_PDF_COUNT} PDF reference files per assessment.`,
      });
    } else {
      let totalBytes = 0;

      record.referenceFiles.forEach((entry, index) => {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
          errors.push({
            field: `referenceFiles[${index}]`,
            message: 'Each reference file must be an object with name, mimeType, and dataBase64.',
          });
          return;
        }

        const fileObj = entry as Record<string, unknown>;
        const rawName = typeof fileObj.name === 'string' ? sanitizePdfFilename(fileObj.name) : '';
        const rawMime = typeof fileObj.mimeType === 'string' ? fileObj.mimeType.trim().toLowerCase() : '';
        const rawBase64 = typeof fileObj.dataBase64 === 'string' ? fileObj.dataBase64.replace(/\s+/g, '') : '';

        if (!rawName) {
          errors.push({
            field: `referenceFiles[${index}].name`,
            message: 'Each uploaded PDF must have a valid filename.',
          });
        }

        if (rawMime !== 'application/pdf') {
          errors.push({
            field: `referenceFiles[${index}].mimeType`,
            message: `"${rawName || `File ${index + 1}`}" must be a PDF document (application/pdf).`,
          });
          return;
        }

        if (
          rawBase64.length === 0 ||
          rawBase64.length > MAX_REFERENCE_BASE64_LENGTH ||
          rawBase64.length % 4 !== 0 ||
          !BASE64_PATTERN.test(rawBase64)
        ) {
          errors.push({
            field: `referenceFiles[${index}].dataBase64`,
            message: `"${rawName || `File ${index + 1}`}" has invalid or oversized PDF encoding (max 5 MB per file).`,
          });
          return;
        }

        const decoded = Buffer.from(rawBase64, 'base64');
        if (decoded.byteLength === 0 || decoded.byteLength > MAX_REFERENCE_PDF_BYTES) {
          errors.push({
            field: `referenceFiles[${index}].dataBase64`,
            message: `"${rawName || `File ${index + 1}`}" must be between 1 byte and 5 MB.`,
          });
          return;
        }

        if (
          decoded.byteLength < PDF_MAGIC_HEADER.length ||
          decoded.subarray(0, PDF_MAGIC_HEADER.length).toString('ascii') !== PDF_MAGIC_HEADER
        ) {
          errors.push({
            field: `referenceFiles[${index}]`,
            message: `"${rawName || `File ${index + 1}`}" is not a valid PDF file.`,
          });
          return;
        }

        totalBytes += decoded.byteLength;
        if (rawName) {
          validatedDocuments.push({
            name: rawName,
            mimeType: 'application/pdf',
            dataBase64: rawBase64,
            sizeBytes: decoded.byteLength,
          });
        }
      });

      if (totalBytes > MAX_TOTAL_REFERENCE_PDF_BYTES) {
        errors.push({
          field: 'referenceFiles',
          message: 'Combined size of all attached PDFs must not exceed 10 MB.',
        });
      }
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    data: {
      topic,
      difficulty,
      context,
      ...(validatedDocuments.length > 0 ? { referenceDocuments: validatedDocuments } : {}),
    },
  };
}

function validateSubmitRequest(body: unknown): ValidationResult<SubmitAssessmentInput> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      valid: false,
      errors: [
        {
          field: 'body',
          message: 'Request body must be a JSON object with assessmentId and answers.',
        },
      ],
    };
  }

  const record = body as Record<string, unknown>;
  const errors: ValidationFieldError[] = [];

  let assessmentId = '';
  if (typeof record.assessmentId !== 'string') {
    errors.push({
      field: 'assessmentId',
      message: 'assessmentId is required and must be a string.',
    });
  } else {
    assessmentId = record.assessmentId.trim();
    if (!UUID_PATTERN.test(assessmentId)) {
      errors.push({
        field: 'assessmentId',
        message: 'assessmentId must be a valid assessment identifier.',
      });
    }
  }

  const cleanedAnswers: SubmittedAnswerInput[] = [];
  if (!Array.isArray(record.answers) || record.answers.length === 0) {
    errors.push({
      field: 'answers',
      message: 'answers is required and must be a non-empty array.',
    });
  } else {
    const seenQuestionIds = new Set<string>();

    record.answers.forEach((entry, index) => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        errors.push({
          field: `answers[${index}]`,
          message: 'Each answer must be an object with questionId and selectedOptionIndex.',
        });
        return;
      }

      const item = entry as Record<string, unknown>;
      const rawQuestionId = typeof item.questionId === 'string' ? item.questionId.trim() : '';
      const rawSelected = item.selectedOptionIndex;

      if (!rawQuestionId) {
        errors.push({
          field: `answers[${index}].questionId`,
          message: 'questionId must be a non-empty string.',
        });
      } else if (seenQuestionIds.has(rawQuestionId)) {
        errors.push({
          field: `answers[${index}].questionId`,
          message: `Duplicate answer submitted for question "${rawQuestionId}".`,
        });
      } else {
        seenQuestionIds.add(rawQuestionId);
      }

      if (
        typeof rawSelected !== 'number' ||
        !Number.isInteger(rawSelected) ||
        rawSelected < MIN_OPTION_INDEX ||
        rawSelected > MAX_OPTION_INDEX
      ) {
        errors.push({
          field: `answers[${index}].selectedOptionIndex`,
          message: `selectedOptionIndex must be an integer between ${MIN_OPTION_INDEX} and ${MAX_OPTION_INDEX}.`,
        });
      }

      if (rawQuestionId && typeof rawSelected === 'number' && Number.isInteger(rawSelected)) {
        cleanedAnswers.push({
          questionId: rawQuestionId,
          selectedOptionIndex: rawSelected,
        });
      }
    });
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    data: {
      assessmentId,
      answers: cleanedAnswers,
    },
  };
}

const assessmentRouter = Router();

assessmentRouter.post(
  '/generate',
  async (req: Request, res: Response, next: NextFunction) => {
    const validation = validateGenerateRequest(req.body);

    if (!validation.valid) {
      res.status(400).json({
        status: 'error',
        error: 'Validation Error',
        message: 'Invalid assessment generation request.',
        details: validation.errors,
      });
      return;
    }

    try {
      const generated = await generateConceptualAssessment(validation.data);

      // Retain full server-side answer keys, explanations, and option diagnostics in memory.
      assessmentSessionStore.save(generated);

      const publicQuestions = toPublicAssessmentQuestions(generated.questions);

      const assessment: PublicAssessmentPayload = {
        assessmentId: generated.assessmentId,
        topic: generated.topic,
        difficulty: generated.difficulty,
        context: generated.context,
        ...(generated.referenceFileNames && generated.referenceFileNames.length > 0
          ? { referenceFileNames: generated.referenceFileNames }
          : {}),
        questionCount: publicQuestions.length,
        generatedAt: generated.generatedAt,
        questions: publicQuestions,
      };

      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({
        status: 'ok',
        assessment,
      });
    } catch (error: unknown) {
      next(error);
    }
  },
);

assessmentRouter.post('/submit', (req: Request, res: Response) => {
  const validation = validateSubmitRequest(req.body);

  if (!validation.valid) {
    res.status(400).json({
      status: 'error',
      error: 'Validation Error',
      message: 'Invalid assessment submission payload.',
      details: validation.errors,
    });
    return;
  }

  const { assessmentId, answers } = validation.data;
  const session = assessmentSessionStore.get(assessmentId);

  if (!session) {
    res.status(404).json({
      status: 'error',
      error: 'Not Found',
      message: 'Assessment session not found or has expired. Please generate a new assessment.',
    });
    return;
  }

  if (session.submitted) {
    res.status(409).json({
      status: 'error',
      error: 'Conflict',
      message: 'This assessment has already been submitted.',
    });
    return;
  }

  const answerMap = new Map<string, number>();
  for (const answer of answers) {
    answerMap.set(answer.questionId, answer.selectedOptionIndex);
  }

  const storedQuestions = session.assessment.questions;
  const validQuestionIds = new Set(storedQuestions.map((q) => q.id));
  const integrityErrors: ValidationFieldError[] = [];

  for (const submittedId of answerMap.keys()) {
    if (!validQuestionIds.has(submittedId)) {
      integrityErrors.push({
        field: 'answers',
        message: `Question "${submittedId}" does not belong to this assessment.`,
      });
    }
  }

  for (const question of storedQuestions) {
    if (!answerMap.has(question.id)) {
      integrityErrors.push({
        field: 'answers',
        message: `Missing answer for question "${question.id}". All ${storedQuestions.length} questions must be answered.`,
      });
    }
  }

  if (integrityErrors.length > 0) {
    res.status(400).json({
      status: 'error',
      error: 'Validation Error',
      message: 'Submitted answers do not match the questions in this assessment.',
      details: integrityErrors,
    });
    return;
  }

  const submittedAt = new Date().toISOString();

  let correctCount = 0;
  const demonstratedConcepts: string[] = [];
  const conceptsNeedingAttention: string[] = [];
  const revisionPriorities: RevisionPriority[] = [];

  const results: GradedQuestionResult[] = storedQuestions.map((question) => {
    const selectedOptionIndex = answerMap.get(question.id)!;
    const isCorrect = selectedOptionIndex === question.correctAnswerIndex;

    let diagnosis: QuestionMisconceptionDiagnosis | null = null;

    if (isCorrect) {
      correctCount += 1;
      demonstratedConcepts.push(question.testedConcept);
    } else {
      diagnosis = resolveSelectedOptionDiagnosis(question, selectedOptionIndex);
      conceptsNeedingAttention.push(question.testedConcept);
      revisionPriorities.push({
        questionId: question.id,
        testedConcept: question.testedConcept,
        likelyMisconception: diagnosis.misconception,
        recommendedNextStep: diagnosis.recommendedNextStep,
      });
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

  const totalQuestions = storedQuestions.length;
  const incorrectCount = totalQuestions - correctCount;
  const accuracyPercentage = Math.round((correctCount / totalQuestions) * 100);

  const conceptInsights: ConceptInsightsSummary = {
    demonstratedConcepts,
    conceptsNeedingAttention,
    identifiedMisconceptionCount: revisionPriorities.length,
    revisionPriorities,
  };

  const adaptiveTargets = buildAdaptiveConceptTargets(results);
  const learningPath = toPublicLearningPath(adaptiveTargets);

  const evaluation: AssessmentEvaluationResult = {
    assessmentId: session.assessment.assessmentId,
    topic: session.assessment.topic,
    difficulty: session.assessment.difficulty,
    context: session.assessment.context,
    ...(session.assessment.referenceFileNames &&
    session.assessment.referenceFileNames.length > 0
      ? { referenceFileNames: session.assessment.referenceFileNames }
      : {}),
    totalQuestions,
    correctCount,
    incorrectCount,
    accuracyPercentage,
    submittedAt,
    results,
    conceptInsights,
    learningPath,
  };

  const marked = assessmentSessionStore.markSubmitted(
    assessmentId,
    submittedAt,
    evaluation,
    adaptiveTargets,
  );

  if (!marked) {
    res.status(409).json({
      status: 'error',
      error: 'Conflict',
      message: 'This assessment has already been submitted.',
    });
    return;
  }

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    status: 'ok',
    evaluation,
  });
});

assessmentRouter.get('/:assessmentId', (req: Request, res: Response) => {
  const rawId = typeof req.params.assessmentId === 'string' ? req.params.assessmentId.trim() : '';

  if (!UUID_PATTERN.test(rawId)) {
    res.status(400).json({
      status: 'error',
      error: 'Validation Error',
      message: 'assessmentId must be a valid assessment identifier.',
    });
    return;
  }

  const session = assessmentSessionStore.get(rawId);
  if (!session) {
    res.status(404).json({
      status: 'error',
      error: 'Not Found',
      message:
        'Assessment session was not found or has expired. Note: server restarts clear in-memory sessions until Firestore persistence is enabled.',
    });
    return;
  }

  res.setHeader('Cache-Control', 'no-store');

  if (session.submitted && session.evaluation) {
    res.status(200).json({
      status: 'ok',
      submitted: true,
      evaluation: session.evaluation,
    });
    return;
  }

  const publicQuestions = toPublicAssessmentQuestions(session.assessment.questions);
  const assessment: PublicAssessmentPayload = {
    assessmentId: session.assessment.assessmentId,
    topic: session.assessment.topic,
    difficulty: session.assessment.difficulty,
    context: session.assessment.context,
    ...(session.assessment.referenceFileNames &&
    session.assessment.referenceFileNames.length > 0
      ? { referenceFileNames: session.assessment.referenceFileNames }
      : {}),
    questionCount: publicQuestions.length,
    generatedAt: session.assessment.generatedAt,
    questions: publicQuestions,
  };

  res.status(200).json({
    status: 'ok',
    submitted: false,
    assessment,
  });
});

export { assessmentRouter };
