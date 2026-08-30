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

Put your Neon connection string in `apps/api/.env`, then push the schema:

```bash
pnpm db:push        # or: pnpm --filter @mantra/db migrate
pnpm dev            # web on :5173, api on :8787
```

`AUTH_DEV_BYPASS=true` lets you sign in with just an email while Firebase is unconfigured. It is
rejected outright when `NODE_ENV=production`.

### Firebase Google login

1. Firebase console → **Authentication** → enable the **Google** provider.
2. **Project settings → General → Your apps** → copy the web config into `apps/web/.env`.
3. **Project settings → Service accounts → Generate new private key** → copy `project_id`,
   `client_email` and `private_key` into `apps/api/.env`.
4. Remove `AUTH_DEV_BYPASS` from `apps/api/.env`.

## Commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | Runs web and api together |
| `pnpm typecheck` | Typechecks every package |
| `pnpm --filter @mantra/shared test` | Unit tests for the SRS engine, CSV parser and scoring |
| `pnpm db:generate` | Creates a migration from schema changes |
| `pnpm db:push` | Pushes the schema straight to the database |
| `pnpm db:studio` | Opens Drizzle Studio |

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

- Every query is scoped by `owner_id` taken from the verified Firebase token, never from the request body.
- All input is validated with Zod schemas shared between browser and server.
- Answer keys are withheld from the client in exam mode and re-verified server-side on submit.
- CSV size and row counts are capped; imports are chunked and run in a transaction.

## Not built yet

Payments (the `plan` column and `requirePro` middleware are already in place), public/shared test
library (the `visibility` column is there), PWA offline mode, and push notifications for due reviews.
