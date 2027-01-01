import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { labelGroups, labels, questionLabels, questions, reviewStates } from '@mantra/db';
import {
    CCE_PATTERN,
    DEFAULT_TEST_CONFIG,
    DIFFICULTY_NAMES,
    examMinutes,
    QUESTION_TYPES,
    shortOf,
    shortText,
    type GsTest,
    type QuestionType,
    type TypeCounts,
} from '@mantra/shared';
import { db } from '../db.ts';
import { CATALOG_OWNER_ID, practisable } from './catalog.ts';
import { labelOf, learnerReviewJoin } from './questions.ts';

/** What the learner can choose from, counted by everything they can choose. */
export async function gsOverview(ownerId: string) {
    const rows = await db
        .select({
            subjectId: labels.id,
            subject: labels.name,
            sectionId: labelOf('topic', labels.id),
            section: labelOf('topic', labels.name),
            difficulty: questions.difficulty,
            type: sql<QuestionType>`${questions.questionType}`,
            total: sql<number>`count(*)::int`,
        })
        .from(questionLabels)
        .innerJoin(labels, eq(labels.id, questionLabels.labelId))
        .innerJoin(labelGroups, and(eq(labelGroups.id, labels.groupId), sql`lower(${labelGroups.name}) = 'subject'`))
        .innerJoin(questions, eq(questions.id, questionLabels.questionId))
        .where(and(practisable(ownerId), isNotNull(questions.questionType)))
        .groupBy(sql`1, 2, 3, 4, 5, 6`)
        .orderBy(sql`2, 4`);

    const subjects = new Map<string, { id: string; name: string; sections: Map<string, string> }>();
    for (const { subjectId, subject, sectionId, section } of rows) {
        const entry = subjects.get(subjectId) ?? { id: subjectId, name: subject, sections: new Map() };
        if (sectionId) entry.sections.set(sectionId, section!);
        subjects.set(subjectId, entry);
    }
    return {
        subjects: [...subjects.values()].map(({ sections, ...subject }) => ({
            ...subject,
            sections: [...sections].map(([id, name]) => ({ id, name })),
        })),
        counts: rows.map(({ subject: _subject, section: _section, ...count }) => count),
    };
}

async function labelNamed(id: string, group: 'subject' | 'topic') {
    const [label] = await db
        .select({ name: labels.name })
        .from(labels)
        .innerJoin(labelGroups, eq(labelGroups.id, labels.groupId))
        .where(and(eq(labels.id, id), eq(labels.ownerId, CATALOG_OWNER_ID), sql`lower(${labelGroups.name}) = ${group}`));
    if (!label) throw new HTTPException(404, { message: 'This subject is no longer here. Go back and choose again.' });
    return label.name;
}

const has = (labelId: string) =>
    sql`EXISTS (SELECT 1 FROM ${questionLabels} WHERE ${questionLabels.questionId} = ${questions.id} AND ${questionLabels.labelId} = ${labelId})`;

/** Draws a subject test exactly as asked, or refuses and says what is missing. */
export async function drawGsTest(ownerId: string, { subjectId, sectionId, difficulty, size, mix }: GsTest) {
    const subject = await labelNamed(subjectId, 'subject');
    const section = sectionId ? await labelNamed(sectionId, 'topic') : null;

    const pool = await db
        .select({ id: questions.id, type: sql<QuestionType>`${questions.questionType}` })
        .from(questions)
        .leftJoin(reviewStates, learnerReviewJoin(ownerId))
        .where(
            and(
                practisable(ownerId),
                isNotNull(questions.questionType),
                has(subjectId),
                sectionId ? has(sectionId) : undefined,
                difficulty ? eq(questions.difficulty, difficulty) : undefined,
            ),
        )
        // Not seen yet, then the ones seen longest ago.
        .orderBy(sql`date_trunc('day', ${reviewStates.lastReviewedAt}) ASC NULLS FIRST`, sql`random()`);

    const ofType = (type: QuestionType) => pool.filter((question) => question.type === type);
    const available = Object.fromEntries(QUESTION_TYPES.map((type) => [type, ofType(type).length])) as TypeCounts;
    const short = shortOf(available, size, mix);
    if (short.length) throw new HTTPException(409, { message: short.map(shortText).join(' ') });

    const drawn = mix ? QUESTION_TYPES.flatMap((type) => ofType(type).slice(0, mix[type])) : pool.slice(0, size);
    return {
        testId: null,
        title: [section ? `${subject}: ${section}` : subject, difficulty && DIFFICULTY_NAMES[difficulty].toLowerCase()].filter(Boolean).join(', '),
        config: {
            ...DEFAULT_TEST_CONFIG,
            durationMinutes: examMinutes(size),
            marksPerCorrect: CCE_PATTERN.marksPerCorrect,
            negativeMarks: CCE_PATTERN.negativeMarks,
            blankMarks: CCE_PATTERN.blankMarks,
            shuffleQuestions: true,
            shuffleOptions: true,
        },
        magazineIds: [],
        questionIds: drawn.map(({ id }) => id),
    };
}
