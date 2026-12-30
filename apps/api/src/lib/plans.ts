import { and, eq } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { dailyActivity, type User } from '@mantra/db';
import { formatDay, FREE_LIMITS, isProOn, type PlanLimits } from '@mantra/shared';
import { db } from '../db.ts';
import { env } from '../env.ts';

/** The limits on this account, or null when it has everything. */
export function limitsFor(user: User): PlanLimits | null {
    const hasEverything = !env.PLAN_LIMITS || user.isAdmin || user.plan === 'pro' || isProOn(user.proUntil);
    return hasEverything ? null : FREE_LIMITS;
}

/** Stops a learner on the free plan. The web shows `message` with a way to see what Pro includes. */
export function needsPro(user: User, message: string) {
    if (limitsFor(user)) throw new HTTPException(402, { message });
}

export async function activityToday(user: User) {
    const [row] = await db
        .select({ questionsAnswered: dailyActivity.questionsAnswered, reviewsDone: dailyActivity.reviewsDone })
        .from(dailyActivity)
        .where(and(eq(dailyActivity.ownerId, user.id), eq(dailyActivity.day, formatDay(new Date(), user.timezone))));
    return row ?? { questionsAnswered: 0, reviewsDone: 0 };
}
