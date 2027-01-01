import { zValidator } from '@hono/zod-validator';
import { and, desc, eq, gte, isNotNull, ne, or, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { questions, users } from '@mantra/db';
import { gsSettingsSchema, PLANS, planDay } from '@mantra/shared';
import { invalidateUser, requireAdmin } from '../auth.ts';
import { db } from '../db.ts';
import { CATALOG_OWNER_ID } from '../lib/catalog.ts';
import { getGsSettings, saveGsSettings } from '../lib/gs-settings.ts';
import { escapeLike } from '../lib/questions.ts';
import { router } from '../router.ts';
import { adminContentRoute, isMissing } from './admin-content.ts';
import { adminFilesRoute } from './magazine-files.ts';
import { adminPaymentsRoute } from './payments.ts';

const PAGE_SIZE = 50;

/** Signing in and using the app both touch the row; nothing an admin does may. */
const lastSeenAt = users.updatedAt;
const thisWeek = sql`now() - interval '7 days'`;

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
        const [[people], [bank]] = await Promise.all([
            db
                .select({
                    total: sql<number>`count(*)::int`,
                    newThisWeek: sql<number>`(count(*) FILTER (WHERE ${users.createdAt} >= ${thisWeek}))::int`,
                    activeThisWeek: sql<number>`(count(*) FILTER (WHERE ${lastSeenAt} >= ${thisWeek}))::int`,
                    blocked: sql<number>`count(${users.blockedAt})::int`,
                })
                .from(users)
                .where(ne(users.id, CATALOG_OWNER_ID)),
            db
                .select({
                    live: sql<number>`(count(*) FILTER (WHERE ${live}))::int`,
                    hidden: sql<number>`count(${questions.hiddenAt})::int`,
                    noTopic: sql<number>`(count(*) FILTER (WHERE ${live} AND ${isMissing.topic}))::int`,
                    noExplanation: sql<number>`(count(*) FILTER (WHERE ${live} AND ${isMissing.explanation}))::int`,
                })
                .from(questions)
                .where(eq(questions.ownerId, CATALOG_OWNER_ID)),
        ]);
        return c.json({ users: people!, questions: bank! });
    })

    /** Accounts only. Learners are promised that their answers and progress stay private. */
    .get('/users', zValidator('query', userQuery), async (c) => {
        const { search, show, page } = c.req.valid('query');
        const like = `%${escapeLike(search)}%`;
        const where = and(
            ne(users.id, CATALOG_OWNER_ID),
            search ? sql`(${users.email} ILIKE ${like} ESCAPE '\\' OR ${users.displayName} ILIKE ${like} ESCAPE '\\')` : undefined,
            show === 'admin' ? eq(users.isAdmin, true) : undefined,
            show === 'paid'
                ? or(eq(users.plan, 'pro'), gte(users.currentAffairsUntil, planDay()), gte(users.generalStudiesUntil, planDay()))
                : undefined,
            show === 'blocked' ? isNotNull(users.blockedAt) : undefined,
        );
        const [rows, [count]] = await Promise.all([
            db
                .select({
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
                })
                .from(users)
                .where(where)
                .orderBy(desc(users.createdAt), users.id)
                .limit(PAGE_SIZE)
                .offset((page - 1) * PAGE_SIZE),
            db.select({ total: sql<number>`count(*)::int` }).from(users).where(where),
        ]);
        return c.json({ users: rows, total: count!.total, pageSize: PAGE_SIZE });
    })

    .patch('/users/:id', zValidator('param', z.object({ id: z.string().uuid() })), zValidator('json', userChange), async (c) => {
        const actor = c.get('user');
        const { id } = c.req.valid('param');
        const { isAdmin, plan, blocked } = c.req.valid('json');
        if (id === actor.id && isAdmin === false) {
            throw new HTTPException(400, { message: 'You cannot remove your own admin access' });
        }
        if (id === actor.id && blocked) throw new HTTPException(400, { message: 'You cannot block yourself' });

        const uid = await db.transaction(async (tx) => {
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
                .where(and(eq(users.id, id), ne(users.id, CATALOG_OWNER_ID)))
                .returning({ firebaseUid: users.firebaseUid });
            if (!updated) throw new HTTPException(404, { message: 'User not found' });
            return updated.firebaseUid;
        });

        invalidateUser(uid);
        return c.json({ ok: true });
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
