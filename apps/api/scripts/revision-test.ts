import assert from 'node:assert/strict';
import { and, eq } from 'drizzle-orm';
import { dailyActivity, reviewLogs, reviewStates, users } from '@mantra/db';
import { formatDay, shiftDay, startOfDay } from '@mantra/shared';
import { app } from '../src/app.ts';
import { db } from '../src/db.ts';
import { devBypassEnabled, env } from '../src/env.ts';
import { isTestDatabase } from './test-database.ts';

if (env.NODE_ENV !== 'test' || !devBypassEnabled || !isTestDatabase(env.DATABASE_URL)) {
    throw new Error('Run this with `pnpm test`, which sets up its own database');
}

const admin = 'revision-admin@mantra.test';
const learner = 'revision-learner@mantra.test';
const other = 'revision-other@mantra.test';
const TZ = 'Asia/Kolkata';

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

interface Queued { id: string; stem: string; topic: string | null; subject: string | null; reason: string; note: string | null; nextDays: Record<string, number> }
interface Summary {
    practised: number; due: number; overdue: number; priority: number; doneToday: number;
    topics: { id: string | null; name: string; subject: string | null; due: number; overdue: number; missed: number; weak: boolean; oldestDueAt: string }[];
}
const queue = async (query = '') => (await call<{ questions: Queued[] }>(learner, 'GET', `/reviews/queue${query}`)).questions;
const summary = (email = learner) => call<Summary>(email, 'GET', '/reviews/summary');

await call(admin, 'GET', '/me');
await db.update(users).set({ isAdmin: true }).where(eq(users.email, admin));
const { user } = await call<{ user: { id: string } }>(learner, 'GET', '/me');

const question = (stem: string, labels: Record<string, string>) => ({
    stem, labels, correctKey: 'A',
    options: [{ key: 'A', text: 'First' }, { key: 'B', text: 'Second' }],
});
await call(admin, 'POST', '/imports', 201, {
    fileName: 'revision.csv',
    questions: [
        question('Topic one', { Subject: 'Polity', Topic: 'Rights' }),
        question('Topic two', { Subject: 'Polity', Topic: 'Rights' }),
        question('Subject only', { Subject: 'Polity' }),
        question('No labels', {}),
        question('Never tried', { Subject: 'Polity', Topic: 'Rights' }),
    ],
});
const { questions: all } = await call<{ questions: { id: string; stem: string }[] }>(learner, 'POST', '/questions/search', 200, {});
const id = (stem: string) => all.find((q) => q.stem === stem)!.id;

// Nothing practised: no due work, and unseen questions stay out of the queue.
assert.deepEqual(await queue(), []);
assert.deepEqual(await summary().then((s) => [s.practised, s.due, s.topics.length]), [0, 0, 0]);

const grade = (stem: string, selectedKey: string, confidence?: string) =>
    call<{ isCorrect: boolean; recorded: { intervalDays: number; dueAt: string } }>(learner, 'POST', '/reviews/grade', 200, {
        questionId: id(stem), selectedKey, timeSpentMs: 5000, confidence,
    });

const today = formatDay(new Date(), TZ);
const sure = await grade('Topic one', 'A', 'sure');
assert.equal(sure.recorded.intervalDays, 1);
assert.equal(sure.recorded.dueAt, startOfDay(shiftDay(today, 1), TZ).toISOString());
await grade('Topic two', 'B', 'sure');
await grade('Subject only', 'A', 'guessed');
await grade('No labels', 'A');
await call(learner, 'POST', '/reviews/grade', 400, { questionId: id('No labels'), selectedKey: 'A', timeSpentMs: 1, confidence: 'certain' });

const logged = async (stem: string) =>
    (await db.select().from(reviewLogs).where(and(eq(reviewLogs.ownerId, user.id), eq(reviewLogs.questionId, id(stem)))))[0]!;
assert.equal((await logged('Topic one')).confidence, 'sure');
assert.equal((await logged('Topic two')).confidence, null, 'a wrong answer has no rating');
assert.equal((await logged('Subject only')).confidence, 'guessed');
assert.equal((await logged('No labels')).confidence, null);

// Move the clock: two questions fell due days ago, one fell due today, one is still ahead.
const due = (stem: string, daysAgo: number) =>
    db.update(reviewStates).set({
        dueAt: startOfDay(shiftDay(today, -daysAgo), TZ),
        lastReviewedAt: startOfDay(shiftDay(today, -daysAgo - 1), TZ),
    }).where(and(eq(reviewStates.ownerId, user.id), eq(reviewStates.questionId, id(stem))));
await due('Topic two', 3);
await due('Subject only', 1);
await due('No labels', 0);

const state = await summary();
assert.deepEqual([state.practised, state.due, state.overdue, state.priority, state.doneToday], [4, 3, 2, 2, 4]);
const topic = (name: string) => state.topics.find((t) => t.name === name)!;
assert.deepEqual([topic('Rights').subject, topic('Rights').due, topic('Rights').missed], ['Polity', 1, 1]);
assert.equal(new Date(topic('Rights').oldestDueAt).getTime(), startOfDay(shiftDay(today, -3), TZ).getTime());
assert.deepEqual(state.topics.map((t) => t.name), ['Rights', 'Polity', 'Other questions'], 'longest waiting first');
assert.deepEqual([topic('Polity').subject, topic('Polity').due, topic('Polity').id !== null], [null, 1, true]);
assert.deepEqual([topic('Other questions').id, topic('Other questions').overdue], [null, 0]);
assert.ok(state.topics.every((t) => !t.weak), 'too few answers to call a topic weak');

const queued = await queue();
assert.deepEqual(queued.map((q) => q.stem), ['Topic two', 'Subject only', 'No labels']);
assert.equal(queued[0]!.reason, 'You missed this 4 days ago. It was due 3 days ago.');
assert.equal(queued[1]!.reason, 'You guessed this right 2 days ago. It was due yesterday.');
assert.equal(queued[2]!.reason, 'You got this right yesterday. It is due today.');
assert.deepEqual(queued[2]!.nextDays, { guessed: 1, unsure: 2, sure: 3 });

// Every start button serves exactly what its card counted.
assert.deepEqual((await queue(`?topic=${topic('Rights').id}`)).map((q) => q.stem), ['Topic two']);
assert.deepEqual((await queue(`?topic=${topic('Polity').id}`)).map((q) => q.stem), ['Subject only']);
assert.deepEqual((await queue('?topic=none')).map((q) => q.stem), ['No labels']);
assert.deepEqual((await queue('?priority=1')).map((q) => q.stem), ['Topic two', 'Subject only']);
await call(learner, 'GET', '/reviews/queue?topic=nonsense', 400);

const { forecast } = await call<{ forecast: { day: string; count: number }[] }>(learner, 'GET', '/reviews/forecast');
assert.deepEqual(forecast, [{ day: today, count: 3 }, { day: shiftDay(today, 1), count: 1 }]);

// The daily limit shortens a session: four of ten are done, so up to six may follow.
await call(learner, 'PATCH', '/me', 200, { reviewDailyCap: 10 });
assert.equal((await queue()).length, 3);
await db.update(dailyActivity).set({ reviewsDone: 8 }).where(eq(dailyActivity.ownerId, user.id));
assert.equal((await queue()).length, 2);
await db.update(dailyActivity).set({ reviewsDone: 10 }).where(eq(dailyActivity.ownerId, user.id));
assert.equal((await queue()).length, 3, 'past the limit the learner may still carry on');

// Notes and progress stay with their learner.
await call(learner, 'PUT', `/questions/${id('No labels')}/note`, 200, { body: 'Remember this' });
assert.equal((await queue('?topic=none'))[0]!.note, 'Remember this');
assert.equal((await summary(other)).practised, 0);

// Older installed apps answer without a rating and still work.
await call(learner, 'POST', '/reviews/grade', 200, { questionId: id('No labels'), selectedKey: 'A', timeSpentMs: 5000, guessed: false });

// Home: the target exam is one of a known list, and only a submitted timed test counts as a mock.
interface Home { user: { targetExam: string | null; createdAt: string; reviewDailyCap: number }; lastTimedTestAt: string | null }
const home = () => call<Home>(learner, 'GET', '/stats/dashboard');
assert.deepEqual([(await home()).user.targetExam, (await home()).lastTimedTestAt], [null, null]);
await call(learner, 'PATCH', '/me', 400, { targetExam: 'upsc' });
await call(learner, 'PATCH', '/me', 200, { targetExam: 'bpsc_cce', examDate: null, dailyGoal: 20 });
assert.equal((await home()).user.targetExam, 'bpsc_cce');
assert.equal((await call<{ user: { targetExam: string } }>(learner, 'GET', '/me')).user.targetExam, 'bpsc_cce');

const { test: timed } = await call<{ test: { id: string } }>(learner, 'POST', '/tests', 201, { title: 'Timed', kind: 'smart', filter: { limit: 2 } });
for (const mode of ['practice', 'exam']) {
    const { attempt } = await call<{ attempt: { id: string } }>(learner, 'POST', '/attempts', 201, { testId: timed.id, mode });
    assert.equal((await home()).lastTimedTestAt, null, 'an unfinished test does not count');
    await call(learner, 'POST', `/attempts/${attempt.id}/submit`, 200, { answers: [], durationMs: 0 });
    assert.equal((await home()).lastTimedTestAt !== null, mode === 'exam');
}

console.log('Revision, ratings and Home data passed.');
process.exit(0);
