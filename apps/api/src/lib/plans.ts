import { and, eq } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { dailyActivity, freeTries, type Transaction, type User } from '@mantra/db';
import { formatDay, FREE_LIMITS, isPaidOn, practiceLeft, PRODUCTS, type FreeTry, type PlanLimits, type Product } from '@mantra/shared';
import { db } from '../db.ts';
import { env } from '../env.ts';

/** Which products this account has without limits. */
export function accessOf(user: User): Record<Product, boolean> {
    const everything = !env.PLAN_LIMITS || user.isAdmin || user.plan === 'pro';
    return {
        current_affairs: everything || isPaidOn(user.currentAffairsUntil),
        general_studies: everything || isPaidOn(user.generalStudiesUntil),
    };
}

export const productsOf = (user: User): Product[] => PRODUCTS.filter((product) => accessOf(user)[product]);
export const lackedBy = (user: User): Product[] => PRODUCTS.filter((product) => !accessOf(user)[product]);

/** The daily limits of an account without any product, or null. */
export const limitsFor = (user: User): PlanLimits | null => (productsOf(user).length ? null : FREE_LIMITS);

/** Stops a learner without this product, or without any. The web shows `message` with a way to see the plans. */
export function needsPlan(user: User, message: string, product?: Product) {
    if (product ? !accessOf(user)[product] : !productsOf(user).length) throw new HTTPException(402, { message });
}

const TRY_USED: Record<FreeTry, string> = {
    magazine: 'You have used your free magazine section. The Current Affairs plan opens all of them.',
    subject_test: 'You have used your free subject test. The General Studies plan has no limit on them.',
    full_test: 'You have used your free full-length test. The General Studies plan has no limit on them.',
};

/** Uses up a learner's one free try, or refuses if it is gone. Two at once cannot both get it. */
export async function takeFreeTry(tx: Transaction, user: User, kind: FreeTry, on: { attemptId?: string; fileId?: string }) {
    const [taken] = await tx.insert(freeTries).values({ ownerId: user.id, kind, ...on }).onConflictDoNothing().returning();
    if (!taken) throw new HTTPException(402, { message: TRY_USED[kind] });
}

/** The tries already used, and on what. */
export const triesUsed = (user: User) =>
    db
        .select({ kind: freeTries.kind, attemptId: freeTries.attemptId, fileId: freeTries.fileId })
        .from(freeTries)
        .where(eq(freeTries.ownerId, user.id));

export async function activityToday(user: User) {
    const [row] = await db
        .select({
            questionsAnswered: dailyActivity.questionsAnswered,
            reviewsDone: dailyActivity.reviewsDone,
            gsAnswered: dailyActivity.gsAnswered,
            gsReviewsDone: dailyActivity.gsReviewsDone,
            freeTestAnswered: dailyActivity.freeTestAnswered,
        })
        .from(dailyActivity)
        .where(and(eq(dailyActivity.ownerId, user.id), eq(dailyActivity.day, formatDay(new Date(), user.timezone))));
    return row ?? { questionsAnswered: 0, reviewsDone: 0, gsAnswered: 0, gsReviewsDone: 0, freeTestAnswered: 0 };
}

/** The free questions left today. They are for what the learner lacks, so only answers there use them up. */
export function freeLeft(user: User, today: Awaited<ReturnType<typeof activityToday>>) {
    const access = accessOf(user);
    const counted = (all: number, gs: number) => (access.current_affairs ? 0 : all - gs) + (access.general_studies ? 0 : gs);
    const reviewsDone = counted(today.reviewsDone, today.gsReviewsDone);
    return {
        practice: practiceLeft(FREE_LIMITS, {
            questionsAnswered: counted(today.questionsAnswered, today.gsAnswered),
            reviewsDone,
            freeTestAnswered: today.freeTestAnswered,
        }),
        revision: Math.max(0, FREE_LIMITS.revisionPerDay - reviewsDone),
    };
}
