# Custom plans and Razorpay payments

Status: approved 31 December 2026.

## Why

Pro exists, but only an admin can give it, by hand. Learners should be able to buy it in the app, and admins should be
able to decide what is on sale. Expected size: a few thousand learners.

## Goals

- Admins create plans with a name, a price and a length, change them, and stop or resume selling them.
- Learners pay through Razorpay and get Pro until their plan ends.
- Every payment is recorded, and the learner is told clearly how it went.

## Not included

- Plans that unlock different things. Every plan opens all of Pro.
- Auto-renewal, coupons, free trials and GST invoices.
- Refund buttons in the app. Refunds are made on Razorpay's website.
- Contact, terms, privacy and refund pages. Razorpay asks for them before live payments, not for test payments.
- Turning on the Free limits on the live site. That stays the owner's separate decision.

## Approaches

| Option | Trade-off |
| --- | --- |
| **Every plan opens all of Pro (chosen)** | Plans differ in name, price and length. Simple to compare and to check. |
| Plans that open different features | More flexible. Every locked feature needs its own check, and learners must compare lists. |

| Option | Trade-off |
| --- | --- |
| **One payment for a fixed period (chosen)** | Nothing to cancel. Learners must buy again. |
| Razorpay Subscriptions | Renews itself, but needs a bank mandate, cancelling and failed-renewal handling. |

## What people see

**Admin → Plans**

```
3 months    ₹299   On sale    [Edit] [Stop selling]
1 year      ₹799   On sale    [Edit] [Stop selling]
[Add plan]

Payments
learner@example.com   3 months   ₹299   Paid       31 Dec 2026
```

- Prices are whole rupees. Lengths are whole months, 1 to 36.
- Changes apply to new purchases only. A plan is never deleted, because payments refer to it.
- **Admin → Users** shows "Pro until 31 Mar 2027" for someone who paid. Give Pro and Remove Pro work as before and only
  change Pro that an admin gave; paid time ends by date or by a refund.

**Learner → Free and Pro**

- Plans on sale, each with a Buy button, then Razorpay's own payment window.
- Results: **paid**, **failed** with the reason, **cancelled**, and **being confirmed** with a note that the page can be closed.
- Their own payments, and the last day of their plan. The last day also shows in Profile.

## Rules

- **Early access:** while `PLAN_LIMITS` is off everything is free, so no plan is shown and the API refuses a purchase.
- **Time:** a plan runs to the end of its last day, India time. Buying again early starts after the current last day.
- **Access is worked out from the paid payments**, in the order they were paid, and saved as one date on the account.
  The same payment reported twice therefore gives nothing extra, and a full refund takes away exactly what that payment
  added. A partial refund changes nothing.
- **Ending is checked when the account is used.** There is no timer.
- **Someone with Pro from an admin** cannot buy a plan, since it would add nothing. Admins can buy, to try it.

## How it works

1. The browser sends only a plan id. The API reads the price, creates the Razorpay order and records the payment with a copy
   of the plan's name, length and price. An unpaid order for the same plan at the same price is used again for
   an hour, so a second press of Buy cannot charge twice. Before a new order is made, Razorpay is asked about the learner's
   unsettled orders for that plan from the last week. If it holds money for one, buying again is refused.
2. The browser opens Razorpay's window for that order.
3. On success the browser sends the payment id and signature. The API checks the signature with the order id **it** stored,
   then asks Razorpay whether the money was collected and how much. Collected and equal: paid. Not collected yet: pending.
4. Razorpay's webhook reports the same thing separately, signed over the raw body. Either one is enough. A payment whose signature was checked
   before the money was collected is looked up again whenever the learner opens the plans page.

| Webhook event | Effect |
| --- | --- |
| `payment.captured`, `order.paid` | paid, if the amount and currency match |
| `payment.failed` | failed, unless already paid. A later attempt on the same order can still succeed |
| `refund.processed` | records the refunded amount; a full refund ends that payment's time |

A refund that arrives before its payment is remembered. Money Razorpay returns without ever
collecting it is not a refund of a plan: it only turns a payment that was being confirmed into a failed one.

If neither the browser nor the webhook ever reports a payment, the learner is not charged twice but does not get Pro by itself,
because access needs a checked signature. An admin sees it as "Not finished" and can give Pro by hand.

### Database (migration `0008`)

- `paid_plans`: id, name, price in paise, months, on sale, created at, updated at.
- `payments`: id, learner, plan, copies of plan name, months and amount, Razorpay order id (unique) and payment id, status
  (`created`, `pending`, `paid`, `failed`, `refunded`), failure reason, refunded amount, paid at, created at.
- `users.pro_until`: last day of paid Pro, or empty.

### API

| Route | Who | Does |
| --- | --- | --- |
| `GET /api/plans` | anyone | early access flag, plans on sale |
| `POST /api/payments` | learner | step 1 |
| `POST /api/payments/:id/confirm` | learner, own payment only | step 3, safe to repeat |
| `GET /api/payments` | learner | own payments |
| `POST /api/payments/webhook` | Razorpay | step 4 |
| `GET`, `POST /api/admin/plans`, `PATCH /api/admin/plans/:id` | admin | manage plans |
| `GET /api/admin/payments` | admin | payment list |

### Settings

`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET`, in the API only. Optional: without them the app
works as today, and buying says that payments are not set up.

## Done when

- Automated tests, with a stand-in for Razorpay, cover forged signatures, wrong amounts, repeated and out-of-order
  webhooks, expiry, refunds and one learner using another's payment.
- `pnpm test`, `pnpm typecheck` and the web build pass, and the flow is checked at phone and desktop sizes.
- A purchase with real Razorpay test keys works. This needs the owner's test keys.
- Live site changes only after a separate go-ahead.
