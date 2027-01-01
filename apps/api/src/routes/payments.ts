import { randomUUID } from 'node:crypto';
import { zValidator } from '@hono/zod-validator';
import { and, desc, eq, gt, inArray, isNotNull, ne, sql, type SQL } from 'drizzle-orm';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { paidPlans, payments, users } from '@mantra/db';
import {
    byPlan,
    isOfferOn,
    PAYMENT_STATUSES,
    PLAN_PRODUCTS,
    paidPlanChangeSchema,
    paymentConfirmSchema,
    paymentStartSchema,
    priceNow,
    rupees,
} from '@mantra/shared';
import { db } from '../db.ts';
import { env } from '../env.ts';
import { invalidateUser } from '../auth.ts';
import { DELETED } from '../lib/catalog.ts';
import { countPaidTime, holdLearner, recordCaptured, recordFailed, recordPending, recordRefund } from '../lib/payments.ts';
import { escapeLike } from '../lib/questions.ts';
import {
    checkoutSignatureOk,
    createOrder,
    orderPayments,
    razorpayKeys,
    webhookSignatureOk,
    type RazorpayPayment,
} from '../lib/razorpay.ts';
import { router } from '../router.ts';

const PAGE_SIZE = 50;
const MOST_EXPORTED = 20_000;
const HOUR = 60 * 60 * 1000;
/** Longer than Razorpay keeps asking a bank about a payment. */
const WEEK = 7 * 24 * HOUR;

const idParam = z.object({ id: z.string().uuid() });
const since = (ms: number) => gt(payments.createdAt, new Date(Date.now() - ms));

const purchase = {
    id: payments.id,
    planName: payments.planName,
    months: payments.months,
    amountPaise: payments.amountPaise,
};
const outcome = {
    ...purchase,
    status: payments.status,
    failureReason: payments.failureReason,
    refundedPaise: payments.refundedPaise,
    paidAt: payments.paidAt,
    createdAt: payments.createdAt,
    /** An admin gave it. Nothing sold costs nothing, so the amount tells. */
    given: sql<boolean>`${payments.amountPaise} = 0`,
};

type PlanRow = typeof paidPlans.$inferSelect;
/** Not one from before there were products. */
const isListed = isNotNull(paidPlans.product);
const isOnSale = and(isListed, eq(paidPlans.onSale, true));
const listed = (rows: PlanRow[]) => rows.map((row) => ({ ...row, product: row.product! })).sort(byPlan);

/** What anyone can see before signing in. While everything is free the prices show, and nothing can be bought. */
export async function plansOnSale() {
    return listed(await db.select().from(paidPlans).where(isOnSale)).map((plan) => ({
        id: plan.id,
        name: plan.name,
        product: plan.product,
        months: plan.months,
        /** What it costs today. */
        pricePaise: priceNow(plan),
        offer: isOfferOn(plan) ? { until: plan.offerUntil, thenPaise: plan.pricePaise } : null,
    }));
}

const notAnswering = (error: unknown): never => {
    console.error('[payments]', error);
    throw new HTTPException(502, { message: 'Razorpay is not answering. Try again in a few minutes.' });
};

/**
 * Asks again about payments whose signature was checked before the money was collected, in case Razorpay's own report
 * never came. Without an answer they simply stay pending.
 */
async function catchUp(mine: SQL) {
    const waiting = await db
        .select({ orderId: payments.razorpayOrderId, paymentId: payments.razorpayPaymentId })
        .from(payments)
        .where(and(mine, eq(payments.status, 'pending'), since(WEEK)))
        .limit(5);
    await Promise.all(
        waiting.map(async ({ orderId, paymentId }) => {
            try {
                const collected = (await orderPayments(orderId)).find(({ id, status }) => id === paymentId && status === 'captured');
                if (collected) await recordCaptured(collected);
            } catch (error) {
                console.error('[payments] could not look up an order', error);
            }
        }),
    );
}

/** Razorpay may have taken money for this plan that nobody told us about. Then the learner must not pay again. */
async function refuseSecondPayment(samePlan: SQL | undefined) {
    const unsettled = await db
        .select({ orderId: payments.razorpayOrderId })
        .from(payments)
        .where(and(samePlan, inArray(payments.status, ['created', 'pending', 'failed']), since(WEEK)))
        .orderBy(desc(payments.createdAt))
        .limit(5);
    const attempts = await Promise.all(unsettled.map(({ orderId }) => orderPayments(orderId))).catch(notAnswering);
    if (attempts.flat().some(({ status }) => status === 'authorized' || status === 'captured')) {
        throw new HTTPException(409, {
            message: 'Razorpay already has a payment from you for this plan, and it is still being confirmed. You do not need to pay again. If your plan has not started after a day, contact whoever runs Mantra.',
        });
    }
}

/** Razorpay calls this, so it comes before sign-in. Its signature is the only proof of who sent it. */
export const paymentWebhookRoute = new Hono().post('/webhook', async (c) => {
    const raw = Buffer.from(await c.req.arrayBuffer());
    if (!webhookSignatureOk(raw, c.req.header('x-razorpay-signature') ?? '')) {
        throw new HTTPException(400, { message: 'Wrong signature' });
    }
    const { event, payload } = JSON.parse(raw.toString()) as {
        event: string;
        payload?: { payment?: { entity: RazorpayPayment } };
    };
    const payment = payload?.payment?.entity;
    if (payment) {
        if (event === 'payment.captured' || event === 'order.paid') await recordCaptured(payment);
        if (event === 'payment.failed') await recordFailed(payment);
        if (event === 'refund.processed') await recordRefund(payment);
    }
    // Anything but success makes Razorpay send it again, which would not help with a report we do not use.
    return c.json({ ok: true });
});

export const paymentsRoute = router()
    /** The learner's own payments. Orders they never paid are left out. */
    .get('/', async (c) => {
        const mine = eq(payments.ownerId, c.get('user').id);
        await catchUp(mine);
        const rows = await db
            .select(outcome)
            .from(payments)
            .where(and(mine, ne(payments.status, 'created')))
            .orderBy(desc(payments.createdAt));
        return c.json({ payments: rows });
    })

    /** The browser names a plan. The price comes from here. */
    .post('/', zValidator('json', paymentStartSchema), async (c) => {
        const user = c.get('user');
        const { planId, pricePaise } = c.req.valid('json');
        if (!env.PLAN_LIMITS) throw new HTTPException(409, { message: 'Everything is free right now, so there is nothing to buy.' });
        if (user.plan === 'pro') throw new HTTPException(409, { message: 'You already have everything, with no end date.' });
        const { id: keyId } = razorpayKeys();

        const [plan] = await db.select().from(paidPlans).where(and(eq(paidPlans.id, planId), isOnSale));
        if (!plan) throw new HTTPException(404, { message: 'This plan is no longer on sale.' });
        const amountPaise = priceNow(plan);
        if (pricePaise !== amountPaise) throw new HTTPException(409, { message: `The price is now ${rupees(amountPaise)}. Check it before you pay.` });

        const samePlan = and(eq(payments.ownerId, user.id), eq(payments.planId, plan.id));
        await refuseSecondPayment(samePlan);

        // An order can be paid only once, so offering the same one again cannot charge twice.
        const [unpaid] = await db
            .select({ ...purchase, orderId: payments.razorpayOrderId })
            .from(payments)
            .where(
                and(
                    samePlan,
                    inArray(payments.status, ['created', 'failed']),
                    eq(payments.amountPaise, amountPaise),
                    since(HOUR),
                ),
            )
            .orderBy(desc(payments.createdAt))
            .limit(1);
        if (unpaid) {
            const { orderId, ...payment } = unpaid;
            return c.json({ payment, orderId, keyId }, 201);
        }

        const id = randomUUID();
        const orderId = await createOrder({ amountPaise, receipt: id }).catch(notAnswering);
        const [payment] = await db
            .insert(payments)
            .values({
                id,
                ownerId: user.id,
                planId: plan.id,
                planName: plan.name,
                product: plan.product!,
                months: plan.months,
                amountPaise,
                razorpayOrderId: orderId,
            })
            .returning(purchase);
        return c.json({ payment: payment!, orderId, keyId }, 201);
    })

    /** After Razorpay's window reports success. Safe to repeat while the answer is `pending`. */
    .post('/:id/confirm', zValidator('param', idParam), zValidator('json', paymentConfirmSchema), async (c) => {
        const { paymentId, signature } = c.req.valid('json');
        const [mine] = await db
            .select({ orderId: payments.razorpayOrderId })
            .from(payments)
            .where(and(eq(payments.id, c.req.valid('param').id), eq(payments.ownerId, c.get('user').id)));
        if (!mine) throw new HTTPException(404, { message: 'Payment not found' });
        if (!checkoutSignatureOk(mine.orderId, paymentId, signature)) {
            throw new HTTPException(400, { message: 'This payment could not be verified.' });
        }

        const attempts = await orderPayments(mine.orderId).catch((error: unknown) => {
            console.error('[payments] could not look up an order', error);
            return [];
        });
        const collected = attempts.find(({ id, status }) => id === paymentId && status === 'captured');
        if (!collected) return c.json({ status: (await recordPending(mine.orderId, paymentId))!.status });

        const { status } = (await recordCaptured(collected))!;
        if (status !== 'paid' && status !== 'refunded') {
            throw new HTTPException(409, { message: 'The amount paid does not match the price of this plan.' });
        }
        return c.json({ status });
    });

/** The day it is listed under, in India. */
const dayOf = sql`(coalesce(${payments.paidAt}, ${payments.createdAt}) AT TIME ZONE 'Asia/Kolkata')::date`;

const paymentFilter = z.object({
    search: z.string().trim().max(200).default(''),
    show: z.enum(['all', 'given', ...PAYMENT_STATUSES]).default('all'),
    product: z.enum(PLAN_PRODUCTS).optional(),
    /** Both days count. */
    from: z.string().date().optional(),
    to: z.string().date().optional(),
});

function matching({ search, show, product, from, to }: z.infer<typeof paymentFilter>) {
    const like = `%${escapeLike(search)}%`;
    return and(
        show === 'all' ? undefined : show === 'given' ? eq(payments.amountPaise, 0) : and(eq(payments.status, show), gt(payments.amountPaise, 0)),
        product && eq(payments.product, product),
        from ? sql`${dayOf} >= ${from}` : undefined,
        to ? sql`${dayOf} <= ${to}` : undefined,
        search
            ? sql`(${users.email} ILIKE ${like} ESCAPE '\\' OR ${users.displayName} ILIKE ${like} ESCAPE '\\' OR ${payments.razorpayPaymentId} ILIKE ${like} ESCAPE '\\' OR ${payments.razorpayOrderId} ILIKE ${like} ESCAPE '\\')`
            : undefined,
    );
}

/** What came in and stayed. Returned money is taken off. */
export const keptPaise = sql`(${payments.amountPaise} - ${payments.refundedPaise}) FILTER (WHERE ${payments.status} IN ('paid', 'refunded'))`;
export const isSale = and(eq(payments.status, 'paid'), gt(payments.amountPaise, 0));

const adminPayment = {
    ...outcome,
    product: payments.product,
    ownerId: payments.ownerId,
    email: users.email,
    displayName: users.displayName,
    deleted: sql<boolean>`${users.firebaseUid} LIKE ${DELETED.uid('%')}`,
    razorpayOrderId: sql<string | null>`CASE WHEN ${payments.amountPaise} > 0 THEN ${payments.razorpayOrderId} END`,
    razorpayPaymentId: payments.razorpayPaymentId,
};
const listPayments = (where: SQL | undefined) =>
    db.select(adminPayment).from(payments).innerJoin(users, eq(users.id, payments.ownerId)).where(where).orderBy(desc(payments.createdAt), payments.id);

export const paymentsOf = (ownerId: string) => listPayments(eq(payments.ownerId, ownerId));

const notFound = () => new HTTPException(404, { message: 'Order not found' });

/** Mounted under /admin, which checks for an admin first. */
export const adminPaymentsRoute = router()
    .get('/plans', async (c) => c.json({ plans: listed(await db.select().from(paidPlans).where(isListed)) }))
    /** Only for later purchases: each payment keeps the plan as it was sold. */
    .patch('/plans/:id', zValidator('param', idParam), zValidator('json', paidPlanChangeSchema), async (c) => {
        const [plan] = await db
            .update(paidPlans)
            .set({ ...c.req.valid('json'), updatedAt: new Date() })
            .where(and(eq(paidPlans.id, c.req.valid('param').id), isListed))
            .returning();
        if (!plan) throw new HTTPException(404, { message: 'Plan not found' });
        c.set('logged', { about: plan.name });
        return c.json({ plan });
    })
    .get('/payments', zValidator('query', paymentFilter.extend({ page: z.coerce.number().int().min(1).default(1) })), async (c) => {
        const { page, ...filter } = c.req.valid('query');
        const where = matching(filter);
        const [rows, [all]] = await Promise.all([
            listPayments(where)
                .limit(PAGE_SIZE)
                .offset((page - 1) * PAGE_SIZE),
            db
                .select({
                    total: sql<number>`count(*)::int`,
                    paid: sql<number>`(count(*) FILTER (WHERE ${isSale}))::int`,
                    collectedPaise: sql<number>`coalesce(sum${keptPaise}, 0)::float8`,
                    refundedPaise: sql<number>`coalesce(sum(${payments.refundedPaise}), 0)::float8`,
                })
                .from(payments)
                .innerJoin(users, eq(users.id, payments.ownerId))
                .where(where),
        ]);
        const { total, ...sums } = all!;
        return c.json({ payments: rows, total, pageSize: PAGE_SIZE, sums });
    })
    /** Everything the filters match, for a file. */
    .get('/payments/export', zValidator('query', paymentFilter), async (c) =>
        c.json({ payments: await listPayments(matching(c.req.valid('query'))).limit(MOST_EXPORTED) }),
    )

    /** Asks Razorpay what became of an order, in case its own report never came. */
    .post('/payments/:id/check', zValidator('param', idParam), async (c) => {
        const [order] = await listPayments(eq(payments.id, c.req.valid('param').id));
        if (!order) throw notFound();
        if (!order.razorpayOrderId) throw new HTTPException(409, { message: 'This plan was given free, so Razorpay does not know it.' });
        const attempts = await orderPayments(order.razorpayOrderId).catch(notAnswering);

        const collected = attempts.find(({ captured }) => captured);
        const waiting = attempts.find(({ status }) => status === 'authorized');
        const last = attempts.find(({ id }) => id === order.razorpayPaymentId) ?? attempts[0];
        if (collected) {
            await recordCaptured(collected);
            if (collected.amount_refunded > 0) await recordRefund(collected);
        } else if (waiting) await recordPending(order.razorpayOrderId, waiting.id);
        else if (last?.status === 'failed') await recordFailed(last);
        else if (last?.status === 'refunded') await recordRefund(last);

        c.set('logged', { about: order.email, userId: order.ownerId });
        const [now] = await listPayments(eq(payments.id, order.id));
        return c.json({ status: now!.status });
    })

    /** A plan for nothing, such as for a prize or to make up for a fault. It counts like one that was bought. */
    .post('/users/:id/plans', zValidator('param', idParam), zValidator('json', z.object({ planId: z.string().uuid() })), async (c) => {
        const ownerId = c.req.valid('param').id;
        const [plan] = await db.select().from(paidPlans).where(and(eq(paidPlans.id, c.req.valid('json').planId), isListed));
        if (!plan) throw new HTTPException(404, { message: 'Plan not found' });
        const id = randomUUID();
        const { uid, email } = await db.transaction(async (tx) => {
            const uid = await holdLearner(tx, ownerId);
            if (!uid) throw new HTTPException(404, { message: 'User not found' });
            await tx.insert(payments).values({
                id,
                ownerId,
                planId: plan.id,
                planName: plan.name,
                product: plan.product!,
                months: plan.months,
                amountPaise: 0,
                razorpayOrderId: `given_${id}`,
                status: 'paid',
                paidAt: new Date(),
            });
            await countPaidTime(tx, ownerId);
            const [owner] = await tx.select({ email: users.email }).from(users).where(eq(users.id, ownerId));
            return { uid, email: owner!.email };
        });
        invalidateUser(uid);
        c.set('logged', { did: `Gave ${plan.name} free`, about: email, userId: ownerId });
        return c.json({ id }, 201);
    })

    /** Ends the time a free plan added. What was paid for is returned on Razorpay's website instead. */
    .post('/payments/:id/take-back', zValidator('param', idParam), async (c) => {
        const { id } = c.req.valid('param');
        const [order] = await listPayments(eq(payments.id, id));
        if (!order) throw notFound();
        if (!order.given) throw new HTTPException(409, { message: 'This plan was paid for. Refund it on Razorpay instead.' });
        const uid = await db.transaction(async (tx) => {
            const uid = await holdLearner(tx, order.ownerId);
            const [taken] = await tx.update(payments).set({ status: 'refunded' }).where(and(eq(payments.id, id), eq(payments.status, 'paid'))).returning();
            if (!uid || !taken) throw new HTTPException(409, { message: 'This plan was already taken back.' });
            await countPaidTime(tx, order.ownerId);
            return uid;
        });
        invalidateUser(uid);
        c.set('logged', { did: `Took back ${order.planName}, given free`, about: order.email, userId: order.ownerId });
        return c.json({ ok: true });
    });
