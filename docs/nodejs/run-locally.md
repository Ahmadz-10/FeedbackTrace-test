# Running FeedbackTrace with a fresh local database

This project uses Node.js 26.15.0, npm 11.21.3, NestJS, Next.js, PostgreSQL, Prisma, Redis/BullMQ and GroqCloud.

## 1. Requirements

- Node.js 26.15.0
- npm 11.21.3
- Docker Desktop
- A Groq API key for live AI generation/analysis

Check the runtime:

```powershell
node --version
npm --version
```

## 2. Configure a clean database

Copy the environment template:

```powershell
Copy-Item .env.example .env
```

Set `JWT_SECRET`, `GROQ_API_KEY`, `STAFF_EMAIL` and `STAFF_PASSWORD`. Use a unique staff password with at least 12 characters.

The default local database target is a **new isolated PostgreSQL database**:

```dotenv
DATABASE_URL=postgresql://feedbacktrace:local_dev_only_feedbacktrace@localhost:5433/feedbacktrace_fresh?schema=public
DATABASE_TARGET_NAME=feedbacktrace_fresh
REDIS_HOST=127.0.0.1
REDIS_PORT=6380
```

This intentionally avoids the old default PostgreSQL port (5432), Redis port (6379), container names and Docker volumes. The old local database is not deleted or modified.

Start the fresh containers:

```powershell
docker compose up -d postgres redis
docker compose ps
```

## 3. Install and initialize the database

```powershell
npm install
npm run db:init
npm run db:status
```

The `db:init` command:
1. Generates Prisma Client.
2. Applies all checked-in migrations to the database in `DATABASE_URL`.
3. Creates or updates the staff account using the values in `.env`.

The API startup log includes the database name and checks it against `DATABASE_TARGET_NAME`. Confirm it reports `feedbacktrace_fresh`. If the actual database name differs or `DATABASE_TARGET_NAME` is missing, startup and migration checks fail safely.

## 4. Start the application

Open three PowerShell terminals at the repository root.

Terminal 1 — API:

```powershell
npm run dev:api
```

Terminal 2 — worker:

```powershell
npm run dev:worker
```

Terminal 3 — web dashboard:

```powershell
npm run dev:web
```

Open http://localhost:3000. API health is at http://localhost:8001/health.

## 5. Database operations

```powershell
npm run db:generate
npm run db:deploy
npm run db:status
npm run db:studio
```

Use `db:deploy` for deployment; do not use `migrate reset` or `migrate dev` against a hosted database.

For the Railway new-database procedure, including environment references and pre-deploy migrations, see [Fresh PostgreSQL database setup](../database/new-database-setup.md).

## 6. Build and test

```powershell
npm test
npm run build
npm run validate:student-2:dataset
```

To run the synthetic Student 2 evaluation smoke test:

```powershell
npm run evaluate:student-2 -- --train apps/api/src/student-feedback-intelligence/evaluation/fixtures/train.synthetic.jsonl --test apps/api/src/student-feedback-intelligence/evaluation/fixtures/test.synthetic.jsonl --predictions apps/api/src/student-feedback-intelligence/evaluation/fixtures/predictions.synthetic.jsonl
```

## 7. Runtime support note

The repository CI verifies its current Prisma 7 stack under Node.js 26. This is empirical project verification, not a vendor-certified Prisma support guarantee.
