import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { CCE_PATTERN, NOT_ATTEMPTED } from '@mantra/shared';
import { users } from '@mantra/db';
import { app } from '../src/app.ts';
import { db } from '../src/db.ts';
import { devBypassEnabled, env } from '../src/env.ts';
import { isTestDatabase } from './test-database.ts';

if (env.NODE_ENV !== 'test' || !devBypassEnabled || !isTestDatabase(env.DATABASE_URL)) {
    throw new Error('Run this with `pnpm test`, which sets up its own database');
}

const admin = 'mock-admin@mantra.test';
const learner = 'mock-learner@mantra.test';
const other = 'mock-other@mantra.test';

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

interface Attempt { id: string; score: number; maxScore: number; accuracy: number; skippedCount: number; mode: string; testTitle: string }
interface Result {
    attempt: Attempt;
    questions: { id: string; selectedKey: string | null; isCorrect: boolean | null; subjectId: string | null; topicId: string | null; topic: string | null }[];
    previous: { id: string; score: number; percentage: number; accuracy: number; submittedAt: string }[];
}

await call(admin, 'GET', '/me');
await db.update(users).set({ isAdmin: true }).where(eq(users.email, admin));
await call(admin, 'POST', '/imports', 201, {
    fileName: 'mock.csv',
    questions: Array.from({ length: 5 }, (_, i) => ({
        stem: `Question ${i}`,
        labels: { Subject: 'Polity', Topic: 'Rights' },
        correctKey: 'A',
        options: ['A', 'B', 'C', 'D'].map((key) => ({ key, text: `Option ${key}` })),
    })),
});

const { questions: _questions, durationMinutes: _minutes, ...marking } = CCE_PATTERN;

/** Takes a paper, choosing `keys` in order. */
async function sit(email: string, title: string, keys: (string | null)[], extra: object = {}) {
    const { attempt, questions } = await call<{ attempt: Attempt; questions: { id: string }[] }>(email, 'POST', '/attempts', 201, {
        title, filter: { limit: 5 }, mode: 'exam', config: { ...marking, durationMinutes: 4 }, ...extra,
    });
    const answers = questions.map((q, i) => ({ questionId: q.id, selectedKey: keys[i] ?? null, timeSpentMs: 1000 }));
    // The autosave must accept the same answers as the submit.
    await call(email, 'PATCH', `/attempts/${attempt.id}`, 200, { answers });
    const done = await call<{ attempt: Attempt }>(email, 'POST', `/attempts/${attempt.id}/submit`, 200, { answers, durationMs: 5000 });
    return done.attempt;
}
const result = (email: string, id: string) => call<Result>(email, 'GET', `/attempts/${id}/result`);

// Two right, one wrong, one "Not attempted", one blank.
const first = await sit(learner, 'Polity mock', ['A', 'A', 'B', NOT_ATTEMPTED, null]);
assert.deepEqual([first.score, first.maxScore, first.skippedCount], [1.33, 5, 2]);

const firstResult = await result(learner, first.id);
assert.deepEqual(firstResult.previous, [], 'nothing to compare a first attempt with');
assert.deepEqual(firstResult.questions.map((q) => q.selectedKey), ['A', 'A', 'B', NOT_ATTEMPTED, null]);
assert.deepEqual(firstResult.questions.map((q) => q.isCorrect), [true, true, false, null, null]);
assert.ok(firstResult.questions.every((q) => q.topic === 'Rights' && q.topicId && q.subjectId && q.topicId !== q.subjectId));

// Only the learner's own earlier timed attempts at the same paper are compared.
await sit(other, 'Polity mock', ['A', 'A', 'A', 'A', 'A']);
await sit(learner, 'History mock', ['A']);
await sit(learner, 'Polity mock', ['A', 'A', 'A', 'A', 'A'], { mode: 'practice' });
const second = await sit(learner, 'Polity mock', ['A', 'A', 'A', 'A', 'B']);
const secondResult = await result(learner, second.id);
assert.deepEqual(secondResult.previous.map((p) => [p.id, p.score]), [[first.id, first.score]]);
assert.deepEqual((await result(learner, first.id)).previous, [], 'later attempts are not "previous"');

// A saved test is compared by test, even after a rename.
const { test } = await call<{ test: { id: string } }>(learner, 'POST', '/tests', 201, {
    title: 'My paper', kind: 'smart', filter: { limit: 5 }, config: { ...marking, durationMinutes: 4 },
});
const saved = (title: string, keys: string[]) => sit(learner, title, keys, { testId: test.id });
const a = await saved('ignored', ['A', 'A', 'A', 'A', 'A']);
await call(learner, 'PATCH', `/tests/${test.id}`, 200, { title: 'Renamed' });
const b = await saved('ignored', ['A', 'A', 'A', 'A', 'A']);
assert.deepEqual((await result(learner, b.id)).previous.map((p) => p.id), [a.id]);

// Practice never charges for a blank, even with exam marking set.
const practice = await sit(learner, 'Untimed', ['A'], { mode: 'practice' });
assert.equal(practice.score, 1);

// Mock history holds timed attempts only, newest first.
const { attempts } = await call<{ attempts: Attempt[] }>(learner, 'GET', '/attempts?mode=exam');
assert.deepEqual(attempts.map((x) => x.id).slice(0, 2), [b.id, a.id]);
assert.ok(attempts.every((x) => x.mode === 'exam') && attempts.length === 5);
await call(learner, 'GET', '/attempts?mode=nope', 400);

console.log('Mock marking, history and comparison passed.');
process.exit(0);
