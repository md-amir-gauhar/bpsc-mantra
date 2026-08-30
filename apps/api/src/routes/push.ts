import { zValidator } from '@hono/zod-validator';
import { and, eq, sql } from 'drizzle-orm';
import { pushSubscriptions } from '@mantra/db';
import { pushSubscribeSchema, pushUnsubscribeSchema } from '@mantra/shared';
import { db } from '../db.ts';
import { env, pushEnabled } from '../env.ts';
import { sendToUser } from '../lib/push.ts';
import { router } from '../router.ts';

export const pushRoute = router()
    .get('/key', (c) =>
        c.json({ enabled: pushEnabled, publicKey: pushEnabled ? env.VAPID_PUBLIC_KEY : null }),
    )

    .get('/subscriptions', async (c) => {
        const rows = await db
            .select({
                id: pushSubscriptions.id,
                userAgent: pushSubscriptions.userAgent,
                createdAt: pushSubscriptions.createdAt,
                lastUsedAt: pushSubscriptions.lastUsedAt,
            })
            .from(pushSubscriptions)
            .where(eq(pushSubscriptions.ownerId, c.get('user').id));

        return c.json({ subscriptions: rows });
    })

    .post('/subscribe', zValidator('json', pushSubscribeSchema), async (c) => {
        const ownerId = c.get('user').id;
        const body = c.req.valid('json');

        const [subscription] = await db
            .insert(pushSubscriptions)
            .values({
                ownerId,
                endpoint: body.endpoint,
                p256dh: body.keys.p256dh,
                auth: body.keys.auth,
                userAgent: body.userAgent ?? c.req.header('User-Agent') ?? null,
            })
            .onConflictDoUpdate({
                target: pushSubscriptions.endpoint,
                // Re-subscribing on a shared device must move the endpoint to the new owner.
                set: {
                    ownerId,
                    p256dh: sql`excluded.p256dh`,
                    auth: sql`excluded.auth`,
                    userAgent: sql`excluded.user_agent`,
                    failureCount: 0,
                },
            })
            .returning({ id: pushSubscriptions.id });

        return c.json({ id: subscription?.id ?? null }, 201);
    })

    .post('/unsubscribe', zValidator('json', pushUnsubscribeSchema), async (c) => {
        await db
            .delete(pushSubscriptions)
            .where(
                and(
                    eq(pushSubscriptions.ownerId, c.get('user').id),
                    eq(pushSubscriptions.endpoint, c.req.valid('json').endpoint),
                ),
            );

        return c.json({ ok: true });
    })

    .post('/test', async (c) => {
        const result = await sendToUser(c.get('user').id, {
            title: 'Reminders are on',
            body: "This is what your daily nudge will look like.",
            url: '/review',
            tag: 'test',
        });

        return c.json(result);
    });
