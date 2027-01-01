import { and, eq } from 'drizzle-orm';
import { payments, users, type PaymentRow, type Transaction } from '@mantra/db';
import { lastPaidDay } from '@mantra/shared';
import { invalidateUser } from '../auth.ts';
import { db } from '../db.ts';
import { isPerson } from './catalog.ts';
import { CURRENCY, type RazorpayPayment } from './razorpay.ts';

/** Only from here on does a payment open anything. Nothing but a refund changes it. */
const isSettled = ({ status }: PaymentRow) => status === 'paid' || status === 'refunded';

/** One learner's payments are handled one at a time. Returns their sign-in id, or undefined when there is no such account. */
export async function holdLearner(tx: Transaction, id: string): Promise<string | undefined> {
    const [owner] = await tx.select({ uid: users.firebaseUid }).from(users).where(and(eq(users.id, id), isPerson)).for('no key update');
    return owner?.uid;
}

/** Works out the last day of each product again, from everything this learner paid or was given. */
export async function countPaidTime(tx: Transaction, ownerId: string) {
    const rows = await tx
        .select({ paidAt: payments.paidAt, months: payments.months, product: payments.product })
        .from(payments)
        .where(and(eq(payments.ownerId, ownerId), eq(payments.status, 'paid')));
    const paid = rows.map((row) => ({ ...row, paidAt: row.paidAt! }));
    await tx
        .update(users)
        .set({ currentAffairsUntil: lastPaidDay(paid, 'current_affairs'), generalStudiesUntil: lastPaidDay(paid, 'general_studies') })
        .where(eq(users.id, ownerId));
}

/**
 * Applies what Razorpay reported about an order, then works out the last day of each product again from all the learner's
 * payments. Reports come more than once, late and in any order, so one learner's are handled one at a time.
 * Returns the payment as it is now, or null when the order is not ours.
 */
async function report(
    orderId: string | null,
    change: (row: PaymentRow) => Partial<PaymentRow> | null,
): Promise<PaymentRow | null> {
    if (!orderId) return null;
    const ours = eq(payments.razorpayOrderId, orderId);
    const result = await db.transaction(async (tx) => {
        const [found] = await tx.select({ ownerId: payments.ownerId }).from(payments).where(ours);
        if (!found) return null;
        const [owner] = await tx.select({ uid: users.firebaseUid }).from(users).where(eq(users.id, found.ownerId)).for('no key update');
        const [row] = await tx.select().from(payments).where(ours);
        const changes = change(row!);
        if (!changes) return { row: row!, uid: owner!.uid };
        const [updated] = await tx.update(payments).set(changes).where(ours).returning();
        await countPaidTime(tx, found.ownerId);
        return { row: updated!, uid: owner!.uid };
    });
    if (!result) return null;
    invalidateUser(result.uid);
    return result.row;
}

/** The money was collected. Opens the plan, unless it is not the price of the plan. */
export const recordCaptured = (payment: RazorpayPayment) =>
    report(payment.order_id, (row) => {
        if (isSettled(row)) return null;
        if (payment.amount !== row.amountPaise || payment.currency !== CURRENCY) {
            console.error(`[payments] ${payment.id} paid ${payment.amount} ${payment.currency} for ${row.id}, which costs ${row.amountPaise}`);
            return null;
        }
        return { status: 'paid', razorpayPaymentId: payment.id, paidAt: new Date(), failureReason: null };
    });

/** The learner paid, and Razorpay has not collected the money yet. */
export const recordPending = (orderId: string, paymentId: string) =>
    report(orderId, (row) => (isSettled(row) ? null : { status: 'pending', razorpayPaymentId: paymentId, failureReason: null }));

/** One attempt failed. Another on the same order may still be under way. */
export const recordFailed = (payment: RazorpayPayment) =>
    report(payment.order_id, (row) => {
        if (isSettled(row) || (row.status === 'pending' && row.razorpayPaymentId !== payment.id)) return null;
        return { status: 'failed', razorpayPaymentId: payment.id, failureReason: payment.error_description };
    });

/** Money was returned. The time it bought ends only when all of it was. */
export const recordRefund = (payment: RazorpayPayment) =>
    report(payment.order_id, (row) => {
        const sameAttempt = row.razorpayPaymentId === payment.id;
        // Never collected: Razorpay returns such money by itself.
        if (!payment.captured) {
            return sameAttempt && row.status === 'pending'
                ? { status: 'failed', failureReason: 'The payment was not completed, so the money was returned.' }
                : null;
        }
        if (isSettled(row) && !sameAttempt) return null;
        const refundedPaise = Math.max(row.refundedPaise, payment.amount_refunded);
        return {
            razorpayPaymentId: payment.id,
            refundedPaise,
            ...(refundedPaise >= row.amountPaise && { status: 'refunded' as const }),
        };
    });
