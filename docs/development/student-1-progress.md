# Student 1 — Adaptive Feedback Form Generation

**Implementation target:** `main` in `Ahmadz-10/FeedbackTrace-test`  
**Implementation baseline:** 17 December 2026  
**Current branch:** `main`  
**CI verification:** Passed on commit `19f02b49610157b8b69c1be069f7b111c3def182` — [workflow run](https://github.com/Ahmadz-10/FeedbackTrace-test/actions/runs/50029268937)

## Current implementation status

The first end-to-end implementation is now present in the repository. Student 1 uses the existing dashboard workspace and shared Groq service; it does not replace Student 2's analysis engine or create a second dashboard.

### Segment 1 — Requirement and Indicator Analysis
**Status: Prototype instrument and mappings implemented; institutional review pending**

- The Form 1 workspace provides a configurable Layanan Unit / academic-administration service domain and ten seeded service indicators.
- Each Form 1 question carries one or more indicator IDs; the API rejects unmapped or unapproved mappings.
- A required service-use screening question is added to Form 1. Respondents who answer that they have not used the service are not allowed to submit.
- The draft is explicitly a prototype instrument, not an official UMB questionnaire.
- The EDOM / Layanan Unit institutional questionnaire details still need confirmation from authorized institutional materials and domain-expert review.

**Acceptance still pending:** supervisor/domain-expert review of the selected indicators, question clarity, neutrality, bias and relevance.

### Segment 2 — Initial AI Form Generation
**Status: Implemented; CI passed**

- NestJS `FormBuilderModule` is registered in `AppModule`.
- Staff-only Form 1 generation reuses the shared `GroqService`.
- Prompt, provider/model and schema version metadata are recorded.
- The AI response is parsed and checked against shared Zod contracts and deterministic quality rules.
- Generation creates a draft only. It does not approve, publish or distribute a form.
- The Form 1 quality gate checks required open text, duplicate question IDs/wording, choice options and indicator links.

### Segment 3 — Form Validation and Management
**Status: Implemented; CI passed**

- Prisma models and a PostgreSQL migration cover forms, immutable versions, reviews, distributions, responses and answers.
- Staff can edit into a new version, approve, reject, publish, close distributions and archive forms.
- Publication is blocked unless the selected version is approved.
- A currently published version remains available while a replacement draft is being edited; publishing a replacement closes old active distributions.
- Review events are stored for draft generation, edits, approval, rejection, publication and archiving.

### Segment 4 — Adaptive Follow-up Form Generation
**Status: Implemented; CI passed**

- Student 1 reads the existing Student 2 approved-findings endpoint and validates the approved finding contract.
- The API rechecks the database and accepts only findings whose review status is `approved`.
- The API enforces a maximum of three follow-up forms and assigns the Form 2A / 2B / 2C identifiers.
- Every follow-up question must refer to an approved finding; the generated form is still a draft and requires staff approval.
- Staff selects target groups and records an investigation rationale and eligibility description.

### Segment 5 — Respondent Segmentation and Distribution
**Status: Shared group-link prototype implemented; individual eligibility verification intentionally not implemented**

- Form 1 uses a general public bearer link; Form 2 links are created separately for each allowed target group.
- Random tokens are shown to staff once; only their SHA-256 hashes are stored in the database.
- Links have expiry and active/closed states. Public pages only resolve currently published versions.
- The API enforces that a Form 2 distribution selects a target group included in the published form's staff-approved target groups.
- Respondents do not provide names, NIM, email or phone numbers; direct identity is not included in the LLM prompt or response records.
- Form 1 and Form 2 responses are not assumed to belong to the same individual.

**Known limitation:** a group-shared bearer link cannot prove that the person opening it is actually a member of that group. The prototype records the group the staff assigned to the link; it does not verify membership against SSO/student records, nor does it prevent multiple submissions by the same unidentified individual. This matches the agreed anonymous group-link workflow and must be disclosed in the demo.

### Segment 6 — Integration and Evaluation
**Status: Student 2 data handoff implemented; end-to-end evaluation pending**

- Public answers are stored both as typed form answer rows and as Student 2 `FeedbackRecord` rows in a dedicated `FeedbackBatch`.
- Form ID, question ID/text, response stage, rating, timestamp, follow-up finding code and target group are retained for Student 2.
- The workspace can close a distribution and enqueue its response batch using the existing Student 2 analysis endpoint.
- Unit tests cover initial/follow-up form quality gates.

**CI completed:** Node 26 Linux workspace build, PostgreSQL migration deployment, Next.js dashboard smoke test, Student 2 dataset validation, API unit tests, Student 2 evaluation smoke test, and Windows Prisma client generation all passed in the linked workflow run.  
**Still pending:** browser-based end-to-end testing with a live Groq key, deployment to the target environment, domain-expert review, usability evaluation and documented error analysis.

## API surface introduced

Staff routes (JWT + STAFF/ADMIN):
- `POST /api/v1/forms/generate`
- `POST /api/v1/forms/follow-ups/generate`
- `GET /api/v1/forms` and `GET /api/v1/forms/:formId`
- `PATCH /api/v1/forms/:formId/versions/:versionId`
- `POST /api/v1/forms/:formId/approve`
- `POST /api/v1/forms/:formId/reject`
- `POST /api/v1/forms/:formId/publish`
- `POST /api/v1/forms/:formId/archive`
- `POST /api/v1/forms/:formId/distributions`
- `POST /api/v1/forms/:formId/distributions/:distributionId/close`

Public routes (scoped bearer token):
- `GET /api/v1/public/forms/:token`
- `POST /api/v1/public/forms/:token/responses`

## Remaining release gates

- Apply the new Prisma migration and verify the generated client in the target PostgreSQL deployment (CI migration/build already passed).
- Run browser-based end-to-end checks with a live Groq key; the CI build, Next.js smoke test and API unit tests already passed.
- Review UMB-related indicators and wording with an authorized domain expert; do not label the form an official UMB questionnaire.
- Test expiry, closed/invalid links, repeated submissions, invalid answers, unauthorized staff actions, and the complete Student 1 → Student 2 loop.
- Add a local QR-code renderer for distribution links before the demo if QR access remains a required acceptance item. Do not send a live bearer token to a third-party QR service.
- Student 2's current `FeedbackRecord` contract contains one `relatedFindingCode` per record. For accurate traceability, use one primary finding per follow-up form until a multi-finding contract is coordinated with Student 2.
