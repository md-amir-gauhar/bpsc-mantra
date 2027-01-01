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

Development uses a PostgreSQL database on your computer, never the live Neon one. Create it, check
`DATABASE_URL` in `apps/api/.env`, then run the migrations. They create the shared catalog owner and
preserve existing private content and review history.

```bash
createdb mantra_dev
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

### Plans and payments

Three things are sold: Current Affairs, General Studies, and Both. Each comes for 1 month (30 days), 3 months (90) or 1 year (365),
paid once. Admins change the nine prices in **Admin → Plans**, where a plan can also have a lower offer price with a last day.
The server works out today's price (`priceNow`), so it goes up by itself after that day.

Each product has its own last day on the learner's account, worked out from all their payments (`lastPaidDay`). Both adds its full
time to each. A question with a `question_type` belongs to General Studies, and every other question to Current Affairs. The daily
free questions stay for a product the learner has not bought, and only answers in that product use them up. Timed tests and search
hold only what was bought, except that a full-length General Studies test may include current affairs (`apps/api/src/lib/plans.ts`).

Learners pay with Razorpay. Without these settings the rest of the app still
works, and buying says that payments are not set up. Nothing is sold while `PLAN_LIMITS` is off, because everything is free then.
The prices still show on the start page and the Plans page, with no buy button.

Before selling, put the name, email, phone and address of whoever runs the site in `apps/web/src/lib/owner.ts`. They show on the Contact page.

**Test payments on this computer.** No real money moves.

1. Sign up at [razorpay.com](https://razorpay.com) and switch the dashboard to **Test Mode**.
2. **Account & Settings → API Keys → Generate Test Key**. The secret is shown once.
3. Put both in `apps/api/.env` as `RAZORPAY_KEY_ID` (starts with `rzp_test_`) and `RAZORPAY_KEY_SECRET`, and set `PLAN_LIMITS=true`.
4. Restart `pnpm dev`, and buy a plan from **Profile → Plans** with another account. Choose
   **Netbanking** and any bank: Razorpay shows a pretend bank page with a Success and a Failure button.

**Live payments.** Razorpay must first verify you and the website, which needs contact, pricing, terms, privacy and refund pages.

1. **Account & Settings → Payments Capture**: check that automatic capture is on, which is the default. Without it the money goes back.
2. In **Live Mode**, generate a live key.
3. **Account & Settings → Webhooks → Add New Webhook**. Address: `https://<your site>/api/payments/webhook`. Secret: a long random
   password you make up. Events: `payment.captured`, `payment.failed`, `order.paid` and `refund.processed`. This is how a payment
   counts when a learner closes the page, and how refunds reach the app. Razorpay cannot send it to `localhost`.
4. `vercel-setup.mjs` updates the live database and asks for the key and both secrets.
5. Deploy. When you want to start selling, set `PLAN_LIMITS` to `true` in Vercel and deploy once more, since a changed setting only
   counts from the next deploy. From then on, everyone without a plan is held to the free limits.
6. Buy a plan yourself and refund it, to see that both reach **Admin → Orders**.

Leave Razorpay's offers and customer-paid fees off: a payment counts only if it is exactly the price of the plan.

Refunds are made in Razorpay (**Transactions → Payments**). A full refund ends the time that payment added.

### Shared catalog

Anyone who signs in can practise shared questions, magazine drills and published papers.
Without the plan for it, a learner can read one magazine section and take one General Studies subject test and one full-length test,
once each (`free_tries`). A section is one uploaded file, so a month uploaded as a single PDF is free as a whole to whoever picks it.
A free test does not use up the day's free practice.

By default everyone has everything. With `PLAN_LIMITS=true` in the API environment, free accounts are
held to the daily limits in `packages/shared/src/limits.ts`; learners can buy plans, and admins can give full access in **Admin → Users**.
Only admins see **Admin**, where they manage users, orders, plans, questions, topics, tests and uploads. Hiding a question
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

Admin access is checked on the server for every address under `/api/admin`, from the database each time, so taking it away works
at once. `admin-guard-test.ts` tries every one of those addresses as a visitor, a learner, a former admin and a blocked admin.
**Admin → Log** lists what admins changed.

**Deleting an account** (from a user's page) removes their answers, progress and Google sign-in record for good. What they paid
stays under **Admin → Orders** without their name or email. Razorpay and Google keep their own records.

### Databases

| Database | Used for |
| --- | --- |
| Neon | The live site only. Its address is saved in Vercel, never in this folder. |
| `mantra_dev` on `localhost` | `pnpm dev`, through `DATABASE_URL` in `apps/api/.env` |
| `mantra_test` on `localhost` | `pnpm test`. Rebuilt on every run, so keep nothing in it. |

`pnpm test` creates `mantra_test` itself and gives each API test its own copy. The tests refuse to run on any
other database, and use stand-ins for R2 and Razorpay.

## Commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | Runs web and api together |
| `pnpm typecheck` | Typechecks every package |
| `pnpm test` | Runs the unit tests, then the API tests on `mantra_test` |
| `pnpm db:generate` | Creates a migration from schema changes |
| `pnpm db:push` | Pushes the schema straight to the database |
| `pnpm db:studio` | Opens Drizzle Studio |

## How the pieces fit

**Questions, not tests, are the unit of memory.** A test is a view over your question bank, so review
history, weak-area drills and cross-test analytics all keep working when you delete or rebuild a test.
Re-importing the same CSV is safe: questions are deduped by a SHA-256 of their canonicalised stem and
options, so their review history survives.

**General Studies has its own CSV.** A file with `question_id` and `question_type` columns is read by
`packages/shared/src/gs.ts`: fixed columns, every row checked, subjects matched to the admin's list. The same
`question_id` updates the question instead of adding another. Any other CSV is read as before. A sub-section is a
`Topic` label whose `parent_id` is its `Subject`.

**A General Studies test is drawn by the server** (`apps/api/src/lib/gs-paper.ts`): exactly the size, difficulty and
PYQ mix asked for, or a refusal that says what is missing. Each attempt keeps its own question order and option order
(`attempts.option_order`). The learner only ever sees the new letters; answers are stored with the question's own.
Options move only for General Studies questions without `keep_option_order`.

**The full-length test** gets its size, clock, marking and subject weights from **Admin → Tests** (the `settings` table;
`GS_DEFAULTS` until an admin saves). Subject tests use the same pace and marking. The setup screen and the server share
the sums in `packages/shared/src/paper.ts`, so a paper the screen accepts can be drawn. Difficulty and PYQ mix are about
the General Studies questions; current affairs are added only when the learner asks, from the months they choose.

**Wrong answers and revision** have no General Studies version: every submitted answer goes through `recordOutcomes`, as
current affairs do. Revision takes a `subject`, which filters what is due, what is coming, weak topics and saved
mistakes. **Practice → General Studies → Your performance** (`/api/stats/gs`) counts timed tests only, so practising the
same mistakes again does not raise the figures.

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

Automatic renewal, coupons, GST invoices, separate institute catalogs, public access without signing in, making questions from a PDF and
offline study sessions. The PWA caches app assets but not authenticated responses. Scheduled
Web Push reminders require VAPID configuration and browser permission.
