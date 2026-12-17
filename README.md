# FeedbackTrace

## Sistem Pengelolaan Umpan Balik untuk Quality Assurance yang Berkesinambungan

FeedbackTrace is a two-stage feedback quality-assurance application combining **Student 1 — Adaptive Feedback Form Generation** and **Student 2 — Student Feedback Intelligence** in one staff dashboard.

## Two-stage workflow

1. Student 1 prepares a general Form 1 from approved service indicators.
2. Respondents submit ratings and written feedback through a public link.
3. Student 2 analyzes the responses into aspects, sentiment, reasons, evidence and consolidated findings.
4. Staff reviews and approves findings that need further investigation.
5. Student 1 generates up to three diagnostic follow-up forms (Form 2A/2B/2C), edits them, and requires staff approval before publication.
6. Staff creates a general Form 1 link or separate group-based Form 2 links.
7. Follow-up answers are passed into Student 2's existing analysis pipeline.
8. Staff reviews findings and evidence to support continuous quality assurance.

## Project scope

- Initial service domain: academic-administration services / Layanan Unit.
- Form scope: one general Form 1 and up to three diagnostic follow-up forms.
- Respondent groups: affected, unaffected, potentially affected and previously resolved cases.
- AI: hosted inference through the shared Groq service; the project does not train a foundation model.
- Human control: AI outputs remain drafts. Staff approval is required before publishing forms or using findings for follow-up generation.
- Privacy: public forms do not require login or direct identity. Group-shared bearer links do not verify an individual's actual group membership.

The proposed Form 1 is a prototype instrument and must not be presented as an official UMB questionnaire without institutional approval.

## Technology

- Runtime: Node.js 26.15.0 and npm 11.21.3
- Web: Next.js 16.5.1 and React 19.3.1
- API: NestJS 11
- Database: PostgreSQL 17 and Prisma 7
- Queue: Redis 7 and BullMQ 5
- AI: GroqCloud
- Contracts: TypeScript and Zod

## New database configuration

The local setup now targets a fresh, isolated PostgreSQL database named `feedbacktrace_fresh` on host port `5433`, with its own Docker volume. It does not reuse or delete the old local PostgreSQL volume/database.

For hosted deployment, provision a **new PostgreSQL service** and set `DATABASE_URL` on both the Railway API and Worker services to a reference to that new service's private `DATABASE_URL`. The Vercel frontend should receive only `NEXT_PUBLIC_API_URL`, never database credentials.

See [Fresh PostgreSQL database setup](docs/database/new-database-setup.md) before initializing a new environment.

## Run locally (PowerShell)

Requirements: Node.js 26.15.0, npm 11.21.3, Docker Desktop and a Groq API key.

```powershell
Copy-Item .env.example .env
# Set JWT_SECRET, GROQ_API_KEY, STAFF_EMAIL and STAFF_PASSWORD in .env.
docker compose up -d postgres redis
npm install
npm run db:init
npm run db:status
```

Start in three terminals:

```powershell
npm run dev:api
npm run dev:worker
npm run dev:web
```

Open http://localhost:3000. API health is at http://localhost:8001/health.

## Build and test

```powershell
npm test
npm run build
npm run validate:student-2:dataset
```

## Repository structure

```text
apps/
  api/src/
    auth/
    form-builder/
    student-feedback-intelligence/
    shared/
  web/
    app/
    components/
packages/
  contracts/
  database/
    prisma/
      migrations/
docs/
  architecture/
  database/
  development/
  nodejs/
demo/
archive/
```

## Privacy

- Never send names, NIM/student IDs, email addresses, telephone numbers or other direct identifiers to GroqCloud.
- Keep credentials and private data out of Git.
- Label synthetic demonstration data as synthetic.
- The old database is retained until a deliberate migration or deletion is approved.
