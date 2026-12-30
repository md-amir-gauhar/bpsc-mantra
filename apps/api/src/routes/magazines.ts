import { zValidator } from '@hono/zod-validator';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { magazineFiles, magazineSrs, magazines } from '@mantra/db';
import { magazineCreateSchema, magazineUpdateSchema } from '@mantra/shared';
import { db } from '../db.ts';
import { createMagazine, magazineProgress, magazineReviewJoin } from '../lib/magazines.ts';
import { requireAdmin } from '../auth.ts';
import { CATALOG_OWNER_ID, visibleContent, writableContent } from '../lib/catalog.ts';
import { removeStored } from '../lib/storage.ts';
import { router } from '../router.ts';
import { magazineFilesRoute } from './magazine-files.ts';

const idParam = z.object({ id: z.string().uuid() });

const magazineSummary = (ownerId: string) => ({
    id: magazines.id,
    title: magazines.title,
    month: magazines.month,
    year: magazines.year,
    createdAt: magazines.createdAt,
    updatedAt: magazines.updatedAt,
    ...magazineProgress(ownerId),
});

export const magazinesRoute = router()
    .get('/', async (c) => {
        const ownerId = c.get('user').id;
        const rows = await db
            .select(magazineSummary(ownerId))
            .from(magazines)
            .leftJoin(magazineSrs, magazineReviewJoin(ownerId))
            .where(visibleContent(magazines.ownerId, ownerId))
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

    .post('/', requireAdmin, zValidator('json', magazineCreateSchema), async (c) => {
        const body = c.req.valid('json');
        const magazine = await db.transaction((tx) => createMagazine(tx, CATALOG_OWNER_ID, body));
        return c.json(
            {
                magazine: {
                    ...magazine,
                    shared: true,
                    box: 0,
                    lastReviewedAt: null,
                    nextDueAt: null,
                    questionCount: 0,
                    wrongCount: 0,
                    fileCount: 0,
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
            .select(magazineSummary(ownerId))
            .from(magazines)
            .leftJoin(magazineSrs, magazineReviewJoin(ownerId))
            .where(and(eq(magazines.id, id), visibleContent(magazines.ownerId, ownerId)));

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

        const scope = await writableContent(magazines.ownerId, ownerId);
        try {
            const [magazine] = await db
                .update(magazines)
                .set({ ...patch, updatedAt: new Date() })
                .where(and(eq(magazines.id, id), scope))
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
        const scope = await writableContent(magazines.ownerId, ownerId);
        const keys = await db.transaction(async (tx) => {
            const [magazine] = await tx
                .select({ id: magazines.id })
                .from(magazines)
                .where(and(eq(magazines.id, id), scope))
                .for('update');
            if (!magazine) throw new HTTPException(404, { message: 'Magazine not found' });
            const files = await tx.delete(magazineFiles).where(eq(magazineFiles.magazineId, id)).returning({ key: magazineFiles.key });
            await tx.delete(magazines).where(eq(magazines.id, id));
            return files.map(({ key }) => key);
        });
        await removeStored(keys);
        return c.json({ ok: true });
    })

    .route('/', magazineFilesRoute);
