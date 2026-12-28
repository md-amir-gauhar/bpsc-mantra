import { zValidator } from '@hono/zod-validator';
import { and, asc, eq, ne, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { users } from '@mantra/db';
import { requireAdmin } from '../auth.ts';
import { db } from '../db.ts';
import { CATALOG_OWNER_ID } from '../lib/catalog.ts';
import { router } from '../router.ts';

export const adminRoute = router()
    .use('*', requireAdmin)
    .get('/', async (c) => {
        const admins = await db.select({ email: users.email }).from(users)
            .where(and(eq(users.isAdmin, true), ne(users.id, CATALOG_OWNER_ID)))
            .orderBy(asc(users.email));
        return c.json({ admins });
    })
    .patch('/', zValidator('json', z.object({
        email: z.string().trim().email().max(254).toLowerCase(),
        isAdmin: z.boolean(),
    })), async (c) => {
        const actor = c.get('user');
        const { email, isAdmin } = c.req.valid('json');

        await db.transaction(async (tx) => {
            // Serialize role changes and re-check the actor after acquiring the lock.
            await tx.execute(sql`select pg_advisory_xact_lock(742615030)`);
            const [current] = await tx.select({ isAdmin: users.isAdmin }).from(users).where(eq(users.id, actor.id));
            if (!current?.isAdmin) throw new HTTPException(403, { message: 'Catalog admin access is required' });
            if (email === actor.email && !isAdmin) {
                throw new HTTPException(400, { message: 'You cannot remove your own admin access' });
            }
            const [updated] = await tx.update(users).set({ isAdmin, updatedAt: new Date() })
                .where(and(eq(users.email, email), ne(users.id, CATALOG_OWNER_ID)))
                .returning({ id: users.id });
            if (!updated) throw new HTTPException(404, { message: 'That user must sign in before you can grant access' });
        });

        return c.json({ ok: true });
    });
