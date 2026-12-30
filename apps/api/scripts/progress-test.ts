import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { DAY_MS, formatDay } from '@mantra/shared';
import { reviewLogs, users } from '@mantra/db';
import { app } from '../src/app.ts';
import { db } from '../src/db.ts';
import { devBypassEnabled, env } from '../src/env.ts';
import { isTestDatabase } from './test-database.ts';

if (env.NODE_ENV !== 'test' || !devBypassEnabled || !isTestDatabase(env.DATABASE_URL)) {
    throw new Error('Run this with `pnpm test`, which sets up its own database');
}

const admin = 'progress-admin@mantra.test';
const learner = 'progress-learner@mantra.test';
const other = 'progress-other@mantra.test';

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

interface Topic { id: string; name: string; kind: string; answers: number; correct: number; recentAnswers: number; recentCorrect: number }
const topics = async (email: string) => (await call<{ topics: Topic[] }>(email, 'GET', '/stats/topics')).topics;

await call(admin, 'GET', '/me');
await db.update(users).set({ isAdmin: true }).where(eq(users.email, admin));
await call(admin, 'POST', '/imports', 201, {
    fileName: 'progress.csv',
    questions: Array.from({ length: 6 }, (_, i) => ({
        stem: `Question ${i}`,
        // Two in each topic of Polity, one in History without a topic, one with neither.
        labels: i < 4 ? { Subject: 'Polity', Topic: i < 2 ? 'Rights' : 'Courts', Exam: 'BPSC' } : i === 4 ? { Subject: 'History' } : {},
        correctKey: 'A',
        options: ['A', 'B', 'C', 'D'].map((key) => ({ key, text: `Option ${key}` })),
    })),
});

async function answerAll(email: string, keyFor: (stem: string) => string) {
    const { attempt, questions } = await call<{ attempt: { id: string }; questions: { id: string; stem: string }[] }>(
        email, 'POST', '/attempts', 201, { title: 'Set', filter: { limit: 6 }, mode: 'practice', config: {} },
    );
    assert.equal(questions.length, 6);
    const answers = questions.map((q) => ({ questionId: q.id, selectedKey: keyFor(q.stem), timeSpentMs: 1000 }));
    await call(email, 'POST', `/attempts/${attempt.id}/submit`, 200, { answers, durationMs: 6000 });
}

assert.deepEqual(await topics(learner), [], 'a new learner has no topics to report');

// All wrong long ago, then Rights right today.
await answerAll(learner, () => 'B');
const [{ id: ownerId }] = await db.select({ id: users.id }).from(users).where(eq(users.email, learner));
await db.update(reviewLogs).set({ reviewedAt: new Date(Date.now() - 40 * DAY_MS) }).where(eq(reviewLogs.ownerId, ownerId));
await answerAll(learner, (stem) => (stem === 'Question 0' || stem === 'Question 1' ? 'A' : 'B'));
await answerAll(other, () => 'A');

const seen = Object.fromEntries((await topics(learner)).map((t) => [`${t.kind} ${t.name}`, [t.answers, t.correct, t.recentAnswers, t.recentCorrect]]));
assert.deepEqual(seen, {
    'subject Polity': [8, 2, 4, 2],
    'subject History': [2, 0, 1, 0],
    'topic Rights': [4, 2, 2, 2],
    'topic Courts': [4, 0, 2, 0],
});

// The same answers the revision page counts, so the two never disagree about a topic.
const { topics: revision } = await call<{ topics: { name: string; answers: number; correct: number }[] }>(learner, 'GET', '/reviews/summary');
for (const name of ['Rights', 'Courts']) {
    const mine = seen[`topic ${name}`]!;
    const theirs = revision.find((t) => t.name === name)!;
    assert.deepEqual([theirs.answers, theirs.correct], mine.slice(0, 2));
}

// A streak counts only while it is alive: practised today, or yesterday with today still open.
const streak = async () => (await call<{ user: { streak: number; longestStreak: number } }>(learner, 'GET', '/stats/dashboard')).user;
const practisedLast = (daysAgo: number) =>
    db.update(users)
        .set({ streakCount: 9, longestStreak: 9, lastActiveOn: formatDay(new Date(Date.now() - daysAgo * DAY_MS), 'Asia/Kolkata') })
        .where(eq(users.id, ownerId));
for (const [daysAgo, expected] of [[0, 9], [1, 9], [2, 0]] as const) {
    await practisedLast(daysAgo);
    const { streak: current, longestStreak } = await streak();
    assert.deepEqual([current, longestStreak], [expected, 9], `last practised ${daysAgo} days ago`);
}

console.log('Progress by subject and topic passed.');
process.exit(0);
