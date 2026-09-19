import { and, asc, desc, eq, gt, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { SmartFilter } from '@mantra/shared';
import { bookmarks, questionLabels, questions, reviewStates } from '@mantra/db';
import { db } from '../db.ts';

export type QuestionRow = {
    id: string;
    stem: string;
    options: { key: string; text: string }[];
    correctKey: string;
    explanation: string | null;
    sourceRef: string | null;
    difficulty: 'easy' | 'medium' | 'hard' | null;
    timesAnswered: number;
    timesCorrect: number;
    totalTimeMs: number;
    createdAt: Date;
    dueAt: Date | null;
    reviewState: 'new' | 'learning' | 'review' | 'leech' | null;
    intervalDays: number | null;
};

const baseColumns = {
    id: questions.id,
    stem: questions.stem,
    options: questions.options,
    correctKey: questions.correctKey,
    explanation: questions.explanation,
    sourceRef: questions.sourceRef,
    difficulty: questions.difficulty,
    timesAnswered: questions.timesAnswered,
    timesCorrect: questions.timesCorrect,
    totalTimeMs: questions.totalTimeMs,
    createdAt: questions.createdAt,
    dueAt: reviewStates.dueAt,
    reviewState: reviewStates.state,
    intervalDays: reviewStates.intervalDays,
};

/** LIKE wildcards are metacharacters, not injection — but they still surprise users. */
function escapeLike(input: string): string {
    return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function statusCondition(ownerId: string, status: SmartFilter['status']): SQL | undefined {
    switch (status) {
        case 'unattempted':
            return eq(questions.timesAnswered, 0);
        case 'wrong':
            return and(gt(questions.timesAnswered, 0), sql`${questions.timesCorrect} < ${questions.timesAnswered}`);
        case 'correct':
            return and(gt(questions.timesAnswered, 0), sql`${questions.timesCorrect} = ${questions.timesAnswered}`);
        case 'bookmarked':
            return sql`EXISTS (
        SELECT 1 FROM ${bookmarks}
        WHERE ${bookmarks.questionId} = ${questions.id}
          AND ${bookmarks.ownerId} = ${ownerId}
      )`;
        case 'due':
            return and(sql`${reviewStates.dueAt} IS NOT NULL`, sql`${reviewStates.dueAt} <= now()`);
        case 'leech':
            return eq(reviewStates.state, 'leech');
        default:
            return undefined;
    }
}

function labelCondition(filter: SmartFilter): SQL | undefined {
    if (!filter.labelIds.length) return undefined;

    if (filter.labelMode === 'all') {
        return sql`(
      SELECT COUNT(DISTINCT ${questionLabels.labelId})
      FROM ${questionLabels}
      WHERE ${questionLabels.questionId} = ${questions.id}
        AND ${questionLabels.labelId} IN ${filter.labelIds}
    ) = ${filter.labelIds.length}`;
    }

    return sql`EXISTS (
    SELECT 1 FROM ${questionLabels}
    WHERE ${questionLabels.questionId} = ${questions.id}
      AND ${questionLabels.labelId} IN ${filter.labelIds}
  )`;
}

function orderClause(order: SmartFilter['order']) {
    switch (order) {
        case 'due':
            return [sql`${reviewStates.dueAt} ASC NULLS FIRST`];
        case 'newest':
            return [desc(questions.createdAt)];
        case 'oldest':
            return [asc(questions.createdAt)];
        case 'accuracy':
            // Weakest first; never-attempted questions come last so drills stay focused.
            return [
                sql`(${questions.timesCorrect}::float / NULLIF(${questions.timesAnswered}, 0)) ASC NULLS LAST`,
            ];
        default:
            return [sql`random()`];
    }
}

export async function selectQuestions(
    ownerId: string,
    filter: SmartFilter,
): Promise<QuestionRow[]> {
    const conditions: (SQL | undefined)[] = [eq(questions.ownerId, ownerId)];

    if (filter.difficulties.length) {
        conditions.push(inArray(questions.difficulty, filter.difficulties));
    }
    if (filter.importIds.length) {
        conditions.push(inArray(questions.importId, filter.importIds));
    }
    if (filter.magazineIds.length) {
        conditions.push(inArray(questions.magazineId, filter.magazineIds));
    }
    if (filter.search?.trim()) {
        conditions.push(sql`${questions.stem} ILIKE ${`%${escapeLike(filter.search.trim())}%`} ESCAPE '\\'`);
    }
    conditions.push(labelCondition(filter));
    conditions.push(statusCondition(ownerId, filter.status));

    const rows = await db
        .select(baseColumns)
        .from(questions)
        .leftJoin(
            reviewStates,
            and(eq(reviewStates.questionId, questions.id), eq(reviewStates.ownerId, ownerId)),
        )
        .where(and(...conditions.filter(Boolean)))
        .orderBy(...orderClause(filter.order))
        .limit(filter.limit);

    return rows as QuestionRow[];
}

export async function countQuestions(ownerId: string, filter: SmartFilter): Promise<number> {
    const conditions: (SQL | undefined)[] = [eq(questions.ownerId, ownerId)];
    if (filter.difficulties.length) conditions.push(inArray(questions.difficulty, filter.difficulties));
    if (filter.importIds.length) conditions.push(inArray(questions.importId, filter.importIds));
    if (filter.magazineIds.length) conditions.push(inArray(questions.magazineId, filter.magazineIds));
    if (filter.search?.trim()) {
        conditions.push(sql`${questions.stem} ILIKE ${`%${escapeLike(filter.search.trim())}%`} ESCAPE '\\'`);
    }
    conditions.push(labelCondition(filter));
    conditions.push(statusCondition(ownerId, filter.status));

    const [row] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(questions)
        .leftJoin(
            reviewStates,
            and(eq(reviewStates.questionId, questions.id), eq(reviewStates.ownerId, ownerId)),
        )
        .where(and(...conditions.filter(Boolean)));

    return row?.count ?? 0;
}

/** Cards the user owes today, capped so a big backlog stays approachable. */
export async function selectDueQuestions(ownerId: string, limit: number): Promise<QuestionRow[]> {
    const rows = await db
        .select(baseColumns)
        .from(questions)
        .leftJoin(
            reviewStates,
            and(eq(reviewStates.questionId, questions.id), eq(reviewStates.ownerId, ownerId)),
        )
        .where(
            and(
                eq(questions.ownerId, ownerId),
                or(isNull(reviewStates.dueAt), sql`${reviewStates.dueAt} <= now()`),
            ),
        )
        .orderBy(sql`${reviewStates.dueAt} ASC NULLS LAST`, sql`random()`)
        .limit(limit);

    return rows as QuestionRow[];
}
