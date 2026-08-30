import { and, eq, inArray, sql } from 'drizzle-orm';
import webpush, { type PushSubscription } from 'web-push';
import { pushSubscriptions } from '@mantra/db';
import { db } from '../db.ts';
import { env, pushEnabled } from '../env.ts';

/** Gateways stop accepting a subscription for good once it's gone. */
const DEAD_STATUS = new Set([404, 410]);
const MAX_FAILURES = 3;

let configured = false;

function ensureConfigured() {
    if (configured || !pushEnabled) return;
    webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY!, env.VAPID_PRIVATE_KEY!);
    configured = true;
}

export interface PushPayload {
    title: string;
    body: string;
    /** Path the notification opens, relative to the web origin. */
    url?: string;
    /** Collapses older notifications of the same kind instead of stacking them. */
    tag?: string;
    renotify?: boolean;
    data?: Record<string, unknown>;
}

export interface DeliveryResult {
    sent: number;
    pruned: number;
}

export async function sendToUser(ownerId: string, payload: PushPayload): Promise<DeliveryResult> {
    if (!pushEnabled) return { sent: 0, pruned: 0 };
    ensureConfigured();

    const subscriptions = await db
        .select()
        .from(pushSubscriptions)
        .where(eq(pushSubscriptions.ownerId, ownerId));

    if (!subscriptions.length) return { sent: 0, pruned: 0 };

    const body = JSON.stringify(payload);
    const dead: string[] = [];
    const failed: string[] = [];
    let sent = 0;

    await Promise.all(
        subscriptions.map(async (row) => {
            const subscription: PushSubscription = {
                endpoint: row.endpoint,
                keys: { p256dh: row.p256dh, auth: row.auth },
            };

            try {
                await webpush.sendNotification(subscription, body, { TTL: 12 * 60 * 60 });
                sent += 1;
            } catch (error) {
                const status = (error as { statusCode?: number }).statusCode;
                if (status && DEAD_STATUS.has(status)) dead.push(row.id);
                else failed.push(row.id);
            }
        }),
    );

    if (dead.length) {
        await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, dead));
    }

    if (failed.length) {
        await db
            .update(pushSubscriptions)
            .set({ failureCount: sql`${pushSubscriptions.failureCount} + 1` })
            .where(inArray(pushSubscriptions.id, failed));

        await db
            .delete(pushSubscriptions)
            .where(
                and(
                    inArray(pushSubscriptions.id, failed),
                    sql`${pushSubscriptions.failureCount} >= ${MAX_FAILURES}`,
                ),
            );
    }

    if (sent) {
        const delivered = subscriptions
            .map((row) => row.id)
            .filter((id) => !dead.includes(id) && !failed.includes(id));

        await db
            .update(pushSubscriptions)
            .set({ failureCount: 0, lastUsedAt: new Date() })
            .where(inArray(pushSubscriptions.id, delivered));
    }

    return { sent, pruned: dead.length };
}
