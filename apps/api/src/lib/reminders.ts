import { eq, sql } from 'drizzle-orm';
import { users } from '@mantra/db';
import { db } from '../db.ts';
import { env, pushEnabled } from '../env.ts';
import { sendToUser } from './push.ts';
import { CATALOG_OWNER_ID } from './catalog.ts';

/**
 * Sends the daily review digest and the evening streak nudge.
 *
 * Timezone maths happens in Postgres so a single query finds exactly the users
 * whose local clock has just reached their chosen hour, regardless of where the
 * server runs.
 */

const TICK_MS = 5 * 60_000;
const STREAK_NUDGE_HOUR = 21;

/** Everything the scheduler needs, computed in one round-trip. */
const localDate = sql`(now() AT TIME ZONE ${users.timezone})::date`;
const localHour = sql`extract(hour from (now() AT TIME ZONE ${users.timezone}))::int`;

interface DigestRow {
    id: string;
    displayName: string | null;
    dueCount: number;
    newCount: number;
    localDay: string;
}

async function sendDailyDigests(): Promise<number> {
    const rows = (await db.execute(sql`
    SELECT ${users.id} AS "id",
           ${users.displayName} AS "displayName",
           ${localDate} AS "localDay",
           (SELECT count(*)::int FROM review_states rs
             INNER JOIN questions q ON q.id = rs.question_id AND q.hidden_at IS NULL
             WHERE rs.owner_id = ${users.id} AND rs.due_at <= now()) AS "dueCount",
           (SELECT count(*)::int FROM questions q
             WHERE q.owner_id IN (${users.id}, ${CATALOG_OWNER_ID}) AND q.hidden_at IS NULL
               AND NOT EXISTS (SELECT 1 FROM review_states rs
                 WHERE rs.owner_id = ${users.id} AND rs.question_id = q.id)) AS "newCount"
      FROM ${users}
     WHERE ${users.remindersEnabled} AND ${users.blockedAt} IS NULL
       AND ${users.id} <> ${CATALOG_OWNER_ID}
       AND ${localHour} = ${users.reminderHour}
       AND (${users.lastRemindedOn} IS NULL OR ${users.lastRemindedOn} < ${localDate})
     LIMIT 500
  `)) as unknown as DigestRow[];

    let sent = 0;

    for (const row of rows) {
        const total = row.dueCount + row.newCount;
        if (total === 0) {
            // Nothing to do today, but still stamp the day so we don't re-check every tick.
            await stamp(row.id, 'last_reminded_on', row.localDay);
            continue;
        }

        const name = row.displayName?.split(' ')[0];
        const result = await sendToUser(row.id, {
            title: row.dueCount > 0 ? `${row.dueCount} questions due today` : `${row.newCount} new questions waiting`,
            body: row.dueCount > 0 && row.newCount > 0
                ? `Plus ${row.newCount} you haven't seen yet. ${name ? `Ready, ${name}?` : 'Ready?'}`
                : row.dueCount > 0
                    ? 'Revise them before starting anything new.'
                    : 'Try a few today.',
            url: row.dueCount > 0 ? '/review' : '/',
            tag: 'daily-digest',
            renotify: true,
        });

        await stamp(row.id, 'last_reminded_on', row.localDay);
        sent += result.sent;
    }

    return sent;
}

interface StreakRow {
    id: string;
    streakCount: number;
    localDay: string;
}

async function sendStreakNudges(): Promise<number> {
    const rows = (await db.execute(sql`
    SELECT ${users.id} AS "id",
           ${users.streakCount} AS "streakCount",
           ${localDate} AS "localDay"
      FROM ${users}
     WHERE ${users.streakNudgeEnabled} AND ${users.blockedAt} IS NULL
       AND ${users.streakCount} > 0
       AND ${localHour} = ${STREAK_NUDGE_HOUR}
       AND (${users.lastActiveOn} IS NULL OR ${users.lastActiveOn} < ${localDate})
       AND (${users.lastStreakNudgeOn} IS NULL OR ${users.lastStreakNudgeOn} < ${localDate})
     LIMIT 500
  `)) as unknown as StreakRow[];

    let sent = 0;

    for (const row of rows) {
        const result = await sendToUser(row.id, {
            title: `Your ${row.streakCount}-day streak ends at midnight`,
            body: 'Answer a question today to keep it going.',
            url: '/',
            tag: 'streak-nudge',
            renotify: true,
        });

        await stamp(row.id, 'last_streak_nudge_on', row.localDay);
        sent += result.sent;
    }

    return sent;
}

async function stamp(userId: string, column: 'last_reminded_on' | 'last_streak_nudge_on', day: string) {
    await db
        .update(users)
        .set(column === 'last_reminded_on' ? { lastRemindedOn: day } : { lastStreakNudgeOn: day })
        .where(eq(users.id, userId));
}

export async function runReminderTick(): Promise<{ digests: number; nudges: number }> {
    const digests = await sendDailyDigests();
    const nudges = await sendStreakNudges();
    return { digests, nudges };
}

export function startReminderScheduler() {
    if (!pushEnabled) {
        console.warn('  Web push is not configured (VAPID_* missing) — reminders are off.');
        return;
    }
    if (!env.ENABLE_REMINDER_SCHEDULER) return;

    const tick = async () => {
        try {
            const { digests, nudges } = await runReminderTick();
            if (digests || nudges) {
                console.log(`[reminders] ${digests} digests, ${nudges} streak nudges`);
            }
        } catch (error) {
            console.error('[reminders] tick failed', error);
        }
    };

    void tick();
    const handle = setInterval(tick, TICK_MS);
    handle.unref();
    console.log(`  Reminder scheduler running every ${TICK_MS / 60_000} minutes`);
}
