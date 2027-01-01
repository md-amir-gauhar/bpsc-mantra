import { zValidator } from '@hono/zod-validator';
import { and, asc, desc, eq, gt, gte, inArray, isNotNull, lt, notInArray, or, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { adminLog, dailyActivity, payments, questions, users } from '@mantra/db';
import { gsSettingsSchema, PLANS, planDay, shiftDay } from '@mantra/shared';
import { invalidateUser, removeSignIn, requireAdmin } from '../auth.ts';
import { db } from '../db.ts';
import { env, pushEnabled } from '../env.ts';
import { CATALOG_OWNER_ID, DELETED, isPerson } from '../lib/catalog.ts';
import { getGsSettings, saveGsSettings } from '../lib/gs-settings.ts';
import { escapeLike } from '../lib/questions.ts';
import { router } from '../router.ts';
import { adminContentRoute, isMissing } from './admin-content.ts';
import { adminFilesRoute } from './magazine-files.ts';
import { adminPaymentsRoute, isSale, keptPaise, paymentsOf } from './payments.ts';

const PAGE_SIZE = 50;

/** Signing in and using the app both touch the row; nothing an admin does may. */
const lastSeenAt = users.updatedAt;
const thisWeek = sql`now() - interval '7 days'`;

const idParam = z.object({ id: z.string().uuid() });
const CHART_DAYS = 30;

/** Accounts only. Learners are promised that their answers and progress stay private. */
const account = {
    id: users.id,
    email: users.email,
    displayName: users.displayName,
    plan: users.plan,
    currentAffairsUntil: users.currentAffairsUntil,
    generalStudiesUntil: users.generalStudiesUntil,
    isAdmin: users.isAdmin,
    blockedAt: users.blockedAt,
    createdAt: users.createdAt,
    lastSeenAt,
};

/** Sign-ups, learners who practised, and money, for each of the last days. Totals only. */
async function lastDays(today: string) {
    const first = shiftDay(today, 1 - CHART_DAYS);
    const inIndia = (at: typeof users.createdAt | typeof payments.paidAt) => sql<string>`(${at} AT TIME ZONE 'Asia/Kolkata')::date::text`;
    const [joined, practised, paid] = await Promise.all([
        db
            .select({ day: inIndia(users.createdAt), count: sql<number>`count(*)::int` })
            .from(users)
            .where(and(isPerson, sql`${inIndia(users.createdAt)} >= ${first}`))
            .groupBy(sql`1`),
        db
            .select({ day: dailyActivity.day, count: sql<number>`count(*)::int` })
            .from(dailyActivity)
            .where(and(gte(dailyActivity.day, first), or(gt(dailyActivity.questionsAnswered, 0), gt(dailyActivity.reviewsDone, 0))))
            .groupBy(dailyActivity.day),
        db
            .select({ day: inIndia(payments.paidAt), count: sql<number>`coalesce(sum${keptPaise}, 0)::float8` })
            .from(payments)
            .where(sql`${inIndia(payments.paidAt)} >= ${first}`)
            .groupBy(sql`1`),
    ]);
    const on = (rows: { day: string; count: number }[], day: string) => rows.find((row) => row.day === day)?.count ?? 0;
    return Array.from({ length: CHART_DAYS }, (_, i) => {
        const day = shiftDay(first, i);
        return { day, users: on(joined, day), learners: on(practised, day), paise: on(paid, day) };
    });
}

const userQuery = z.object({
    search: z.string().trim().max(200).default(''),
    show: z.enum(['all', 'admin', 'paid', 'blocked']).default('all'),
    page: z.coerce.number().int().min(1).default(1),
});

const userChange = z.object({
    isAdmin: z.boolean().optional(),
    plan: z.enum(PLANS).optional(),
    blocked: z.boolean().optional(),
});

export const adminRoute = router()
    .use('*', requireAdmin)

    .get('/overview', async (c) => {
        const live = sql`${questions.hiddenAt} IS NULL`;
        const today = planDay();
        const paidDay = sql`(${payments.paidAt} AT TIME ZONE 'Asia/Kolkata')::date`;
        const kept = (since: string) => sql<number>`coalesce(sum(${payments.amountPaise} - ${payments.refundedPaise}) FILTER (WHERE ${payments.status} IN ('paid', 'refunded') AND ${paidDay} >= ${since}), 0)::float8`;
        const month = `${today.slice(0, 7)}-01`;
        const [[people], [bank], [sales], [stuck], days] = await Promise.all([
            db
                .select({
                    total: sql<number>`count(*)::int`,
                    newThisWeek: sql<number>`(count(*) FILTER (WHERE ${users.createdAt} >= ${thisWeek}))::int`,
                    activeThisWeek: sql<number>`(count(*) FILTER (WHERE ${lastSeenAt} >= ${thisWeek}))::int`,
                    blocked: sql<number>`count(${users.blockedAt})::int`,
                })
                .from(users)
                .where(isPerson),
            db
                .select({
                    live: sql<number>`(count(*) FILTER (WHERE ${live}))::int`,
                    hidden: sql<number>`count(${questions.hiddenAt})::int`,
                    noTopic: sql<number>`(count(*) FILTER (WHERE ${live} AND ${isMissing.topic}))::int`,
                    noExplanation: sql<number>`(count(*) FILTER (WHERE ${live} AND ${isMissing.explanation}))::int`,
                })
                .from(questions)
                .where(eq(questions.ownerId, CATALOG_OWNER_ID)),
            db
                .select({
                    todayPaise: kept(today),
                    monthPaise: kept(month),
                    monthOrders: sql<number>`(count(*) FILTER (WHERE ${isSale} AND ${paidDay} >= ${month}))::int`,
                })
                .from(payments),
            db
                .select({ count: sql<number>`count(*)::int` })
                .from(payments)
                .where(and(eq(payments.status, 'pending'), lt(payments.createdAt, sql`now() - interval '1 day'`))),
            lastDays(today),
        ]);
        return c.json({
            users: people!,
            questions: bank!,
            sales: sales!,
            stuckPayments: stuck!.count,
            days,
            setup: {
                selling: env.PLAN_LIMITS,
                payments: Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET && env.RAZORPAY_WEBHOOK_SECRET),
                reminders: pushEnabled,
                files: Boolean(env.R2_ENDPOINT && env.R2_BUCKET && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY),
            },
        });
    })

    .get('/users', zValidator('query', userQuery), async (c) => {
        const { search, show, page } = c.req.valid('query');
        const like = `%${escapeLike(search)}%`;
        const where = and(
            isPerson,
            search ? sql`(${users.email} ILIKE ${like} ESCAPE '\\' OR ${users.displayName} ILIKE ${like} ESCAPE '\\')` : undefined,
            show === 'admin' ? eq(users.isAdmin, true) : undefined,
            show === 'paid'
                ? or(eq(users.plan, 'pro'), gte(users.currentAffairsUntil, planDay()), gte(users.generalStudiesUntil, planDay()))
                : undefined,
            show === 'blocked' ? isNotNull(users.blockedAt) : undefined,
        );
        const [rows, [count]] = await Promise.all([
            db
                .select(account)
                .from(users)
                .where(where)
                .orderBy(desc(users.createdAt), users.id)
                .limit(PAGE_SIZE)
                .offset((page - 1) * PAGE_SIZE),
            db.select({ total: sql<number>`count(*)::int` }).from(users).where(where),
        ]);
        return c.json({ users: rows, total: count!.total, pageSize: PAGE_SIZE });
    })

    .get('/users/:id', zValidator('param', idParam), async (c) => {
        const { id } = c.req.valid('param');
        const [[user], bought] = await Promise.all([db.select(account).from(users).where(and(eq(users.id, id), isPerson)), paymentsOf(id)]);
        if (!user) throw new HTTPException(404, { message: 'User not found' });
        return c.json({ user, payments: bought });
    })

    /**
     * For good. Their answers, progress and sign-in go with them. Payments stay for the accounts, under a stand-in that
     * does not say who it was.
     */
    .delete('/users/:id', zValidator('param', idParam), async (c) => {
        const { id } = c.req.valid('param');
        if (id === c.get('user').id) throw new HTTPException(400, { message: 'You cannot delete your own account' });
        const check = async (tx: Pick<typeof db, 'select'>) => {
            const [user] = await tx.select({ uid: users.firebaseUid, isAdmin: users.isAdmin }).from(users).where(and(eq(users.id, id), isPerson)).for('update');
            if (!user) throw new HTTPException(404, { message: 'User not found' });
            if (user.isAdmin) throw new HTTPException(409, { message: 'This user is an admin. Remove their admin access first.' });
            const [waiting] = await tx.select({ id: payments.id }).from(payments).where(and(eq(payments.ownerId, id), eq(payments.status, 'pending'))).limit(1);
            if (waiting) throw new HTTPException(409, { message: 'A payment from this account is still being confirmed. Check it with Razorpay under Orders first.' });
            return user.uid;
        };

        // Before the rest: if Google does not answer, nothing is gone and it can be tried again.
        const uid = await check(db);
        await removeSignIn(uid);
        await db.transaction(async (tx) => {
            await check(tx);
            const mine = eq(payments.ownerId, id);
            await tx.delete(payments).where(and(mine, or(eq(payments.amountPaise, 0), notInArray(payments.status, ['paid', 'refunded']))));
            const kept = await tx.select({ id: payments.id }).from(payments).where(mine);
            if (kept.length) {
                const standIn = crypto.randomUUID();
                await tx.insert(users).values({
                    id: standIn,
                    firebaseUid: DELETED.uid(standIn),
                    email: DELETED.email(standIn),
                    displayName: DELETED.name,
                    remindersEnabled: false,
                    streakNudgeEnabled: false,
                    blockedAt: new Date(),
                });
                await tx.update(payments).set({ ownerId: standIn }).where(inArray(payments.id, kept.map((row) => row.id)));
            }
            // Everything else of theirs goes with the account.
            await tx.delete(users).where(eq(users.id, id));
            await tx.update(adminLog).set({ about: DELETED.name }).where(eq(adminLog.userId, id));
            await tx.update(adminLog).set({ adminEmail: DELETED.name }).where(eq(adminLog.adminId, id));
        });
        invalidateUser(uid);
        c.set('logged', { about: DELETED.name });
        return c.json({ ok: true });
    })

    .patch('/users/:id', zValidator('param', idParam), zValidator('json', userChange), async (c) => {
        const actor = c.get('user');
        const { id } = c.req.valid('param');
        const { isAdmin, plan, blocked } = c.req.valid('json');
        if (id === actor.id && isAdmin === false) {
            throw new HTTPException(400, { message: 'You cannot remove your own admin access' });
        }
        if (id === actor.id && blocked) throw new HTTPException(400, { message: 'You cannot block yourself' });

        const { uid, email } = await db.transaction(async (tx) => {
            // One role change at a time, by someone who is still an admin, so two admins cannot remove each other.
            await tx.execute(sql`select pg_advisory_xact_lock(742615030)`);
            const [current] = await tx
                .select({ isAdmin: users.isAdmin, blockedAt: users.blockedAt })
                .from(users)
                .where(eq(users.id, actor.id));
            if (!current?.isAdmin || current.blockedAt) throw new HTTPException(403, { message: 'Admin access is required' });

            const [updated] = await tx
                .update(users)
                .set({
                    // Keeps the row unchanged when nothing was sent.
                    isAdmin: isAdmin ?? sql`${users.isAdmin}`,
                    ...(plan ? { plan } : {}),
                    ...(blocked === undefined ? {} : { blockedAt: blocked ? new Date() : null }),
                })
                .where(and(eq(users.id, id), isPerson))
                .returning({ uid: users.firebaseUid, email: users.email });
            if (!updated) throw new HTTPException(404, { message: 'User not found' });
            return updated;
        });

        invalidateUser(uid);
        const did = [
            isAdmin !== undefined && (isAdmin ? 'Made an admin' : 'Removed admin access'),
            plan && (plan === 'pro' ? 'Gave full access' : 'Removed full access'),
            blocked !== undefined && (blocked ? 'Blocked an account' : 'Unblocked an account'),
        ].filter(Boolean);
        c.set('logged', { ...(did.length && { did: did.join(', ') }), about: email, userId: id });
        return c.json({ ok: true });
    })

    .get('/log', zValidator('query', z.object({ page: z.coerce.number().int().min(1).default(1) })), async (c) => {
        const [entries, [count]] = await Promise.all([
            db
                .select({ id: adminLog.id, by: adminLog.adminEmail, did: adminLog.did, about: adminLog.about, createdAt: adminLog.createdAt })
                .from(adminLog)
                .orderBy(desc(adminLog.createdAt), asc(adminLog.id))
                .limit(PAGE_SIZE)
                .offset((c.req.valid('query').page - 1) * PAGE_SIZE),
            db.select({ total: sql<number>`count(*)::int` }).from(adminLog),
        ]);
        return c.json({ entries, total: count!.total, pageSize: PAGE_SIZE });
    })

    .get('/gs-settings', async (c) => c.json({ settings: await getGsSettings() }))

    /** For tests started from now on. Attempts keep the clock and marking they began with. */
    .put('/gs-settings', zValidator('json', gsSettingsSchema), async (c) => {
        await saveGsSettings(c.req.valid('json'));
        return c.json({ ok: true });
    })

    .route('/', adminContentRoute)
    .route('/', adminFilesRoute)
    .route('/', adminPaymentsRoute);
