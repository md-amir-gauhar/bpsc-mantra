import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { FREE_LIMITS, formatDay } from '@mantra/shared';
import { dailyActivity, magazineSrs, reviewStates, users } from '@mantra/db';
import { app } from '../src/app.ts';
import { invalidateUser } from '../src/auth.ts';
import { db } from '../src/db.ts';
import { devBypassEnabled, env } from '../src/env.ts';

if (env.NODE_ENV !== 'test' || !devBypassEnabled || new URL(env.DATABASE_URL).hostname !== 'localhost') {
    throw new Error('Use dev auth and a disposable localhost database with NODE_ENV=test');
}

const admin = 'plans-admin@mantra.test';
const learner = 'plans-learner@mantra.test';
const PRACTICE = FREE_LIMITS.practicePerDay;
const REVISION = FREE_LIMITS.revisionPerDay;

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

interface Started { attempt: { id: string }; questions: { id: string }[]; shortened: boolean }
const start = (email: string, status = 201, extra: object = {}) =>
    call<Started>(email, 'POST', '/attempts', status, { title: 'Set', filter: { limit: 50 }, mode: 'practice', config: {}, ...extra });
const submit = (email: string, { attempt, questions }: Started, answered = questions.length) =>
    call(email, 'POST', `/attempts/${attempt.id}/submit`, 200, {
        durationMs: 1000,
        answers: questions.slice(0, answered).map((q) => ({ questionId: q.id, selectedKey: 'A', timeSpentMs: 1000 })),
    });
const me = async (email: string) => (await call<{ user: { plan: string; limits: unknown } }>(email, 'GET', '/me')).user;

env.PLAN_LIMITS = false;
await me(admin);
await db.update(users).set({ isAdmin: true }).where(eq(users.email, admin));
invalidateUser(`dev_${admin}`);
const { magazine } = await call<{ magazine: { id: string } }>(admin, 'POST', '/magazines', 201, { title: 'May', month: 5, year: 2026 });
await call(admin, 'POST', '/imports', 201, {
    fileName: 'plans.csv',
    magazineId: magazine.id,
    questions: Array.from({ length: 80 }, (_, i) => ({
        stem: `Question ${i}`,
        labels: { Subject: 'Polity' },
        correctKey: 'A',
        options: ['A', 'B', 'C', 'D'].map((key) => ({ key, text: `Option ${key}` })),
    })),
});

const PRO_ONLY = async (status: number) => {
    await call(learner, 'POST', '/questions/search', status, {});
    await call(learner, 'POST', '/questions/count', status, {});
    await call(learner, 'GET', '/stats/topics', status);
    await call(learner, 'GET', '/reviews/retention', status);
};

// The landing page asks before anyone signs in. Nothing else is open.
const visitor = (path: string) => app.request(`/api${path}`);
assert.deepEqual(await (await visitor('/plans')).json(), { earlyAccess: true });
assert.equal((await visitor('/me')).status, 401);

// Switch off: a free account has everything.
assert.equal((await me(learner)).limits, null);
const open = await start(learner);
assert.deepEqual([open.questions.length, open.shortened], [50, false]);
await PRO_ONLY(200);

// Switch on. An opened set costs nothing until it is answered.
env.PLAN_LIMITS = true;
assert.deepEqual(await (await visitor('/plans')).json(), { earlyAccess: false });
assert.deepEqual((await me(learner)).limits, FREE_LIMITS);
assert.equal((await me(admin)).limits, null, 'admins need to see everything');
await PRO_ONLY(402);
await start(learner, 402, { mode: 'exam' });
const month = await start(learner, 201, { filter: { limit: 300, magazineIds: [magazine.id] } });
assert.deepEqual([month.questions.length, month.shortened], [PRACTICE, true], 'a long set is shortened');
await submit(learner, month, PRACTICE - 1);
assert.equal((await db.select().from(magazineSrs)).length, 0, 'part of a month is not the month');

// Untried, so that exactly PRACTICE different questions are due for revision below.
const last = await start(learner, 201, { filter: { limit: 50, status: 'unattempted' } });
assert.equal(last.questions.length, 1);
await submit(learner, last);
await start(learner, 402);

// A new day starts at midnight where the learner is, not in UTC. These two zones are never on the same date.
const zones = ['Pacific/Kiritimati', 'Pacific/Pago_Pago'];
for (const [here, elsewhere] of [zones, [...zones].reverse()]) {
    await call(learner, 'PATCH', '/me', 200, { timezone: here });
    await db.update(dailyActivity).set({ day: formatDay(new Date(), elsewhere!) });
    assert.equal((await start(learner)).questions.length, PRACTICE);
    await db.update(dailyActivity).set({ day: formatDay(new Date(), here!) });
    await start(learner, 402);
}

// Revision has its own allowance.
await db.update(reviewStates).set({ dueAt: new Date(Date.now() - 1000) });
interface Summary { due: number; dailyLimit: number; nextSession: number }
const summary = () => call<Summary>(learner, 'GET', '/reviews/summary');
const { due, dailyLimit, nextSession } = await summary();
assert.deepEqual([due, dailyLimit, nextSession], [PRACTICE, REVISION, Math.min(PRACTICE, REVISION)]);
const { questions } = await call<{ questions: { id: string }[] }>(learner, 'GET', '/reviews/queue?limit=200');
assert.ok(questions.length <= REVISION);
for (let i = 0; i < REVISION; i += 1) {
    await call(learner, 'POST', '/reviews/grade', 200, { questionId: questions[i % questions.length]!.id, selectedKey: 'A', timeSpentMs: 10 });
}
await db.update(reviewStates).set({ dueAt: new Date(Date.now() - 1000) });
assert.equal((await summary()).nextSession, 0);
await call(learner, 'GET', '/reviews/queue', 402);

// Learners cannot upgrade themselves; an admin can upgrade them, at once.
await call(learner, 'PATCH', '/me', 200, { plan: 'pro', dailyGoal: 25 });
assert.equal((await me(learner)).plan, 'free');
await call(learner, 'PATCH', '/admin/pro', 403, { email: learner, pro: true });
await call(admin, 'PATCH', '/admin/pro', 404, { email: 'nobody@mantra.test', pro: true });
await call(admin, 'PATCH', '/admin/pro', 200, { email: learner, pro: true });
assert.deepEqual(await call(admin, 'GET', '/admin/pro'), { members: [{ email: learner }] });
assert.equal((await me(learner)).limits, null);
assert.equal((await start(learner)).questions.length, 50);
await PRO_ONLY(200);
assert.ok((await summary()).nextSession > 0);

// Losing Pro in the middle of a mock does not lose the mock.
const mock = await start(learner, 201, { mode: 'exam' });
await call(admin, 'PATCH', '/admin/pro', 200, { email: learner, pro: false });
await start(learner, 402, { mode: 'exam' });
await submit(learner, mock);
await call(learner, 'GET', `/attempts/${mock.attempt.id}/result`);

console.log('Free limits and Pro access passed.');
process.exit(0);
