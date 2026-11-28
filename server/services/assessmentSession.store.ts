import type {
  AdaptiveConceptTarget,
  AdaptiveEvaluationReport,
  AdaptiveSessionRecord,
  AdaptiveSessionStore,
  AssessmentEvaluationResult,
  AssessmentSessionRecord,
  AssessmentSessionStore,
  GeneratedAdaptiveAssessmentRecord,
  GeneratedAssessmentRecord,
} from '../types/assessment.ts';

const DEFAULT_MAX_SESSIONS = 200;
const DEFAULT_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

/**
 * Bounded in-memory assessment session store for retaining server-side answer keys,
 * evaluation summaries, and adaptive practice limits. Designed behind
 * AssessmentSessionStore so Firestore can replace it in a future milestone.
 */
export class InMemoryAssessmentSessionStore implements AssessmentSessionStore {
  private readonly sessions = new Map<string, AssessmentSessionRecord>();
  private readonly maxSessions: number;
  private readonly ttlMs: number;

  constructor(maxSessions = DEFAULT_MAX_SESSIONS, ttlMs = DEFAULT_TTL_MS) {
    this.maxSessions = maxSessions;
    this.ttlMs = ttlMs;
  }

  private pruneExpired(nowMs: number): void {
    for (const [id, record] of this.sessions.entries()) {
      if (record.expiresAtMs <= nowMs) {
        this.sessions.delete(id);
      }
    }
  }

  save(assessment: GeneratedAssessmentRecord): void {
    const nowMs = Date.now();
    this.pruneExpired(nowMs);

    while (this.sessions.size >= this.maxSessions) {
      const oldestKey = this.sessions.keys().next().value;
      if (!oldestKey) {
        break;
      }
      this.sessions.delete(oldestKey);
    }

    this.sessions.set(assessment.assessmentId, {
      assessment,
      createdAtMs: nowMs,
      expiresAtMs: nowMs + this.ttlMs,
      submitted: false,
      adaptiveSessionsCreated: 0,
    });
  }

  get(assessmentId: string): AssessmentSessionRecord | null {
    const record = this.sessions.get(assessmentId);
    if (!record) {
      return null;
    }

    if (record.expiresAtMs <= Date.now()) {
      this.sessions.delete(assessmentId);
      return null;
    }

    return record;
  }

  markSubmitted(
    assessmentId: string,
    submittedAt: string,
    evaluation: AssessmentEvaluationResult,
    adaptiveTargets: AdaptiveConceptTarget[],
  ): boolean {
    const record = this.get(assessmentId);
    if (!record || record.submitted) {
      return false;
    }

    record.submitted = true;
    record.submittedAt = submittedAt;
    record.evaluation = evaluation;
    record.adaptiveTargets = adaptiveTargets;
    return true;
  }

  incrementAdaptiveSessionsCreated(
    assessmentId: string,
    maxAllowed: number,
  ): { allowed: boolean; count: number } {
    const record = this.get(assessmentId);
    if (!record || !record.submitted) {
      return { allowed: false, count: 0 };
    }

    if (record.adaptiveSessionsCreated >= maxAllowed) {
      return { allowed: false, count: record.adaptiveSessionsCreated };
    }

    record.adaptiveSessionsCreated += 1;
    return { allowed: true, count: record.adaptiveSessionsCreated };
  }

  decrementAdaptiveSessionsCreated(assessmentId: string): void {
    const record = this.get(assessmentId);
    if (record && record.adaptiveSessionsCreated > 0) {
      record.adaptiveSessionsCreated -= 1;
    }
  }

  size(): number {
    this.pruneExpired(Date.now());
    return this.sessions.size;
  }
}

/**
 * Separate bounded in-memory session store for adaptive practice sessions,
 * linking every adaptiveAssessmentId back to its originalAssessmentId.
 */
export class InMemoryAdaptiveSessionStore implements AdaptiveSessionStore {
  private readonly sessions = new Map<string, AdaptiveSessionRecord>();
  private readonly maxSessions: number;
  private readonly ttlMs: number;

  constructor(maxSessions = DEFAULT_MAX_SESSIONS, ttlMs = DEFAULT_TTL_MS) {
    this.maxSessions = maxSessions;
    this.ttlMs = ttlMs;
  }

  private pruneExpired(nowMs: number): void {
    for (const [id, record] of this.sessions.entries()) {
      if (record.expiresAtMs <= nowMs) {
        this.sessions.delete(id);
      }
    }
  }

  save(adaptiveAssessment: GeneratedAdaptiveAssessmentRecord): void {
    const nowMs = Date.now();
    this.pruneExpired(nowMs);

    while (this.sessions.size >= this.maxSessions) {
      const oldestKey = this.sessions.keys().next().value;
      if (!oldestKey) {
        break;
      }
      this.sessions.delete(oldestKey);
    }

    this.sessions.set(adaptiveAssessment.adaptiveAssessmentId, {
      adaptiveAssessment,
      createdAtMs: nowMs,
      expiresAtMs: nowMs + this.ttlMs,
      submitted: false,
    });
  }

  get(adaptiveAssessmentId: string): AdaptiveSessionRecord | null {
    const record = this.sessions.get(adaptiveAssessmentId);
    if (!record) {
      return null;
    }

    if (record.expiresAtMs <= Date.now()) {
      this.sessions.delete(adaptiveAssessmentId);
      return null;
    }

    return record;
  }

  markSubmitted(
    adaptiveAssessmentId: string,
    submittedAt: string,
    report: AdaptiveEvaluationReport,
  ): boolean {
    const record = this.get(adaptiveAssessmentId);
    if (!record || record.submitted) {
      return false;
    }

    record.submitted = true;
    record.submittedAt = submittedAt;
    record.report = report;
    return true;
  }

  size(): number {
    this.pruneExpired(Date.now());
    return this.sessions.size;
  }
}

export const assessmentSessionStore: AssessmentSessionStore =
  new InMemoryAssessmentSessionStore();

export const adaptiveSessionStore: AdaptiveSessionStore =
  new InMemoryAdaptiveSessionStore();
