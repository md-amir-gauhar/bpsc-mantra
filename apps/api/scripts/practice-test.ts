import assert from 'node:assert/strict';
import { and, eq } from 'drizzle-orm';
import { reviewStates, users } from '@mantra/db';
import { app } from '../src/app.ts';
import { db } from '../src/db.ts';
import { devBypassEnabled, env } from '../src/env.ts';
import { isTestDatabase } from './test-database.ts';

if (env.NODE_ENV !== 'test' || !devBypassEnabled || !isTestDatabase(env.DATABASE_URL)) {
    throw new Error('Run this with `pnpm test`, which sets up its own database');
}

const admin = 'practice-admin@mantra.test';
const learner = 'practice-learner@mantra.test';
const other = 'practice-other@mantra.test';

async function call<T>(email: string, method: string, path: string, status = 200, body?: unknown): Promise<T> {
    const response = await app.request(`/api${path}`, {
        method,
        headers: { authorization: `Bearer dev:${email}`, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    const payload = await response.json();
    assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(payload)}`);
    return payload;
}

interface Row { id: string; name: string; total: number; tried: number; answers: number; correct: number; subjectId?: string | null }
interface Practice { total: number; unseen: number; wrong: number; bookmarked: number; subjects: Row[]; topics: Row[]; papers: Row[] }
interface Played { id: string; stem: string; bookmarked: boolean; correctKey?: string }
interface Started { attempt: { id: string; testId: string | null; testTitle: string; mode: string }; questions: Played[] }

const practice = (email = learner) => call<Practice>(email, 'GET', '/practice');
const start = (body: object, status = 201) => call<Started>(learner, 'POST', '/attempts', status, body);

await call(admin, 'GET', '/me');
await db.update(users).set({ isAdmin: true }).where(eq(users.email, admin));
const { user } = await call<{ user: { id: string } }>(learner, 'GET', '/me');

// An empty catalog is a normal state.
assert.deepEqual(await practice(), { total: 0, unseen: 0, wrong: 0, bookmarked: 0, subjects: [], topics: [], papers: [] });
await start({ title: 'Random', filter: {} }, 400);

const question = (stem: string, labels: Record<string, string>, extra: object = {}) => ({
    stem, labels, correctKey: 'A',
    options: [{ key: 'A', text: 'First' }, { key: 'B', text: 'Second' }],
    ...extra,
});
const load = (questions: object[]) => call<{ imported: number; duplicates: number }>(admin, 'POST', '/imports', 201, { fileName: 'practice.csv', questions });
await load([
    question('Rights one', { Subject: 'Polity', Topic: 'Rights' }),
    question('Rights two', { Subject: 'Polity', Topic: 'Rights' }, { explanation: 'Original' }),
    question('Old paper', { Subject: 'History', 'Previous Year': '70th BPSC' }),
    question('No labels', {}),
]);

// Re-import fills blanks and never overwrites.
assert.deepEqual(
    await load([
        question('Rights one', {}, { explanation: 'Added later', sourceRef: 'p. 12', difficulty: 'hard' }),
        question('Rights two', {}, { explanation: 'Replacement' }),
        question('No labels', {}),
    ]).then(({ imported, duplicates }) => [imported, duplicates]),
    [0, 3],
);
const { questions: all } = await call<{ questions: { id: string; stem: string; explanation: string | null; sourceRef: string | null; difficulty: string | null; bookmarked: boolean }[] }>(learner, 'POST', '/questions/search', 200, {});
const find = (stem: string) => all.find((q) => q.stem === stem)!;
assert.deepEqual([find('Rights one').explanation, find('Rights one').sourceRef, find('Rights one').difficulty], ['Added later', 'p. 12', 'hard']);
assert.equal(find('Rights two').explanation, 'Original');
assert.equal(find('No labels').explanation, null);

const before = await practice();
const topic = before.topics[0]!;
assert.deepEqual([before.total, before.unseen, before.wrong, before.bookmarked], [4, 4, 0, 0]);
assert.deepEqual(before.subjects.map((s) => [s.name, s.total, s.tried]), [['History', 1, 0], ['Polity', 2, 0]]);
assert.deepEqual([topic.name, topic.total, topic.subjectId], ['Rights', 2, before.subjects[1]!.id]);
assert.deepEqual(before.papers.map((p) => [p.name, p.total]), [['70th BPSC', 1]]);

// A drill runs without leaving a saved test behind.
const drill = await start({ title: 'Rights', filter: { labelIds: [topic.id], limit: 10 } });
assert.deepEqual([drill.attempt.testId, drill.attempt.testTitle, drill.attempt.mode], [null, 'Rights', 'practice']);
assert.deepEqual(drill.questions.map((q) => q.stem).sort(), ['Rights one', 'Rights two']);
assert.ok(drill.questions.every((q) => q.correctKey === 'A' && !q.bookmarked));
assert.deepEqual((await call<{ tests: unknown[] }>(learner, 'GET', '/tests')).tests, []);

// A bookmark follows the question everywhere, for its owner only.
await call(learner, 'PUT', `/questions/${find('Rights one').id}/bookmark`);
const resumed = await call<Started>(learner, 'GET', `/attempts/${drill.attempt.id}`);
assert.deepEqual(resumed.questions.filter((q) => q.bookmarked).map((q) => q.stem), ['Rights one']);
assert.equal((await practice()).bookmarked, 1);
assert.equal((await practice(other)).bookmarked, 0);

// Practice: one wrong answer, one question opened but left blank.
await call(learner, 'POST', `/attempts/${drill.attempt.id}/submit`, 200, {
    durationMs: 9000,
    answers: [
        { questionId: find('Rights one').id, selectedKey: 'B', timeSpentMs: 5000 },
        { questionId: find('Rights two').id, selectedKey: null, timeSpentMs: 4000 },
    ],
});
const scheduled = async (stem: string) =>
    (await db.select().from(reviewStates).where(and(eq(reviewStates.ownerId, user.id), eq(reviewStates.questionId, find(stem).id)))).length;
assert.deepEqual([await scheduled('Rights one'), await scheduled('Rights two')], [1, 0], 'a blank in practice is not a miss');

const result = await call<{ questions: (Played & { topic: string | null; subject: string | null; isCorrect: boolean | null })[] }>(learner, 'GET', `/attempts/${drill.attempt.id}/result`);
assert.deepEqual(result.questions.map((q) => [q.topic, q.subject]), [['Rights', 'Polity'], ['Rights', 'Polity']]);
assert.deepEqual(result.questions.find((q) => q.stem === 'Rights one')!.bookmarked, true);

const after = await practice();
assert.deepEqual([after.unseen, after.wrong], [3, 1]);
assert.deepEqual([after.topics[0]!.tried, after.topics[0]!.answers, after.topics[0]!.correct], [1, 1, 0]);
assert.deepEqual((await start({ title: 'Mistakes', filter: { status: 'wrong' } })).questions.map((q) => q.stem), ['Rights one']);
assert.deepEqual((await start({ title: 'Saved', filter: { status: 'bookmarked' } })).questions.map((q) => q.stem), ['Rights one']);

// "Weakest first" really is: the question answered wrong leads, however often the set is drawn.
for (let i = 0; i < 8; i += 1) {
    const weakest = await start({ title: 'Weakest', filter: { labelIds: [topic.id], status: 'all', order: 'accuracy' } });
    assert.equal(weakest.questions[0]!.stem, 'Rights one');
}

// A timed drill hides the key, and a question opened and left blank still counts.
const timed = await start({ title: 'Timed', filter: { labelIds: [topic.id] }, mode: 'exam', config: { durationMinutes: 5 } });
assert.ok(timed.questions.every((q) => q.correctKey === undefined));
await call(learner, 'POST', `/attempts/${timed.attempt.id}/submit`, 200, {
    durationMs: 4000,
    answers: [{ questionId: find('Rights two').id, selectedKey: null, timeSpentMs: 4000 }],
});
assert.equal(await scheduled('Rights two'), 1);

await start({ filter: {} }, 400);
await start({ title: 'Bad', filter: { labelIds: ['nope'] } }, 400);

console.log('Practice modes, bookmarks and re-import passed.');
process.exit(0);
