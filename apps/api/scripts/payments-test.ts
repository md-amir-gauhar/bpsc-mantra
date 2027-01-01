import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { formatDay, shiftDay, type PaymentStatus, type PlanProduct } from '@mantra/shared';
import { paidPlans, payments, users } from '@mantra/db';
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
interface Offered { id: string; name: string; product: PlanProduct; months: number; pricePaise: number; offer: { until: string | null; thenPaise: number } | null }
interface Plan { id: string; name: string; product: PlanProduct; months: number; pricePaise: number; offerPaise: number | null; offerUntil: string | null; onSale: boolean }
interface Until { current_affairs: string | null; general_studies: string | null }
const me = async (email: string) => (await call<{ user: { id: string; plan: string; limits: unknown; access: Record<string, boolean>; until: Until } }>(email, 'GET', '/me')).user;
/** Pays what the price list shows, as the app does. */
const buy = async (email: string, { id }: { id: string }, status = 201) => {
    const [plan] = await db.select().from(paidPlans).where(eq(paidPlans.id, id));
    const pricePaise = (await shop()).plans.find((offered) => offered.id === id)?.pricePaise ?? plan!.pricePaise;
    return call<Bought>(email, 'POST', '/payments', status, { planId: id, pricePaise });
};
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
const days = (day: string, count: number) => shiftDay(day, count);
async function hasUntil(email: string, until: Partial<Until>) {
    const user = await me(email);
    const expected = { current_affairs: null, general_studies: null, ...until };
    assert.deepEqual(user.until, expected);
    assert.deepEqual(user.access, { current_affairs: expected.current_affairs !== null, general_studies: expected.general_studies !== null });
    assert.equal(user.limits, null);
    assert.equal(user.plan, 'free');
}
const hasBoth = (email: string, until: string) => hasUntil(email, { current_affairs: until, general_studies: until });
async function isFree(email: string) {
    const { limits, until, access } = await me(email);
    assert.notEqual(limits, null);
    assert.deepEqual(until, { current_affairs: null, general_studies: null });
    assert.deepEqual(access, { current_affairs: false, general_studies: false });
}

/* ------------------------------------------------------------ plans */

env.PLAN_LIMITS = true;
const admin = 'payments-admin@mantra.test';
await me(admin);
await db.update(users).set({ isAdmin: true }).where(eq(users.email, admin));
invalidateUser(`dev_${admin}`);
const shop = async () => (await (await app.request('/api/plans')).json()) as { earlyAccess: boolean; plans: Offered[] };

// The migration set the nine prices.
const list = (await shop()).plans;
assert.deepEqual(list.map(({ product, months, pricePaise }) => [product, months, pricePaise / 100]), [
    ['current_affairs', 1, 149], ['current_affairs', 3, 299], ['current_affairs', 12, 799],
    ['general_studies', 1, 149], ['general_studies', 3, 299], ['general_studies', 12, 799],
    ['both', 1, 249], ['both', 3, 499], ['both', 12, 999],
]);
const plan = (product: PlanProduct, months: number) => list.find((offered) => offered.product === product && offered.months === months)!;
const [caQuarter, gsMonth, quarter, year] = [plan('current_affairs', 3), plan('general_studies', 1), plan('both', 3), plan('both', 12)];
assert.deepEqual(Object.keys(quarter).sort(), ['id', 'months', 'name', 'offer', 'pricePaise', 'product'], 'only what a buyer needs');
assert.deepEqual([quarter.name, quarter.offer, year.offer], ['Both, 3 months', null, { until: null, thenPaise: 129900 }]);

const visitor = await learner();
const price = (id: string, body: object, status = 200, by = admin) => call<{ plan: Plan }>(by, 'PATCH', `/admin/plans/${id}`, status, body);
const flat = (pricePaise: number) => ({ pricePaise, offerPaise: null, offerUntil: null });
await call(visitor, 'GET', '/admin/plans', 403);
await price(year.id, flat(100), 403, visitor);
await call(visitor, 'GET', '/admin/payments', 403);
for (const wrong of [flat(0), flat(-100), flat(29950), { pricePaise: 100 }, { ...flat(29900), offerPaise: 29900 }, { ...flat(29900), offerUntil: today }, { months: 2 }, {}]) {
    await price(quarter.id, wrong, 400);
}

// The offer price is charged through its last day, and the full price from the day after.
const yearAt = async (offerUntil: string | null) => {
    await price(year.id, { pricePaise: 129900, offerPaise: 99900, offerUntil });
    const { pricePaise, offer } = (await shop()).plans.find(({ id }) => id === year.id)!;
    return { pricePaise, offer };
};
assert.deepEqual(await yearAt(today), { pricePaise: 99900, offer: { until: today, thenPaise: 129900 } });
assert.deepEqual(await yearAt(shiftDay(today, -1)), { pricePaise: 129900, offer: null });
await call(visitor, 'POST', '/payments', 409, { planId: year.id, pricePaise: 99900 });
assert.deepEqual(await yearAt(null), { pricePaise: 99900, offer: { until: null, thenPaise: 129900 } });

/* ------------------------------------------------- when buying is refused */

await call(visitor, 'POST', '/payments', 404, { planId: '00000000-0000-4000-8000-000000000000', pricePaise: 100 });
assert.equal((await app.request('/api/payments', { method: 'POST' })).status, 401);

env.PLAN_LIMITS = false;
assert.deepEqual([(await shop()).earlyAccess, (await shop()).plans.length], [true, 9], 'prices show, and nothing can be bought');
await buy(visitor, quarter, 409);
env.PLAN_LIMITS = true;

env.RAZORPAY_KEY_SECRET = undefined;
await buy(visitor, quarter, 503);
env.RAZORPAY_KEY_SECRET = KEY_SECRET;
const hookSecret = env.RAZORPAY_WEBHOOK_SECRET;
env.RAZORPAY_WEBHOOK_SECRET = undefined;
await webhook('payment.captured', undefined, { status: 503, secret: 'x' });
env.RAZORPAY_WEBHOOK_SECRET = hookSecret;

const visitorId = (await me(visitor)).id;
await call(admin, 'PATCH', `/admin/users/${visitorId}`, 200, { plan: 'pro' });
await buy(visitor, quarter, 409);
await call(admin, 'PATCH', `/admin/users/${visitorId}`, 200, { plan: 'free' });

razorpay.down = true;
await buy(visitor, quarter, 502);
razorpay.down = false;
assert.equal((await db.select().from(payments)).length, 0, 'refused purchases leave nothing behind');

/* ------------------------------------------------------- a normal purchase */

const asha = await learner();
// The browser only says which price it showed. Another one is refused, never charged.
await call(asha, 'POST', '/payments', 409, { planId: quarter.id, pricePaise: 100 });
await call(asha, 'POST', '/payments', 400, { planId: quarter.id });
const first = await call<Bought>(asha, 'POST', '/payments', 201, { planId: quarter.id, pricePaise: 49900, amountPaise: 100, months: 36 });
assert.deepEqual(
    [first.payment.amountPaise, first.payment.months, first.payment.planName, first.keyId],
    [49900, 3, 'Both, 3 months', env.RAZORPAY_KEY_ID],
);
const { payments: _, ...order } = razorpay.orders.get(first.orderId)!;
assert.deepEqual(order, { amount: 49900, currency: 'INR', receipt: first.payment.id });
assert.equal(JSON.stringify(first).includes(KEY_SECRET), false);
assert.equal((await buy(asha, quarter)).orderId, first.orderId, 'pressing Buy again uses the same order');
await isFree(asha);

const collected = razorpay.pay(first.orderId);
assert.deepEqual(await confirm(asha, first, collected.id, signed(collected)), { status: 'paid' });
const threeMonths = days(today, 90);
await hasBoth(asha, threeMonths);

// Everything Razorpay and the browser may repeat.
await confirm(asha, first, collected.id, signed(collected));
await webhook('payment.captured', collected);
await webhook('order.paid', collected);
await webhook('payment.captured', collected);
await webhook('payment.failed', { ...collected, status: 'failed', captured: false });
assert.equal(await statusOf(first), 'paid');
await hasBoth(asha, threeMonths);

// Early renewal adds to the end, once, even when both reports arrive together.
const renewal = await buy(asha, year);
const renewed = razorpay.pay(renewal.orderId);
await Promise.all([
    confirm(asha, renewal, renewed.id, signed(renewed)),
    webhook('payment.captured', renewed),
    webhook('order.paid', renewed),
]);
await hasBoth(asha, days(threeMonths, 365));

// Two purchases reported at the same moment both count.
for (let i = 0; i < 5; i += 1) {
    const both = await learner();
    const [one, two] = [await buy(both, quarter), await buy(both, year)];
    await Promise.all([one, two].map(({ orderId }) => webhook('payment.captured', razorpay.pay(orderId))));
    await hasBoth(both, days(today, 90 + 365));
}

/* ------------------------------------------------------------- forgeries */

const ravi = await learner();
const target = await buy(ravi, quarter);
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
    [['Both, 1 year', 'paid'], ['Both, 3 months', 'paid']],
);

/* --------------------------------------------------------- wrong amounts */

for (const wrong of [{ amount: 100 }, { amount: 49901 }, { currency: 'USD' }]) {
    const payer = await learner();
    const purchase = await buy(payer, quarter);
    const payment = razorpay.pay(purchase.orderId, wrong);
    await webhook('payment.captured', payment);
    await confirm(payer, purchase, payment.id, signed(payment), 409);
    assert.notEqual(await statusOf(purchase), 'paid');
    await isFree(payer);
}

/* ------------------------------------------- closed page, failure, pending */

const closed = await learner();
const left = await buy(closed, quarter);
await webhook('payment.captured', razorpay.pay(left.orderId));
await hasBoth(closed, threeMonths);

const retry = await learner();
const twice = await buy(retry, quarter);
await webhook('payment.failed', razorpay.pay(twice.orderId, { status: 'failed', captured: false, error_description: 'Not enough money' }));
assert.equal(await statusOf(twice), 'failed');
await isFree(retry);
assert.equal((await buy(retry, quarter)).orderId, twice.orderId, 'a failed order can be paid');
await webhook('payment.captured', razorpay.pay(twice.orderId));
assert.equal(await statusOf(twice), 'paid');
await hasBoth(retry, threeMonths);

const slow = await learner();
const waiting = await buy(slow, quarter);
const authorized = razorpay.pay(waiting.orderId, { status: 'authorized', captured: false });
assert.deepEqual(await confirm(slow, waiting, authorized.id, signed(authorized)), { status: 'pending' });
await isFree(slow);
await buy(slow, quarter, 409);
await webhook('payment.failed', { ...authorized, id: 'pay_earlier', status: 'failed' });
assert.equal(await statusOf(waiting), 'pending', 'an earlier attempt that failed says nothing about this one');
Object.assign(authorized, { status: 'captured', captured: true });
assert.deepEqual(await confirm(slow, waiting, authorized.id, signed(authorized)), { status: 'paid' });
await hasBoth(slow, threeMonths);

const outage = await learner();
const offline = await buy(outage, quarter);
const offlinePaid = razorpay.pay(offline.orderId);
razorpay.down = true;
assert.deepEqual(await confirm(outage, offline, offlinePaid.id, signed(offlinePaid)), { status: 'pending' });
razorpay.down = false;
await isFree(outage);
await webhook('order.paid', offlinePaid);
await hasBoth(outage, threeMonths);

const returned = await learner();
const neverTaken = await buy(returned, quarter);
const held = razorpay.pay(neverTaken.orderId, { status: 'authorized', captured: false });
await confirm(returned, neverTaken, held.id, signed(held));
await webhook('refund.processed', { ...held, status: 'refunded', amount_refunded: 49900 });
assert.equal(await statusOf(neverTaken), 'failed');

Object.assign(held, { status: 'refunded', amount_refunded: 49900 });
await buy(returned, quarter);

/* ------------------------------------------------ reports that never came */

const age = (purchase: Bought, hours: number) =>
    db.update(payments).set({ createdAt: new Date(Date.now() - hours * 3_600_000) }).where(eq(payments.id, purchase.payment.id));

// The learner paid, but neither the browser nor the webhook said so. Never charge them again for it.
const unheard = await learner();
const lost = await buy(unheard, quarter);
const lostPaid = razorpay.pay(lost.orderId);
await buy(unheard, quarter, 409);
await age(lost, 48);
await buy(unheard, quarter, 409);
await isFree(unheard);
await webhook('payment.captured', lostPaid);
await hasBoth(unheard, threeMonths);
await buy(unheard, quarter);

// The browser's signature was checked, then the page closed. Opening the app again is enough.
const patient = await learner();
const held2 = await buy(patient, quarter);
const late = razorpay.pay(held2.orderId, { status: 'authorized', captured: false });
await confirm(patient, held2, late.id, signed(late));
await age(held2, 48);
await buy(patient, quarter, 409);
const history = async () => (await call<{ payments: { status: string }[] }>(patient, 'GET', '/payments')).payments.map(({ status }) => status);
assert.deepEqual(await history(), ['pending']);
razorpay.down = true;
assert.deepEqual(await history(), ['pending'], 'the list works without Razorpay');
razorpay.down = false;
Object.assign(late, { status: 'captured', captured: true });
assert.deepEqual(await history(), ['paid']);
await hasBoth(patient, threeMonths);

// Another server recorded a renewal. The date shown is never an old one.
await db.update(users).set({ currentAffairsUntil: days(threeMonths, 30), generalStudiesUntil: days(threeMonths, 30) }).where(eq(users.email, patient));
await hasBoth(patient, days(threeMonths, 30));

/* ---------------------------------------------------- plans that change */

const early = await learner();
const agreed = await buy(early, quarter);
await price(quarter.id, flat(59900));
const updated = await buy(early, quarter);
assert.equal(updated.payment.amountPaise, 59900);
assert.notEqual(updated.orderId, agreed.orderId);
assert.equal((await price(quarter.id, { onSale: false })).plan.onSale, false);
assert.equal((await shop()).plans.some(({ id }) => id === quarter.id), false);
await buy(early, quarter, 404);
await webhook('payment.captured', razorpay.pay(agreed.orderId));
await hasBoth(early, threeMonths);
await price(visitorId, { onSale: false }, 404);
await price(quarter.id, { onSale: true });
await price(quarter.id, flat(49900));

// A plan from before there were products is not on the price list, and its payments opened everything.
const [retired] = await db.insert(paidPlans).values({ name: 'Old plan', pricePaise: 100, months: 1, onSale: true }).returning();
assert.equal((await shop()).plans.length, 9);
assert.equal((await call<{ plans: Plan[] }>(admin, 'GET', '/admin/plans')).plans.length, 9);
await call(early, 'POST', '/payments', 404, { planId: retired!.id, pricePaise: 100 });
await price(retired!.id, { onSale: false }, 404);

/* ------------------------------------------------------------- products */

const pay = async (email: string, offered: Offered) => {
    const payment = razorpay.pay((await buy(email, offered)).orderId);
    await webhook('payment.captured', payment);
    return payment;
};
const meena = await learner();
await pay(meena, caQuarter);
await hasUntil(meena, { current_affairs: days(today, 90) });
// Both adds its full time to each product, so the days already paid for are not lost.
const upgrade = await pay(meena, year);
await hasUntil(meena, { current_affairs: days(today, 90 + 365), general_studies: days(today, 365) });
await pay(meena, gsMonth);
await hasUntil(meena, { current_affairs: days(today, 90 + 365), general_studies: days(today, 365 + 30) });
await webhook('refund.processed', { ...upgrade, status: 'refunded', amount_refunded: 99900 });
await hasUntil(meena, { current_affairs: days(today, 90), general_studies: days(today, 30) });

/* -------------------------------------------------------------- refunds */

const sorry = await learner();
const kept = await buy(sorry, quarter);
const keptPaid = razorpay.pay(kept.orderId);
await webhook('payment.captured', keptPaid);
const extra = await buy(sorry, year);
const extraPaid = razorpay.pay(extra.orderId);
await webhook('payment.captured', extraPaid);
await hasBoth(sorry, days(threeMonths, 365));
await webhook('refund.processed', { ...extraPaid, amount_refunded: 10000 });
await hasBoth(sorry, days(threeMonths, 365));
await webhook('refund.processed', { ...extraPaid, id: 'pay_other_attempt', captured: false, status: 'refunded', amount_refunded: 99900 });
await webhook('refund.processed', { ...extraPaid, id: 'pay_other_attempt', status: 'refunded', amount_refunded: 99900 });
assert.equal(await statusOf(extra), 'paid', 'money returned from another attempt is not a refund of this one');
await webhook('refund.processed', { ...extraPaid, status: 'refunded', amount_refunded: 99900 });
await webhook('refund.processed', { ...extraPaid, amount_refunded: 10000 });
await webhook('payment.captured', extraPaid);
await confirm(sorry, extra, extraPaid.id, signed(extraPaid));
assert.equal(await statusOf(extra), 'refunded');
await hasBoth(sorry, threeMonths);
await webhook('refund.processed', { ...keptPaid, status: 'refunded', amount_refunded: 49900 });
await isFree(sorry);

const backwards = await learner();
const undone = await buy(backwards, quarter);
const undonePaid = razorpay.pay(undone.orderId);
await webhook('refund.processed', { ...undonePaid, status: 'refunded', amount_refunded: 49900 });
await webhook('payment.captured', undonePaid);
assert.equal(await statusOf(undone), 'refunded', 'a refund that arrives first still counts');
await isFree(backwards);

/* --------------------------------------------------------------- expiry */

const lastDay = async (day: string) => {
    await db.update(users).set({ currentAffairsUntil: day, generalStudiesUntil: day }).where(eq(users.email, closed));
    invalidateUser(`dev_${closed}`);
    return me(closed);
};
assert.equal((await lastDay(today)).limits, null, 'the last day is included');
await call(closed, 'GET', '/stats/topics', 200);
const ended = await lastDay(shiftDay(today, -1));
assert.notEqual(ended.limits, null);
assert.equal(ended.until.general_studies, shiftDay(today, -1), 'so the app can say when it ended');
await call(closed, 'GET', '/stats/topics', 402);

// Another server took the payment, so this one still remembers a free account, or one with the other product.
const elsewhere = await learner();
await db.update(users).set({ currentAffairsUntil: today }).where(eq(users.email, elsewhere));
await call(elsewhere, 'GET', '/stats/topics', 200);
await call(elsewhere, 'GET', '/stats/gs', 402);
await db.update(users).set({ generalStudiesUntil: today }).where(eq(users.email, elsewhere));
await call(elsewhere, 'GET', '/stats/gs', 200);

/* ---------------------------------------------------- unrelated reports */

await webhook('payment.captured', { ...collected, order_id: 'order_from_elsewhere' });
await webhook('payment.captured', { ...collected, order_id: null });
await webhook('invoice.paid', undefined);

/* ---------------------------------------------------------------- admin */

const listed = await call<{ payments: Record<string, unknown>[]; total: number }>(admin, 'GET', `/admin/payments?search=${encodeURIComponent(asha)}`);
assert.equal(listed.total, 2);
assert.deepEqual(
    [listed.payments[1]!.email, listed.payments[1]!.planName, listed.payments[1]!.amountPaise, listed.payments[1]!.status, listed.payments[1]!.razorpayPaymentId],
    [asha, 'Both, 3 months', 49900, 'paid', collected.id],
);
assert.equal((await call<{ total: number }>(admin, 'GET', `/admin/payments?search=${collected.id}`)).total, 1);
assert.equal((await call<{ total: number }>(admin, 'GET', '/admin/payments?show=refunded')).total, 4);
const paying = async () => (await call<{ users: { email: string; currentAffairsUntil: string | null; generalStudiesUntil: string | null }[] }>(admin, 'GET', '/admin/users?show=paid')).users;
assert.equal((await paying()).find(({ email }) => email === asha)?.generalStudiesUntil, days(threeMonths, 365));
assert.equal((await paying()).some(({ email }) => email === closed), false, 'a plan that ended is not paid');
await db.update(users).set({ currentAffairsUntil: null, generalStudiesUntil: today }).where(eq(users.email, closed));
assert.equal((await paying()).some(({ email }) => email === closed), true, 'one product is enough');

// Taking away what an admin gave leaves bought time alone.
const ashaId = (await me(asha)).id;
await call(admin, 'PATCH', `/admin/users/${ashaId}`, 200, { plan: 'pro' });
await call(admin, 'PATCH', `/admin/users/${ashaId}`, 200, { plan: 'free' });
await hasBoth(asha, days(threeMonths, 365));

razorpay.close();
console.log('Plans, payments and refunds passed.');
process.exit(0);
