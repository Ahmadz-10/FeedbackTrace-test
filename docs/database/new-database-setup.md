# Fresh PostgreSQL database setup

FeedbackTrace connects through the root `DATABASE_URL` environment variable. The API, Student 1 and Student 2 use the same PostgreSQL database; Redis is a separate queue service.

This guide creates a **new, empty database**. It does not copy, delete or modify the previous database.

## 1. Local development: isolated fresh database

The local Compose setup now uses dedicated resources:

| Resource | New local target | Previous default |
|---|---|---|
| PostgreSQL container | `feedbacktrace-fresh-postgres` | `feedbacktrace-postgres` |
| PostgreSQL database | `feedbacktrace_fresh` | `feedbacktrace` |
| PostgreSQL host port | `5433` | `5432` |
| PostgreSQL Docker volume | `feedbacktrace-fresh-postgres` | `feedbacktrace-postgres` |
| Redis container | `feedbacktrace-fresh-redis` | `feedbacktrace-redis` |
| Redis host port | `6380` | `6379` |

The different container names, ports and volumes let the old database remain in place while the new application uses a clean database.

From the repository root in PowerShell:

```powershell
Copy-Item .env.example .env
```

Set `DATABASE_TARGET_NAME=feedbacktrace_fresh`, `JWT_SECRET`, `GROQ_API_KEY`, `STAFF_EMAIL` and `STAFF_PASSWORD` in `.env`. The application and migration command refuse to use a database whose actual name does not equal `DATABASE_TARGET_NAME`. Use a unique staff password of at least 12 characters. The local-only PostgreSQL connection in `.env.example` is:

```dotenv
DATABASE_URL=postgresql://feedbacktrace:local_dev_only_feedbacktrace@localhost:5433/feedbacktrace_fresh?schema=public
DATABASE_TARGET_NAME=feedbacktrace_fresh
```

Do not reuse this local development password in a hosted environment.

Start the new services:

```powershell
docker compose up -d postgres redis
docker compose ps
```

Install packages and initialize the empty database:

```powershell
npm install
npm run db:init
npm run db:status
```

`db:init` generates Prisma Client, applies every checked-in migration, then creates/updates the configured staff account. `db:status` confirms whether the target database is up to date.

Start the API, worker and web app as usual:

```powershell
npm run dev:api
npm run dev:worker
npm run dev:web
```

On API startup, the log reports the actual PostgreSQL database name. Confirm it says `feedbacktrace_fresh`.

If port 5433 or 6380 is occupied, change the host port mapping in `docker-compose.yml` and update the matching `DATABASE_URL` / `REDIS_PORT` values in `.env`. Do not delete the old Docker volume to make room.

## 2. Railway: provision a separate hosted PostgreSQL service

For the hosted environment, provision a second PostgreSQL service in the same Railway project/environment as the API. Also set `DATABASE_TARGET_NAME` to the new service's `PGDATABASE` reference; the API refuses to start if the actual database name does not match it.

1. In Railway, open the project used by FeedbackTrace and select **New → Database → PostgreSQL**.
2. Name the new service something unambiguous, for example `FeedbackTrace-Postgres-New`. Do not select, rename or delete the old database service.
3. Wait for the new PostgreSQL service to become healthy.
4. In the **API service → Variables**, add `DATABASE_URL` as a Railway reference variable pointing to the new database service's `DATABASE_URL`. For the example service name above:

   ```dotenv
   DATABASE_URL=${{FeedbackTrace-Postgres-New.DATABASE_URL}}
   DATABASE_TARGET_NAME=${{FeedbackTrace-Postgres-New.PGDATABASE}}
   ```

5. Add both reference variables to the **Worker service** too if the worker runs as a separate Railway service:

   ```dotenv
   DATABASE_URL=${{FeedbackTrace-Postgres-New.DATABASE_URL}}
   DATABASE_TARGET_NAME=${{FeedbackTrace-Postgres-New.PGDATABASE}}
   ```

   API and Worker must use the same new database.
6. Keep the database private. Services in the same Railway project should use the private `DATABASE_URL` reference; do not use `DATABASE_PUBLIC_URL` for the API/Worker.
7. In the API service's **Settings → Deploy → Pre-deploy Command**, set:

   ```bash
   npm run db:deploy
   ```

   The command first verifies that `DATABASE_URL` actually points to the database named by `DATABASE_TARGET_NAME`, then applies the checked-in migrations to the new empty database before the API starts. Do not use `prisma migrate reset` or `migrate dev` on the hosted database.
8. Set `STAFF_EMAIL`, `STAFF_PASSWORD` (12+ characters) and `STAFF_NAME` as API service variables. For the first deployment only, temporarily use the pre-deploy command `npm run db:deploy && npm run db:seed:staff`; after the staff account is created, change it back to `npm run db:deploy` so routine deployments do not reset the staff password.
9. Trigger/redeploy the API service and check its deployment logs. The startup log reports the actual database name connected to.
10. Confirm the API and Worker both reference the new PostgreSQL service. The Vercel web service must only receive `NEXT_PUBLIC_API_URL` pointing to the public API URL; never put `DATABASE_URL` or database credentials in Vercel frontend variables.

Railway reference variables remain synchronized with the referenced service's connection details. The pre-deploy command runs with the API service's environment variables and private-network access, so migrations execute against the new database.

## 3. What happens to data?

The new database starts empty. `npm run db:deploy` creates the schema from the repository's migration history, including Student 2 tables and Student 1 adaptive-form tables.

It does **not** copy existing users, batches, feedback records, findings, forms, distributions or responses from the old database. Create a new staff account with the seed step, then import or enter the synthetic demo data again.

The previous database and its Docker volume/Railway service remain untouched. Keep the old database until you have explicitly confirmed that no data needs to be retained or migrated.

## 4. Database maintenance commands

```powershell
npm run db:generate
npm run db:deploy
npm run db:status
npm run db:studio
```

- `db:generate`: regenerate Prisma Client after schema changes.
- `db:check`: connect to PostgreSQL and verify that its actual database name matches `DATABASE_TARGET_NAME`.
- `db:deploy`: verify the target database, then apply pending checked-in migrations without dropping data.
- `db:status`: verify the target database, then display migration status.
- `db:studio`: open Prisma Studio for the currently configured database.

Always verify the database name in the API startup log and verify the `DATABASE_URL` target before running migration or seed commands.
