import { createHash } from 'node:crypto';
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, sql, type SQL } from 'drizzle-orm';
import { contentKey, PRODUCTS, type Product, type SmartFilter } from '@mantra/shared';
import { bookmarks, labelGroups, labels, questionLabels, questions, reviewStates, testQuestions, tests } from '@mantra/db';
import { db } from '../db.ts';
import { CATALOG_OWNER_ID, practisable } from './catalog.ts';

export const timesAnswered = sql<number>`coalesce(${reviewStates.reps}, 0)`;
export const timesCorrect = sql<number>`coalesce(${reviewStates.timesCorrect}, 0)`;
export const totalTimeMs = sql<number>`coalesce(${reviewStates.totalTimeMs}, 0)::float`;

export function learnerReviewJoin(userId: string) {
    return and(eq(reviewStates.questionId, questions.id), eq(reviewStates.ownerId, userId));
}

export function bookmarkJoin(userId: string) {
    return and(eq(bookmarks.questionId, questions.id), eq(bookmarks.ownerId, userId));
}

/** Needs `bookmarkJoin` in the query. */
export const bookmarked = sql<boolean>`${bookmarks.questionId} IS NOT NULL`;

/** A question's Subject or Topic label. Needs a joined query, or Drizzle drops the table name from `questions.id`. */
export function labelOf(group: 'subject' | 'topic', column: typeof labels.id | typeof labels.name) {
    return sql<string | null>`(
        SELECT ${column} FROM ${questionLabels}
        INNER JOIN ${labels} ON ${labels.id} = ${questionLabels.labelId}
        INNER JOIN ${labelGroups} ON ${labelGroups.id} = ${labels.groupId}
        WHERE ${questionLabels.questionId} = ${questions.id} AND lower(${labelGroups.name}) = ${sql.raw(`'${group}'`)}
        ORDER BY ${labels.name}
        LIMIT 1
    )`;
}

export const hasLabel = (labelId: string) =>
    sql`EXISTS (SELECT 1 FROM ${questionLabels} WHERE ${questionLabels.questionId} = ${questions.id} AND ${questionLabels.labelId} = ${labelId})`;

export const productOf = ({ questionType }: Pick<typeof questions.$inferSelect, 'questionType'>): Product =>
    questionType ? 'general_studies' : 'current_affairs';

/** Keeps to these products, in SQL. */
export function inProducts(products: readonly Product[]): SQL | undefined {
    if (products.length === PRODUCTS.length) return undefined;
    if (!products.length) return sql`false`;
    return products[0] === 'general_studies' ? isNotNull(questions.questionType) : isNull(questions.questionType);
}

/** The exam and year, for a question that was asked in a real one. */
export const askedIn = ({ questionType, pyqExam, pyqYear }: Pick<typeof questions.$inferSelect, 'questionType' | 'pyqExam' | 'pyqYear'>) =>
    questionType === 'direct_pyq' && pyqExam ? { exam: pyqExam, year: pyqYear } : null;

export type QuestionRow = {
    id: string;
    stem: string;
    options: { key: string; text: string }[];
    correctKey: string;
    explanation: string | null;
    sourceRef: string | null;
    shared: boolean;
    bookmarked: boolean;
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
    shared: sql<boolean>`${questions.ownerId} = ${CATALOG_OWNER_ID}`,
    bookmarked,
    difficulty: questions.difficulty,
    timesAnswered,
    timesCorrect,
    totalTimeMs,
    createdAt: questions.createdAt,
    dueAt: reviewStates.dueAt,
    reviewState: reviewStates.state,
    intervalDays: reviewStates.intervalDays,
};

/** Recognises the same question again. Kept when an admin edits one, so its old CSV still finds it. */
export function hashQuestion(question: { stem: string; options: { text: string }[] }): string {
    return createHash('sha256').update(contentKey(question)).digest('hex');
}

/** What a fixed paper really holds now, after any of its questions were hidden or deleted. */
export const testQuestionCount = sql<number>`(${sql`
    SELECT count(*)::int FROM ${testQuestions}
    INNER JOIN ${questions} ON ${questions.id} = ${testQuestions.questionId}
    WHERE ${testQuestions.testId} = ${tests.id} AND ${questions.hiddenAt} IS NULL
`})`;

/** LIKE wildcards are metacharacters, not injection — but they still surprise users. */
export function escapeLike(input: string): string {
    return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function statusCondition(ownerId: string, status: SmartFilter['status']): SQL | undefined {
    switch (status) {
        case 'unattempted':
            return eq(timesAnswered, 0);
        case 'wrong':
            return and(gt(timesAnswered, 0), sql`${timesCorrect} < ${timesAnswered}`);
        case 'correct':
            return and(gt(timesAnswered, 0), sql`${timesCorrect} = ${timesAnswered}`);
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
                sql`(${timesCorrect}::float / NULLIF(${timesAnswered}, 0)) ASC NULLS LAST`,
            ];
        default:
            return [sql`random()`];
    }
}

export async function selectQuestions(
    ownerId: string,
    filter: SmartFilter,
    products: readonly Product[] = PRODUCTS,
): Promise<QuestionRow[]> {
    const conditions: (SQL | undefined)[] = [practisable(ownerId), inProducts(products)];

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
            learnerReviewJoin(ownerId),
        )
        .leftJoin(bookmarks, bookmarkJoin(ownerId))
        .where(and(...conditions.filter(Boolean)))
        .orderBy(...orderClause(filter.order))
        .limit(filter.limit);

    return rows as QuestionRow[];
}

export async function countQuestions(ownerId: string, filter: SmartFilter, products: readonly Product[] = PRODUCTS): Promise<number> {
    const conditions: (SQL | undefined)[] = [practisable(ownerId), inProducts(products)];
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
            learnerReviewJoin(ownerId),
        )
        .where(and(...conditions.filter(Boolean)));

    return row?.count ?? 0;
}

export function chunk<T>(items: T[], size: number): T[][] {
    const out: T[][] = [];
    for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
    return out;
}
