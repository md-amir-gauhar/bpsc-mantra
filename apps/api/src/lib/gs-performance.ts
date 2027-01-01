import { and, desc, eq, isNotNull, sql } from 'drizzle-orm';
import { attemptAnswers, attempts, labels, questions, type User } from '@mantra/db';
import { DIFFICULTIES, formatDay, QUESTION_TYPES, shiftDay, startOfDay } from '@mantra/shared';
import { db } from '../db.ts';
import { labelOf } from './questions.ts';

const SHOWN_TESTS = 5;

/** General Studies questions in timed tests only, so practising the same mistakes again does not raise the score. */
export async function gsPerformance(user: User) {
    const since = startOfDay(shiftDay(formatDay(new Date(), user.timezone), -27), user.timezone).toISOString();
    const recent = sql`${attempts.submittedAt} >= ${since}::timestamptz`;
    const answered = sql`${attemptAnswers.isCorrect} IS NOT NULL`;
    const count = (condition: ReturnType<typeof sql>) => sql<number>`(count(*) FILTER (WHERE ${condition}))::int`;

    const inTests = and(
        eq(attempts.ownerId, user.id),
        eq(attempts.state, 'submitted'),
        eq(attempts.mode, 'exam'),
        isNotNull(questions.questionType),
    );
    const [rows, tests] = await Promise.all([
        db
            .select({
                subjectId: labelOf('subject', labels.id),
                subject: labelOf('subject', labels.name),
                sectionId: labelOf('topic', labels.id),
                section: labelOf('topic', labels.name),
                difficulty: questions.difficulty,
                type: questions.questionType,
                answers: count(answered),
                correct: count(sql`${attemptAnswers.isCorrect}`),
                blank: count(sql`${attemptAnswers.isCorrect} IS NULL`),
                timeMs: sql<number>`coalesce(sum(${attemptAnswers.timeSpentMs}) FILTER (WHERE ${answered}), 0)::float`,
                recentAnswers: count(sql`${recent} AND ${answered}`),
                recentCorrect: count(sql`${recent} AND ${attemptAnswers.isCorrect}`),
            })
            .from(attemptAnswers)
            .innerJoin(attempts, eq(attempts.id, attemptAnswers.attemptId))
            .innerJoin(questions, eq(questions.id, attemptAnswers.questionId))
            .where(inTests)
            .groupBy(sql`1, 2, 3, 4, 5, 6`)
            .orderBy(sql`2, 4`),
        db
            .select({
                id: attempts.id,
                testTitle: attempts.testTitle,
                submittedAt: attempts.submittedAt,
                score: attempts.score,
                maxScore: attempts.maxScore,
                // Of every test, not only the ones listed.
                all: sql<number>`(count(*) OVER ())::int`,
            })
            .from(attempts)
            .innerJoin(attemptAnswers, eq(attemptAnswers.attemptId, attempts.id))
            .innerJoin(questions, eq(questions.id, attemptAnswers.questionId))
            .where(inTests)
            .groupBy(attempts.id)
            .orderBy(desc(attempts.submittedAt))
            .limit(SHOWN_TESTS),
    ]);

    type Row = (typeof rows)[number];
    const sum = (of: Row[], key: 'answers' | 'correct' | 'blank' | 'timeMs' | 'recentAnswers' | 'recentCorrect') =>
        of.reduce((total, row) => total + row[key], 0);
    const figures = (of: Row[]) => ({
        answers: sum(of, 'answers'),
        correct: sum(of, 'correct'),
        blank: sum(of, 'blank'),
        timeMs: sum(of, 'timeMs'),
    });
    const part = (kind: 'subject' | 'topic', key: 'subjectId' | 'sectionId', name: (row: Row) => string) => {
        // A sub-section such as Modern may sit under more than one subject.
        const groups = new Map<string, Row[]>();
        for (const row of rows) {
            if (!row.subjectId || !row[key]) continue;
            const id = `${row.subjectId} ${row[key]}`;
            groups.set(id, [...(groups.get(id) ?? []), row]);
        }
        return [...groups.values()].map((of) => ({
            id: of[0]![key],
            name: name(of[0]!),
            kind,
            subjectId: of[0]!.subjectId,
            ...figures(of),
            recentAnswers: sum(of, 'recentAnswers'),
            recentCorrect: sum(of, 'recentCorrect'),
        }));
    };
    const kinds = <T extends string>(of: 'difficulty' | 'type', values: readonly T[]) =>
        values
            .map((value) => {
                const { answers, correct } = figures(rows.filter((row) => row[of] === value));
                return { of, value, answers, correct };
            })
            .filter(({ answers }) => answers > 0);

    return {
        total: { tests: tests[0]?.all ?? 0, ...figures(rows) },
        tests: tests.map(({ all: _all, ...test }) => test),
        topics: [
            ...part('subject', 'subjectId', (row) => row.subject!),
            ...part('topic', 'sectionId', (row) => `${row.subject}: ${row.section}`),
        ],
        kinds: [...kinds('difficulty', DIFFICULTIES), ...kinds('type', QUESTION_TYPES)],
    };
}
