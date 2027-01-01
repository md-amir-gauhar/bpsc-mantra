import { zValidator } from '@hono/zod-validator';
import { and, eq, inArray } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import {
    bookmarks,
    labelGroups,
    labels,
    questionLabels,
    questionNotes,
    questions,
    reviewStates,
} from '@mantra/db';
import { noteUpsertSchema, questionUpdateSchema, smartFilterSchema } from '@mantra/shared';
import { db } from '../db.ts';
import { countQuestions, selectQuestions } from '../lib/questions.ts';
import { needsPlan, productsOf } from '../lib/plans.ts';
import { router } from '../router.ts';
import { CATALOG_OWNER_ID, visibleContent, writableContent } from '../lib/catalog.ts';

const idParam = z.object({ id: z.string().uuid() });

export async function labelsForQuestions(ownerId: string, questionIds: string[]) {
    if (!questionIds.length) return new Map<string, { id: string; name: string; group: string; color: string }[]>();

    const rows = await db
        .select({
            questionId: questionLabels.questionId,
            id: labels.id,
            name: labels.name,
            color: labels.color,
            group: labelGroups.name,
            groupColor: labelGroups.color,
        })
        .from(questionLabels)
        .innerJoin(labels, eq(labels.id, questionLabels.labelId))
        .innerJoin(labelGroups, eq(labelGroups.id, labels.groupId))
        .where(and(visibleContent(labels.ownerId, ownerId), inArray(questionLabels.questionId, questionIds)));

    const map = new Map<string, { id: string; name: string; group: string; color: string }[]>();
    for (const row of rows) {
        const list = map.get(row.questionId) ?? [];
        list.push({ id: row.id, name: row.name, group: row.group, color: row.color ?? row.groupColor });
        map.set(row.questionId, list);
    }
    return map;
}

export const questionsRoute = router()
    /** POST rather than GET so label id arrays and long searches survive the wire. */
    .post('/search', zValidator('json', smartFilterSchema.partial()), async (c) => {
        const ownerId = c.get('user').id;
        needsPlan(c.get('user'), 'Searching the question bank comes with any paid plan.');
        const filter = smartFilterSchema.parse(c.req.valid('json'));

        const [rows, total] = await Promise.all([
            selectQuestions(ownerId, filter, productsOf(c.get('user'))),
            countQuestions(ownerId, filter, productsOf(c.get('user'))),
        ]);

        const labelMap = await labelsForQuestions(ownerId, rows.map((r) => r.id));

        return c.json({
            total,
            questions: rows.map((row) => ({ ...row, labels: labelMap.get(row.id) ?? [] })),
        });
    })

    .post('/count', zValidator('json', smartFilterSchema.partial()), async (c) => {
        needsPlan(c.get('user'), 'Searching the question bank comes with any paid plan.');
        const filter = smartFilterSchema.parse(c.req.valid('json'));
        return c.json({ total: await countQuestions(c.get('user').id, filter, productsOf(c.get('user'))) });
    })

    .get('/:id', zValidator('param', idParam), async (c) => {
        const ownerId = c.get('user').id;
        const { id } = c.req.valid('param');

        const [question] = await db
            .select()
            .from(questions)
            .where(and(eq(questions.id, id), visibleContent(questions.ownerId, ownerId)));

        if (!question) throw new HTTPException(404, { message: 'Question not found' });

        const [labelMap, [note], [bookmark], [review]] = await Promise.all([
            labelsForQuestions(ownerId, [id]),
            db
                .select()
                .from(questionNotes)
                .where(and(eq(questionNotes.ownerId, ownerId), eq(questionNotes.questionId, id))),
            db
                .select()
                .from(bookmarks)
                .where(and(eq(bookmarks.ownerId, ownerId), eq(bookmarks.questionId, id))),
            db
                .select()
                .from(reviewStates)
                .where(and(eq(reviewStates.ownerId, ownerId), eq(reviewStates.questionId, id))),
        ]);

        return c.json({
            question: {
                ...question,
                shared: question.ownerId === CATALOG_OWNER_ID,
                timesAnswered: review?.reps ?? 0,
                timesCorrect: review?.timesCorrect ?? 0,
                totalTimeMs: review?.totalTimeMs ?? 0,
                labels: labelMap.get(id) ?? [],
                note: note?.body ?? null,
                bookmarked: Boolean(bookmark),
                review: review ?? null,
            },
        });
    })

    .patch('/:id', zValidator('param', idParam), zValidator('json', questionUpdateSchema), async (c) => {
        const ownerId = c.get('user').id;
        const { id } = c.req.valid('param');
        const { labelIds, ...patch } = c.req.valid('json');
        const scope = await writableContent(questions.ownerId, ownerId);

        const updated = await db.transaction(async (tx) => {
            const [question] = await tx
                .update(questions)
                .set({ ...patch, updatedAt: new Date() })
                .where(and(eq(questions.id, id), scope))
                .returning();

            if (!question) throw new HTTPException(404, { message: 'Question not found' });

            if (labelIds) {
                await tx.delete(questionLabels).where(eq(questionLabels.questionId, id));
                if (labelIds.length) {
                    const owned = await tx
                        .select({ id: labels.id })
                        .from(labels)
                        .where(and(eq(labels.ownerId, question.ownerId), inArray(labels.id, labelIds)));
                    if (owned.length) {
                        await tx
                            .insert(questionLabels)
                            .values(owned.map((l) => ({ questionId: id, labelId: l.id })))
                            .onConflictDoNothing();
                    }
                }
            }

            return question;
        });

        return c.json({ question: updated });
    })

    .delete('/:id', zValidator('param', idParam), async (c) => {
        const ownerId = c.get('user').id;
        const { id } = c.req.valid('param');
        const scope = await writableContent(questions.ownerId, ownerId);
        const deleted = await db
            .delete(questions)
            .where(and(eq(questions.id, id), scope))
            .returning({ id: questions.id });

        if (!deleted.length) throw new HTTPException(404, { message: 'Question not found' });
        return c.json({ ok: true });
    })

    .put('/:id/bookmark', zValidator('param', idParam), async (c) => {
        const ownerId = c.get('user').id;
        const { id } = c.req.valid('param');

        const removed = await db
            .delete(bookmarks)
            .where(and(eq(bookmarks.ownerId, ownerId), eq(bookmarks.questionId, id)))
            .returning({ questionId: bookmarks.questionId });

        if (removed.length) return c.json({ bookmarked: false });

        const [owned] = await db
            .select({ id: questions.id })
            .from(questions)
            .where(and(eq(questions.id, id), visibleContent(questions.ownerId, ownerId)));

        if (!owned) throw new HTTPException(404, { message: 'Question not found' });

        await db.insert(bookmarks).values({ ownerId, questionId: id }).onConflictDoNothing();
        return c.json({ bookmarked: true });
    })

    .put('/:id/note', zValidator('param', idParam), zValidator('json', noteUpsertSchema), async (c) => {
        const ownerId = c.get('user').id;
        const { id } = c.req.valid('param');
        const { body } = c.req.valid('json');
        const [visible] = await db.select({ id: questions.id }).from(questions)
            .where(and(eq(questions.id, id), visibleContent(questions.ownerId, ownerId)));
        if (!visible) throw new HTTPException(404, { message: 'Question not found' });

        if (!body.trim()) {
            await db
                .delete(questionNotes)
                .where(and(eq(questionNotes.ownerId, ownerId), eq(questionNotes.questionId, id)));
            return c.json({ note: null });
        }

        const [note] = await db
            .insert(questionNotes)
            .values({ ownerId, questionId: id, body })
            .onConflictDoUpdate({
                target: [questionNotes.ownerId, questionNotes.questionId],
                set: { body, updatedAt: new Date() },
            })
            .returning();

        return c.json({ note: note?.body ?? null });
    });
