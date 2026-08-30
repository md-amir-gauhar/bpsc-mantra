import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Transaction } from '@mantra/db';
import { dailyActivity, questions, reviewLogs, reviewStates, users } from '@mantra/db';
import {
    DAY_MS,
    gradeFromOutcome,
    newCard,
    schedule,
    type ReviewCard,
    type ReviewGrade,
} from '@mantra/shared';

export interface Outcome {
    questionId: string;
    isCorrect: boolean;
    timeSpentMs: number;
    guessed?: boolean;
}

export interface RecordedReview {
    questionId: string;
    grade: ReviewGrade;
    intervalDays: number;
    dueAt: Date;
    state: ReviewCard['state'];
}

/**
 * Single write path for everything that touches memory: attempts, review
 * sessions and flash drills all funnel through here so stats, streaks and the
 * schedule can never drift apart.
 */
export async function recordOutcomes(
    tx: Transaction,
    ownerId: string,
    outcomes: Outcome[],
    source: 'attempt' | 'review' | 'flash',
    options: { now?: Date; examDate?: Date | null } = {},
): Promise<RecordedReview[]> {
    if (!outcomes.length) return [];

    const now = options.now ?? new Date();
    const questionIds = [...new Set(outcomes.map((o) => o.questionId))];

    const [existingStates, stats] = await Promise.all([
        tx
            .select()
            .from(reviewStates)
            .where(and(eq(reviewStates.ownerId, ownerId), inArray(reviewStates.questionId, questionIds))),
        tx
            .select({
                id: questions.id,
                timesAnswered: questions.timesAnswered,
                totalTimeMs: questions.totalTimeMs,
            })
            .from(questions)
            .where(and(eq(questions.ownerId, ownerId), inArray(questions.id, questionIds))),
    ]);

    const ownedIds = new Set(stats.map((s) => s.id));
    const stateByQuestion = new Map(existingStates.map((s) => [s.questionId, s]));
    const medianByQuestion = new Map(
        stats.map((s) => [s.id, s.timesAnswered > 0 ? s.totalTimeMs / s.timesAnswered : null]),
    );

    const results: RecordedReview[] = [];
    const stateRows: (typeof reviewStates.$inferInsert)[] = [];
    const logRows: (typeof reviewLogs.$inferInsert)[] = [];
    const statUpdates: { id: string; correct: number; timeMs: number }[] = [];

    for (const outcome of outcomes) {
        // Silently ignore ids the caller doesn't own rather than leaking their existence.
        if (!ownedIds.has(outcome.questionId)) continue;

        const existing = stateByQuestion.get(outcome.questionId);
        const card: ReviewCard = existing
            ? {
                rung: existing.rung,
                ease: existing.ease,
                intervalDays: existing.intervalDays,
                reps: existing.reps,
                lapses: existing.lapses,
                state: existing.state,
                dueAt: existing.dueAt,
                lastReviewedAt: existing.lastReviewedAt,
            }
            : newCard(now);

        const grade = gradeFromOutcome({
            isCorrect: outcome.isCorrect,
            timeSpentMs: outcome.timeSpentMs,
            medianTimeMs: medianByQuestion.get(outcome.questionId) ?? null,
            guessed: outcome.guessed ?? false,
        });

        const { card: next } = schedule(card, grade, { now, examDate: options.examDate ?? null });

        const elapsedDays = card.lastReviewedAt
            ? (now.getTime() - card.lastReviewedAt.getTime()) / DAY_MS
            : 0;

        stateRows.push({
            ownerId,
            questionId: outcome.questionId,
            rung: next.rung,
            ease: next.ease,
            intervalDays: next.intervalDays,
            reps: next.reps,
            lapses: next.lapses,
            state: next.state,
            dueAt: next.dueAt,
            lastReviewedAt: now,
            updatedAt: now,
        });

        logRows.push({
            ownerId,
            questionId: outcome.questionId,
            grade,
            isCorrect: outcome.isCorrect,
            source,
            elapsedDays: Math.round(elapsedDays * 100) / 100,
            intervalBefore: card.intervalDays,
            intervalAfter: next.intervalDays,
            easeAfter: next.ease,
            timeSpentMs: outcome.timeSpentMs,
            reviewedAt: now,
        });

        statUpdates.push({
            id: outcome.questionId,
            correct: outcome.isCorrect ? 1 : 0,
            timeMs: outcome.timeSpentMs,
        });

        results.push({
            questionId: outcome.questionId,
            grade,
            intervalDays: next.intervalDays,
            dueAt: next.dueAt,
            state: next.state,
        });
    }

    if (!results.length) return [];

    await tx
        .insert(reviewStates)
        .values(stateRows)
        .onConflictDoUpdate({
            target: [reviewStates.ownerId, reviewStates.questionId],
            set: {
                rung: sql`excluded.rung`,
                ease: sql`excluded.ease`,
                intervalDays: sql`excluded.interval_days`,
                reps: sql`excluded.reps`,
                lapses: sql`excluded.lapses`,
                state: sql`excluded.state`,
                dueAt: sql`excluded.due_at`,
                lastReviewedAt: sql`excluded.last_reviewed_at`,
                updatedAt: sql`excluded.updated_at`,
            },
        });

    await tx.insert(reviewLogs).values(logRows);

    // One statement instead of N round-trips for the per-question counters.
    const values = sql.join(
        statUpdates.map((u) => sql`(${u.id}::uuid, ${u.correct}::int, ${u.timeMs}::bigint)`),
        sql`, `,
    );
    await tx.execute(sql`
    UPDATE ${questions} AS q
    SET times_answered = q.times_answered + 1,
        times_correct = q.times_correct + v.correct,
        total_time_ms = q.total_time_ms + v.time_ms,
        updated_at = now()
    FROM (VALUES ${values}) AS v(id, correct, time_ms)
    WHERE q.id = v.id AND q.owner_id = ${ownerId}::uuid
  `);

    await recordActivity(tx, ownerId, {
        now,
        questionsAnswered: results.length,
        correctCount: results.filter((r) => r.grade !== 'again').length,
        reviewsDone: source === 'attempt' ? 0 : results.length,
        timeSpentMs: outcomes.reduce((sum, o) => sum + o.timeSpentMs, 0),
    });

    return results;
}

interface ActivityDelta {
    now: Date;
    questionsAnswered: number;
    correctCount: number;
    reviewsDone: number;
    timeSpentMs: number;
}

/** Rolls up the heatmap row and advances the streak in the same round-trip. */
export async function recordActivity(tx: Transaction, ownerId: string, delta: ActivityDelta) {
    const [user] = await tx
        .select({ timezone: users.timezone, lastActiveOn: users.lastActiveOn, streak: users.streakCount, longest: users.longestStreak })
        .from(users)
        .where(eq(users.id, ownerId));

    const today = formatDay(delta.now, user?.timezone ?? 'Asia/Kolkata');

    await tx
        .insert(dailyActivity)
        .values({
            ownerId,
            day: today,
            questionsAnswered: delta.questionsAnswered,
            correctCount: delta.correctCount,
            reviewsDone: delta.reviewsDone,
            timeSpentMs: delta.timeSpentMs,
        })
        .onConflictDoUpdate({
            target: [dailyActivity.ownerId, dailyActivity.day],
            set: {
                questionsAnswered: sql`${dailyActivity.questionsAnswered} + excluded.questions_answered`,
                correctCount: sql`${dailyActivity.correctCount} + excluded.correct_count`,
                reviewsDone: sql`${dailyActivity.reviewsDone} + excluded.reviews_done`,
                timeSpentMs: sql`${dailyActivity.timeSpentMs} + excluded.time_spent_ms`,
            },
        });

    if (!user || user.lastActiveOn === today) return;

    const yesterday = formatDay(new Date(delta.now.getTime() - DAY_MS), user.timezone);
    const streak = user.lastActiveOn === yesterday ? user.streak + 1 : 1;

    await tx
        .update(users)
        .set({
            lastActiveOn: today,
            streakCount: streak,
            longestStreak: Math.max(streak, user.longest),
            updatedAt: delta.now,
        })
        .where(eq(users.id, ownerId));
}

/** `YYYY-MM-DD` in the learner's own timezone, so streaks break at their midnight. */
export function formatDay(date: Date, timeZone: string): string {
    try {
        return new Intl.DateTimeFormat('en-CA', {
            timeZone,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).format(date);
    } catch {
        return date.toISOString().slice(0, 10);
    }
}
