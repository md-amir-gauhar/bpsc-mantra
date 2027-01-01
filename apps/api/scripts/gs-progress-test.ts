import assert from 'node:assert/strict';
import { and, eq } from 'drizzle-orm';
import { attempts, questions, reviewStates, users } from '@mantra/db';
import { formatDay, NOT_ATTEMPTED, shiftDay, startOfDay, type QuestionType } from '@mantra/shared';
import { app } from '../src/app.ts';
import { db } from '../src/db.ts';
import { devBypassEnabled, env } from '../src/env.ts';
import { isTestDatabase } from './test-database.ts';

if (env.NODE_ENV !== 'test' || !devBypassEnabled || !isTestDatabase(env.DATABASE_URL)) {
    throw new Error('Run this with `pnpm test`, which sets up its own database');
}

const admin = 'progress-admin@mantra.test';
const learner = 'gs-learner@mantra.test';
const other = 'gs-other@mantra.test';
const TZ = 'Asia/Kolkata';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function call(email: string, method: string, path: string, status = 200, body?: unknown): Promise<any> {
    const response = await app.request(`/api${path}`, {
        method,
        headers: { authorization: `Bearer dev:${email}`, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    const payload = await response.json();
    assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(payload)}`);
    return payload;
}

interface Shown { id: string; stem: string; options: { key: string; text: string }[] }

await call(admin, 'GET', '/me');
await db.update(users).set({ isAdmin: true }).where(eq(users.email, admin));
const { user } = await call(learner, 'GET', '/me');

/* ------------------------------------------------------------- the bank */

// Four Physics questions, two with no sub-section, two in Geography, and one current affairs question in Science.
const options = (code: string) => ['right', 'two', 'three', 'four'].map((word, i) => ({ key: 'ABCD'[i]!, text: `${code} ${word}` }));
const question = (code: string, subject: string, section: string | undefined, questionType: QuestionType, difficulty: string) => ({
    code, subject, section, stem: `Question ${code}?`, options: options(code), correctKey: 'A', explanation: `Because ${code}`,
    difficulty, questionType, keepOptionOrder: false,
    ...(questionType === 'direct_pyq' ? { pyqExam: 'BPSC 70th CCE', pyqYear: 2024 } : {}),
});
await call(admin, 'POST', '/imports/gs', 201, {
    fileName: 'gs.csv',
    questions: [
        question('p1', 'Science', 'Physics', 'direct_pyq', 'easy'),
        question('p2', 'Science', 'Physics', 'fresh', 'easy'),
        question('p3', 'Science', 'Physics', 'fresh', 'medium'),
        question('p4', 'Science', 'Physics', 'pyq_based', 'hard'),
        question('g1', 'Geography', undefined, 'direct_pyq', 'easy'),
        question('g2', 'Geography', undefined, 'fresh', 'hard'),
    ],
});
await call(admin, 'POST', '/imports', 201, {
    fileName: 'june.csv', labelGroups: ['Subject'],
    questions: [{ stem: 'Question news?', options: options('news'), correctKey: 'A', labels: { Subject: 'Science' } }],
});
const gs = await call(learner, 'GET', '/practice/gs');
const subject = (name: string): string => gs.subjects.find((entry: { name: string }) => entry.name === name).id;
const codeOf = ({ stem }: { stem: string }) => stem.match(/^Question (.+)\?$/)![1]!;

/* ------------------------------------------------- nothing to show yet */

const empty = await call(learner, 'GET', '/stats/gs');
assert.deepEqual([empty.total, empty.tests, empty.topics, empty.kinds], [{ tests: 0, answers: 0, correct: 0, blank: 0, timeMs: 0 }, [], [], []]);

/* ------------------------------------------- a test saves what was wrong */

const word = (q: Shown, text: string) => q.options.find((option) => option.text.endsWith(text))!.key;
/** Answers each question with the word given for it. Anything left out is never opened. */
async function take(spec: object, answers: Record<string, string>, as = learner) {
    const { attempt, questions: paper } = await call(as, 'POST', '/attempts', 201, spec);
    await call(as, 'POST', `/attempts/${attempt.id}/submit`, 200, {
        durationMs: 9000,
        answers: paper.flatMap((q: Shown) => {
            const answer = answers[codeOf(q)];
            return answer ? [{ questionId: q.id, selectedKey: answer === 'E' ? NOT_ATTEMPTED : word(q, answer), timeSpentMs: 3000 }] : [];
        }),
    });
    return attempt.id as string;
}
const scienceTest = await take({ gs: { subjectId: subject('Science'), size: 4 } }, { p1: 'two', p2: 'right', p3: 'E' });
const geographyTest = await take({ gs: { subjectId: subject('Geography'), size: 2 } }, { g1: 'three', g2: 'right' });

const today = formatDay(new Date(), TZ);
const makeDue = () => db.update(reviewStates).set({ dueAt: startOfDay(shiftDay(today, -1), TZ) }).where(eq(reviewStates.ownerId, user.id));
const ids = new Map((await db.select().from(questions)).map((q) => [q.code, q.id]));
const [missed] = await db.select().from(reviewStates).where(and(eq(reviewStates.ownerId, user.id), eq(reviewStates.questionId, ids.get('p1')!)));
assert.equal(missed!.dueAt.toISOString(), startOfDay(shiftDay(today, 1), TZ).toISOString(), 'a wrong answer comes back tomorrow, as in current affairs');
await makeDue();

/* ------------------------------------------------- revision, by subject */

const summary = (query = '') => call(learner, 'GET', `/reviews/summary${query}`);
const queued = async (query = ''): Promise<string[]> => (await call(learner, 'GET', `/reviews/queue${query}`)).questions.map(codeOf).sort();

const everything = await summary();
assert.deepEqual([everything.practised, everything.due, everything.mistakes], [5, 5, 3], 'never opened is not practised');
assert.deepEqual(everything.subjects, [
    { id: subject('Geography'), name: 'Geography', due: 2, mistakes: 1 },
    { id: subject('Science'), name: 'Science', due: 3, mistakes: 2 },
]);
const science = await summary(`?subject=${subject('Science')}`);
assert.deepEqual([science.practised, science.due, science.mistakes, science.nextSession], [3, 3, 2, 3]);
assert.deepEqual(science.topics.map(({ name }: { name: string }) => name), ['Physics']);
assert.deepEqual(science.subjects, everything.subjects, 'the other subjects can still be chosen');
await call(learner, 'GET', '/reviews/summary?subject=nonsense', 400);

assert.deepEqual(await queued(), ['g1', 'g2', 'p1', 'p2', 'p3']);
assert.deepEqual(await queued(`?subject=${subject('Science')}`), ['p1', 'p2', 'p3']);
assert.deepEqual(await queued(`?subject=${subject('Geography')}&priority=1`), ['g1']);
const physics = science.topics[0].id;
assert.deepEqual(await queued(`?subject=${subject('Geography')}&topic=${physics}`), []);

const forecast = async (query = '') => (await call(learner, 'GET', `/reviews/forecast${query}`)).forecast;
assert.deepEqual(await forecast(), [{ day: today, count: 5 }]);
assert.deepEqual(await forecast(`?subject=${subject('Geography')}`), [{ day: today, count: 2 }]);

// A question from a real exam says so here too.
const { questions: cards } = await call(learner, 'GET', '/reviews/queue');
const pyq = (code: string) => cards.find((card: Shown) => codeOf(card) === code).pyq;
assert.deepEqual([pyq('p1'), pyq('p2')], [{ exam: 'BPSC 70th CCE', year: 2024 }, null]);

/* ------------------------------------------------- mistakes, by subject */

const redo = await call(learner, 'POST', '/attempts', 201, {
    title: 'Science mistakes', filter: { status: 'wrong', labelIds: [subject('Science')], order: 'accuracy', limit: 20 },
});
assert.deepEqual(redo.questions.map(codeOf).sort(), ['p1', 'p3'], 'the set holds exactly the mistakes that were counted');

/* ------------------------------------------------- performance */

// Practice, current affairs and another learner change nothing here.
await take({ title: 'Practice', filter: { limit: 50 } }, { p1: 'right', p2: 'right', news: 'two' });
await take({ title: 'News', mode: 'exam', filter: { search: 'news' } }, { news: 'right' });
await take({ gs: { subjectId: subject('Geography'), size: 2 } }, { g1: 'right' }, other);

const performance = await call(learner, 'GET', '/stats/gs');
assert.deepEqual(performance.total, { tests: 2, answers: 4, correct: 2, blank: 2, timeMs: 12000 }, 'E and never opened are both not attempted');
const figures = { recentAnswers: 2, recentCorrect: 1 };
assert.deepEqual(performance.topics, [
    { id: subject('Geography'), name: 'Geography', kind: 'subject', subjectId: subject('Geography'), answers: 2, correct: 1, blank: 0, timeMs: 6000, ...figures },
    { id: subject('Science'), name: 'Science', kind: 'subject', subjectId: subject('Science'), answers: 2, correct: 1, blank: 2, timeMs: 6000, ...figures },
    { id: physics, name: 'Science: Physics', kind: 'topic', subjectId: subject('Science'), answers: 2, correct: 1, blank: 2, timeMs: 6000, ...figures },
]);
assert.deepEqual(performance.kinds, [
    { of: 'difficulty', value: 'easy', answers: 3, correct: 1 },
    { of: 'difficulty', value: 'hard', answers: 1, correct: 1 },
    { of: 'type', value: 'direct_pyq', answers: 2, correct: 0 },
    { of: 'type', value: 'fresh', answers: 2, correct: 2 },
]);
assert.deepEqual(performance.tests.map(({ id }: { id: string }) => id), [geographyTest, scienceTest], 'newest first');
assert.equal(performance.tests[0].testTitle, 'Geography');
assert.equal(performance.tests[0].score, 0.67);
assert.equal(performance.tests[0].maxScore, 2);

// An older test counts in the total but not in the last four weeks.
await db.update(attempts).set({ submittedAt: new Date(Date.now() - 40 * 86_400_000) }).where(eq(attempts.id, geographyTest));
const later = await call(learner, 'GET', '/stats/gs');
assert.deepEqual([later.topics[0].answers, later.topics[0].recentAnswers], [2, 0]);

assert.equal((await call(other, 'GET', '/stats/gs')).total.answers, 1, 'each learner has their own record');
assert.equal((await call(other, 'GET', '/reviews/summary')).practised, 1);

console.log('gs-progress: all checks passed');
process.exit(0);
