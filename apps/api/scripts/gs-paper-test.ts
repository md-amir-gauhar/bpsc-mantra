import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { attemptAnswers, questions, users } from '@mantra/db';
import { DIFFICULTIES, NOT_ATTEMPTED, QUESTION_TYPES, type QuestionType } from '@mantra/shared';
import { app } from '../src/app.ts';
import { db } from '../src/db.ts';
import { devBypassEnabled, env } from '../src/env.ts';
import { isTestDatabase } from './test-database.ts';

if (env.NODE_ENV !== 'test' || !devBypassEnabled || !isTestDatabase(env.DATABASE_URL)) {
    throw new Error('Run this with `pnpm test`, which sets up its own database');
}

const admin = 'paper-admin@mantra.test';
const learner = 'paper-learner@mantra.test';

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

interface Option { key: string; text: string }
interface Shown { id: string; stem: string; options: Option[]; correctKey?: string; pyq?: unknown }

await call(admin, 'GET', '/me');
await db.update(users).set({ isAdmin: true }).where(eq(users.email, admin));

/* ------------------------------------------------------------- the bank */

// Physics has 6 of each type, 2 of each difficulty. Biology has 2 fresh ones. Every right answer says so.
const options = (code: string) => [
    { key: 'A', text: `${code} right` }, { key: 'B', text: `${code} two` }, { key: 'C', text: `${code} three` }, { key: 'D', text: `${code} four` },
];
const question = (code: string, section: string, questionType: QuestionType, i: number) => ({
    code, subject: 'Science', section, stem: `Question ${code}?`, options: options(code), correctKey: 'A', explanation: `Because ${code}`,
    difficulty: DIFFICULTIES[i % 3], questionType, keepOptionOrder: false,
    ...(questionType === 'direct_pyq' ? { pyqExam: 'BPSC 70th CCE', pyqYear: 2024 } : {}),
});
const bank = [
    ...QUESTION_TYPES.flatMap((type) => Array.from({ length: 6 }, (_, i) => question(`${type}-${i}`, 'Physics', type, i))),
    ...[0, 1].map((i) => question(`bio-${i}`, 'Biology', 'fresh', i)),
    { ...question('fixed', 'Chemistry', 'fresh', 0), keepOptionOrder: true },
];
await call(admin, 'POST', '/imports/gs', 201, { fileName: 'gs.csv', questions: bank });
await call(admin, 'POST', '/imports', 201, {
    fileName: 'june.csv', labelGroups: ['Subject'],
    questions: [{ stem: 'Who won?', options: options('ca'), correctKey: 'A', labels: { Subject: 'Science' } }],
});

interface Count { subjectId: string; sectionId: string | null; difficulty: string; type: QuestionType; total: number }
interface Overview { subjects: { id: string; name: string; sections: { id: string; name: string }[] }[]; counts: Count[] }
const overview = (): Promise<Overview> => call(learner, 'GET', '/practice/gs');
const total = (counts: Count[]) => counts.reduce((all, count) => all + count.total, 0);

const gs = await overview();
assert.deepEqual(gs.subjects.map(({ name }) => name), ['Science'], 'only subjects with General Studies questions');
const science = gs.subjects[0]!;
assert.deepEqual(science.sections.map(({ name }) => name), ['Biology', 'Chemistry', 'Physics']);
const section = (name: string) => science.sections.find((entry) => entry.name === name)!.id;
assert.equal(total(gs.counts), 21, 'current affairs are not counted');
assert.equal(total(gs.counts.filter((c) => c.sectionId === section('Physics') && c.type === 'direct_pyq')), 6);
assert.equal(total(gs.counts.filter((c) => c.sectionId === section('Physics') && c.difficulty === 'hard')), 6);

/* ---------------------------------------------------------- choosing */

const start = (spec: object, status = 201) => call(learner, 'POST', '/attempts', status, { gs: { subjectId: science.id, ...spec } });
const codes = new Map((await db.select().from(questions)).map((q) => [q.id, q]));
const count = (given: Shown[], type: QuestionType) => given.filter(({ id }) => codes.get(id)!.questionType === type).length;

const physics = { sectionId: section('Physics') };
const mix = { direct_pyq: 5, pyq_based: 3, fresh: 2 };
const first = await start({ ...physics, size: 10, mix });
assert.equal(first.attempt.testTitle, 'Science: Physics');
assert.equal(first.attempt.mode, 'exam');
assert.deepEqual(
    [first.attempt.config.durationMinutes, first.attempt.config.negativeMarks, first.attempt.config.blankMarks],
    [8, 1 / 3, 1 / 3],
);
assert.deepEqual(QUESTION_TYPES.map((type) => count(first.questions, type)), [5, 3, 2], 'the mix is exactly what was asked for');
assert.equal(new Set(first.questions.map((q: Shown) => q.id)).size, 10, 'no question twice');

const hard = await start({ ...physics, size: 4, difficulty: 'hard' });
assert.equal(hard.attempt.testTitle, 'Science: Physics, hard');
assert.ok(hard.questions.every(({ id }: Shown) => codes.get(id)!.difficulty === 'hard'));
const all = await start({ size: 21 });
assert.ok(all.questions.every(({ id }: Shown) => codes.get(id)!.questionType), 'current affairs never come into a subject test');

assert.match((await start({ ...physics, size: 12, mix: { direct_pyq: 8, pyq_based: 2, fresh: 2 } }, 409)).error, /6 Direct PYQ.*8/);
assert.match((await start({ size: 30 }, 409)).error, /21.*30/);
await start({ size: 10, mix: { direct_pyq: 1, pyq_based: 1, fresh: 1 } }, 400);
await start({ subjectId: section('Physics'), size: 1 }, 404);
await start({ sectionId: science.id, size: 1 }, 404);

/* -------------------------------------- nothing about the answers leaks */

const sent = JSON.stringify([first, await call(learner, 'GET', `/attempts/${first.attempt.id}`)]);
for (const secret of ['correctKey', 'explanation', 'Because', 'BPSC 70th']) assert.ok(!sent.includes(secret), `${secret} is not sent before submitting`);

/* --------------------------------------------------------- shuffling */

const lettersOf = (given: Shown[]) => given.map((q) => q.options.map(({ key }) => key).join('')).join();
const textsOf = (given: Shown[]) => JSON.stringify(given.map(({ id, options: o }) => [id, o]));
assert.ok(/^(ABCD,?)+$/.test(lettersOf(all.questions)), 'letters always read A to D');
assert.ok(all.questions.some((q: Shown) => q.options[0]!.text !== codes.get(q.id)!.options[0]!.text), 'options are shuffled');
const twice = await start({ size: 21 });
assert.notDeepEqual(twice.attempt.questionOrder, all.attempt.questionOrder);
assert.notEqual(textsOf(twice.questions), textsOf(all.questions));
for (const given of [all, twice]) {
    const fixed = given.questions.find(({ id }: Shown) => codes.get(id)!.code === 'fixed');
    assert.deepEqual(fixed.options, options('fixed'), 'keep_option_order is kept');
}

/* ------------------------------- answering, refreshing and the result */

const letter = (q: Shown, text: string) => q.options.find((option) => option.text.endsWith(text))!.key;
const [q1, q2, q3, q4] = first.questions as Shown[];
const given = [
    { questionId: q1!.id, selectedKey: letter(q1!, 'right') },
    { questionId: q2!.id, selectedKey: letter(q2!, 'two') },
    { questionId: q3!.id, selectedKey: NOT_ATTEMPTED },
    { questionId: q4!.id, selectedKey: letter(q4!, 'right') },
].map((answer) => ({ ...answer, timeSpentMs: 1000 }));
const id = first.attempt.id;
await call(learner, 'PATCH', `/attempts/${id}`, 200, { answers: given });
given[3]!.selectedKey = null as never;
await call(learner, 'PATCH', `/attempts/${id}`, 200, { answers: [given[3]] });

const back = await call(learner, 'GET', `/attempts/${id}`);
assert.equal(textsOf(back.questions), textsOf(first.questions), 'a refresh shows the same paper');
const chosen = (answers: { questionId: string; selectedKey: string | null }[], q: Shown) => answers.find((a) => a.questionId === q.id)!.selectedKey;
assert.deepEqual([q1, q2, q3, q4].map((q) => chosen(back.answers, q!)), given.map((a) => a.selectedKey), 'and the same letters, with the cleared one empty');
const [stored] = await db.select().from(attemptAnswers).where(eq(attemptAnswers.questionId, q1!.id));
assert.equal(stored!.selectedKey, 'A', "the question's own letter is stored");

const done = await call(learner, 'POST', `/attempts/${id}/submit`, 200, { answers: given, durationMs: 4000 });
assert.deepEqual([done.score.correct, done.score.wrong, done.score.skipped], [1, 1, 8]);
assert.equal(done.attempt.score, Math.round((1 - 1 / 3 - 7 / 3) * 100) / 100);

const result = await call(learner, 'GET', `/attempts/${id}/result`);
assert.equal(textsOf(result.questions), textsOf(first.questions), 'the result shows the paper as it was taken');
for (const q of result.questions) assert.equal(q.correctKey, letter(q, 'right'), 'the right answer moved with its option');
assert.deepEqual(result.questions.slice(0, 2).map((q: { selectedKey: string }) => q.selectedKey), given.slice(0, 2).map((a) => a.selectedKey));
for (const q of result.questions) {
    assert.deepEqual(q.pyq, codes.get(q.id)!.questionType === 'direct_pyq' ? { exam: 'BPSC 70th CCE', year: 2024 } : null);
}

/* ------------------------------------------ unseen questions come first */

// Opened and then cleared, as q4 was, counts as seen too. Everything else is offered before these four.
const seen = new Set([q1, q2, q3, q4].map((q) => q!.id));
const next = await start({ ...physics, size: 14 });
assert.ok(next.questions.every((q: Shown) => !seen.has(q.id)));
const whole = await start({ ...physics, size: 18 });
assert.equal(whole.questions.filter((q: Shown) => seen.has(q.id)).length, 4, 'seen ones still come when needed');

// A question whose options are changed later still shows the letters the learner answered with.
await db.update(questions).set({ keepOptionOrder: true }).where(eq(questions.id, q1!.id));
assert.equal(textsOf((await call(learner, 'GET', `/attempts/${id}/result`)).questions), textsOf(first.questions));

/* ------------------------------------------ everything else is as it was */

const old = await call(learner, 'POST', '/attempts', 201, { title: 'Old', filter: { limit: 50 }, config: { shuffleOptions: true } });
const award = old.questions.find((q: Shown) => q.stem === 'Who won?');
assert.deepEqual(award.options, options('ca'), 'current affairs options are never shuffled');
assert.equal(award.correctKey, 'A');
assert.equal(award.pyq, null);

console.log('gs-paper: all checks passed');
process.exit(0);
