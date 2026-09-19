import { and, desc, eq, gt, sql } from 'drizzle-orm';
import {
    attemptAnswers,
    attempts,
    dailyActivity,
    labelGroups,
    labels,
    magazineSrs,
    magazines,
    questionLabels,
    questions,
    reviewStates,
} from '@mantra/db';
import { db } from '../db.ts';
import { formatDay } from '../lib/review.ts';
import { router } from '../router.ts';

export const statsRoute = router()
    /** Everything the dashboard needs in one round-trip. */
    .get('/dashboard', async (c) => {
        const user = c.get('user');
        const ownerId = user.id;
        const today = formatDay(new Date(), user.timezone);

        const [
            [bank],
            [due],
            [todayRow],
            heatmap,
            recentAttempts,
            labelMastery,
            trend,
            [inProgress],
            magazineRows,
        ] = await Promise.all([
            db
                .select({
                    totalQuestions: sql<number>`count(*)::int`,
                    attempted: sql<number>`count(*) FILTER (WHERE ${questions.timesAnswered} > 0)::int`,
                    mastered: sql<number>`count(*) FILTER (WHERE ${questions.timesAnswered} > 0 AND ${questions.timesCorrect} = ${questions.timesAnswered})::int`,
                })
                .from(questions)
                .where(eq(questions.ownerId, ownerId)),

            db
                .select({
                    dueNow: sql<number>`count(*) FILTER (WHERE ${reviewStates.dueAt} <= now())::int`,
                    learning: sql<number>`count(*) FILTER (WHERE ${reviewStates.state} = 'learning')::int`,
                    inReview: sql<number>`count(*) FILTER (WHERE ${reviewStates.state} = 'review')::int`,
                    leeches: sql<number>`count(*) FILTER (WHERE ${reviewStates.state} = 'leech')::int`,
                })
                .from(reviewStates)
                .where(eq(reviewStates.ownerId, ownerId)),

            db
                .select()
                .from(dailyActivity)
                .where(and(eq(dailyActivity.ownerId, ownerId), eq(dailyActivity.day, today))),

            db
                .select({
                    day: dailyActivity.day,
                    questionsAnswered: dailyActivity.questionsAnswered,
                    correctCount: dailyActivity.correctCount,
                })
                .from(dailyActivity)
                .where(
                    and(
                        eq(dailyActivity.ownerId, ownerId),
                        sql`${dailyActivity.day} >= current_date - interval '180 days'`,
                    ),
                )
                .orderBy(dailyActivity.day),

            db
                .select({
                    id: attempts.id,
                    testTitle: attempts.testTitle,
                    percentage: attempts.percentage,
                    accuracy: attempts.accuracy,
                    correctCount: attempts.correctCount,
                    wrongCount: attempts.wrongCount,
                    skippedCount: attempts.skippedCount,
                    submittedAt: attempts.submittedAt,
                    durationMs: attempts.durationMs,
                })
                .from(attempts)
                .where(and(eq(attempts.ownerId, ownerId), eq(attempts.state, 'submitted')))
                .orderBy(desc(attempts.submittedAt))
                .limit(8),

            // Accuracy per label — drives the "weakest areas" grid.
            db
                .select({
                    labelId: labels.id,
                    label: labels.name,
                    group: labelGroups.name,
                    color: labelGroups.color,
                    total: sql<number>`count(*)::int`,
                    attempted: sql<number>`count(*) FILTER (WHERE ${questions.timesAnswered} > 0)::int`,
                    accuracy: sql<number>`COALESCE(SUM(${questions.timesCorrect})::float / NULLIF(SUM(${questions.timesAnswered}), 0), 0)`,
                })
                .from(questionLabels)
                .innerJoin(labels, eq(labels.id, questionLabels.labelId))
                .innerJoin(labelGroups, eq(labelGroups.id, labels.groupId))
                .innerJoin(questions, eq(questions.id, questionLabels.questionId))
                .where(eq(labels.ownerId, ownerId))
                .groupBy(labels.id, labels.name, labelGroups.name, labelGroups.color)
                .orderBy(sql`3 ASC`)
                .limit(60),

            db
                .select({
                    day: sql<string>`to_char(${attempts.submittedAt}, 'YYYY-MM-DD')`,
                    percentage: sql<number>`avg(${attempts.percentage})::float`,
                    attempts: sql<number>`count(*)::int`,
                })
                .from(attempts)
                .where(
                    and(
                        eq(attempts.ownerId, ownerId),
                        eq(attempts.state, 'submitted'),
                        sql`${attempts.submittedAt} >= now() - interval '60 days'`,
                    ),
                )
                .groupBy(sql`1`)
                .orderBy(sql`1`),

            db
                .select({
                    id: attempts.id,
                    testTitle: attempts.testTitle,
                    startedAt: attempts.startedAt,
                    questionCount: sql<number>`jsonb_array_length(${attempts.questionOrder})`,
                })
                .from(attempts)
                .where(and(eq(attempts.ownerId, ownerId), eq(attempts.state, 'in_progress')))
                .orderBy(desc(attempts.startedAt))
                .limit(1),

            db
                .select({
                    id: magazines.id,
                    title: magazines.title,
                    month: magazines.month,
                    year: magazines.year,
                    box: magazineSrs.box,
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
                })
                .from(magazines)
                .leftJoin(magazineSrs, eq(magazineSrs.magazineId, magazines.id))
                .where(eq(magazines.ownerId, ownerId))
                .orderBy(
                    desc(sql`${magazineSrs.nextDueAt} IS NOT NULL AND ${magazineSrs.nextDueAt} <= now()`),
                    desc(magazines.year),
                    desc(magazines.month),
                )
                .limit(24),
        ]);

        const bankTotals = bank ?? { totalQuestions: 0, attempted: 0, mastered: 0 };
        const reviewTotals = due ?? { dueNow: 0, learning: 0, inReview: 0, leeches: 0 };

        return c.json({
            user: {
                displayName: user.displayName,
                photoUrl: user.photoUrl,
                streak: user.streakCount,
                longestStreak: user.longestStreak,
                dailyGoal: user.dailyGoal,
                examDate: user.examDate,
                timezone: user.timezone,
            },
            bank: bankTotals,
            review: {
                ...reviewTotals,
                // The queue serves unseen questions too, so count them here or the
                // badge disagrees with what the review page actually shows.
                newCards: bankTotals.totalQuestions - bankTotals.attempted,
            },
            today: {
                questionsAnswered: todayRow?.questionsAnswered ?? 0,
                correctCount: todayRow?.correctCount ?? 0,
                reviewsDone: todayRow?.reviewsDone ?? 0,
                timeSpentMs: todayRow?.timeSpentMs ?? 0,
            },
            heatmap,
            recentAttempts,
            labelMastery,
            trend,
            resumable: inProgress ?? null,
            magazines: magazineRows.map((row) => ({
                ...row,
                box: row.box ?? 0,
                due: row.nextDueAt ? row.nextDueAt.getTime() <= Date.now() : true,
            })),
        });
    })

    /** Speed vs accuracy — finds the "fast but wrong" traps. */
    .get('/timing', async (c) => {
        const ownerId = c.get('user').id;

        const rows = await db
            .select({
                questionId: questions.id,
                stem: questions.stem,
                avgTimeMs: sql<number>`(${questions.totalTimeMs}::float / NULLIF(${questions.timesAnswered}, 0))`,
                accuracy: sql<number>`(${questions.timesCorrect}::float / NULLIF(${questions.timesAnswered}, 0))`,
                timesAnswered: questions.timesAnswered,
            })
            .from(questions)
            .where(and(eq(questions.ownerId, ownerId), gt(questions.timesAnswered, 0)))
            .orderBy(desc(questions.timesAnswered))
            .limit(500);

        return c.json({ points: rows });
    })

    /** Per-question history for the solution screen. */
    .get('/history', async (c) => {
        const ownerId = c.get('user').id;

        const rows = await db
            .select({
                attemptId: attemptAnswers.attemptId,
                questionId: attemptAnswers.questionId,
                isCorrect: attemptAnswers.isCorrect,
                timeSpentMs: attemptAnswers.timeSpentMs,
                answeredAt: attemptAnswers.answeredAt,
            })
            .from(attemptAnswers)
            .innerJoin(attempts, eq(attempts.id, attemptAnswers.attemptId))
            .where(eq(attempts.ownerId, ownerId))
            .orderBy(desc(attemptAnswers.answeredAt))
            .limit(200);

        return c.json({ history: rows });
    });
