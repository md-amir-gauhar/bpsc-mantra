import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import {
    bookmarks,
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
    revisionSession,
    startOfDay,
    WEAK_TOPIC,
    type Product,
} from '@mantra/shared';
import { db } from '../db.ts';
import { activityToday, freeLeft, lackedBy, limitsFor, productsOf } from './plans.ts';
import { practisable } from './catalog.ts';
import { askedIn, bookmarked, bookmarkJoin, hasLabel, inProducts, labelOf } from './questions.ts';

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

const subjectName = labelOf('subject', labels.name);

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

export interface QueueScope {
    /** A topic from the summary, or `none` for questions without one. */
    topic?: string;
    subject?: string;
    priority?: boolean;
    limit?: number;
}

/** Due questions, longest waiting first, with what the session needs to explain each one. */
export async function selectRevisionQueue(user: User, scope: QueueScope) {
    const today = await activityToday(user);
    const limit = scope.limit ?? revisionSession({ cap: user.reviewDailyCap, done: today.reviewsDone });
    const free = Math.min(limit, freeLeft(user, today).revision);
    const lacked = lackedBy(user);

    const [paidFor, freeRows] = await Promise.all([dueQuestions(user, scope, productsOf(user), limit), dueQuestions(user, scope, lacked, free)]);
    const rows = [...paidFor, ...freeRows].sort((a, b) => a.state.dueAt.getTime() - b.state.dueAt.getTime()).slice(0, limit);

    if (!rows.length && lacked.length && free === 0) {
        throw new HTTPException(402, { message: 'You have done today\'s free revision. More opens tomorrow.' });
    }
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

    return rows.map(({ state, topicId: topic, questionType, pyqExam, pyqYear, ...question }) => ({
        ...question,
        pyq: askedIn({ questionType, pyqExam, pyqYear }),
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

async function dueQuestions(user: User, scope: QueueScope, products: Product[], limit: number) {
    if (!products.length || !limit) return [];
    return db
        .select({
            id: questions.id,
            stem: questions.stem,
            options: questions.options,
            correctKey: questions.correctKey,
            explanation: questions.explanation,
            note: questionNotes.body,
            bookmarked,
            subject: subjectName,
            topicId,
            questionType: questions.questionType,
            pyqExam: questions.pyqExam,
            pyqYear: questions.pyqYear,
            state: reviewStates,
        })
        .from(reviewStates)
        .innerJoin(questions, eq(questions.id, reviewStates.questionId))
        .leftJoin(
            questionNotes,
            and(eq(questionNotes.questionId, questions.id), eq(questionNotes.ownerId, user.id)),
        )
        .leftJoin(bookmarks, bookmarkJoin(user.id))
        .where(
            and(
                eq(reviewStates.ownerId, user.id),
                practisable(user.id),
                inProducts(products),
                isDue,
                scope.topic === undefined
                    ? undefined
                    : scope.topic === 'none'
                        ? sql`${topicId} IS NULL`
                        : sql`${topicId} = ${scope.topic}`,
                scope.subject ? hasLabel(scope.subject) : undefined,
                scope.priority ? isPriority(user.id) : undefined,
            ),
        )
        .orderBy(reviewStates.dueAt, sql`random()`)
        .limit(limit);
}

const mistake = sql`${reviewStates.timesCorrect} < ${reviewStates.reps}`;

/** Every subject the learner has practised, to choose one from. */
function practisedSubjects(ownerId: string) {
    return db
        .select({
            id: labels.id,
            name: labels.name,
            due: sql<number>`(count(*) FILTER (WHERE ${isDue}))::int`,
            mistakes: sql<number>`(count(*) FILTER (WHERE ${mistake}))::int`,
        })
        .from(reviewStates)
        .innerJoin(questions, eq(questions.id, reviewStates.questionId))
        .innerJoin(questionLabels, eq(questionLabels.questionId, questions.id))
        .innerJoin(labels, eq(labels.id, questionLabels.labelId))
        .innerJoin(labelGroups, and(eq(labelGroups.id, labels.groupId), sql`lower(${labelGroups.name}) = 'subject'`))
        .where(and(eq(reviewStates.ownerId, ownerId), practisable(ownerId)))
        .groupBy(labels.id)
        .orderBy(labels.name);
}

/** Everything the Smart Revision page needs: what is due, by topic, and how long it should take. */
export async function revisionSummary(user: User, subject?: string) {
    const today = startOfDay(formatDay(new Date(), user.timezone), user.timezone).toISOString();

    const [groups, activity, subjects] = await Promise.all([
        db
            .select({
                topicId,
                subject: sql<string | null>`min(${subjectName})`,
                practised: sql<number>`count(*)::int`,
                mistakes: sql<number>`(count(*) FILTER (WHERE ${mistake}))::int`,
                due: sql<number>`(count(*) FILTER (WHERE ${isDue}))::int`,
                gsDue: sql<number>`(count(*) FILTER (WHERE ${isDue} AND ${questions.questionType} IS NOT NULL))::int`,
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
            .where(and(eq(reviewStates.ownerId, user.id), practisable(user.id), subject ? hasLabel(subject) : undefined))
            .groupBy(sql`1`),
        activityToday(user),
        practisedSubjects(user.id),
    ]);

    const names = await topicNames(groups.map((group) => group.topicId));
    const total = (key: 'practised' | 'mistakes' | 'due' | 'gsDue' | 'overdue' | 'priority' | 'answers' | 'timeMs') =>
        groups.reduce((sum, group) => sum + (group[key] ?? 0), 0);

    const answers = total('answers');
    const msPerQuestion = answers > 0 ? total('timeMs') / answers : DEFAULT_MEDIAN_MS;

    const doneToday = activity.reviewsDone;
    const dueOf = { current_affairs: total('due') - total('gsDue'), general_studies: total('gsDue') };
    const dueIn = (products: Product[]) => products.reduce((sum, product) => sum + dueOf[product], 0);
    const open = dueIn(productsOf(user)) + Math.min(dueIn(lackedBy(user)), freeLeft(user, activity).revision);

    return {
        subjects,
        practised: total('practised'),
        mistakes: total('mistakes'),
        due: total('due'),
        overdue: total('overdue'),
        priority: total('priority'),
        nextSession: Math.min(open, revisionSession({ cap: user.reviewDailyCap, done: doneToday })),
        doneToday,
        dailyLimit: Math.min(user.reviewDailyCap, limitsFor(user)?.revisionPerDay ?? Infinity),
        msPerQuestion,
        topics: groups
            .map(({ timeMs: _timeMs, gsDue: _gsDue, topicId: id, ...group }) => {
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
