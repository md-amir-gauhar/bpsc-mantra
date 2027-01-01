import assert from 'node:assert/strict';
import { eq, like } from 'drizzle-orm';
import { planDay, shiftDay } from '@mantra/shared';
import { adminLog, attempts, bookmarks, payments, questions, users } from '@mantra/db';
import { app } from '../src/app.ts';
import { invalidateUser } from '../src/auth.ts';
import { db } from '../src/db.ts';
import { devBypassEnabled, env } from '../src/env.ts';
import { CATALOG_OWNER_ID } from '../src/lib/catalog.ts';
import { sign, startRazorpayStandIn } from './razorpay-stand-in.ts';
import { isTestDatabase } from './test-database.ts';

if (env.NODE_ENV !== 'test' || !devBypassEnabled || !isTestDatabase(env.DATABASE_URL)) {
    throw new Error('Run this with `pnpm test`, which sets up its own database');
}
// Its own port: the payments test runs at the same time.
env.RAZORPAY_API_URL = 'http://localhost:55462';
const SECRET = env.RAZORPAY_KEY_SECRET!;
const razorpay = await startRazorpayStandIn(55462, env.RAZORPAY_KEY_ID!, SECRET);
env.PLAN_LIMITS = true;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function call(name: string, method: string, path: string, status = 200, body?: unknown): Promise<any> {
    const response = await app.request(`/api${path}`, {
        method,
        headers: { authorization: `Bearer dev:${name}@mantra.test`, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    const payload = await response.json();
    assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(payload)}`);
    return payload;
}
const me = async (name: string) => (await call(name, 'GET', '/me')).user;
const boss = (await me('boss')).id as string;
await db.update(users).set({ isAdmin: true }).where(eq(users.id, boss));
invalidateUser('dev_boss@mantra.test');
const admin = (method: string, path: string, status = 200, body?: unknown) => call('boss', method, `/admin${path}`, status, body);

const { plans } = await (await app.request('/api/plans')).json() as { plans: { id: string; product: string; months: number; pricePaise: number }[] };
const planOf = (product: string, months: number) => plans.find((plan) => plan.product === product && plan.months === months)!;
const order = async (name: string, product: string, months: number) => {
    const plan = planOf(product, months);
    return (await call(name, 'POST', '/payments', 201, { planId: plan.id, pricePaise: plan.pricePaise })) as { payment: { id: string }; orderId: string };
};
const pay = async (name: string, product: string, months: number) => {
    const made = await order(name, product, months);
    const payment = razorpay.pay(made.orderId);
    await call(name, 'POST', `/payments/${made.payment.id}/confirm`, 200, { paymentId: payment.id, signature: sign(SECRET, `${made.orderId}|${payment.id}`) });
    return { ...made, payment: { ...made.payment, razorpay: payment } };
};
const today = planDay();

/* ---------------------------------------------------------------- orders */

const asha = (await me('asha')).id as string;
const ravi = (await me('ravi')).id as string;
const bought = await pay('asha', 'both', 1);
await pay('ravi', 'current_affairs', 3);
const left = await order('ravi', 'general_studies', 1);

let list = await admin('GET', '/payments');
assert.equal(list.total, 3);
assert.deepEqual(list.sums, { paid: 2, collectedPaise: 24900 + 29900, refundedPaise: 0 });
assert.deepEqual(
    Object.keys(list.payments[0]).sort(),
    ['amountPaise', 'createdAt', 'deleted', 'displayName', 'email', 'failureReason', 'given', 'id', 'months', 'ownerId', 'paidAt', 'planName', 'product', 'razorpayOrderId', 'razorpayPaymentId', 'refundedPaise', 'status'],
);
const totals = async (query: string) => (await admin('GET', `/payments?${query}`)).total;
assert.equal(await totals('product=both'), 1);
assert.equal(await totals('search=ASHA'), 1);
assert.equal(await totals(`search=${left.orderId}`), 1);
assert.equal(await totals(`from=${today}&to=${today}`), 3, 'both days count');
assert.equal(await totals(`to=${shiftDay(today, -1)}`), 0);
assert.equal(await totals(`from=${shiftDay(today, 1)}`), 0);
await admin('GET', '/payments?from=yesterday', 400);
assert.equal((await admin('GET', '/payments?show=paid&product=both')).sums.collectedPaise, 24900, 'the sums follow the filters');
const file = await admin('GET', '/payments/export?show=paid');
assert.equal(file.payments.length, 2);

/* -------------------------------------------------- asking Razorpay again */

// Nobody ever told us about this payment: the learner closed the page, and the report was lost.
razorpay.pay(left.orderId);
assert.equal((await me('ravi')).until.general_studies, null);
assert.equal((await admin('POST', `/payments/${left.payment.id}/check`)).status, 'paid');
assert.equal((await me('ravi')).until.general_studies, shiftDay(today, 30));
assert.equal((await admin('POST', `/payments/${left.payment.id}/check`)).status, 'paid', 'asking twice adds nothing');
assert.equal((await me('ravi')).until.general_studies, shiftDay(today, 30));

// Refunded on Razorpay's website, and that report was lost too.
Object.assign(bought.payment.razorpay, { status: 'refunded', amount_refunded: 24900 });
assert.equal((await admin('POST', `/payments/${bought.payment.id}/check`)).status, 'refunded');
assert.equal((await me('asha')).until.general_studies, null);
assert.deepEqual((await admin('GET', '/payments')).sums, { paid: 2, collectedPaise: 29900 + 14900, refundedPaise: 24900 });

const never = await order('asha', 'general_studies', 1);
assert.equal((await admin('POST', `/payments/${never.payment.id}/check`)).status, 'created', 'nothing was paid');
razorpay.down = true;
await admin('POST', `/payments/${never.payment.id}/check`, 502);
razorpay.down = false;
await admin('POST', `/payments/${asha}/check`, 404);

/* ------------------------------------------------------ giving a plan free */

const year = planOf('current_affairs', 12).id;
await admin('POST', `/users/${asha}/plans`, 404, { planId: asha });
await admin('POST', `/users/${CATALOG_OWNER_ID}/plans`, 404, { planId: year });
const { id: gift } = await admin('POST', `/users/${asha}/plans`, 201, { planId: year });
assert.equal((await me('asha')).until.current_affairs, shiftDay(today, 365));
list = await admin('GET', '/payments?search=asha');
const given = list.payments.find((row: { id: string }) => row.id === gift);
assert.deepEqual([given.amountPaise, given.status, given.given, given.razorpayOrderId, given.razorpayPaymentId], [0, 'paid', true, null, null]);
assert.equal((await admin('GET', '/payments')).sums.paid, 2, 'a gift is not a sale');
const mine = (await call('asha', 'GET', '/payments')).payments.find((row: { id: string }) => row.id === gift);
assert.equal(mine.given, true, 'the learner sees that it was given');
await admin('POST', `/payments/${gift}/check`, 409);

// A plan bought on top of a gift starts after it, and outlives it being taken back.
await pay('asha', 'current_affairs', 1);
assert.equal((await me('asha')).until.current_affairs, shiftDay(today, 395));
await admin('POST', `/payments/${bought.payment.id}/take-back`, 409);
await admin('POST', `/payments/${gift}/take-back`);
assert.equal((await me('asha')).until.current_affairs, shiftDay(today, 30));
await admin('POST', `/payments/${gift}/take-back`, 409);

/* ---------------------------------------------------------------- a user */

const page = await admin('GET', `/users/${asha}`);
assert.equal(page.user.email, 'asha@mantra.test');
assert.equal(page.payments.length, 4);
assert.deepEqual(
    Object.keys(page.user).sort(),
    ['blockedAt', 'createdAt', 'currentAffairsUntil', 'displayName', 'email', 'generalStudiesUntil', 'id', 'isAdmin', 'lastSeenAt', 'plan'],
    'no answers, scores or streaks',
);
await admin('GET', `/users/${year}`, 404);
await admin('GET', `/users/${CATALOG_OWNER_ID}`, 404);

/* -------------------------------------------------------- deleting a user */

await admin('DELETE', `/users/${boss}`, 400);
const second = (await me('second')).id as string;
await admin('PATCH', `/users/${second}`, 200, { isAdmin: true });
await admin('DELETE', `/users/${second}`, 409);
await admin('PATCH', `/users/${second}`, 200, { isAdmin: false });

// Money may still be on its way for this one.
const waiting = await order('asha', 'general_studies', 3);
await db.update(payments).set({ status: 'pending' }).where(eq(payments.id, waiting.payment.id));
await admin('DELETE', `/users/${asha}`, 409);
await db.update(payments).set({ status: 'failed' }).where(eq(payments.id, waiting.payment.id));

const [question] = await db
    .insert(questions)
    .values({ ownerId: CATALOG_OWNER_ID, stem: 'Shared', options: [{ key: 'A', text: 'x' }, { key: 'B', text: 'y' }], correctKey: 'A', contentHash: 'shared' })
    .returning();
await call('asha', 'PUT', `/questions/${question!.id}/bookmark`);
await admin('DELETE', `/users/${asha}`);
assert.equal((await db.select().from(users).where(like(users.email, '%asha%'))).length, 0, 'the name and email are gone');
assert.equal((await db.select().from(bookmarks).where(eq(bookmarks.ownerId, asha))).length, 0);
assert.equal((await db.select().from(attempts).where(eq(attempts.ownerId, asha))).length, 0);
assert.equal((await db.select().from(questions).where(eq(questions.id, question!.id))).length, 1, 'shared content stays');
await admin('DELETE', `/users/${asha}`, 404);

// What was paid and refunded stays for the accounts, without saying who it was.
const kept = (await admin('GET', '/payments?search=deleted')).payments;
assert.deepEqual(kept.map((row: { status: string }) => row.status).sort(), ['paid', 'refunded'], 'gifts and unpaid orders go');
assert.ok(kept.every((row: { deleted: boolean; displayName: string; email: string }) => row.deleted && row.displayName === 'Deleted account' && row.email.endsWith('.invalid')));
assert.deepEqual((await admin('GET', '/payments')).sums, { paid: 3, collectedPaise: 29900 + 14900 + 14900, refundedPaise: 24900 });
assert.equal((await admin('GET', '/users')).total, 3, 'a deleted account is not a user');
assert.equal((await admin('GET', '/overview')).users.total, 3);
await admin('PATCH', `/users/${kept[0].ownerId}`, 404, { blocked: false });
await admin('DELETE', `/users/${kept[0].ownerId}`, 404);
await admin('POST', `/users/${kept[0].ownerId}/plans`, 404, { planId: year });

// Someone who never paid leaves nothing behind, and can start again.
await admin('DELETE', `/users/${second}`);
assert.equal((await db.select().from(users)).length, 4, 'boss, ravi, the payments of the deleted one, and the catalog');
assert.notEqual((await me('second')).id, second);

/* -------------------------------------------------------------- overview */

const overview = await admin('GET', '/overview');
assert.deepEqual(overview.sales, { todayPaise: 59700, monthPaise: 59700, monthOrders: 3 });
assert.equal(overview.days.length, 30);
assert.deepEqual(overview.days.at(-1), { day: today, users: 3, learners: 0, paise: 59700 });
assert.equal(overview.days[0].day, shiftDay(today, -29));
assert.deepEqual(Object.keys(overview.setup).sort(), ['files', 'payments', 'reminders', 'selling']);
assert.equal(overview.stuckPayments, 0);
const stuck = await order('ravi', 'both', 1);
await db.update(payments).set({ status: 'pending', createdAt: new Date(Date.now() - 2 * 86_400_000) }).where(eq(payments.id, stuck.payment.id));
assert.equal((await admin('GET', '/overview')).stuckPayments, 1);

/* ------------------------------------------------------------------- log */

const { entries, total } = await admin('GET', '/log');
assert.equal(total, entries.length);
const said = entries.map(({ did, about }: { did: string; about: string | null }) => `${did}: ${about}`);
assert.ok(entries.every(({ by }: { by: string }) => by === 'boss@mantra.test'));
assert.ok(said.includes('Deleted an account: Deleted account'));
assert.ok(said.includes('Made an admin: Deleted account'), 'earlier lines forget the name too');
assert.ok(said.includes('Gave Current Affairs, 1 year free: Deleted account'));
assert.ok(said.includes('Checked an order with Razorpay: ravi@mantra.test'));
assert.ok(!said.some((line: string) => line.includes('asha')));
assert.equal(total, (await admin('GET', '/log')).total, 'looking is not logged');
await admin('PATCH', `/users/${ravi}`, 400, { plan: 'gold' });
assert.equal((await db.select().from(adminLog)).length, total, 'a refused change is not logged');
await admin('PATCH', `/plans/${year}`, 200, { onSale: false });
assert.deepEqual([(await admin('GET', '/log')).entries[0].did, (await admin('GET', '/log')).entries[0].about], ['Changed a plan', 'Current Affairs, 1 year']);

razorpay.close();
console.log('admin orders ok');
process.exit(0);
