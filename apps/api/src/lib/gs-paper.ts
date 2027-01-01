import { and, desc, eq, inArray, isNotNull, isNull, sql, type SQL } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { labelGroups, labels, magazines, questionLabels, questions, reviewStates } from '@mantra/db';
import {
    DEFAULT_WEIGHT,
    DIFFICULTY_NAMES,
    notEnough,
    pickTypes,
    QUESTION_TYPES,
    shortOf,
    shortText,
    stockTotal,
    typesTotal,
    type Difficulty,
    type GsFull,
    type GsTest,
    type QuestionType,
    type Stock,
    type TypeCounts,
} from '@mantra/shared';
import { db } from '../db.ts';
import { CATALOG_OWNER_ID, practisable } from './catalog.ts';
import { getGsSettings, gsConfig } from './gs-settings.ts';
import { labelOf, learnerReviewJoin } from './questions.ts';

/** What the learner can choose from, counted by everything they can choose. */
export async function gsOverview(ownerId: string) {
    const [{ weights, ...settings }, months, rows] = await Promise.all([getGsSettings(), currentAffairsMonths(ownerId), gsCounts(ownerId)]);

    const subjects = new Map<string, { id: string; name: string; weight: number; sections: Map<string, string> }>();
    for (const { subjectId, subject, sectionId, section } of rows) {
        const entry = subjects.get(subjectId) ?? { id: subjectId, name: subject, weight: weights[subjectId] ?? DEFAULT_WEIGHT, sections: new Map() };
        if (sectionId) entry.sections.set(sectionId, section!);
        subjects.set(subjectId, entry);
    }
    return {
        settings,
        months,
        subjects: [...subjects.values()].map(({ sections, ...subject }) => ({
            ...subject,
            sections: [...sections].map(([id, name]) => ({ id, name })),
        })),
        counts: rows.map(({ subject: _subject, section: _section, ...count }) => count),
    };
}

/** Current affairs questions. One that was also given a General Studies type counts as that, so it cannot come twice. */
const isCurrentAffairs = and(isNull(questions.questionType), isNotNull(questions.magazineId));

function currentAffairsMonths(ownerId: string) {
    return db
        .select({ id: magazines.id, title: magazines.title, total: sql<number>`count(*)::int` })
        .from(questions)
        .innerJoin(magazines, eq(magazines.id, questions.magazineId))
        .where(and(practisable(ownerId), isCurrentAffairs))
        .groupBy(magazines.id)
        .orderBy(desc(magazines.year), desc(magazines.month), magazines.title);
}

function gsCounts(ownerId: string) {
    return db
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
}

/** Every question the learner can be given, in the order to give them: not seen yet, then the ones seen longest ago. */
function inOrder(ownerId: string, where: SQL | undefined) {
    return db
        .select({
            id: questions.id,
            type: sql<QuestionType>`${questions.questionType}`,
            subjectId: labelOf('subject', labels.id),
        })
        .from(questions)
        .leftJoin(reviewStates, learnerReviewJoin(ownerId))
        .where(and(practisable(ownerId), where))
        .orderBy(sql`date_trunc('day', ${reviewStates.lastReviewedAt}) ASC NULLS FIRST`, sql`random()`);
}

const refuse = (message: string) => new HTTPException(409, { message });

const titled = (title: string, difficulty: Difficulty | null | undefined) =>
    difficulty ? `${title}, ${DIFFICULTY_NAMES[difficulty].toLowerCase()}` : title;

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

    const [settings, pool] = await Promise.all([
        getGsSettings(),
        inOrder(
            ownerId,
            and(
                isNotNull(questions.questionType),
                has(subjectId),
                sectionId ? has(sectionId) : undefined,
                difficulty ? eq(questions.difficulty, difficulty) : undefined,
            ),
        ),
    ]);

    const ofType = (type: QuestionType) => pool.filter((question) => question.type === type);
    const available = Object.fromEntries(QUESTION_TYPES.map((type) => [type, ofType(type).length])) as TypeCounts;
    const short = shortOf(available, size, mix);
    if (short.length) throw refuse(short.map(shortText).join(' '));

    const drawn = mix ? QUESTION_TYPES.flatMap((type) => ofType(type).slice(0, mix[type])) : pool.slice(0, size);
    return {
        testId: null,
        title: titled(section ? `${subject}: ${section}` : subject, difficulty),
        config: gsConfig(settings, size),
        magazineIds: [],
        questionIds: drawn.map(({ id }) => id),
    };
}

/** Draws the full-length test exactly as asked, or refuses and says what is missing. */
export async function drawFullGsTest(ownerId: string, { subjects, difficulty, mix, currentAffairs }: GsFull) {
    const ids = Object.keys(subjects).filter((id) => subjects[id]! > 0);
    const fromSubjects = ids.reduce((sum, id) => sum + subjects[id]!, 0);
    const [settings, names, pool, news] = await Promise.all([
        getGsSettings(),
        db
            .select({ id: labels.id, name: labels.name })
            .from(labels)
            .innerJoin(labelGroups, and(eq(labelGroups.id, labels.groupId), sql`lower(${labelGroups.name}) = 'subject'`))
            .where(and(inArray(labels.id, ids), eq(labels.ownerId, CATALOG_OWNER_ID))),
        inOrder(ownerId, and(isNotNull(questions.questionType), difficulty ? eq(questions.difficulty, difficulty) : undefined)),
        currentAffairs ? inOrder(ownerId, and(isCurrentAffairs, inArray(questions.magazineId, currentAffairs.monthIds))) : [],
    ]);

    const size = settings.questions;
    if (fromSubjects + (currentAffairs?.count ?? 0) !== size) {
        throw refuse(`This test has ${size} questions. Go back and make your numbers add up to ${size}.`);
    }
    if (names.length < ids.length) throw refuse('One of these subjects is no longer here. Go back and choose again.');

    const wanted = (count: number) => `This test needs ${count}.`;
    const ofSubject = (id: string) => pool.filter(({ subjectId }) => subjectId === id);
    const stock: Stock = Object.fromEntries(
        ids.map((id) => {
            const counts = { direct_pyq: 0, pyq_based: 0, fresh: 0 };
            for (const { type } of ofSubject(id)) counts[type] += 1;
            return [id, counts];
        }),
    );
    const problems = [
        ...(mix ? shortOf(stockTotal(stock), fromSubjects, mix).map(shortText) : []),
        ...names
            .filter(({ id }) => subjects[id]! > typesTotal(stock[id]!))
            .map(({ id, name }) => notEnough(name, typesTotal(stock[id]!), wanted(subjects[id]!))),
        ...(currentAffairs && news.length < currentAffairs.count
            ? [notEnough('current affairs', news.length, wanted(currentAffairs.count))]
            : []),
    ];
    if (problems.length) throw refuse(problems.join(' '));

    const plan = mix && pickTypes(subjects, mix, stock);
    if (plan && plan.missing > 0) throw refuse('These subjects and this PYQ mix do not fit together. Go back and change one of them.');

    const drawn = ids.flatMap((id) =>
        plan
            ? QUESTION_TYPES.flatMap((type) => ofSubject(id).filter((question) => question.type === type).slice(0, plan.picks[id]![type]))
            : ofSubject(id).slice(0, subjects[id]),
    );
    return {
        testId: null,
        title: titled('Full-length General Studies', difficulty),
        config: gsConfig(settings, size),
        magazineIds: [],
        questionIds: [...drawn, ...news.slice(0, currentAffairs?.count ?? 0)].map(({ id }) => id),
    };
}
