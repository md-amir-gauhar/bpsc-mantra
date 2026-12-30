# Mantra

Practice app for government-exam aspirants. Upload a CSV of MCQs, turn it into tests, and let a
spaced-repetition scheduler decide what you drill each morning.

```
apps/
  web/        React 19 + Vite + Tailwind v4 + TanStack Query
  api/        Hono on Node + Drizzle + Neon Postgres
packages/
  shared/     Zod contracts, SRS engine, CSV parser (pure, unit-tested)
  db/         Drizzle schema + migrations
```

## Getting started

```bash
pnpm install
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
```

Put your Neon connection string in `apps/api/.env`, then run the migrations. They create the
shared catalog owner and preserve existing private content and review history.

```bash
pnpm --filter @mantra/db migrate
pnpm dev            # web on :5173, api on :8787
```

If an existing database was initialized only with `db:push`, baseline its migration history
against the existing schema before running `migrate`; do not recreate or overwrite it.

`AUTH_DEV_BYPASS=true` lets you sign in with just an email while Firebase is unconfigured. It is
rejected outright when `NODE_ENV=production`.

### Firebase Google login

1. Firebase console → **Authentication** → enable the **Google** provider. In **Authorized
   domains**, add your web hostname (or `localhost` for local development) if it isn't listed.
2. **Project settings → General → Your apps** → copy the web config into the matching
   `VITE_FIREBASE_*` settings in `apps/web/.env`.
3. Set `FIREBASE_PROJECT_ID` in `apps/api/.env` to the same project ID. For local API credentials,
   download the JSON from **Project settings → Service accounts → Generate new private key**.
   Store it outside the repository and set `GOOGLE_APPLICATION_CREDENTIALS` in `apps/api/.env`
   to its absolute path. Alternatively, supply `FIREBASE_CLIENT_EMAIL` and `FIREBASE_PRIVATE_KEY`
   through your server environment.
4. Remove `AUTH_DEV_BYPASS` from `apps/api/.env` and restart the web and API processes.

### Magazine PDFs and images

Admins attach files to a month in **Admin → Topics and tests**, and learners read them under **Practice → Current
affairs**. Files are stored privately in Cloudflare R2; without it, the rest of the app still works.

1. In Cloudflare, add R2 and create two private buckets in the Asia-Pacific location: one for the live site and one
   for local development.
2. In each bucket's settings, add this CORS policy with that bucket's own site as the origin:

   ```json
   [
     {
       "AllowedOrigins": ["http://localhost:5173"],
       "AllowedMethods": ["GET", "PUT"],
       "AllowedHeaders": ["Content-Type", "Range"],
       "ExposeHeaders": ["Content-Range", "Content-Length", "Accept-Ranges", "ETag"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

3. Create one **Object Read & Write** API token per bucket, limited to that bucket. Put the development bucket's values in
   the `R2_*` settings in `apps/api/.env`. `vercel-setup.mjs` asks for the live ones.

### Shared catalog

Anyone who signs in can practise shared questions, magazine drills and published papers.
By default everyone has everything. With `PLAN_LIMITS=true` in the API environment, free accounts are
held to the daily limits in `packages/shared/src/limits.ts`; admins can give Pro in **Admin → Users**.
Only admins see **Admin**, where they manage users, questions, topics, tests and uploads. Hiding a question
takes it out of practice and revision but keeps past results; deleting it deletes those answers too. Admins
cannot see a learner's answers or scores.
Existing personal content stays private, and new smart tests, attempts, bookmarks and review
progress are private to each learner.

After the first admin signs in with Google, bootstrap access once as a database operator
(replace the placeholder with that account's exact Firebase UID):

```sql
UPDATE users SET is_admin = TRUE WHERE firebase_uid = '<first-admin-firebase-uid>';
```

In **Admin → Users**, that admin can then make other users admins, once they have signed in.

To check publishing, admin permissions and learner isolation, migrate a fresh disposable
PostgreSQL database on `localhost` for each of these, then run (the last one uses its own stand-in for R2):

```bash
NODE_ENV=test AUTH_DEV_BYPASS=true pnpm --filter @mantra/api exec tsx scripts/catalog-test.ts
NODE_ENV=test AUTH_DEV_BYPASS=true pnpm --filter @mantra/api exec tsx scripts/admin-test.ts
NODE_ENV=test AUTH_DEV_BYPASS=true R2_ENDPOINT=http://localhost:55450 R2_BUCKET=test R2_ACCESS_KEY_ID=test \
  R2_SECRET_ACCESS_KEY=test pnpm --filter @mantra/api exec tsx scripts/magazine-files-test.ts
```

## Commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | Runs web and api together |
| `pnpm typecheck` | Typechecks every package |
| `pnpm --filter @mantra/shared test` | Unit tests for the SRS engine, CSV parser and scoring |
| `pnpm db:generate` | Creates a migration from schema changes |
| `pnpm db:push` | Pushes the schema straight to the database |
| `pnpm db:studio` | Opens Drizzle Studio |

The landing page shows real app screens. To retake them, run the app with dev sign-in and a sample learner
who has some history, then `node apps/web/scripts/landing-screens.mjs http://localhost:5173 <their email>`.

## How the pieces fit

**Questions, not tests, are the unit of memory.** A test is a view over your question bank, so review
history, weak-area drills and cross-test analytics all keep working when you delete or rebuild a test.
Re-importing the same CSV is safe: questions are deduped by a SHA-256 of their canonicalised stem and
options, so their review history survives.

**Static vs smart tests.** A static test is a fixed, ordered list. A smart test stores a *filter*
(labels, status, difficulty, ordering, size) and draws a fresh set every attempt.

**Labels are grouped.** Instead of flat tags you get groups — `Subject`, `Exam`, `Month`, `Source` —
each holding values. During import, any unmapped CSV column can be promoted into a group, which is how
a `Page` or `Subject` column becomes a filter facet.

**The scheduler.** Fixed ladder `1 → 3 → 7 → 14 → 30 → 60 → 120 → 240` days, stretched or compressed by
a per-question ease factor (1.3–2.8). Grades are derived from correctness plus response time relative
to that question's own average, because MCQ practice gives no Anki-style self rating:

| Outcome | Grade | Effect |
| --- | --- | --- |
| Correct and fast | easy | jumps two rungs, ×1.3 bonus |
| Correct, normal pace | good | advances one rung |
| Correct but slow, or self-flagged guess | hard | ×1.2, ease −0.15 |
| Wrong | again | back to rung 0, lapse +1, ease −0.20 |

Four lapses flags the question as a **leech**. Intervals of a week or more get ±5% fuzz so a bulk
import doesn't come back all on one day. Setting an exam date clamps every interval so nothing falls
due after it.

`review_logs` is append-only, which is what makes the true retention curve possible: bucket reviews by
the gap that preceded them and plot how many were still recalled.

## Security notes

- Personal data is scoped to the signed-in user. Content reads also include the shared catalog;
  admins alone can write catalog content.
- All input is validated with Zod schemas shared between browser and server.
- Answer keys are withheld from the client in exam mode and re-verified server-side on submit.
- CSV size and row counts are capped; imports are chunked and run in a transaction.

## Not built yet

Payments, separate institute catalogs, public access without signing in, making questions from a PDF and
offline study sessions. The PWA caches app assets but not authenticated responses. Scheduled
Web Push reminders require VAPID configuration and browser permission.
