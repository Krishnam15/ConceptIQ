import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import {
  MAX_ADAPTIVE_SESSIONS_PER_ORIGINAL,
  evaluateAdaptiveSubmission,
  toPublicLearningPath,
} from '../services/adaptiveLearning.service.ts';
import {
  adaptiveSessionStore,
  assessmentSessionStore,
} from '../services/assessmentSession.store.ts';
import {
  generateAdaptiveAssessment,
  toPublicAssessmentQuestions,
} from '../services/gemini.service.ts';
import type {
  PublicAdaptiveAssessmentPayload,
  SubmitAdaptiveAssessmentInput,
  SubmittedAnswerInput,
} from '../types/assessment.ts';

const MIN_OPTION_INDEX = 0;
const MAX_OPTION_INDEX = 3;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface ValidationFieldError {
  field: string;
  message: string;
}

type ValidationResult<T> =
  | { valid: true; data: T }
  | { valid: false; errors: ValidationFieldError[] };

function validateAdaptiveGenerateRequest(
  body: unknown,
): ValidationResult<{ originalAssessmentId: string }> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      valid: false,
      errors: [
        {
          field: 'body',
          message: 'Request body must be a JSON object containing originalAssessmentId.',
        },
      ],
    };
  }

  const record = body as Record<string, unknown>;
  if (typeof record.originalAssessmentId !== 'string') {
    return {
      valid: false,
      errors: [
        {
          field: 'originalAssessmentId',
          message: 'originalAssessmentId is required and must be a string.',
        },
      ],
    };
  }

  const originalAssessmentId = record.originalAssessmentId.trim();
  if (!UUID_PATTERN.test(originalAssessmentId)) {
    return {
      valid: false,
      errors: [
        {
          field: 'originalAssessmentId',
          message: 'originalAssessmentId must be a valid assessment identifier.',
        },
      ],
    };
  }

  return {
    valid: true,
    data: { originalAssessmentId },
  };
}

function validateAdaptiveSubmitRequest(
  body: unknown,
): ValidationResult<SubmitAdaptiveAssessmentInput> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      valid: false,
      errors: [
        {
          field: 'body',
          message:
            'Request body must be a JSON object with adaptiveAssessmentId and answers.',
        },
      ],
    };
  }

  const record = body as Record<string, unknown>;
  const errors: ValidationFieldError[] = [];

  let adaptiveAssessmentId = '';
  if (typeof record.adaptiveAssessmentId !== 'string') {
    errors.push({
      field: 'adaptiveAssessmentId',
      message: 'adaptiveAssessmentId is required and must be a string.',
    });
  } else {
    adaptiveAssessmentId = record.adaptiveAssessmentId.trim();
    if (!UUID_PATTERN.test(adaptiveAssessmentId)) {
      errors.push({
        field: 'adaptiveAssessmentId',
        message: 'adaptiveAssessmentId must be a valid adaptive assessment identifier.',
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
      const rawQuestionId =
        typeof item.questionId === 'string' ? item.questionId.trim() : '';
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

      if (
        rawQuestionId &&
        typeof rawSelected === 'number' &&
        Number.isInteger(rawSelected)
      ) {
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
      adaptiveAssessmentId,
      answers: cleanedAnswers,
    },
  };
}

const adaptiveRouter = Router();

adaptiveRouter.post(
  '/generate',
  async (req: Request, res: Response, next: NextFunction) => {
    const validation = validateAdaptiveGenerateRequest(req.body);
    if (!validation.valid) {
      res.status(400).json({
        status: 'error',
        error: 'Validation Error',
        message: 'Invalid adaptive assessment generation request.',
        details: validation.errors,
      });
      return;
    }

    const { originalAssessmentId } = validation.data;
    const originalSession = assessmentSessionStore.get(originalAssessmentId);

    if (!originalSession) {
      res.status(404).json({
        status: 'error',
        error: 'Not Found',
        message:
          'Original assessment session was not found or has expired. Please start a new assessment.',
      });
      return;
    }

    if (!originalSession.submitted) {
      res.status(409).json({
        status: 'error',
        error: 'Conflict',
        message:
          'The original assessment must be submitted before generating adaptive practice.',
      });
      return;
    }

    const targets = originalSession.adaptiveTargets ?? [];
    if (targets.length === 0) {
      res.status(400).json({
        status: 'error',
        error: 'Bad Request',
        message:
          'No misconceptions requiring adaptive practice were identified in the original assessment.',
      });
      return;
    }

    const quota = assessmentSessionStore.incrementAdaptiveSessionsCreated(
      originalAssessmentId,
      MAX_ADAPTIVE_SESSIONS_PER_ORIGINAL,
    );

    if (!quota.allowed) {
      res.status(429).json({
        status: 'error',
        error: 'Too Many Requests',
        message: `You have reached the limit of ${MAX_ADAPTIVE_SESSIONS_PER_ORIGINAL} adaptive practice sessions for this assessment. Start a new diagnostic assessment to continue.`,
      });
      return;
    }

    try {
      const generatedAdaptive = await generateAdaptiveAssessment({
        originalAssessmentId,
        topic: originalSession.assessment.topic,
        difficulty: originalSession.assessment.difficulty,
        context: originalSession.assessment.context,
        targets,
      });

      adaptiveSessionStore.save(generatedAdaptive);

      const publicQuestions = toPublicAssessmentQuestions(generatedAdaptive.questions);

      const adaptiveAssessment: PublicAdaptiveAssessmentPayload = {
        adaptiveAssessmentId: generatedAdaptive.adaptiveAssessmentId,
        originalAssessmentId: generatedAdaptive.originalAssessmentId,
        topic: generatedAdaptive.topic,
        difficulty: generatedAdaptive.difficulty,
        context: generatedAdaptive.context,
        questionCount: publicQuestions.length,
        generatedAt: generatedAdaptive.generatedAt,
        targetedConcepts: toPublicLearningPath(generatedAdaptive.targets),
        questions: publicQuestions,
      };

      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({
        status: 'ok',
        adaptiveAssessment,
      });
    } catch (error: unknown) {
      // Release the reserved adaptive slot if generation fails.
      assessmentSessionStore.decrementAdaptiveSessionsCreated(originalAssessmentId);
      next(error);
    }
  },
);

adaptiveRouter.post('/submit', (req: Request, res: Response) => {
  const validation = validateAdaptiveSubmitRequest(req.body);
  if (!validation.valid) {
    res.status(400).json({
      status: 'error',
      error: 'Validation Error',
      message: 'Invalid adaptive assessment submission payload.',
      details: validation.errors,
    });
    return;
  }

  const { adaptiveAssessmentId, answers } = validation.data;
  const adaptiveSession = adaptiveSessionStore.get(adaptiveAssessmentId);

  if (!adaptiveSession) {
    res.status(404).json({
      status: 'error',
      error: 'Not Found',
      message:
        'Adaptive assessment session was not found or has expired. Please generate a new practice session.',
    });
    return;
  }

  if (adaptiveSession.submitted) {
    res.status(409).json({
      status: 'error',
      error: 'Conflict',
      message: 'This adaptive assessment has already been submitted.',
    });
    return;
  }

  const answerMap = new Map<string, number>();
  for (const answer of answers) {
    answerMap.set(answer.questionId, answer.selectedOptionIndex);
  }

  const storedQuestions = adaptiveSession.adaptiveAssessment.questions;
  const validQuestionIds = new Set(storedQuestions.map((q) => q.id));
  const integrityErrors: ValidationFieldError[] = [];

  for (const submittedId of answerMap.keys()) {
    if (!validQuestionIds.has(submittedId)) {
      integrityErrors.push({
        field: 'answers',
        message: `Question "${submittedId}" does not belong to this adaptive assessment.`,
      });
    }
  }

  for (const question of storedQuestions) {
    if (!answerMap.has(question.id)) {
      integrityErrors.push({
        field: 'answers',
        message: `Missing answer for question "${question.id}". All ${storedQuestions.length} adaptive questions must be answered.`,
      });
    }
  }

  if (integrityErrors.length > 0) {
    res.status(400).json({
      status: 'error',
      error: 'Validation Error',
      message: 'Submitted answers do not match the questions in this adaptive assessment.',
      details: integrityErrors,
    });
    return;
  }

  const submittedAt = new Date().toISOString();

  const originalSession = assessmentSessionStore.get(
    adaptiveSession.adaptiveAssessment.originalAssessmentId,
  );
  const canGenerateAnotherPractice = Boolean(
    originalSession &&
      originalSession.submitted &&
      (originalSession.adaptiveTargets?.length ?? 0) > 0 &&
      originalSession.adaptiveSessionsCreated < MAX_ADAPTIVE_SESSIONS_PER_ORIGINAL,
  );

  const report = evaluateAdaptiveSubmission(
    adaptiveSession.adaptiveAssessment,
    answerMap,
    submittedAt,
    canGenerateAnotherPractice,
  );

  const marked = adaptiveSessionStore.markSubmitted(
    adaptiveAssessmentId,
    submittedAt,
    report,
  );

  if (!marked) {
    res.status(409).json({
      status: 'error',
      error: 'Conflict',
      message: 'This adaptive assessment has already been submitted.',
    });
    return;
  }

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    status: 'ok',
    report,
  });
});

adaptiveRouter.get('/:adaptiveAssessmentId', (req: Request, res: Response) => {
  const rawId =
    typeof req.params.adaptiveAssessmentId === 'string'
      ? req.params.adaptiveAssessmentId.trim()
      : '';

  if (!UUID_PATTERN.test(rawId)) {
    res.status(400).json({
      status: 'error',
      error: 'Validation Error',
      message: 'adaptiveAssessmentId must be a valid adaptive assessment identifier.',
    });
    return;
  }

  const adaptiveSession = adaptiveSessionStore.get(rawId);
  if (!adaptiveSession) {
    res.status(404).json({
      status: 'error',
      error: 'Not Found',
      message: 'Adaptive assessment session was not found or has expired.',
    });
    return;
  }

  res.setHeader('Cache-Control', 'no-store');

  if (adaptiveSession.submitted && adaptiveSession.report) {
    res.status(200).json({
      status: 'ok',
      submitted: true,
      report: adaptiveSession.report,
    });
    return;
  }

  const publicQuestions = toPublicAssessmentQuestions(
    adaptiveSession.adaptiveAssessment.questions,
  );

  const adaptiveAssessment: PublicAdaptiveAssessmentPayload = {
    adaptiveAssessmentId: adaptiveSession.adaptiveAssessment.adaptiveAssessmentId,
    originalAssessmentId: adaptiveSession.adaptiveAssessment.originalAssessmentId,
    topic: adaptiveSession.adaptiveAssessment.topic,
    difficulty: adaptiveSession.adaptiveAssessment.difficulty,
    context: adaptiveSession.adaptiveAssessment.context,
    questionCount: publicQuestions.length,
    generatedAt: adaptiveSession.adaptiveAssessment.generatedAt,
    targetedConcepts: toPublicLearningPath(adaptiveSession.adaptiveAssessment.targets),
    questions: publicQuestions,
  };

  res.status(200).json({
    status: 'ok',
    submitted: false,
    adaptiveAssessment,
  });
});

export { adaptiveRouter };
