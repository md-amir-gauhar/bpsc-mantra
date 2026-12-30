import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { addMonths, formatDay, shiftDay, type PaymentStatus } from '@mantra/shared';
import { payments, users } from '@mantra/db';
import { app } from '../src/app.ts';
import { invalidateUser } from '../src/auth.ts';
import { db } from '../src/db.ts';
import { devBypassEnabled, env } from '../src/env.ts';
import type { RazorpayPayment } from '../src/lib/razorpay.ts';
import { sign, startRazorpayStandIn } from './razorpay-stand-in.ts';
import { isTestDatabase } from './test-database.ts';

if (env.NODE_ENV !== 'test' || !devBypassEnabled || !isTestDatabase(env.DATABASE_URL)) {
    throw new Error('Run this with `pnpm test`, which sets up its own database');
}
assert.equal(new URL(env.RAZORPAY_API_URL).hostname, 'localhost', 'tests never call Razorpay');

const KEY_SECRET = env.RAZORPAY_KEY_SECRET!;
const razorpay = await startRazorpayStandIn(Number(new URL(env.RAZORPAY_API_URL).port), env.RAZORPAY_KEY_ID!, KEY_SECRET);
const today = formatDay(new Date(), 'Asia/Kolkata');

async function call<T>(email: string, method: string, path: string, status = 200, body?: unknown): Promise<T> {
    const response = await app.request(`/api${path}`, {
        method,
        headers: { authorization: `Bearer dev:${email}`, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    const payload = await response.json();
    assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(payload)}`);
    return payload;
}

interface Bought { payment: { id: string; planName: string; months: number; amountPaise: number }; orderId: string; keyId: string }
interface Plan { id: string; name: string; pricePaise: number; months: number; onSale: boolean }
const me = async (email: string) => (await call<{ user: { id: string; plan: string; limits: unknown; proUntil: string | null } }>(email, 'GET', '/me')).user;
const buy = (email: string, planId: string, status = 201) => call<Bought>(email, 'POST', '/payments', status, { planId });
const confirm = (email: string, { payment }: Bought, paymentId: string, signature: string, status = 200) =>
    call<{ status: PaymentStatus }>(email, 'POST', `/payments/${payment.id}/confirm`, status, { paymentId, signature });
/** What Razorpay's window hands the browser for this payment. */
const signed = ({ order_id, id }: RazorpayPayment) => sign(KEY_SECRET, `${order_id}|${id}`);
const statusOf = async ({ payment }: Bought) => (await db.select().from(payments).where(eq(payments.id, payment.id)))[0]!.status;

async function webhook(event: string, payment: RazorpayPayment | undefined, { status = 200, secret = env.RAZORPAY_WEBHOOK_SECRET!, sent }: { status?: number; secret?: string; sent?: string } = {}) {
    // Spacing that a parse and re-serialise would lose, so only the raw body matches its signature.
    const raw = JSON.stringify({ entity: 'event', event, payload: { ...(payment && { payment: { entity: payment } }) } }, null, 3);
    const response = await app.request('/api/payments/webhook', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-razorpay-signature': sign(secret, raw) },
        body: sent ?? raw,
    });
    assert.equal(response.status, status, `${event}: ${await response.text()}`);
}

let people = 0;
/** A new learner on Free, who has already used the app. */
async function learner() {
    const email = `payer-${(people += 1)}@mantra.test`;
    assert.notEqual((await me(email)).limits, null);
    return email;
}
async function hasPro(email: string, until: string) {
    const { limits, proUntil, plan } = await me(email);
    assert.deepEqual({ limits, proUntil, plan }, { limits: null, proUntil: until, plan: 'free' });
}
async function isFree(email: string) {
    const { limits, proUntil } = await me(email);
    assert.notEqual(limits, null);
    assert.equal(proUntil, null);
}

/* ------------------------------------------------------------ plans */

env.PLAN_LIMITS = true;
const admin = 'payments-admin@mantra.test';
await me(admin);
await db.update(users).set({ isAdmin: true }).where(eq(users.email, admin));
invalidateUser(`dev_${admin}`);
const shop = async () => (await (await app.request('/api/plans')).json()) as { earlyAccess: boolean; plans: Plan[] };

const addPlan = async (name: string, pricePaise: number, months: number) =>
    (await call<{ plan: Plan }>(admin, 'POST', '/admin/plans', 201, { name, pricePaise, months })).plan;
const year = await addPlan('One year', 79900, 12);
const quarter = await addPlan('Three months', 29900, 3);
assert.deepEqual((await shop()).plans, [
    { id: quarter.id, name: 'Three months', pricePaise: 29900, months: 3 },
    { id: year.id, name: 'One year', pricePaise: 79900, months: 12 },
], 'cheapest first, and only what a buyer needs');

const visitor = await learner();
await call(visitor, 'GET', '/admin/plans', 403);
await call(visitor, 'POST', '/admin/plans', 403, { name: 'Free', pricePaise: 100, months: 36 });
await call(visitor, 'PATCH', `/admin/plans/${year.id}`, 403, { pricePaise: 100 });
await call(visitor, 'GET', '/admin/payments', 403);
for (const wrong of [{ pricePaise: 0 }, { pricePaise: -100 }, { pricePaise: 29950 }, { months: 0 }, { months: 37 }, { name: ' ' }]) {
    await call(admin, 'POST', '/admin/plans', 400, { name: 'Bad', pricePaise: 100, months: 1, ...wrong });
}

/* ------------------------------------------------- when buying is refused */

await call(visitor, 'POST', '/payments', 404, { planId: visitor && '00000000-0000-4000-8000-000000000000' });
assert.equal((await app.request('/api/payments', { method: 'POST' })).status, 401);

env.PLAN_LIMITS = false;
assert.deepEqual(await shop(), { earlyAccess: true, plans: [] });
await buy(visitor, quarter.id, 409);
env.PLAN_LIMITS = true;

env.RAZORPAY_KEY_SECRET = undefined;
await buy(visitor, quarter.id, 503);
env.RAZORPAY_KEY_SECRET = KEY_SECRET;
const hookSecret = env.RAZORPAY_WEBHOOK_SECRET;
env.RAZORPAY_WEBHOOK_SECRET = undefined;
await webhook('payment.captured', undefined, { status: 503, secret: 'x' });
env.RAZORPAY_WEBHOOK_SECRET = hookSecret;

const visitorId = (await me(visitor)).id;
await call(admin, 'PATCH', `/admin/users/${visitorId}`, 200, { plan: 'pro' });
await buy(visitor, quarter.id, 409);
await call(admin, 'PATCH', `/admin/users/${visitorId}`, 200, { plan: 'free' });

razorpay.down = true;
await buy(visitor, quarter.id, 502);
razorpay.down = false;
assert.equal((await db.select().from(payments)).length, 0, 'refused purchases leave nothing behind');

/* ------------------------------------------------------- a normal purchase */

const asha = await learner();
// A price from the browser is ignored.
const first = await call<Bought>(asha, 'POST', '/payments', 201, { planId: quarter.id, amountPaise: 100, pricePaise: 100, months: 36 });
assert.deepEqual(
    [first.payment.amountPaise, first.payment.months, first.payment.planName, first.keyId],
    [29900, 3, 'Three months', env.RAZORPAY_KEY_ID],
);
const { payments: _, ...order } = razorpay.orders.get(first.orderId)!;
assert.deepEqual(order, { amount: 29900, currency: 'INR', receipt: first.payment.id });
assert.equal(JSON.stringify(first).includes(KEY_SECRET), false);
assert.equal((await buy(asha, quarter.id)).orderId, first.orderId, 'pressing Buy again uses the same order');
await isFree(asha);

const collected = razorpay.pay(first.orderId);
assert.deepEqual(await confirm(asha, first, collected.id, signed(collected)), { status: 'paid' });
const threeMonths = addMonths(today, 3);
await hasPro(asha, threeMonths);

// Everything Razorpay and the browser may repeat.
await confirm(asha, first, collected.id, signed(collected));
await webhook('payment.captured', collected);
await webhook('order.paid', collected);
await webhook('payment.captured', collected);
await webhook('payment.failed', { ...collected, status: 'failed', captured: false });
assert.equal(await statusOf(first), 'paid');
await hasPro(asha, threeMonths);

// Early renewal adds to the end, once, even when both reports arrive together.
const renewal = await buy(asha, year.id);
const renewed = razorpay.pay(renewal.orderId);
await Promise.all([
    confirm(asha, renewal, renewed.id, signed(renewed)),
    webhook('payment.captured', renewed),
    webhook('order.paid', renewed),
]);
await hasPro(asha, addMonths(threeMonths, 12));

// Two purchases reported at the same moment both count.
for (let i = 0; i < 5; i += 1) {
    const both = await learner();
    const [one, two] = [await buy(both, quarter.id), await buy(both, year.id)];
    await Promise.all([one, two].map(({ orderId }) => webhook('payment.captured', razorpay.pay(orderId))));
    const { proUntil } = await me(both);
    assert.ok([addMonths(threeMonths, 12), addMonths(addMonths(today, 12), 3)].includes(proUntil!), `both plans count: ${proUntil}`);
}

/* ------------------------------------------------------------- forgeries */

const ravi = await learner();
const target = await buy(ravi, quarter.id);
const unpaid = { ...razorpay.pay(target.orderId), id: 'pay_forged' };
await confirm(ravi, target, 'pay_forged', 'f'.repeat(64), 400);
await confirm(ravi, target, 'pay_forged', 'short', 400);
await confirm(ravi, target, 'pay_forged', sign('a guess', `${target.orderId}|pay_forged`), 400);
await webhook('payment.captured', unpaid, { status: 400, secret: 'a guess' });
await webhook('payment.captured', unpaid, { status: 400, secret: KEY_SECRET });
await webhook('payment.captured', unpaid, { status: 400, sent: JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: unpaid } } }) });
assert.equal((await app.request('/api/payments/webhook', { method: 'POST', body: '{}' })).status, 400, 'no signature');
assert.equal(await statusOf(target), 'created');
await isFree(ravi);

// Somebody else's payment: neither their purchase nor their receipt works here.
await confirm(ravi, first, collected.id, signed(collected), 404);
await confirm(ravi, target, collected.id, signed(collected), 400);
await isFree(ravi);
assert.deepEqual((await call<{ payments: { id: string }[] }>(ravi, 'GET', '/payments')).payments, [], 'an unfinished purchase is not a payment');
assert.deepEqual(
    (await call<{ payments: { planName: string; status: string }[] }>(asha, 'GET', '/payments')).payments.map((p) => [p.planName, p.status]),
    [['One year', 'paid'], ['Three months', 'paid']],
);

/* --------------------------------------------------------- wrong amounts */

for (const wrong of [{ amount: 100 }, { amount: 29901 }, { currency: 'USD' }]) {
    const payer = await learner();
    const purchase = await buy(payer, quarter.id);
    const payment = razorpay.pay(purchase.orderId, wrong);
    await webhook('payment.captured', payment);
    await confirm(payer, purchase, payment.id, signed(payment), 409);
    assert.notEqual(await statusOf(purchase), 'paid');
    await isFree(payer);
}

/* ------------------------------------------- closed page, failure, pending */

const closed = await learner();
const left = await buy(closed, quarter.id);
await webhook('payment.captured', razorpay.pay(left.orderId));
await hasPro(closed, threeMonths);

const retry = await learner();
const twice = await buy(retry, quarter.id);
await webhook('payment.failed', razorpay.pay(twice.orderId, { status: 'failed', captured: false, error_description: 'Not enough money' }));
assert.equal(await statusOf(twice), 'failed');
await isFree(retry);
assert.equal((await buy(retry, quarter.id)).orderId, twice.orderId, 'a failed order can be paid');
await webhook('payment.captured', razorpay.pay(twice.orderId));
assert.equal(await statusOf(twice), 'paid');
await hasPro(retry, threeMonths);

const slow = await learner();
const waiting = await buy(slow, quarter.id);
const authorized = razorpay.pay(waiting.orderId, { status: 'authorized', captured: false });
assert.deepEqual(await confirm(slow, waiting, authorized.id, signed(authorized)), { status: 'pending' });
await isFree(slow);
await buy(slow, quarter.id, 409);
await webhook('payment.failed', { ...authorized, id: 'pay_earlier', status: 'failed' });
assert.equal(await statusOf(waiting), 'pending', 'an earlier attempt that failed says nothing about this one');
Object.assign(authorized, { status: 'captured', captured: true });
assert.deepEqual(await confirm(slow, waiting, authorized.id, signed(authorized)), { status: 'paid' });
await hasPro(slow, threeMonths);

const outage = await learner();
const offline = await buy(outage, quarter.id);
const offlinePaid = razorpay.pay(offline.orderId);
razorpay.down = true;
assert.deepEqual(await confirm(outage, offline, offlinePaid.id, signed(offlinePaid)), { status: 'pending' });
razorpay.down = false;
await isFree(outage);
await webhook('order.paid', offlinePaid);
await hasPro(outage, threeMonths);

const returned = await learner();
const neverTaken = await buy(returned, quarter.id);
const held = razorpay.pay(neverTaken.orderId, { status: 'authorized', captured: false });
await confirm(returned, neverTaken, held.id, signed(held));
await webhook('refund.processed', { ...held, status: 'refunded', amount_refunded: 29900 });
assert.equal(await statusOf(neverTaken), 'failed');

Object.assign(held, { status: 'refunded', amount_refunded: 29900 });
await buy(returned, quarter.id);

/* ------------------------------------------------ reports that never came */

const age = (purchase: Bought, hours: number) =>
    db.update(payments).set({ createdAt: new Date(Date.now() - hours * 3_600_000) }).where(eq(payments.id, purchase.payment.id));

// The learner paid, but neither the browser nor the webhook said so. Never charge them again for it.
const unheard = await learner();
const lost = await buy(unheard, quarter.id);
const lostPaid = razorpay.pay(lost.orderId);
await buy(unheard, quarter.id, 409);
await age(lost, 48);
await buy(unheard, quarter.id, 409);
await isFree(unheard);
await webhook('payment.captured', lostPaid);
await hasPro(unheard, threeMonths);
await buy(unheard, quarter.id);

// The browser's signature was checked, then the page closed. Opening the app again is enough.
const patient = await learner();
const held2 = await buy(patient, quarter.id);
const late = razorpay.pay(held2.orderId, { status: 'authorized', captured: false });
await confirm(patient, held2, late.id, signed(late));
await age(held2, 48);
await buy(patient, quarter.id, 409);
const history = async () => (await call<{ payments: { status: string }[] }>(patient, 'GET', '/payments')).payments.map(({ status }) => status);
assert.deepEqual(await history(), ['pending']);
razorpay.down = true;
assert.deepEqual(await history(), ['pending'], 'the list works without Razorpay');
razorpay.down = false;
Object.assign(late, { status: 'captured', captured: true });
assert.deepEqual(await history(), ['paid']);
await hasPro(patient, threeMonths);

// Another server recorded a renewal. The date shown is never an old one.
await db.update(users).set({ proUntil: addMonths(threeMonths, 1) }).where(eq(users.email, patient));
await hasPro(patient, addMonths(threeMonths, 1));

/* ---------------------------------------------------- plans that change */

const early = await learner();
const agreed = await buy(early, quarter.id);
await call(admin, 'PATCH', `/admin/plans/${quarter.id}`, 200, { pricePaise: 39900, months: 6, name: 'Six months' });
const updated = await buy(early, quarter.id);
assert.deepEqual([updated.payment.amountPaise, updated.payment.months], [39900, 6]);
assert.notEqual(updated.orderId, agreed.orderId);
await call(admin, 'PATCH', `/admin/plans/${quarter.id}`, 200, { onSale: false });
assert.deepEqual((await shop()).plans.map(({ id }) => id), [year.id]);
await buy(early, quarter.id, 404);
await webhook('payment.captured', razorpay.pay(agreed.orderId));
await hasPro(early, threeMonths);
await call(admin, 'PATCH', `/admin/plans/${visitorId}`, 404, { onSale: false });
await call(admin, 'PATCH', `/admin/plans/${quarter.id}`, 200, { onSale: true, pricePaise: 29900, months: 3, name: 'Three months' });

/* -------------------------------------------------------------- refunds */

const sorry = await learner();
const kept = await buy(sorry, quarter.id);
const keptPaid = razorpay.pay(kept.orderId);
await webhook('payment.captured', keptPaid);
const extra = await buy(sorry, year.id);
const extraPaid = razorpay.pay(extra.orderId);
await webhook('payment.captured', extraPaid);
await hasPro(sorry, addMonths(threeMonths, 12));
await webhook('refund.processed', { ...extraPaid, amount_refunded: 10000 });
await hasPro(sorry, addMonths(threeMonths, 12));
await webhook('refund.processed', { ...extraPaid, id: 'pay_other_attempt', captured: false, status: 'refunded', amount_refunded: 79900 });
await webhook('refund.processed', { ...extraPaid, id: 'pay_other_attempt', status: 'refunded', amount_refunded: 79900 });
assert.equal(await statusOf(extra), 'paid', 'money returned from another attempt is not a refund of this one');
await webhook('refund.processed', { ...extraPaid, status: 'refunded', amount_refunded: 79900 });
await webhook('refund.processed', { ...extraPaid, amount_refunded: 10000 });
await webhook('payment.captured', extraPaid);
await confirm(sorry, extra, extraPaid.id, signed(extraPaid));
assert.equal(await statusOf(extra), 'refunded');
await hasPro(sorry, threeMonths);
await webhook('refund.processed', { ...keptPaid, status: 'refunded', amount_refunded: 29900 });
await isFree(sorry);

const backwards = await learner();
const undone = await buy(backwards, quarter.id);
const undonePaid = razorpay.pay(undone.orderId);
await webhook('refund.processed', { ...undonePaid, status: 'refunded', amount_refunded: 29900 });
await webhook('payment.captured', undonePaid);
assert.equal(await statusOf(undone), 'refunded', 'a refund that arrives first still counts');
await isFree(backwards);

/* --------------------------------------------------------------- expiry */

const lastDay = async (day: string) => {
    await db.update(users).set({ proUntil: day }).where(eq(users.email, closed));
    invalidateUser(`dev_${closed}`);
    return me(closed);
};
assert.equal((await lastDay(today)).limits, null, 'the last day is included');
await call(closed, 'GET', '/stats/topics', 200);
const ended = await lastDay(shiftDay(today, -1));
assert.notEqual(ended.limits, null);
assert.equal(ended.proUntil, shiftDay(today, -1), 'so the app can say when it ended');
await call(closed, 'GET', '/stats/topics', 402);

// Another server took the payment, so this one still remembers a free account.
const elsewhere = await learner();
await db.update(users).set({ proUntil: today }).where(eq(users.email, elsewhere));
await call(elsewhere, 'GET', '/stats/topics', 200);

/* ---------------------------------------------------- unrelated reports */

await webhook('payment.captured', { ...collected, order_id: 'order_from_elsewhere' });
await webhook('payment.captured', { ...collected, order_id: null });
await webhook('invoice.paid', undefined);

/* ---------------------------------------------------------------- admin */

const listed = await call<{ payments: Record<string, unknown>[]; total: number }>(admin, 'GET', `/admin/payments?search=${encodeURIComponent(asha)}`);
assert.equal(listed.total, 2);
assert.deepEqual(
    [listed.payments[1]!.email, listed.payments[1]!.planName, listed.payments[1]!.amountPaise, listed.payments[1]!.status, listed.payments[1]!.razorpayPaymentId],
    [asha, 'Three months', 29900, 'paid', collected.id],
);
assert.equal((await call<{ total: number }>(admin, 'GET', `/admin/payments?search=${collected.id}`)).total, 1);
assert.equal((await call<{ total: number }>(admin, 'GET', '/admin/payments?show=refunded')).total, 3);
const proUsers = await call<{ users: { email: string; proUntil: string | null }[] }>(admin, 'GET', '/admin/users?show=pro');
assert.equal(proUsers.users.find(({ email }) => email === asha)?.proUntil, addMonths(threeMonths, 12));
assert.equal(proUsers.users.some(({ email }) => email === closed), false, 'a plan that ended is not Pro');

// Taking away Pro an admin gave leaves bought time alone.
const ashaId = (await me(asha)).id;
await call(admin, 'PATCH', `/admin/users/${ashaId}`, 200, { plan: 'pro' });
await call(admin, 'PATCH', `/admin/users/${ashaId}`, 200, { plan: 'free' });
await hasPro(asha, addMonths(threeMonths, 12));

razorpay.close();
console.log('Plans, payments and refunds passed.');
process.exit(0);
