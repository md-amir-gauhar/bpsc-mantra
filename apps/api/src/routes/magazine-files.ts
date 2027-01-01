import { randomUUID } from 'node:crypto';
import { zValidator } from '@hono/zod-validator';
import { and, asc, eq, isNotNull, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { freeTries, magazineFileProgress, magazineFiles, magazines, type User } from '@mantra/db';
import { magazineFileSchema, magazinePageSchema } from '@mantra/shared';
import { db } from '../db.ts';
import { CATALOG_OWNER_ID, isCatalogAdmin, visibleContent } from '../lib/catalog.ts';
import { accessOf, takeFreeTry } from '../lib/plans.ts';
import { readLink, removeStored, storedFile, uploadLink } from '../lib/storage.ts';
import { router } from '../router.ts';

const idParam = z.object({ id: z.string().uuid() });
const notFound = () => new HTTPException(404, { message: 'File not found' });

const fileSummary = {
    id: magazineFiles.id,
    name: magazineFiles.name,
    type: magazineFiles.type,
    sizeBytes: magazineFiles.sizeBytes,
    ready: sql<boolean>`${magazineFiles.readyAt} IS NOT NULL`,
};
const lastPage = { page: sql<number>`coalesce(${magazineFileProgress.page}, 1)` };
const progressOf = (userId: string) =>
    and(eq(magazineFileProgress.fileId, magazineFiles.id), eq(magazineFileProgress.ownerId, userId));

/** A ready file in a month this learner can see, whether or not they may read it. */
async function visibleFile(id: string, userId: string) {
    const [file] = await db
        .select({ ...fileSummary, ...lastPage, key: magazineFiles.key })
        .from(magazineFiles)
        .innerJoin(magazines, eq(magazines.id, magazineFiles.magazineId))
        .leftJoin(magazineFileProgress, progressOf(userId))
        .where(and(eq(magazineFiles.id, id), isNotNull(magazineFiles.readyAt), visibleContent(magazines.ownerId, userId)));
    if (!file) throw notFound();
    return file;
}

/** One that is part of their plan, or the section they chose to read free. */
async function readableFile(id: string, user: User) {
    const file = await visibleFile(id, user.id);
    if (!accessOf(user).current_affairs && !(await isFreeSection(id, user.id))) {
        throw new HTTPException(402, { message: 'Reading this is part of the Current Affairs plan.' });
    }
    return file;
}

async function isFreeSection(fileId: string, ownerId: string): Promise<boolean> {
    const rows = await db
        .select({ kind: freeTries.kind })
        .from(freeTries)
        .where(and(eq(freeTries.ownerId, ownerId), eq(freeTries.fileId, fileId)));
    return rows.length > 0;
}

/** Mounted under /magazines. */
export const magazineFilesRoute = router()
    .get('/:id/files', zValidator('param', idParam), async (c) => {
        const userId = c.get('user').id;
        const { id } = c.req.valid('param');
        const [magazine] = await db
            .select({ id: magazines.id })
            .from(magazines)
            .where(and(eq(magazines.id, id), visibleContent(magazines.ownerId, userId)));
        if (!magazine) throw new HTTPException(404, { message: 'Magazine not found' });

        const files = await db
            .select({ ...fileSummary, ...lastPage })
            .from(magazineFiles)
            .leftJoin(magazineFileProgress, progressOf(userId))
            .where(
                and(
                    eq(magazineFiles.magazineId, id),
                    (await isCatalogAdmin(userId)) ? undefined : isNotNull(magazineFiles.readyAt),
                ),
            )
            .orderBy(asc(magazineFiles.createdAt));
        return c.json({ files });
    })

    .get('/files/:id/link', zValidator('param', idParam), async (c) => {
        const { key, ...file } = await readableFile(c.req.valid('param').id, c.get('user'));
        return c.json({ file, url: await readLink(key) });
    })

    /** Chooses this as the one section to read without a plan. */
    .post('/files/:id/free', zValidator('param', idParam), async (c) => {
        const user = c.get('user');
        const { id } = await visibleFile(c.req.valid('param').id, user.id);
        if (!accessOf(user).current_affairs && !(await isFreeSection(id, user.id))) {
            await db.transaction((tx) => takeFreeTry(tx, user, 'magazine', { fileId: id }));
        }
        return c.json({ ok: true });
    })

    .put('/files/:id/page', zValidator('param', idParam), zValidator('json', magazinePageSchema), async (c) => {
        const user = c.get('user');
        const ownerId = user.id;
        const { page } = c.req.valid('json');
        const file = await readableFile(c.req.valid('param').id, user);
        await db
            .insert(magazineFileProgress)
            .values({ ownerId, fileId: file.id, page })
            .onConflictDoUpdate({
                target: [magazineFileProgress.ownerId, magazineFileProgress.fileId],
                set: { page, updatedAt: new Date() },
            });
        return c.json({ ok: true });
    });

/** Mounted under /admin, which checks for an admin first. */
export const adminFilesRoute = router()
    /** The file goes from the browser straight to storage, so this only records it and hands out a link. */
    .post('/magazines/:id/files', zValidator('param', idParam), zValidator('json', magazineFileSchema), async (c) => {
        const { id: magazineId } = c.req.valid('param');
        const input = c.req.valid('json');
        const [magazine] = await db
            .select({ id: magazines.id })
            .from(magazines)
            .where(and(eq(magazines.id, magazineId), eq(magazines.ownerId, CATALOG_OWNER_ID)));
        if (!magazine) throw new HTTPException(404, { message: 'Magazine not found' });

        const id = randomUUID();
        const key = `magazines/${id}`;
        const uploadUrl = await uploadLink(key, input.type);
        const [file] = await db.insert(magazineFiles).values({ id, magazineId, key, ...input }).returning(fileSummary);
        return c.json({ file: file!, uploadUrl }, 201);
    })

    /** Learners see the file only after what arrived has been compared with what was announced. */
    .post('/files/:id/finish', zValidator('param', idParam), async (c) => {
        const where = eq(magazineFiles.id, c.req.valid('param').id);
        const [file] = await db.select().from(magazineFiles).where(where);
        if (!file) throw notFound();

        const stored = await storedFile(file.key);
        if (!stored) throw new HTTPException(409, { message: 'The upload did not arrive. Delete it and try again.' });
        if (stored.sizeBytes !== file.sizeBytes || stored.type !== file.type) {
            await db.delete(magazineFiles).where(where);
            await removeStored([file.key]);
            throw new HTTPException(400, { message: 'The uploaded file is damaged or not the file you chose. Try again.' });
        }

        const [ready] = await db
            .update(magazineFiles)
            .set({ readyAt: file.readyAt ?? new Date() })
            .where(where)
            .returning(fileSummary);
        if (!ready) throw notFound();
        return c.json({ file: ready });
    })

    .delete('/files/:id', zValidator('param', idParam), async (c) => {
        const [file] = await db
            .delete(magazineFiles)
            .where(eq(magazineFiles.id, c.req.valid('param').id))
            .returning({ key: magazineFiles.key });
        if (!file) throw notFound();
        await removeStored([file.key]);
        return c.json({ ok: true });
    });
