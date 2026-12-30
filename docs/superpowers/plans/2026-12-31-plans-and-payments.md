# Plans and Payments Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admins put Pro plans on sale; learners buy them through Razorpay and keep Pro until the plan's last day.

**Architecture:** The API creates Razorpay orders with `fetch` and records one `payments` row per order. Paid rows are the truth;
`users.pro_until` is recalculated from all of them under a lock on the account, so repeats and odd orders cannot add time.
The browser opens Razorpay's hosted window and shows one of four results.

**Tech Stack:** Hono, Drizzle, Zod, `node:crypto`; React, TanStack Query, Razorpay `checkout.js`. No new packages.

**Spec:** [plans and payments design](../specs/2026-12-31-plans-and-payments-design.md)

## Global Constraints

- Prices are integers in paise everywhere except the admin form, which takes whole rupees: 1 to 1,00,000.
- Lengths are whole months, 1 to 36. The last day is included, India time (`Asia/Kolkata`).
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` are optional. Buying without the first two, or a webhook
  without the third, answers 503 "Payments are not set up".
- Access is given only after a signature check: the checkout signature (order id from our database) or the webhook signature
  (raw bytes).
- Tests use a stand-in for Razorpay, through `RAZORPAY_API_URL`.
- No commits, no change to `mantra_dev`, no live changes unless the owner asks.

## Review Focus

- A learner presses Buy twice, or closes the window and buys again: the same unpaid order is used. Task 2.
- A payment fails, then a second try on the same order succeeds: paid, not stuck on failed. Task 2.
- A plan is bought on 31 January for one month: it ends on 28 February, not in March. Task 1.
- An admin raises a price while a learner's payment window is open: the learner pays and gets what they saw. Task 2.
- Another API server still remembers the learner as Free just after they pay: Free is checked again. Task 2.

### Task 1: Dates, tables and settings

**Files:** Create `packages/shared/src/pro.ts`, `packages/shared/src/pro.test.ts`, `packages/db/drizzle/0008_plans_and_payments.sql`
(generated). Modify `packages/shared/src/{index,schemas}.ts`, `packages/db/src/schema.ts`, `apps/api/src/env.ts`,
`apps/api/.env.example`, `apps/api/scripts/{run-tests.ts,vercel-setup.mjs}`.

**Interfaces produced:**
- `addMonths(day: string, months: number): string`, `lastProDay(paid: { paidAt: Date; months: number }[]): string | null`,
  `isProOn(proUntil: string | null, now?: Date): boolean`, `planLength(months: number): string` ("1 month", "1 year"),
  `rupees(paise: number): string` ("₹1,299").
- `paidPlanSchema` {name 1–60, pricePaise, months}, `paidPlanChangeSchema` (all optional, plus `onSale`), `PAYMENT_STATUSES`.
- Tables `paidPlans`, `payments`; column `users.proUntil`.

- [ ] Write `pro.test.ts`: `addMonths('2027-01-31', 1) === '2027-02-28'`; `addMonths('2026-12-31', 3) === '2027-03-31'`;
  `lastProDay([])` is null; one payment of 3 months at `2027-01-12T00:00Z` gives `2027-04-12`; a second, 1 month, paid on
  `2027-02-01` gives `2027-05-12` in either list order; paid after the first ended, it starts on its own day; paid at
  `2027-02-28T23:00Z` counts from 1 March; `isProOn('2027-04-12', …)` is true at `2027-04-12T18:29Z` and false at `18:30Z`.
- [ ] Run, see it fail, implement, run again: `pnpm --filter @mantra/shared test`.
- [ ] Add the tables and settings; `pnpm --filter @mantra/db generate --name plans_and_payments` only creates two tables, one enum
  and one column.

### Task 2: Orders, confirmation and webhook

**Files:** Create `apps/api/src/lib/razorpay.ts` (Razorpay's API and signatures), `apps/api/src/lib/payments.ts` (what a report does
to a payment), `apps/api/src/routes/payments.ts`, `apps/api/scripts/razorpay-stand-in.ts`, `apps/api/scripts/payments-test.ts`.
Modify `apps/api/src/{app,auth}.ts`, `apps/api/src/lib/plans.ts`, `apps/api/src/routes/{me,admin}.ts`,
`apps/api/scripts/{plans-test,admin-test}.ts`.

**Interfaces produced:** the routes in the spec, and
- `createOrder({ amountPaise, receipt }): Promise<string>`, `orderPayments(orderId): Promise<RazorpayPayment[]>`,
  `checkoutSignatureOk(orderId, paymentId, signature): boolean`, `webhookSignatureOk(raw: Buffer, signature): boolean`.
- `recordCaptured(payment)`, `recordFailed(payment)`, `recordRefund(payment)`, each taking a `RazorpayPayment`
  {id, order_id, amount, currency, status, captured, amount_refunded, error_description}.
- `POST /payments` → 201 `{ payment: { id, planName, months, amountPaise }, orderId, keyId }`.
- `POST /payments/:id/confirm` {paymentId, signature} → `{ status: PaymentStatus }`.
- `/me` gains `proUntil`; admin users gain `proUntil`; `GET /plans` gains `plans`.

- [ ] Write `payments-test.ts` covering every line of "Rules", "How it works" and "Review Focus", each asserting both the payment's
  status and the learner's `/me` limits and `proUntil`.
- [ ] Run, see it fail; implement; `pnpm --filter @mantra/api test` passes for every script.

### Task 3: Screens

**Files:** Create `apps/web/src/lib/useBuyPlan.ts` (Razorpay window and result), `apps/web/src/components/BuyPlans.tsx`,
`apps/web/src/pages/admin/Plans.tsx`. Modify `PlansPage.tsx`, `LandingPage.tsx`, `SettingsPage.tsx` if needed,
`admin/{index,Users}.tsx`, `lib/{api,types}.ts`, `sw.ts` (never keep an old copy of Razorpay's script).

- [ ] Build; `pnpm typecheck` and `pnpm --filter @mantra/web build` pass.
- [ ] In the running app on its own database, with the stand-in: add a plan, buy it, and see paid, failed, cancelled and pending at
  375 and 1280 wide.

### Task 4: Setup steps

**Files:** Modify `README.md`.

- [ ] Razorpay account, test keys, webhook address and events, capture setting, going live.
- [ ] A fresh reviewer reads the whole change; fix what is real.
