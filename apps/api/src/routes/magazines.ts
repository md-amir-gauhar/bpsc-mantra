import { zValidator } from '@hono/zod-validator';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { magazineSrs, magazines, questions } from '@mantra/db';
import { magazineCreateSchema, magazineUpdateSchema } from '@mantra/shared';
import { db } from '../db.ts';
import { createMagazine } from '../lib/magazines.ts';
import { router } from '../router.ts';

const idParam = z.object({ id: z.string().uuid() });

const magazineSummary = {
    id: magazines.id,
    title: magazines.title,
    month: magazines.month,
    year: magazines.year,
    createdAt: magazines.createdAt,
    updatedAt: magazines.updatedAt,
    box: magazineSrs.box,
    lastReviewedAt: magazineSrs.lastReviewedAt,
    nextDueAt: magazineSrs.nextDueAt,
    questionCount: sql<number>`(
        SELECT COUNT(*)::int FROM ${questions}
        WHERE ${questions.magazineId} = ${magazines.id}
    )`,
    wrongCount: sql<number>`(
        SELECT COUNT(*)::int FROM ${questions}
        WHERE ${questions.magazineId} = ${magazines.id}
          AND ${questions.timesAnswered} > 0
          AND ${questions.timesCorrect} < ${questions.timesAnswered}
    )`,
};

export const magazinesRoute = router()
    .get('/', async (c) => {
        const ownerId = c.get('user').id;
        const rows = await db
            .select(magazineSummary)
            .from(magazines)
            .leftJoin(magazineSrs, eq(magazineSrs.magazineId, magazines.id))
            .where(eq(magazines.ownerId, ownerId))
            .orderBy(
                desc(sql`${magazineSrs.nextDueAt} IS NOT NULL AND ${magazineSrs.nextDueAt} <= now()`),
                desc(magazines.year),
                desc(magazines.month),
                asc(magazines.title),
            );

        return c.json({
            magazines: rows.map((row) => ({
                ...row,
                box: row.box ?? 0,
                due: row.nextDueAt ? row.nextDueAt.getTime() <= Date.now() : true,
            })),
        });
    })

    .post('/', zValidator('json', magazineCreateSchema), async (c) => {
        const ownerId = c.get('user').id;
        const body = c.req.valid('json');
        const magazine = await db.transaction((tx) => createMagazine(tx, ownerId, body));
        return c.json(
            {
                magazine: {
                    ...magazine,
                    box: 0,
                    lastReviewedAt: null,
                    nextDueAt: magazine.createdAt,
                    questionCount: 0,
                    wrongCount: 0,
                    due: true,
                },
            },
            201,
        );
    })

    .get('/:id', zValidator('param', idParam), async (c) => {
        const ownerId = c.get('user').id;
        const { id } = c.req.valid('param');
        const [row] = await db
            .select(magazineSummary)
            .from(magazines)
            .leftJoin(magazineSrs, eq(magazineSrs.magazineId, magazines.id))
            .where(and(eq(magazines.id, id), eq(magazines.ownerId, ownerId)));

        if (!row) throw new HTTPException(404, { message: 'Magazine not found' });
        return c.json({
            magazine: {
                ...row,
                box: row.box ?? 0,
                due: row.nextDueAt ? row.nextDueAt.getTime() <= Date.now() : true,
            },
        });
    })

    .patch('/:id', zValidator('param', idParam), zValidator('json', magazineUpdateSchema), async (c) => {
        const ownerId = c.get('user').id;
        const { id } = c.req.valid('param');
        const patch = c.req.valid('json');

        if (!Object.keys(patch).length) throw new HTTPException(400, { message: 'Nothing to update' });

        try {
            const [magazine] = await db
                .update(magazines)
                .set({ ...patch, updatedAt: new Date() })
                .where(and(eq(magazines.id, id), eq(magazines.ownerId, ownerId)))
                .returning();

            if (!magazine) throw new HTTPException(404, { message: 'Magazine not found' });
            return c.json({ magazine });
        } catch (error) {
            if (error instanceof HTTPException) throw error;
            throw new HTTPException(409, { message: 'A magazine with that title already exists for this month' });
        }
    })

    .delete('/:id', zValidator('param', idParam), async (c) => {
        const ownerId = c.get('user').id;
        const { id } = c.req.valid('param');
        const deleted = await db
            .delete(magazines)
            .where(and(eq(magazines.id, id), eq(magazines.ownerId, ownerId)))
            .returning({ id: magazines.id });

        if (!deleted.length) throw new HTTPException(404, { message: 'Magazine not found' });
        return c.json({ ok: true });
    });
