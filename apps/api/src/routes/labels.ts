import { zValidator } from '@hono/zod-validator';
import { and, asc, eq, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { labelGroups, labels, questionLabels } from '@mantra/db';
import { labelCreateSchema, labelGroupCreateSchema } from '@mantra/shared';
import { db } from '../db.ts';
import { router } from '../router.ts';
import { visibleContent } from '../lib/catalog.ts';

const idParam = z.object({ id: z.string().uuid() });

export const labelsRoute = router()
    /** The full facet tree the filter UI renders, with live question counts. */
    .get('/', async (c) => {
        const ownerId = c.get('user').id;

        const rows = await db
            .select({
                groupId: labelGroups.id,
                groupName: labelGroups.name,
                groupColor: labelGroups.color,
                ownerId: labelGroups.ownerId,
                position: labelGroups.position,
                labelId: labels.id,
                labelName: labels.name,
                labelColor: labels.color,
                parentId: labels.parentId,
                questionCount: sql<number>`(
          SELECT COUNT(*)::int FROM ${questionLabels}
          WHERE ${questionLabels.labelId} = ${labels.id}
        )`,
            })
            .from(labelGroups)
            .leftJoin(labels, eq(labels.groupId, labelGroups.id))
            .where(visibleContent(labelGroups.ownerId, ownerId))
            .orderBy(asc(labelGroups.position), asc(labelGroups.name), asc(labels.name));

        const groups = new Map<
            string,
            {
                id: string;
                name: string;
                color: string;
                readOnly: boolean;
                labels: { id: string; name: string; color: string | null; parentId: string | null; questionCount: number }[];
            }
        >();

        for (const row of rows) {
            let group = groups.get(row.groupId);
            if (!group) {
                group = { id: row.groupId, name: row.groupName, color: row.groupColor, readOnly: row.ownerId !== ownerId, labels: [] };
                groups.set(row.groupId, group);
            }
            if (row.labelId) {
                group.labels.push({
                    id: row.labelId,
                    name: row.labelName ?? '',
                    color: row.labelColor,
                    parentId: row.parentId,
                    questionCount: row.questionCount,
                });
            }
        }

        return c.json({ groups: [...groups.values()] });
    })

    .post('/groups', zValidator('json', labelGroupCreateSchema), async (c) => {
        const ownerId = c.get('user').id;
        const body = c.req.valid('json');

        const [group] = await db
            .insert(labelGroups)
            .values({ ownerId, name: body.name, ...(body.color ? { color: body.color } : {}) })
            .onConflictDoNothing({ target: [labelGroups.ownerId, labelGroups.name] })
            .returning();

        if (!group) throw new HTTPException(409, { message: 'A group with that name already exists' });
        return c.json({ group }, 201);
    })

    .post('/', zValidator('json', labelCreateSchema), async (c) => {
        const ownerId = c.get('user').id;
        const body = c.req.valid('json');

        const [group] = await db
            .select({ id: labelGroups.id })
            .from(labelGroups)
            .where(and(eq(labelGroups.id, body.groupId), eq(labelGroups.ownerId, ownerId)));

        if (!group) throw new HTTPException(404, { message: 'Label group not found' });

        const [label] = await db
            .insert(labels)
            .values({
                ownerId,
                groupId: body.groupId,
                name: body.name,
                ...(body.color ? { color: body.color } : {}),
            })
            .onConflictDoNothing({ target: [labels.groupId, labels.name] })
            .returning();

        if (!label) throw new HTTPException(409, { message: 'That label already exists in this group' });
        return c.json({ label }, 201);
    })

    .patch(
        '/:id',
        zValidator('param', idParam),
        zValidator('json', z.object({ name: z.string().trim().min(1).max(120).optional(), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional() })),
        async (c) => {
            const ownerId = c.get('user').id;
            const { id } = c.req.valid('param');
            const patch = c.req.valid('json');

            const [label] = await db
                .update(labels)
                .set(patch)
                .where(and(eq(labels.id, id), eq(labels.ownerId, ownerId)))
                .returning();

            if (!label) throw new HTTPException(404, { message: 'Label not found' });
            return c.json({ label });
        },
    )

    .delete('/:id', zValidator('param', idParam), async (c) => {
        const ownerId = c.get('user').id;
        const { id } = c.req.valid('param');
        const deleted = await db
            .delete(labels)
            .where(and(eq(labels.id, id), eq(labels.ownerId, ownerId)))
            .returning({ id: labels.id });

        if (!deleted.length) throw new HTTPException(404, { message: 'Label not found' });
        return c.json({ ok: true });
    })

    .delete('/groups/:id', zValidator('param', idParam), async (c) => {
        const ownerId = c.get('user').id;
        const { id } = c.req.valid('param');
        const deleted = await db
            .delete(labelGroups)
            .where(and(eq(labelGroups.id, id), eq(labelGroups.ownerId, ownerId)))
            .returning({ id: labelGroups.id });

        if (!deleted.length) throw new HTTPException(404, { message: 'Label group not found' });
        return c.json({ ok: true });
    });
