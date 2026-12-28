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
import { formatDay } from '@mantra/shared';
import { db } from '../db.ts';
import { router } from '../router.ts';
import { visibleContent } from '../lib/catalog.ts';
import { learnerReviewJoin, timesAnswered, timesCorrect, totalTimeMs } from '../lib/questions.ts';
import { magazineProgress, magazineReviewJoin } from '../lib/magazines.ts';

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
            [lastTimed],
        ] = await Promise.all([
            db
                .select({
                    totalQuestions: sql<number>`count(*)::int`,
                    attempted: sql<number>`count(*) FILTER (WHERE ${timesAnswered} > 0)::int`,
                    mastered: sql<number>`count(*) FILTER (WHERE ${timesAnswered} > 0 AND ${timesCorrect} = ${timesAnswered})::int`,
                })
                .from(questions)
                .leftJoin(reviewStates, learnerReviewJoin(ownerId))
                .where(visibleContent(questions.ownerId, ownerId)),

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
                    attempted: sql<number>`count(*) FILTER (WHERE ${timesAnswered} > 0)::int`,
                    accuracy: sql<number>`COALESCE(SUM(${timesCorrect})::float / NULLIF(SUM(${timesAnswered}), 0), 0)`,
                })
                .from(questionLabels)
                .innerJoin(labels, eq(labels.id, questionLabels.labelId))
                .innerJoin(labelGroups, eq(labelGroups.id, labels.groupId))
                .innerJoin(questions, eq(questions.id, questionLabels.questionId))
                .leftJoin(reviewStates, learnerReviewJoin(ownerId))
                .where(and(visibleContent(labels.ownerId, ownerId), visibleContent(questions.ownerId, ownerId)))
                .groupBy(labels.id, labels.name, labelGroups.name, labelGroups.color)
                .orderBy(sql`3 ASC`)
                .limit(60),

            db
                .select({
                    day: sql<string>`to_char(${attempts.submittedAt} AT TIME ZONE ${user.timezone}, 'YYYY-MM-DD')`,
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
                    ...magazineProgress(ownerId),
                })
                .from(magazines)
                .leftJoin(magazineSrs, magazineReviewJoin(ownerId))
                .where(visibleContent(magazines.ownerId, ownerId))
                .orderBy(
                    desc(sql`${magazineSrs.nextDueAt} IS NOT NULL AND ${magazineSrs.nextDueAt} <= now()`),
                    desc(magazines.year),
                    desc(magazines.month),
                )
                .limit(24),

            db
                .select({ submittedAt: attempts.submittedAt })
                .from(attempts)
                .where(and(eq(attempts.ownerId, ownerId), eq(attempts.state, 'submitted'), eq(attempts.mode, 'exam')))
                .orderBy(desc(attempts.submittedAt))
                .limit(1),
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
                reviewDailyCap: user.reviewDailyCap,
                targetExam: user.targetExam,
                examDate: user.examDate,
                createdAt: user.createdAt,
                timezone: user.timezone,
            },
            bank: bankTotals,
            review: {
                ...reviewTotals,
                // Never answered, so not in the revision queue; Home offers them separately.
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
            lastTimedTestAt: lastTimed?.submittedAt ?? null,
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
                avgTimeMs: sql<number>`(${totalTimeMs} / NULLIF(${timesAnswered}, 0))`,
                accuracy: sql<number>`(${timesCorrect}::float / NULLIF(${timesAnswered}, 0))`,
                timesAnswered,
            })
            .from(questions)
            .leftJoin(reviewStates, learnerReviewJoin(ownerId))
            .where(and(visibleContent(questions.ownerId, ownerId), gt(timesAnswered, 0)))
            .orderBy(desc(timesAnswered))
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
