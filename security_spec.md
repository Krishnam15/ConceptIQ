# ConceptIQ Firestore Security Specification (Phase 0)

## 1. Data Invariants

1. **Master Source of Truth & Ownership**:
   - Every `/assessments/{assessmentId}` document belongs exclusively to the authenticated, email-verified user whose `request.auth.uid` equals `ownerId`.
   - Every `/assessments/{assessmentId}/adaptiveReports/{adaptiveAssessmentId}` document belongs to an existing parent `/assessments/{assessmentId}` document owned by the same `request.auth.uid`. An adaptive report cannot exist without a valid parent assessment owned by the caller.
2. **Zero PII Storage**:
   - Neither `assessments` nor `adaptiveReports` stores emails, phone numbers, addresses, or display names. Only opaque `ownerId` (`request.auth.uid`) and educational assessment records are persisted.
3. **Server-Side Grading Integrity**:
   - Active (unsubmitted) assessments, answer keys, explanations, and unselected distractor diagnostics remain exclusively in the Node.js backend until submission. Only terminal (`status == "submitted"`) evaluation records are persisted in Firestore.
4. **Terminal Immutability**:
   - Once created, both `AssessmentRecord` and `AdaptiveReportRecord` documents are strictly immutable (`allow update: if false`). Users may read their own records or delete them, never tamper with past scores or diagnostics.
5. **Temporal Integrity**:
   - `createdAt` must always equal `request.time` (Firestore `serverTimestamp()`). Client-forged timestamps are rejected.
6. **Strict Schema & Volumetric Bounds**:
   - All document keys are strictly allowlisted via `hasAll` + `hasOnly`.
   - Every string field enforces explicit `.size()` bounds synchronized with `firebase-blueprint.json`.
   - Every array enforces strict `.size() <= MAX` bounds and element-type guards.
   - Document path IDs must match `^[a-zA-Z0-9_\-]+$` (length 1..128) and match the embedded ID fields.

---

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Attack Vector | Target Path & Operation | Adversarial Payload / Context | Expected Result |
|---|---|---|---|---|
| 1 | **Identity Spoofing** | `CREATE /assessments/a-1` as `uid=alice` | `{ ownerId: "bob", assessmentId: "a-1", ...validFields }` | `PERMISSION_DENIED` |
| 2 | **Unverified Email Spoof** | `CREATE /assessments/a-2` with `email_verified: false` | Valid `AssessmentRecord` payload with `ownerId == request.auth.uid` | `PERMISSION_DENIED` |
| 3 | **Shadow / Ghost Field Injection** | `CREATE /assessments/a-3` as verified `alice` | Valid payload plus extra field `{ isAdmin: true }` | `PERMISSION_DENIED` |
| 4 | **ID Poisoning (Oversized / Invalid Path ID)** | `CREATE /assessments/../../bad!id` or 200-char ID | Valid fields with poisoned path ID | `PERMISSION_DENIED` |
| 5 | **Path/Payload ID Mismatch** | `CREATE /assessments/a-5` | `{ assessmentId: "different-id", ownerId: "alice", ... }` | `PERMISSION_DENIED` |
| 6 | **Timestamp Forgery** | `CREATE /assessments/a-6` | `{ createdAt: Timestamp.fromDate(new Date("2020-01-01")), ... }` | `PERMISSION_DENIED` |
| 7 | **Score Tampering / Arithmetic Inconsistency** | `CREATE /assessments/a-7` | `{ totalQuestions: 5, correctCount: 5, incorrectCount: 2, accuracyPercentage: 150, ... }` | `PERMISSION_DENIED` |
| 8 | **Array Overflow / Denial of Wallet** | `CREATE /assessments/a-8` | `{ referenceFileNames: ["a.pdf", "b.pdf", "c.pdf", "d.pdf"], results: [...20 items] }` | `PERMISSION_DENIED` |
| 9 | **Cross-User Read / Scrape (`get` & `list`)** | `GET /assessments/bob-doc` or unfiltered `LIST /assessments` as `alice` | Reading another user's assessment or listing without `where('ownerId', '==', uid)` | `PERMISSION_DENIED` |
| 10 | **Immutable Record Update Bypass** | `UPDATE /assessments/a-1` as owner `alice` | `{ accuracyPercentage: 100, correctCount: 5 }` | `PERMISSION_DENIED` |
| 11 | **Orphaned Adaptive Report** | `CREATE /assessments/non-existent/adaptiveReports/ad-1` as `alice` | Valid `AdaptiveReportRecord` referencing a non-existent or Bob-owned parent assessment | `PERMISSION_DENIED` |
| 12 | **Invalid Enum / Value Poisoning** | `CREATE /assessments/a-12` | `{ difficulty: "expert", status: "draft", topic: "x".repeat(500) }` | `PERMISSION_DENIED` |
