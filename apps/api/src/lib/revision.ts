import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import {
    dailyActivity,
    labelGroups,
    labels,
    questionLabels,
    questionNotes,
    questions,
    reviewLogs,
    reviewStates,
    type User,
} from '@mantra/db';
import {
    DEFAULT_MEDIAN_MS,
    formatDay,
    previewIntervals,
    revisionReason,
    startOfDay,
    WEAK_TOPIC,
} from '@mantra/shared';
import { db } from '../db.ts';
import { visibleContent } from './catalog.ts';
import { learnerReviewJoin } from './questions.ts';

const SESSION_SIZE = 50;
/** One question left open for an hour should not inflate the time estimate. */
const MAX_ANSWER_MS = 120_000;

/** A question's Topic label, or its Subject label when it has no topic. */
const topicId = sql<string | null>`(
    SELECT ${labels.id} FROM ${questionLabels}
    INNER JOIN ${labels} ON ${labels.id} = ${questionLabels.labelId}
    INNER JOIN ${labelGroups} ON ${labelGroups.id} = ${labels.groupId}
    WHERE ${questionLabels.questionId} = ${questions.id} AND lower(${labelGroups.name}) IN ('topic', 'subject')
    ORDER BY lower(${labelGroups.name}) DESC, ${labels.name}
    LIMIT 1
)`;

const subjectName = sql<string | null>`(
    SELECT ${labels.name} FROM ${questionLabels}
    INNER JOIN ${labels} ON ${labels.id} = ${questionLabels.labelId}
    INNER JOIN ${labelGroups} ON ${labelGroups.id} = ${labels.groupId}
    WHERE ${questionLabels.questionId} = ${questions.id} AND lower(${labelGroups.name}) = 'subject'
    ORDER BY ${labels.name}
    LIMIT 1
)`;

const isDue = sql`${reviewStates.dueAt} <= now()`;

function lastAnswer(ownerId: string, condition: ReturnType<typeof sql>) {
    return sql`COALESCE((
        SELECT ${condition} FROM ${reviewLogs}
        WHERE ${reviewLogs.ownerId} = ${ownerId} AND ${reviewLogs.questionId} = ${questions.id}
        ORDER BY ${reviewLogs.reviewedAt} DESC LIMIT 1
    ), false)`;
}

const missedLast = (ownerId: string) => lastAnswer(ownerId, sql`NOT ${reviewLogs.isCorrect}`);
const isPriority = (ownerId: string) =>
    sql`(${reviewStates.state} = 'leech' OR ${lastAnswer(
        ownerId,
        sql`(NOT ${reviewLogs.isCorrect} OR COALESCE(${reviewLogs.confidence} = 'guessed', false))`,
    )})`;

async function reviewsDoneToday(user: User): Promise<number> {
    const [row] = await db
        .select({ done: dailyActivity.reviewsDone })
        .from(dailyActivity)
        .where(and(eq(dailyActivity.ownerId, user.id), eq(dailyActivity.day, formatDay(new Date(), user.timezone))));
    return row?.done ?? 0;
}

/** Past the daily limit the learner has chosen to carry on, so that is a normal session again. */
function sessionLimit(user: User, doneToday: number): number {
    const remaining = user.reviewDailyCap - doneToday;
    return remaining > 0 ? Math.min(remaining, SESSION_SIZE) : SESSION_SIZE;
}

export interface QueueScope {
    /** A topic from the summary, or `none` for questions without one. */
    topic?: string;
    priority?: boolean;
    limit?: number;
}

/** Due questions, longest waiting first, with what the session needs to explain each one. */
export async function selectRevisionQueue(user: User, scope: QueueScope) {
    const limit = scope.limit ?? sessionLimit(user, await reviewsDoneToday(user));

    const rows = await db
        .select({
            id: questions.id,
            stem: questions.stem,
            options: questions.options,
            correctKey: questions.correctKey,
            explanation: questions.explanation,
            note: questionNotes.body,
            subject: subjectName,
            topicId,
            state: reviewStates,
        })
        .from(reviewStates)
        .innerJoin(questions, eq(questions.id, reviewStates.questionId))
        .leftJoin(
            questionNotes,
            and(eq(questionNotes.questionId, questions.id), eq(questionNotes.ownerId, user.id)),
        )
        .where(
            and(
                eq(reviewStates.ownerId, user.id),
                visibleContent(questions.ownerId, user.id),
                isDue,
                scope.topic === undefined
                    ? undefined
                    : scope.topic === 'none'
                        ? sql`${topicId} IS NULL`
                        : sql`${topicId} = ${scope.topic}`,
                scope.priority ? isPriority(user.id) : undefined,
            ),
        )
        .orderBy(reviewStates.dueAt, sql`random()`)
        .limit(limit);

    if (!rows.length) return [];

    const [names, logs] = await Promise.all([
        topicNames(rows.map((row) => row.topicId)),
        db
            .selectDistinctOn([reviewLogs.questionId], {
                questionId: reviewLogs.questionId,
                isCorrect: reviewLogs.isCorrect,
                confidence: reviewLogs.confidence,
            })
            .from(reviewLogs)
            .where(and(eq(reviewLogs.ownerId, user.id), inArray(reviewLogs.questionId, rows.map((row) => row.id))))
            .orderBy(reviewLogs.questionId, desc(reviewLogs.reviewedAt)),
    ]);
    const lastById = new Map(logs.map((log) => [log.questionId, log]));

    const now = new Date();
    const day = (date: Date) => formatDay(date, user.timezone);

    return rows.map(({ state, topicId: topic, ...question }) => ({
        ...question,
        topic: topic ? (names.get(topic) ?? null) : null,
        reason: revisionReason({
            last: lastById.get(question.id) ?? null,
            lastDay: state.lastReviewedAt && day(state.lastReviewedAt),
            dueDay: day(state.dueAt),
            today: day(now),
            lapses: state.lapses,
        }),
        nextDays: previewIntervals(state, { now, examDate: user.examDate, timeZone: user.timezone }),
    }));
}

/** Everything the Smart Revision page needs: what is due, by topic, and how long it should take. */
export async function revisionSummary(user: User) {
    const today = startOfDay(formatDay(new Date(), user.timezone), user.timezone).toISOString();

    const [groups, doneToday] = await Promise.all([
        db
            .select({
                topicId,
                subject: sql<string | null>`min(${subjectName})`,
                practised: sql<number>`count(*)::int`,
                due: sql<number>`(count(*) FILTER (WHERE ${isDue}))::int`,
                overdue: sql<number>`(count(*) FILTER (WHERE ${reviewStates.dueAt} < ${today}::timestamptz))::int`,
                priority: sql<number>`(count(*) FILTER (WHERE ${isDue} AND ${isPriority(user.id)}))::int`,
                missed: sql<number>`(count(*) FILTER (WHERE ${isDue} AND ${missedLast(user.id)}))::int`,
                answers: sql<number>`sum(${reviewStates.reps})::int`,
                correct: sql<number>`sum(${reviewStates.timesCorrect})::int`,
                timeMs: sql<number>`sum(least(${reviewStates.totalTimeMs}, ${reviewStates.reps} * ${MAX_ANSWER_MS}::bigint))::float`,
                // Of the due questions only, so it never contradicts the waiting time beside it.
                lastReviewedAt: sql<string | null>`to_json(max(${reviewStates.lastReviewedAt}) FILTER (WHERE ${isDue}))`,
                // The question that has waited longest, for the revision track.
                oldestDueAt: sql<string>`to_json(min(${reviewStates.dueAt}))`,
                oldestReviewedAt: sql<string | null>`to_json((array_agg(${reviewStates.lastReviewedAt} ORDER BY ${reviewStates.dueAt}))[1])`,
            })
            .from(reviewStates)
            .innerJoin(questions, eq(questions.id, reviewStates.questionId))
            .where(and(eq(reviewStates.ownerId, user.id), visibleContent(questions.ownerId, user.id)))
            .groupBy(sql`1`),
        reviewsDoneToday(user),
    ]);

    const names = await topicNames(groups.map((group) => group.topicId));
    const total = (key: 'practised' | 'due' | 'overdue' | 'priority' | 'answers' | 'timeMs') =>
        groups.reduce((sum, group) => sum + (group[key] ?? 0), 0);

    const answers = total('answers');
    const msPerQuestion = answers > 0 ? total('timeMs') / answers : DEFAULT_MEDIAN_MS;

    return {
        practised: total('practised'),
        due: total('due'),
        overdue: total('overdue'),
        priority: total('priority'),
        nextSession: Math.min(total('due'), sessionLimit(user, doneToday)),
        doneToday,
        dailyLimit: user.reviewDailyCap,
        msPerQuestion,
        topics: groups
            .map(({ timeMs: _timeMs, topicId: id, ...group }) => {
                const name = id ? (names.get(id) ?? null) : null;
                return {
                    ...group,
                    id,
                    name: name ?? 'Other questions',
                    subject: group.subject === name ? null : group.subject,
                    weak: group.answers >= WEAK_TOPIC.minAnswers && group.correct / group.answers < WEAK_TOPIC.maxAccuracy,
                };
            })
            .sort((a, b) => Date.parse(a.oldestDueAt) - Date.parse(b.oldestDueAt) || b.due - a.due || a.name.localeCompare(b.name)),
    };
}

async function topicNames(ids: (string | null)[]): Promise<Map<string, string>> {
    const known = [...new Set(ids.filter((id): id is string => id !== null))];
    if (!known.length) return new Map();
    const rows = await db.select({ id: labels.id, name: labels.name }).from(labels).where(inArray(labels.id, known));
    return new Map(rows.map((row) => [row.id, row.name]));
}
