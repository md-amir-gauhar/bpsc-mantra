import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Transaction } from '@mantra/db';
import { dailyActivity, questions, reviewLogs, reviewStates, users } from '@mantra/db';
import {
    DAY_MS,
    formatDay,
    newCard,
    recallFromOutcome,
    schedule,
    type Confidence,
    type ReviewCard,
    type ReviewGrade,
} from '@mantra/shared';
import { visibleContent } from './catalog.ts';

export interface Outcome {
    questionId: string;
    isCorrect: boolean;
    timeSpentMs: number;
    /** The learner's own rating, when they were asked for one. */
    confidence?: Confidence;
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
    options: { now?: Date; examDate: string | null; timeZone: string },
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
                questionType: questions.questionType,
            })
            .from(questions)
            .where(and(visibleContent(questions.ownerId, ownerId), inArray(questions.id, questionIds))),
    ]);

    const ownedIds = new Set(stats.map((s) => s.id));
    const gsIds = new Set(stats.filter((s) => s.questionType).map((s) => s.id));
    const stateByQuestion = new Map(existingStates.map((s) => [s.questionId, s]));
    const medianByQuestion = new Map(
        existingStates.map((s) => [s.questionId, s.reps > 0 ? s.totalTimeMs / s.reps : null]),
    );

    const results: RecordedReview[] = [];
    const stateRows: (typeof reviewStates.$inferInsert)[] = [];
    const logRows: (typeof reviewLogs.$inferInsert)[] = [];

    for (const outcome of outcomes) {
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

        const recall = recallFromOutcome({
            isCorrect: outcome.isCorrect,
            timeSpentMs: outcome.timeSpentMs,
            medianTimeMs: medianByQuestion.get(outcome.questionId) ?? null,
            confidence: outcome.confidence,
        });

        const { card: next, grade } = schedule(card, recall, {
            now,
            examDate: options.examDate,
            timeZone: options.timeZone,
        });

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
            timesCorrect: outcome.isCorrect ? 1 : 0,
            totalTimeMs: outcome.timeSpentMs,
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
            confidence: outcome.isCorrect ? outcome.confidence : null,
            elapsedDays: Math.round(elapsedDays * 100) / 100,
            intervalBefore: card.intervalDays,
            intervalAfter: next.intervalDays,
            easeAfter: next.ease,
            timeSpentMs: outcome.timeSpentMs,
            reviewedAt: now,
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
                reps: sql`${reviewStates.reps} + 1`,
                timesCorrect: sql`${reviewStates.timesCorrect} + excluded.times_correct`,
                totalTimeMs: sql`${reviewStates.totalTimeMs} + excluded.total_time_ms`,
                lapses: sql`excluded.lapses`,
                state: sql`excluded.state`,
                dueAt: sql`excluded.due_at`,
                lastReviewedAt: sql`excluded.last_reviewed_at`,
                updatedAt: sql`excluded.updated_at`,
            },
        });

    await tx.insert(reviewLogs).values(logRows);

    const gsAnswered = results.filter((r) => gsIds.has(r.questionId)).length;
    await recordActivity(tx, ownerId, {
        now,
        questionsAnswered: results.length,
        correctCount: results.filter((r) => r.grade !== 'again').length,
        reviewsDone: source === 'attempt' ? 0 : results.length,
        gsAnswered,
        gsReviewsDone: source === 'attempt' ? 0 : gsAnswered,
        timeSpentMs: outcomes.reduce((sum, o) => sum + o.timeSpentMs, 0),
    });

    return results;
}

interface ActivityDelta {
    now: Date;
    questionsAnswered: number;
    correctCount: number;
    reviewsDone: number;
    gsAnswered: number;
    gsReviewsDone: number;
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
            gsAnswered: delta.gsAnswered,
            gsReviewsDone: delta.gsReviewsDone,
            timeSpentMs: delta.timeSpentMs,
        })
        .onConflictDoUpdate({
            target: [dailyActivity.ownerId, dailyActivity.day],
            set: {
                questionsAnswered: sql`${dailyActivity.questionsAnswered} + excluded.questions_answered`,
                correctCount: sql`${dailyActivity.correctCount} + excluded.correct_count`,
                reviewsDone: sql`${dailyActivity.reviewsDone} + excluded.reviews_done`,
                gsAnswered: sql`${dailyActivity.gsAnswered} + excluded.gs_answered`,
                gsReviewsDone: sql`${dailyActivity.gsReviewsDone} + excluded.gs_reviews_done`,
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
