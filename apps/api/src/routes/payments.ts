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
    paidPlanChangeSchema,
    paymentConfirmSchema,
    paymentStartSchema,
    priceNow,
    rupees,
} from '@mantra/shared';
import { db } from '../db.ts';
import { env } from '../env.ts';
import { recordCaptured, recordFailed, recordPending, recordRefund } from '../lib/payments.ts';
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
};

type PlanRow = typeof paidPlans.$inferSelect;
/** Not one from before there were products. */
const isListed = isNotNull(paidPlans.product);
const isOnSale = and(isListed, eq(paidPlans.onSale, true));
const listed = (rows: PlanRow[]) => rows.map((row) => ({ ...row, product: row.product! })).sort(byPlan);

/** What anyone can see before signing in. Nothing is sold while everything is free. */
export async function plansOnSale() {
    if (!env.PLAN_LIMITS) return [];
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

const paymentQuery = z.object({
    search: z.string().trim().max(200).default(''),
    show: z.enum(['all', ...PAYMENT_STATUSES]).default('all'),
    page: z.coerce.number().int().min(1).default(1),
});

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
        return c.json({ plan });
    })
    .get('/payments', zValidator('query', paymentQuery), async (c) => {
        const { search, show, page } = c.req.valid('query');
        const like = `%${escapeLike(search)}%`;
        const where = and(
            show === 'all' ? undefined : eq(payments.status, show),
            search
                ? sql`(${users.email} ILIKE ${like} ESCAPE '\\' OR ${payments.razorpayPaymentId} ILIKE ${like} ESCAPE '\\' OR ${payments.razorpayOrderId} ILIKE ${like} ESCAPE '\\')`
                : undefined,
        );
        const [rows, [count]] = await Promise.all([
            db
                .select({ ...outcome, email: users.email, razorpayPaymentId: payments.razorpayPaymentId })
                .from(payments)
                .innerJoin(users, eq(users.id, payments.ownerId))
                .where(where)
                .orderBy(desc(payments.createdAt), payments.id)
                .limit(PAGE_SIZE)
                .offset((page - 1) * PAGE_SIZE),
            db.select({ total: sql<number>`count(*)::int` }).from(payments).innerJoin(users, eq(users.id, payments.ownerId)).where(where),
        ]);
        return c.json({ payments: rows, total: count!.total, pageSize: PAGE_SIZE });
    });
