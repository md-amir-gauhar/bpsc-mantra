import { zValidator } from '@hono/zod-validator';
import { eq } from 'drizzle-orm';
import { users } from '@mantra/db';
import { profileUpdateSchema } from '@mantra/shared';
import { invalidateUser } from '../auth.ts';
import { db } from '../db.ts';
import { env } from '../env.ts';
import { isCatalogAdmin } from '../lib/catalog.ts';
import { accessOf, limitsFor, triesUsed } from '../lib/plans.ts';
import { router } from '../router.ts';

export const meRoute = router()
    .get('/', async (c) => {
        const known = c.get('user');
        // Never from memory: another server may have just recorded a payment, and this is where its end date shows.
        const [user = known] = await db.select().from(users).where(eq(users.id, known.id));
        return c.json({
            user: {
                id: user.id,
                email: user.email,
                displayName: user.displayName,
                photoUrl: user.photoUrl,
                plan: user.plan,
                /** Last paid day of each product. Stays after it has passed. */
                until: { current_affairs: user.currentAffairsUntil, general_studies: user.generalStudiesUntil },
                access: accessOf(user),
                limits: limitsFor(user),
                /** The one-time free tries already used. They only matter for a product this learner lacks. */
                tries: await triesUsed(user),
                /** Limits are off for everybody. */
                earlyAccess: !env.PLAN_LIMITS,
                isAdmin: await isCatalogAdmin(user.id),
                timezone: user.timezone,
                dailyGoal: user.dailyGoal,
                reviewDailyCap: user.reviewDailyCap,
                targetExam: user.targetExam,
                examDate: user.examDate,
                streakCount: user.streakCount,
                longestStreak: user.longestStreak,
                remindersEnabled: user.remindersEnabled,
                reminderHour: user.reminderHour,
                streakNudgeEnabled: user.streakNudgeEnabled,
                createdAt: user.createdAt,
            },
        });
    })

    .patch('/', zValidator('json', profileUpdateSchema), async (c) => {
        const current = c.get('user');
        const patch = c.req.valid('json');

        const [user] = await db
            .update(users)
            .set({ ...patch, updatedAt: new Date() })
            .where(eq(users.id, current.id))
            .returning();

        invalidateUser(current.firebaseUid);
        return c.json({ user });
    });
