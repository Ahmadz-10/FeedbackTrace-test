# Student 1 API and Runtime Notes

This document describes the first Student 1 implementation in the shared FeedbackTrace application.

## Ownership boundary

Student 1 owns form definition, AI-assisted question generation, staff review/versioning, publication and link-based respondent access. Student 2 remains responsible for feedback analysis, evidence validation, finding consolidation and follow-up relationship analysis.

## Respondent workflow

1. Staff generates and reviews Form 1, then approves and publishes a version.
2. Staff creates one general Form 1 link and shares it with respondents.
3. The public respondent page accepts ratings, choice answers and written comments without asking for direct identity.
4. Student 2 receives the submitted response records as a FeedbackBatch and analyzes them through its existing worker.
5. Staff reviews Student 2 findings. Student 1 generates no more than three follow-up drafts from findings with `reviewStatus=approved`.
6. Staff approves and publishes follow-up forms, then creates a separate public link for each allowed target group.
7. Targeted answers are stored as normal FeedbackRecords with `responseStage=follow_up`, `formId=FORM-2A/2B/2C`, `relatedFindingCode` and group context.

## Important access limitation

The first version uses anonymous shared bearer links because the agreed respondent flow does not require accounts or personal contact details. The group attached to a Form 2 link is selected and approved by staff. The API checks that this group is one of the groups allowed by the form, but it cannot authenticate the identity or actual group membership of a person holding the link. It also cannot deduplicate submissions by person. Do not describe it as individual eligibility verification.

## Privacy and token handling

- The browser receives the raw random token only when staff creates a distribution.
- The database stores only SHA-256(token), a short display suffix, expiry and status.
- Public endpoints expose the published form's title, description and question definitions only.
- Respondent name, NIM, email and telephone are not collected.
- LLM generation receives indicator/finding context and staff-entered target criteria, not respondent identity.
- Do not copy bearer URLs into public issue trackers or logs.

## Form lifecycle

- AI generation returns a `draft`.
- Staff edits create a new immutable version.
- Only draft/edited versions can be approved or rejected.
- Only an approved version can be published.
- Publishing a replacement closes prior active distributions and switches the form to the replacement version.
- Archiving closes active distributions.

## Student 2 handoff

A distribution creates a FeedbackBatch. Each response adds:
- a FeedbackRecord with the batch reference, generated feedback ID, stage, form ID, group, timestamp, rating summary and written answers;
- AdaptiveFormResponse and AdaptiveFormAnswer records preserving the typed answer payload and question IDs.

The staff workspace exposes the existing Student 2 analysis enqueue action after the staff closes the distribution. The system does not create or run a parallel analysis pipeline for Student 1.

## API contract summary

See `docs/development/student-1-progress.md` for the route list and remaining release gates. Request/response validation uses contracts exported from `@feedbacktrace/contracts`; the existing GroqService is reused.
