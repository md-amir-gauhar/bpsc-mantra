import { zValidator } from '@hono/zod-validator';
import { and, desc, eq, getTableColumns, inArray, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { attempts, questions, reviewStates, testQuestions, tests } from '@mantra/db';
import type { TestConfigJson, User } from '@mantra/db';
import {
    DEFAULT_TEST_CONFIG,
    LIMITS,
    smartFilterSchema,
    testConfigSchema,
    testCreateSchema,
    visibilitySchema,
} from '@mantra/shared';
import { db } from '../db.ts';
import { limitsFor, productsOf } from '../lib/plans.ts';
import { countQuestions, learnerReviewJoin, testQuestionCount, timesAnswered, timesCorrect } from '../lib/questions.ts';
import { router } from '../router.ts';
import { CATALOG_OWNER_ID, practisable, visibleContent, writableContent } from '../lib/catalog.ts';

const idParam = z.object({ id: z.string().uuid() });

function testSummary(ownerId: string) {
    const shared = sql<boolean>`${tests.ownerId} = ${CATALOG_OWNER_ID}`;
    const submissions = sql`FROM ${attempts} WHERE ${attempts.testId} = ${tests.id}
        AND ${attempts.ownerId} = ${ownerId} AND ${attempts.state} = 'submitted'`;
    return {
        ...getTableColumns(tests),
        shared,
        questionCount: sql<number>`CASE WHEN ${tests.kind} = 'static' THEN ${testQuestionCount} ELSE ${tests.questionCount} END`,
        attemptCount: sql<number>`CASE WHEN ${shared} THEN (SELECT count(*)::int ${submissions}) ELSE ${tests.attemptCount} END`,
        bestPercentage: sql<number | null>`CASE WHEN ${shared} THEN (SELECT max(${attempts.percentage}) ${submissions}) ELSE ${tests.bestPercentage} END`,
        lastAttemptedAt: sql`CASE WHEN ${shared} THEN (SELECT max(${attempts.submittedAt}) ${submissions}) ELSE ${tests.lastAttemptedAt} END`.mapWith(tests.lastAttemptedAt),
    };
}

const testUpdateSchema = z.object({
    title: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    visibility: visibilitySchema.optional(),
    config: testConfigSchema.partial().optional(),
    filter: smartFilterSchema.partial().optional(),
});

/** What a test of their own can hold. Without a plan it is free practice, which draws from everything. */
const offeredTo = (user: User) => (limitsFor(user) ? undefined : productsOf(user));

export const testsRoute = router()
    .get('/', async (c) => {
        const ownerId = c.get('user').id;
        const rows = await db
            .select(testSummary(ownerId))
            .from(tests)
            .where(visibleContent(tests.ownerId, ownerId))
            .orderBy(desc(tests.updatedAt))
            .limit(100);
        return c.json({ tests: rows });
    })

    .post('/', zValidator('json', testCreateSchema), async (c) => {
        const ownerId = c.get('user').id;
        const body = c.req.valid('json');
        const config: TestConfigJson = { ...DEFAULT_TEST_CONFIG, ...body.config };

        const created = await db.transaction(async (tx) => {
            let questionCount = 0;
            let ownedIds: string[] = [];

            if (body.kind === 'static') {
                const owned = await tx
                    .select({ id: questions.id })
                    .from(questions)
                    .where(and(practisable(ownerId), inArray(questions.id, body.questionIds ?? [])));

                ownedIds = owned.map((q) => q.id).slice(0, LIMITS.maxQuestionsPerTest);
                if (!ownedIds.length) {
                    throw new HTTPException(400, { message: 'None of those questions belong to you' });
                }
                questionCount = ownedIds.length;
            } else {
                questionCount = Math.min(
                    await countQuestions(ownerId, smartFilterSchema.parse(body.filter ?? {}), offeredTo(c.get('user'))),
                    smartFilterSchema.parse(body.filter ?? {}).limit,
                );
            }

            const [test] = await tx
                .insert(tests)
                .values({
                    ownerId,
                    title: body.title,
                    description: body.description ?? null,
                    kind: body.kind,
                    visibility: body.visibility,
                    config,
                    filter: body.kind === 'smart' ? smartFilterSchema.parse(body.filter ?? {}) : null,
                    questionCount,
                })
                .returning();

            if (!test) throw new HTTPException(500, { message: 'Could not create test' });

            if (ownedIds.length) {
                // Preserve the order the client sent, not the order Postgres returned.
                const order = new Map((body.questionIds ?? []).map((id, i) => [id, i]));
                await tx.insert(testQuestions).values(
                    ownedIds
                        .sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0))
                        .map((questionId, position) => ({ testId: test.id, questionId, position })),
                );
            }

            return test;
        });

        return c.json({ test: created }, 201);
    })

    .get('/:id', zValidator('param', idParam), async (c) => {
        const ownerId = c.get('user').id;
        const { id } = c.req.valid('param');

        const [test] = await db
            .select(testSummary(ownerId))
            .from(tests)
            .where(and(eq(tests.id, id), visibleContent(tests.ownerId, ownerId)));

        if (!test) throw new HTTPException(404, { message: 'Test not found' });

        // A smart test's size is only known at read time — recompute it live.
        const available =
            test.kind === 'smart' && test.filter
                ? await countQuestions(ownerId, smartFilterSchema.parse(test.filter), offeredTo(c.get('user')))
                : test.questionCount;

        return c.json({ test: { ...test, availableQuestions: available } });
    })

    .patch('/:id', zValidator('param', idParam), zValidator('json', testUpdateSchema), async (c) => {
        const ownerId = c.get('user').id;
        const { id } = c.req.valid('param');
        const body = c.req.valid('json');
        const scope = await writableContent(tests.ownerId, ownerId);

        const [existing] = await db
            .select()
            .from(tests)
            .where(and(eq(tests.id, id), scope));

        if (!existing) throw new HTTPException(404, { message: 'Test not found' });

        const [test] = await db
            .update(tests)
            .set({
                ...(body.title !== undefined ? { title: body.title } : {}),
                ...(body.description !== undefined ? { description: body.description } : {}),
                ...(body.visibility !== undefined ? { visibility: body.visibility } : {}),
                ...(body.config ? { config: { ...existing.config, ...body.config } } : {}),
                ...(body.filter ? { filter: smartFilterSchema.parse({ ...existing.filter, ...body.filter }) } : {}),
                updatedAt: new Date(),
            })
            .where(and(eq(tests.id, id), scope))
            .returning();

        return c.json({ test });
    })

    .delete('/:id', zValidator('param', idParam), async (c) => {
        const ownerId = c.get('user').id;
        const { id } = c.req.valid('param');
        const scope = await writableContent(tests.ownerId, ownerId);
        const deleted = await db
            .delete(tests)
            .where(and(eq(tests.id, id), scope))
            .returning({ id: tests.id });

        if (!deleted.length) throw new HTTPException(404, { message: 'Test not found' });
        return c.json({ ok: true });
    })

    .get('/:id/questions', zValidator('param', idParam), async (c) => {
        const ownerId = c.get('user').id;
        const { id } = c.req.valid('param');

        const rows = await db
            .select({
                id: questions.id,
                stem: questions.stem,
                options: questions.options,
                difficulty: questions.difficulty,
                position: testQuestions.position,
                timesAnswered,
                timesCorrect,
            })
            .from(testQuestions)
            .innerJoin(questions, eq(questions.id, testQuestions.questionId))
            .innerJoin(tests, eq(tests.id, testQuestions.testId))
            .leftJoin(reviewStates, learnerReviewJoin(ownerId))
            .where(and(eq(testQuestions.testId, id), visibleContent(tests.ownerId, ownerId), practisable(ownerId)))
            .orderBy(sql`${testQuestions.position} ASC`);

        return c.json({ questions: rows });
    });
