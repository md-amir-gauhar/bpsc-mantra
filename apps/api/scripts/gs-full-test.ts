import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { questions, users } from '@mantra/db';
import { DIFFICULTIES, GS_DEFAULTS, NOT_ATTEMPTED, QUESTION_TYPES, type QuestionType } from '@mantra/shared';
import { app } from '../src/app.ts';
import { db } from '../src/db.ts';
import { devBypassEnabled, env } from '../src/env.ts';
import { isTestDatabase } from './test-database.ts';

if (env.NODE_ENV !== 'test' || !devBypassEnabled || !isTestDatabase(env.DATABASE_URL)) {
    throw new Error('Run this with `pnpm test`, which sets up its own database');
}

const admin = 'full-admin@mantra.test';
const learner = 'full-learner@mantra.test';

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

/* ------------------------------------------------------------- the bank */

// Science has 6 of each type. Geography has 6 PYQ-based and 6 fresh, and no direct PYQ.
const options = (code: string) => ['right', 'two', 'three', 'four'].map((text, i) => ({ key: 'ABCD'[i]!, text: `${code} ${text}` }));
const question = (subject: string, questionType: QuestionType, i: number) => {
    const code = `${subject}-${questionType}-${i}`;
    return {
        code, subject, stem: `Question ${code}?`, options: options(code), correctKey: 'A', explanation: `Because ${code}`,
        difficulty: DIFFICULTIES[i % 3], questionType, keepOptionOrder: false,
        ...(questionType === 'direct_pyq' ? { pyqExam: 'BPSC 70th CCE', pyqYear: 2024 } : {}),
    };
};
const six = (subject: string, type: QuestionType) => Array.from({ length: 6 }, (_, i) => question(subject, type, i));
await call(admin, 'POST', '/imports/gs', 201, {
    fileName: 'gs.csv',
    questions: [...QUESTION_TYPES.flatMap((type) => six('Science', type)), ...six('Geography', 'pyq_based'), ...six('Geography', 'fresh')],
});
for (const [name, month] of [['june', 6], ['july', 7]] as const) {
    await call(admin, 'POST', '/imports', 201, {
        fileName: `${name}.csv`, labelGroups: [], newMagazine: { title: `${name} 2026`, month, year: 2026 },
        questions: [0, 1, 2].map((i) => ({ stem: `News ${name} ${i}?`, options: options(`${name}${i}`), correctKey: 'A', labels: {} })),
    });
}
const bank = new Map((await db.select().from(questions)).map((q) => [q.id, q]));

/* ------------------------------------------------------- the settings */

assert.deepEqual((await call(admin, 'GET', '/admin/gs-settings')).settings, GS_DEFAULTS, 'the exam pattern until an admin changes it');
await call(learner, 'GET', '/admin/gs-settings', 403);
await call(learner, 'PUT', '/admin/gs-settings', 403, GS_DEFAULTS);

const before = await call(learner, 'GET', '/practice/gs');
const idOf = (name: string): string => before.subjects.find((subject: { name: string }) => subject.name === name).id;
const [science, geography] = [idOf('Science'), idOf('Geography')];
const settings = { questions: 20, durationMinutes: 30, negativeMarks: 0.25, blankMarks: 0.5, weights: { [science]: 30, [geography]: 10 } };
await call(admin, 'PUT', '/admin/gs-settings', 400, { ...settings, questions: 0 });
await call(admin, 'PUT', '/admin/gs-settings', 200, settings);
await call(admin, 'PUT', '/admin/gs-settings', 200, settings);
assert.deepEqual((await call(admin, 'GET', '/admin/gs-settings')).settings, settings);

const gs = await call(learner, 'GET', '/practice/gs');
const { weights, ...rules } = settings;
assert.deepEqual(gs.settings, rules);
assert.deepEqual(gs.subjects.map(({ id, weight }: { id: string; weight: number }) => [id, weight]), [[geography, 10], [science, 30]]);
assert.ok(before.subjects.every(({ weight }: { weight: number }) => weight > 0), 'a new subject counts at once');
assert.deepEqual(gs.months.map(({ title, total }: { title: string; total: number }) => [title, total]), [['july 2026', 3], ['june 2026', 3]]);
const [july, june] = gs.months.map(({ id }: { id: string }) => id) as [string, string];

/* ------------------------------------------------------- the paper */

const start = (gsFull: object, status = 201) => call(learner, 'POST', '/attempts', status, { gsFull });
const isNews = ({ id }: Shown) => bank.get(id)!.questionType === null;
const from = (given: Shown[], subject: string) => given.filter(({ id }) => bank.get(id)!.code?.startsWith(subject)).length;
const ofType = (given: Shown[], type: QuestionType) => given.filter(({ id }) => bank.get(id)!.questionType === type).length;
const different = (given: Shown[]) => new Set(given.map(({ id }) => id)).size;

const plain = await start({ subjects: { [science]: 15, [geography]: 5 } });
assert.equal(plain.attempt.testTitle, 'Full-length General Studies');
assert.equal(plain.attempt.mode, 'exam');
assert.deepEqual([from(plain.questions, 'Science'), from(plain.questions, 'Geography')], [15, 5]);
assert.equal(plain.questions.filter(isNews).length, 0, 'current affairs only when switched on');
assert.equal(different(plain.questions), 20);
const { config } = plain.attempt;
assert.deepEqual([config.durationMinutes, config.marksPerCorrect, config.negativeMarks, config.blankMarks], [30, 1, 0.25, 0.5]);
assert.ok(!JSON.stringify(plain).match(/correctKey|Because|BPSC 70th/), 'no answers before submitting');

const mixed = await start({
    subjects: { [science]: 10, [geography]: 6 }, mix: { direct_pyq: 6, pyq_based: 5, fresh: 5 },
    currentAffairs: { count: 4, monthIds: [june, july] },
});
assert.deepEqual([from(mixed.questions, 'Science'), from(mixed.questions, 'Geography')], [10, 6]);
assert.deepEqual(QUESTION_TYPES.map((type) => ofType(mixed.questions, type)), [6, 5, 5]);
const news = mixed.questions.map((q: Shown) => isNews(q));
assert.equal(news.filter(Boolean).length, 4);
assert.ok(news.slice(0, 16).some(Boolean) || news.slice(4).some(Boolean), 'mixed in');
assert.equal(different(mixed.questions), 20);
for (const q of mixed.questions as Shown[]) if (isNews(q)) assert.deepEqual(q.options, bank.get(q.id)!.options, 'their options stay as uploaded');

const juneOnly = await start({ subjects: { [science]: 17 }, currentAffairs: { count: 3, monthIds: [june] } });
assert.ok(juneOnly.questions.filter(isNews).every(({ stem }: Shown) => stem.startsWith('News june')), 'only the months chosen');

const hard = { difficulty: 'hard', subjects: { [science]: 6, [geography]: 4 }, currentAffairs: { count: 6, monthIds: [june, july] } };
await call(admin, 'PUT', '/admin/gs-settings', 200, { ...settings, questions: 16 });
const hardOne = await start(hard);
assert.equal(hardOne.attempt.testTitle, 'Full-length General Studies, hard');
assert.ok(hardOne.questions.every((q: Shown) => isNews(q) || bank.get(q.id)!.difficulty === 'hard'));
await call(admin, 'PUT', '/admin/gs-settings', 200, settings);

/* ------------------------------------------ refusing, never changing it */

assert.match((await start({ subjects: { [science]: 5, [geography]: 15 } }, 409)).error, /only 12 Geography.*15/);
assert.match((await start({ subjects: { [science]: 10, [geography]: 9 } }, 409)).error, /20 questions/, 'must add up to the size');
assert.match((await start({ subjects: { [science]: 10, [geography]: 6 }, currentAffairs: { count: 5, monthIds: [june] } }, 409)).error, /20 questions/);
assert.match((await start({ subjects: { [science]: 10, [geography]: 6 }, currentAffairs: { count: 4, monthIds: [june] } }, 409)).error, /only 3 current affairs.*4/);
assert.match((await start({ subjects: { [science]: 10, [geography]: 10 }, mix: { direct_pyq: 8, pyq_based: 6, fresh: 6 } }, 409)).error, /only 6 Direct PYQ.*8/);
assert.match((await start({ subjects: { [science]: 8, [geography]: 12 }, mix: { direct_pyq: 6, pyq_based: 7, fresh: 7 } })).attempt.id, /-/);
assert.match((await start({ subjects: { [science]: 18, [geography]: 2 }, mix: { direct_pyq: 0, pyq_based: 10, fresh: 10 } }, 409)).error, /do not fit/);
await start({ subjects: { [science]: 20 }, mix: { direct_pyq: 1, pyq_based: 1, fresh: 1 } }, 400);
assert.match((await start({ subjects: { [june]: 20 } }, 409)).error, /subject/i);

/* ---------------------------- the marking is used, also by subject tests */

const id = plain.attempt.id;
const answers = (plain.questions as Shown[]).slice(0, 4).map((q, i) => ({
    questionId: q.id, timeSpentMs: 1000,
    selectedKey: i === 3 ? NOT_ATTEMPTED : q.options.find(({ text }) => text.endsWith(i === 0 ? 'right' : 'two'))!.key,
}));
const done = await call(learner, 'POST', `/attempts/${id}/submit`, 200, { answers, durationMs: 4000 });
assert.equal(done.attempt.score, 1 - 2 * 0.25 - 16 * 0.5);

const subjectTest = await call(learner, 'POST', '/attempts', 201, { gs: { subjectId: science, size: 10 } });
assert.deepEqual(
    [subjectTest.attempt.config.durationMinutes, subjectTest.attempt.config.negativeMarks, subjectTest.attempt.config.blankMarks],
    [15, 0.25, 0.5],
);

/* -------------------- seen questions come last, in current affairs too */

const seenNews = (mixed.questions as Shown[]).filter(isNews);
await call(learner, 'POST', `/attempts/${mixed.attempt.id}/submit`, 200, {
    answers: seenNews.map((q) => ({ questionId: q.id, selectedKey: 'A', timeSpentMs: 1000 })), durationMs: 4000,
});
const after = await start({ subjects: { [science]: 18 }, currentAffairs: { count: 2, monthIds: [june, july] } });
assert.ok(after.questions.filter(isNews).every(({ id: q }: Shown) => !seenNews.some((seen) => seen.id === q)));

console.log('gs-full: all checks passed');
process.exit(0);
