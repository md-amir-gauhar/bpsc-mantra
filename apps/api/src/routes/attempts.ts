import { zValidator } from '@hono/zod-validator';
import { and, desc, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { attemptAnswers, attempts, bookmarks, dailyActivity, freeTries, labels, questions, testQuestions, tests, type User } from '@mantra/db';
import {
    attemptModeSchema,
    attemptStartSchema,
    attemptSubmitSchema,
    attemptSyncSchema,
    DEFAULT_TEST_CONFIG,
    formatDay,
    hashToSeed,
    NOT_ATTEMPTED,
    optionOrder,
    PRODUCT_NAMES,
    readKey,
    scoreAttempt,
    seededShuffle,
    showKey,
    showOptions,
    smartFilterSchema,
    type OptionKey,
    type Product,
    type SmartFilter,
    type TestConfig,
} from '@mantra/shared';
import { db } from '../db.ts';
import { drawFullGsTest, drawGsTest } from '../lib/gs-paper.ts';
import { bumpMagazineSrs } from '../lib/magazines.ts';
import { askedIn, bookmarked, bookmarkJoin, labelOf, productOf, selectQuestions } from '../lib/questions.ts';
import { accessOf, activityToday, freeLeft, lackedBy, needsPlan, productsOf, takeFreeTry } from '../lib/plans.ts';
import { recordOutcomes } from '../lib/review.ts';
import { router } from '../router.ts';
import { practisable, visibleContent } from '../lib/catalog.ts';

const idParam = z.object({ id: z.string().uuid() });

type Loaded = Awaited<ReturnType<typeof loadQuestions>>[number];

/** The question as this attempt shows it: options in the attempt's own order, and the answer's letter to match. */
function toShown(row: Loaded, order: string | undefined) {
    return {
        id: row.id,
        stem: row.stem,
        options: showOptions(order, row.options),
        difficulty: row.difficulty,
        sourceRef: row.sourceRef,
        bookmarked: row.bookmarked,
        correctKey: showKey(order, row.correctKey),
        explanation: row.explanation,
        /** The real exam it was asked in. */
        pyq: askedIn(row),
    };
}

/** Exam mode must not ship the key to the client; practice mode needs it. */
function toPublic(row: Loaded, order: string | undefined, revealAnswers: boolean) {
    const { correctKey, explanation, pyq, ...question } = toShown(row, order);
    return revealAnswers ? { ...question, correctKey, explanation, pyq } : question;
}

async function loadQuestions(ownerId: string, ids: string[]) {
    if (!ids.length) return [];
    const rows = await db
        .select({
            id: questions.id,
            stem: questions.stem,
            options: questions.options,
            difficulty: questions.difficulty,
            sourceRef: questions.sourceRef,
            correctKey: questions.correctKey,
            explanation: questions.explanation,
            questionType: questions.questionType,
            pyqExam: questions.pyqExam,
            pyqYear: questions.pyqYear,
            keepOptionOrder: questions.keepOptionOrder,
            bookmarked,
            subject: labelOf('subject', labels.name),
            subjectId: labelOf('subject', labels.id),
            topic: labelOf('topic', labels.name),
            topicId: labelOf('topic', labels.id),
        })
        .from(questions)
        .leftJoin(bookmarks, bookmarkJoin(ownerId))
        .where(and(visibleContent(questions.ownerId, ownerId), inArray(questions.id, ids)));

    const byId = new Map(rows.map((r) => [r.id, r]));
    return ids.map((id) => byId.get(id)).filter((r): r is (typeof rows)[number] => Boolean(r));
}

type Given = { questionId: string; selectedKey: string | null };
type Shuffled = Pick<typeof attempts.$inferSelect, 'optionOrder'>;

/** Answers are stored with the question's own letter, and sent and received with the one the learner sees. */
const shownAnswer = ({ optionOrder: orders }: Shuffled, { questionId, selectedKey }: Given) =>
    selectedKey === null ? null : showKey(orders[questionId], selectedKey);
const ownAnswer = ({ optionOrder: orders }: Shuffled, { questionId, selectedKey }: Given) =>
    selectedKey === null ? null : (readKey(orders[questionId], selectedKey) as OptionKey | typeof NOT_ATTEMPTED);

async function fromTest(ownerId: string, testId: string, products?: Product[]) {
    const [test] = await db
        .select()
        .from(tests)
        .where(and(eq(tests.id, testId), visibleContent(tests.ownerId, ownerId)));

    if (!test) throw new HTTPException(404, { message: 'Test not found' });

    const rows =
        test.kind === 'static'
            ? await db
                .select({ id: testQuestions.questionId })
                .from(testQuestions)
                .innerJoin(questions, eq(questions.id, testQuestions.questionId))
                .where(and(eq(testQuestions.testId, test.id), practisable(ownerId)))
                .orderBy(sql`${testQuestions.position} ASC`)
            : await selectQuestions(ownerId, smartFilterSchema.parse(test.filter ?? {}), products);

    return {
        testId: test.id,
        title: test.title,
        config: test.config,
        magazineIds: test.filter?.magazineIds ?? [],
        questionIds: rows.map((row) => row.id),
    };
}

async function fromFilter(
    ownerId: string,
    { title, filter: partial, config }: { title: string; filter: Partial<SmartFilter>; config: Partial<TestConfig> },
    products?: Product[],
) {
    const filter = smartFilterSchema.parse(partial);
    const rows = await selectQuestions(ownerId, filter, products);
    return {
        testId: null,
        title,
        // Untimed unless the caller asks for a clock, and in the order the filter chose.
        config: { ...DEFAULT_TEST_CONFIG, durationMinutes: null, shuffleQuestions: false, ...config },
        magazineIds: filter.magazineIds,
        questionIds: rows.map((row) => row.id),
    };
}

/** Cuts a set to what they have paid for and the free questions left today. */
async function withinPlan(user: User, ids: string[]): Promise<string[]> {
    const lacked = lackedBy(user);
    if (!lacked.length || !ids.length) return ids;

    let { practice: left } = freeLeft(user, await activityToday(user));
    const access = accessOf(user);
    const rows = await db.select({ id: questions.id, questionType: questions.questionType }).from(questions).where(inArray(questions.id, ids));
    const paidFor = new Set(rows.filter((row) => access[productOf(row)]).map(({ id }) => id));
    const allowed = ids.filter((id) => paidFor.has(id) || left-- > 0);
    if (!allowed.length) {
        const which = lacked.length === 1 ? ` ${PRODUCT_NAMES[lacked[0]!]}` : '';
        throw new HTTPException(402, { message: `You have done today's free${which} practice. More opens tomorrow.` });
    }
    return allowed;
}

/** Timed tests are only for what they have paid for. A filter keeps to that by itself, and can find nothing then; a fixed paper cannot. */
async function needsPlanFor(user: User, ids: string[]) {
    const [lacked] = lackedBy(user);
    if (!lacked) return;
    const rows = await db.select({ questionType: questions.questionType }).from(questions).where(inArray(questions.id, ids));
    if (!rows.length || rows.some((row) => productOf(row) === lacked)) {
        throw new HTTPException(402, { message: `Your plan does not include this test. It needs ${PRODUCT_NAMES[lacked]}.` });
    }
}

/** The learner's own earlier timed attempts at the same paper, newest first. */
function earlierAttempts(attempt: typeof attempts.$inferSelect) {
    return db
        .select({
            id: attempts.id,
            score: attempts.score,
            maxScore: attempts.maxScore,
            percentage: attempts.percentage,
            accuracy: attempts.accuracy,
            submittedAt: attempts.submittedAt,
        })
        .from(attempts)
        .where(
            and(
                eq(attempts.ownerId, attempt.ownerId),
                eq(attempts.mode, 'exam'),
                eq(attempts.state, 'submitted'),
                lt(attempts.submittedAt, attempt.submittedAt!),
                // One-off papers have no saved test, so their title identifies them.
                attempt.testId
                    ? eq(attempts.testId, attempt.testId)
                    : and(isNull(attempts.testId), eq(attempts.testTitle, attempt.testTitle)),
            ),
        )
        .orderBy(desc(attempts.submittedAt))
        .limit(5);
}

export const attemptsRoute = router()
    .get('/', zValidator('query', z.object({ mode: attemptModeSchema.optional() })), async (c) => {
        const ownerId = c.get('user').id;
        const { mode } = c.req.valid('query');
        const rows = await db
            .select({
                id: attempts.id,
                testId: attempts.testId,
                testTitle: attempts.testTitle,
                mode: attempts.mode,
                state: attempts.state,
                score: attempts.score,
                maxScore: attempts.maxScore,
                percentage: attempts.percentage,
                accuracy: attempts.accuracy,
                correctCount: attempts.correctCount,
                wrongCount: attempts.wrongCount,
                skippedCount: attempts.skippedCount,
                durationMs: attempts.durationMs,
                startedAt: attempts.startedAt,
                submittedAt: attempts.submittedAt,
                questionCount: sql<number>`jsonb_array_length(${attempts.questionOrder})`,
            })
            .from(attempts)
            .where(and(eq(attempts.ownerId, ownerId), mode && eq(attempts.mode, mode)))
            .orderBy(desc(attempts.startedAt))
            .limit(50);

        return c.json({ attempts: rows });
    })

    .post('/', zValidator('json', attemptStartSchema), async (c) => {
        const user = c.get('user');
        const body = c.req.valid('json');
        const isGsTest = 'gs' in body || 'gsFull' in body;
        // Without the plan, the first of each kind is free.
        const freeTry = !isGsTest || accessOf(user).general_studies ? null : 'gs' in body ? 'subject_test' : 'full_test';
        if (!isGsTest && body.mode === 'exam') needsPlan(user, 'Mock tests come with any paid plan.');
        const products = body.mode === 'exam' ? productsOf(user) : undefined;

        const set =
            'gs' in body
                ? await drawGsTest(user.id, body.gs)
                : 'gsFull' in body
                  ? await drawFullGsTest(user.id, body.gsFull)
                  : 'testId' in body
                    ? await fromTest(user.id, body.testId, products)
                    : await fromFilter(user.id, body, products);

        // A full-length General Studies test may have current affairs in it, which then comes with it.
        if (body.mode === 'exam' && !isGsTest) await needsPlanFor(user, set.questionIds);
        if (!set.questionIds.length) {
            throw new HTTPException(400, { message: 'There are no questions in this set right now' });
        }

        const seed = hashToSeed(`${set.testId ?? user.id}:${Date.now()}`);
        const shuffled = set.config.shuffleQuestions ? seededShuffle(set.questionIds, seed) : set.questionIds;
        const order = body.mode === 'exam' ? shuffled : await withinPlan(user, shuffled);
        const rows = await loadQuestions(user.id, order);
        // Only General Studies uploads say whether the options may move.
        const shufflable = set.config.shuffleOptions ? rows.filter((row) => row.questionType && !row.keepOptionOrder) : [];

        const attempt = await db.transaction(async (tx) => {
            const [created] = await tx
                .insert(attempts)
                .values({
                    ownerId: user.id,
                    testId: set.testId,
                    // Part of a month does not count as having gone through the month.
                    magazineId: set.magazineIds.length === 1 && order.length === shuffled.length ? set.magazineIds[0] : null,
                    testTitle: set.title,
                    mode: body.mode,
                    state: 'in_progress',
                    config: set.config,
                    questionOrder: order,
                    optionOrder: Object.fromEntries(
                        shufflable.map((row) => [row.id, optionOrder(row.options.map(({ key }) => key), hashToSeed(`${seed}:${row.id}`))]),
                    ),
                    seed: seed | 0,
                })
                .returning();
            if (created && freeTry) await takeFreeTry(tx, user, freeTry, { attemptId: created.id });
            return created;
        });

        if (!attempt) throw new HTTPException(500, { message: 'Could not start attempt' });

        return c.json(
            {
                attempt,
                questions: rows.map((row) => toPublic(row, attempt.optionOrder[row.id], body.mode !== 'exam')),
                /** Cut to what the free plan has left today. */
                shortened: order.length < shuffled.length,
            },
            201,
        );
    })

    .get('/:id', zValidator('param', idParam), async (c) => {
        const ownerId = c.get('user').id;
        const { id } = c.req.valid('param');

        const [attempt] = await db
            .select()
            .from(attempts)
            .where(and(eq(attempts.id, id), eq(attempts.ownerId, ownerId)));

        if (!attempt) throw new HTTPException(404, { message: 'Attempt not found' });

        const [rows, saved] = await Promise.all([
            loadQuestions(ownerId, attempt.questionOrder),
            db.select().from(attemptAnswers).where(eq(attemptAnswers.attemptId, id)),
        ]);

        const reveal = attempt.state === 'submitted' || attempt.mode !== 'exam';

        return c.json({
            attempt,
            questions: rows.map((row) => toPublic(row, attempt.optionOrder[row.id], reveal)),
            answers: saved.map((answer) => ({ ...answer, selectedKey: shownAnswer(attempt, answer) })),
        });
    })

    /** Autosave. Called on a debounce so a refresh or dead battery costs nothing. */
    .patch('/:id', zValidator('param', idParam), zValidator('json', attemptSyncSchema), async (c) => {
        const ownerId = c.get('user').id;
        const { id } = c.req.valid('param');
        const { answers } = c.req.valid('json');

        const [attempt] = await db
            .select({ id: attempts.id, state: attempts.state, order: attempts.questionOrder, optionOrder: attempts.optionOrder })
            .from(attempts)
            .where(and(eq(attempts.id, id), eq(attempts.ownerId, ownerId)));

        if (!attempt) throw new HTTPException(404, { message: 'Attempt not found' });
        if (attempt.state !== 'in_progress') {
            throw new HTTPException(409, { message: 'This attempt is already submitted' });
        }

        const allowed = new Set(attempt.order);
        const rows = answers.filter((a) => allowed.has(a.questionId));
        if (!rows.length) return c.json({ saved: 0 });

        await db
            .insert(attemptAnswers)
            .values(
                rows.map((a) => ({
                    attemptId: id,
                    questionId: a.questionId,
                    selectedKey: ownAnswer(attempt, a),
                    timeSpentMs: a.timeSpentMs,
                    markedForReview: a.markedForReview,
                    guessed: a.guessed,
                })),
            )
            .onConflictDoUpdate({
                target: [attemptAnswers.attemptId, attemptAnswers.questionId],
                set: {
                    selectedKey: sql`excluded.selected_key`,
                    timeSpentMs: sql`excluded.time_spent_ms`,
                    markedForReview: sql`excluded.marked_for_review`,
                    guessed: sql`excluded.guessed`,
                    visitCount: sql`${attemptAnswers.visitCount} + 1`,
                    answeredAt: sql`now()`,
                },
            });

        return c.json({ saved: rows.length });
    })

    .post('/:id/submit', zValidator('param', idParam), zValidator('json', attemptSubmitSchema), async (c) => {
        const user = c.get('user');
        const { id } = c.req.valid('param');
        const body = c.req.valid('json');

        const result = await db.transaction(async (tx) => {
            const [attempt] = await tx
                .select()
                .from(attempts)
                .where(and(eq(attempts.id, id), eq(attempts.ownerId, user.id)));

            if (!attempt) throw new HTTPException(404, { message: 'Attempt not found' });
            if (attempt.state === 'submitted') {
                throw new HTTPException(409, { message: 'This attempt is already submitted' });
            }

            const allowed = new Set(attempt.questionOrder);
            const submitted = new Map(
                body.answers.filter((a) => allowed.has(a.questionId)).map((a) => [a.questionId, a]),
            );

            const rows = await tx
                .select({
                    id: questions.id,
                    correctKey: questions.correctKey,
                    questionType: questions.questionType,
                })
                .from(questions)
                .where(and(visibleContent(questions.ownerId, user.id), inArray(questions.id, attempt.questionOrder)));

            const keyById = new Map(rows.map((r) => [r.id, r.correctKey as OptionKey]));

            const graded = attempt.questionOrder.flatMap((questionId) => {
                const correctKey = keyById.get(questionId);
                if (!correctKey) return [];
                const answer = submitted.get(questionId);
                return [
                    {
                        questionId,
                        selectedKey: answer ? ownAnswer(attempt, answer) : null,
                        correctKey,
                        timeSpentMs: answer?.timeSpentMs ?? 0,
                        markedForReview: answer?.markedForReview ?? false,
                        guessed: answer?.guessed ?? false,
                    },
                ];
            });

            const score = scoreAttempt(graded, {
                marksPerCorrect: attempt.config.marksPerCorrect,
                negativeMarks: attempt.config.negativeMarks,
                blankMarks: attempt.mode === 'exam' ? attempt.config.blankMarks : 0,
            });

            // Empty when every question was deleted mid-attempt; the attempt must still close.
            if (graded.length) {
                await tx
                    .insert(attemptAnswers)
                    .values(
                        graded.map((g) => ({
                            attemptId: id,
                            questionId: g.questionId,
                            selectedKey: g.selectedKey,
                            isCorrect:
                                g.selectedKey === null || g.selectedKey === NOT_ATTEMPTED
                                    ? null
                                    : g.selectedKey === g.correctKey,
                            timeSpentMs: g.timeSpentMs,
                            markedForReview: g.markedForReview,
                            guessed: g.guessed,
                        })),
                    )
                    .onConflictDoUpdate({
                        target: [attemptAnswers.attemptId, attemptAnswers.questionId],
                        set: {
                            selectedKey: sql`excluded.selected_key`,
                            isCorrect: sql`excluded.is_correct`,
                            timeSpentMs: sql`excluded.time_spent_ms`,
                            markedForReview: sql`excluded.marked_for_review`,
                            guessed: sql`excluded.guessed`,
                        },
                    });
            }

            const now = new Date();

            // Questions the user never even looked at shouldn't poison the schedule. In practice
            // a blank only means they moved on; in a timed test, opened and left blank is a miss.
            const seen = graded.filter(
                (g) => g.selectedKey !== null || (attempt.mode === 'exam' && g.timeSpentMs > 0),
            );
            const reviews = await recordOutcomes(
                tx,
                user.id,
                seen.map((g) => ({
                    questionId: g.questionId,
                    isCorrect: g.selectedKey === g.correctKey,
                    timeSpentMs: g.timeSpentMs,
                    confidence: g.guessed ? 'guessed' : undefined,
                })),
                'attempt',
                { now, examDate: user.examDate, timeZone: user.timezone },
            );

            const [free] = await tx.select({ kind: freeTries.kind }).from(freeTries).where(eq(freeTries.attemptId, id));
            if (free) {
                // Only answers that would have used up free practice.
                const lacked = new Set(rows.filter((row) => !accessOf(user)[productOf(row)]).map((row) => row.id));
                await tx
                    .update(dailyActivity)
                    .set({
                        freeTestAnswered: sql`${dailyActivity.freeTestAnswered} + ${seen.filter((g) => lacked.has(g.questionId)).length}`,
                    })
                    .where(and(eq(dailyActivity.ownerId, user.id), eq(dailyActivity.day, formatDay(now, user.timezone))));
            }

            const [updated] = await tx
                .update(attempts)
                .set({
                    state: 'submitted',
                    score: score.score,
                    maxScore: score.maxScore,
                    percentage: score.percentage,
                    accuracy: score.accuracy,
                    correctCount: score.correct,
                    wrongCount: score.wrong,
                    skippedCount: score.skipped,
                    durationMs: body.durationMs,
                    submittedAt: now,
                })
                .where(eq(attempts.id, id))
                .returning();

            if (attempt.testId) {
                await tx
                    .update(tests)
                    .set({
                        attemptCount: sql`${tests.attemptCount} + 1`,
                        bestPercentage: sql`GREATEST(COALESCE(${tests.bestPercentage}, 0), ${score.percentage})`,
                        lastAttemptedAt: now,
                    })
                    .where(and(eq(tests.id, attempt.testId), eq(tests.ownerId, user.id)));
            }

            if (attempt.magazineId && graded.length) {
                await bumpMagazineSrs(tx, user.id, attempt.magazineId, score.wrong === 0, now, user.timezone);
            }

            return { attempt: updated, score, reviews };
        });

        return c.json(result);
    })

    /** Solution review: correct keys, explanations and per-question timing. */
    .get('/:id/result', zValidator('param', idParam), async (c) => {
        const ownerId = c.get('user').id;
        const { id } = c.req.valid('param');

        const [attempt] = await db
            .select()
            .from(attempts)
            .where(and(eq(attempts.id, id), eq(attempts.ownerId, ownerId)));

        if (!attempt) throw new HTTPException(404, { message: 'Attempt not found' });
        if (attempt.state !== 'submitted') {
            throw new HTTPException(409, { message: 'Submit the attempt to see solutions' });
        }

        const [rows, answers] = await Promise.all([
            loadQuestions(ownerId, attempt.questionOrder),
            db.select().from(attemptAnswers).where(eq(attemptAnswers.attemptId, id)),
        ]);

        const answerById = new Map(answers.map((a) => [a.questionId, a]));

        return c.json({
            attempt,
            previous: attempt.mode === 'exam' ? await earlierAttempts(attempt) : [],
            questions: rows.map((row) => {
                const answer = answerById.get(row.id);
                return {
                    ...toShown(row, attempt.optionOrder[row.id]),
                    subject: row.subject,
                    subjectId: row.subjectId,
                    topic: row.topic,
                    topicId: row.topicId,
                    selectedKey: answer ? shownAnswer(attempt, answer) : null,
                    isCorrect: answer?.isCorrect ?? null,
                    timeSpentMs: answer?.timeSpentMs ?? 0,
                    markedForReview: answer?.markedForReview ?? false,
                };
            }),
        });
    })

    .delete('/:id', zValidator('param', idParam), async (c) => {
        const ownerId = c.get('user').id;
        const { id } = c.req.valid('param');
        const deleted = await db
            .delete(attempts)
            .where(and(eq(attempts.id, id), eq(attempts.ownerId, ownerId)))
            .returning({ id: attempts.id });

        if (!deleted.length) throw new HTTPException(404, { message: 'Attempt not found' });
        return c.json({ ok: true });
    });
