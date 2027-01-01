import { and, eq, inArray, sql } from 'drizzle-orm';
import { bookmarks, labelGroups, labels, questionLabels, questions, reviewStates } from '@mantra/db';
import { PAPER_GROUPS } from '@mantra/shared';
import { db } from '../db.ts';
import { practisable, visibleContent } from '../lib/catalog.ts';
import { gsOverview } from '../lib/gs-paper.ts';
import { bookmarkJoin, labelOf, learnerReviewJoin, timesAnswered, timesCorrect } from '../lib/questions.ts';
import { router } from '../router.ts';

export const practiceRoute = router()
    /** What there is to practise, and how the learner is doing in each part of it. */
    .get('/', async (c) => {
        const ownerId = c.get('user').id;
        const group = sql<string>`lower(${labelGroups.name})`;

        const [[counts], rows] = await Promise.all([
            db
                .select({
                    total: sql<number>`count(*)::int`,
                    unseen: sql<number>`(count(*) FILTER (WHERE ${timesAnswered} = 0))::int`,
                    wrong: sql<number>`(count(*) FILTER (WHERE ${timesCorrect} < ${timesAnswered}))::int`,
                    bookmarked: sql<number>`count(${bookmarks.questionId})::int`,
                })
                .from(questions)
                .leftJoin(reviewStates, learnerReviewJoin(ownerId))
                .leftJoin(bookmarks, bookmarkJoin(ownerId))
                .where(practisable(ownerId)),

            db
                .select({
                    id: labels.id,
                    name: labels.name,
                    group,
                    total: sql<number>`count(*)::int`,
                    tried: sql<number>`(count(*) FILTER (WHERE ${timesAnswered} > 0))::int`,
                    answers: sql<number>`sum(${timesAnswered})::int`,
                    correct: sql<number>`sum(${timesCorrect})::int`,
                    // A topic sits under the subject most of its questions carry.
                    subjectId: sql<string | null>`mode() WITHIN GROUP (ORDER BY ${labelOf('subject', labels.id)})`,
                })
                .from(questionLabels)
                .innerJoin(labels, eq(labels.id, questionLabels.labelId))
                .innerJoin(labelGroups, eq(labelGroups.id, labels.groupId))
                .innerJoin(questions, eq(questions.id, questionLabels.questionId))
                .leftJoin(reviewStates, learnerReviewJoin(ownerId))
                .where(
                    and(
                        visibleContent(labels.ownerId, ownerId),
                        practisable(ownerId),
                        inArray(group, ['subject', 'topic', ...PAPER_GROUPS]),
                    ),
                )
                .groupBy(labels.id, labels.name, labelGroups.name)
                .orderBy(labels.name),
        ]);

        const inGroups = (...names: string[]) =>
            rows.filter((row) => names.includes(row.group)).map(({ group: _group, ...row }) => row);

        return c.json({
            ...(counts ?? { total: 0, unseen: 0, wrong: 0, bookmarked: 0 }),
            subjects: inGroups('subject'),
            topics: inGroups('topic'),
            papers: inGroups(...PAPER_GROUPS),
        });
    })

    /** General Studies subjects, and how many questions there are for each choice. */
    .get('/gs', async (c) => c.json(await gsOverview(c.get('user').id)));
