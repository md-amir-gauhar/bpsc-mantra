import { zValidator } from '@hono/zod-validator';
import { and, eq, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { questions, reviewLogs, reviewStates } from '@mantra/db';
import { formatDay, formatInterval, retentionCurve, reviewAnswerSchema, uuid } from '@mantra/shared';
import { db } from '../db.ts';
import { needsPlan } from '../lib/plans.ts';
import { hasLabel } from '../lib/questions.ts';
import { recordOutcomes } from '../lib/review.ts';
import { revisionSummary, selectRevisionQueue } from '../lib/revision.ts';
import { router } from '../router.ts';
import { practisable, visibleContent } from '../lib/catalog.ts';

const subjectQuery = z.object({ subject: uuid.optional() });

const queueQuery = subjectQuery.extend({
    limit: z.coerce.number().int().min(1).max(200).optional(),
    topic: z.union([z.literal('none'), uuid]).optional(),
    priority: z.literal('1').optional(),
});

export const reviewsRoute = router()
    .get('/queue', zValidator('query', queueQuery), async (c) => {
        const { limit, topic, subject, priority } = c.req.valid('query');
        const questions = await selectRevisionQueue(c.get('user'), { limit, topic, subject, priority: priority === '1' });
        return c.json({ questions });
    })

    .get('/summary', zValidator('query', subjectQuery), async (c) => c.json(await revisionSummary(c.get('user'), c.req.valid('query').subject)))

    .post('/grade', zValidator('json', reviewAnswerSchema), async (c) => {
        const user = c.get('user');
        const body = c.req.valid('json');

        // Never trust the client's verdict — re-check the key against the stored question.
        const [question] = await db
            .select({ correctKey: questions.correctKey })
            .from(questions)
            .where(and(eq(questions.id, body.questionId), visibleContent(questions.ownerId, user.id)));

        if (!question) throw new HTTPException(404, { message: 'Question not found' });

        const isCorrect = body.selectedKey === question.correctKey;

        const [recorded] = await db.transaction(async (tx) =>
            recordOutcomes(
                tx,
                user.id,
                [
                    {
                        questionId: body.questionId,
                        isCorrect,
                        timeSpentMs: body.timeSpentMs,
                        confidence: body.confidence,
                    },
                ],
                'review',
                { examDate: user.examDate, timeZone: user.timezone },
            ),
        );

        if (!recorded) return c.json({ recorded: null, isCorrect, correctKey: question.correctKey });

        return c.json({
            isCorrect,
            correctKey: question.correctKey,
            recorded: { ...recorded, intervalLabel: formatInterval(recorded.intervalDays) },
        });
    })

    /** Upcoming review load, so a backlog never ambushes the learner. */
    .get('/forecast', zValidator('query', subjectQuery), async (c) => {
        const { subject } = c.req.valid('query');
        const { id: ownerId, timezone } = c.get('user');
        const today = formatDay(new Date(), timezone);

        const rows = await db
            .select({
                // Anything overdue is work for today.
                day: sql<string>`greatest(to_char(${reviewStates.dueAt} AT TIME ZONE ${timezone}, 'YYYY-MM-DD'), ${today})`,
                count: sql<number>`count(*)::int`,
            })
            .from(reviewStates)
            .innerJoin(questions, eq(questions.id, reviewStates.questionId))
            .where(
                and(
                    eq(reviewStates.ownerId, ownerId),
                    practisable(ownerId),
                    subject ? hasLabel(subject) : undefined,
                    sql`${reviewStates.dueAt} < now() + interval '30 days'`,
                ),
            )
            .groupBy(sql`1`)
            .orderBy(sql`1`);

        const [overdue] = await db
            .select({ count: sql<number>`count(*)::int` })
            .from(reviewStates)
            .innerJoin(questions, eq(questions.id, reviewStates.questionId))
            .where(and(eq(reviewStates.ownerId, ownerId), practisable(ownerId), subject ? hasLabel(subject) : undefined, sql`${reviewStates.dueAt} <= now()`));

        return c.json({ forecast: rows, overdue: overdue?.count ?? 0 });
    })

    /** Actual recall rate bucketed by how long the gap was — the proof it works. */
    .get('/retention', async (c) => {
        needsPlan(c.get('user'), 'Recall after a gap comes with any paid plan.');
        const ownerId = c.get('user').id;
        const logs = await db
            .select({ elapsedDays: reviewLogs.elapsedDays, isCorrect: reviewLogs.isCorrect })
            .from(reviewLogs)
            .where(and(eq(reviewLogs.ownerId, ownerId), sql`${reviewLogs.elapsedDays} > 0`))
            .limit(20000);

        return c.json({ curve: retentionCurve(logs) });
    });
