import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { questions, users } from '@mantra/db';
import { LIMITS } from '@mantra/shared';
import { app } from '../src/app.ts';
import { db } from '../src/db.ts';
import { devBypassEnabled, env } from '../src/env.ts';

if (env.NODE_ENV !== 'test' || !devBypassEnabled || new URL(env.DATABASE_URL).hostname !== 'localhost') {
    throw new Error('Use dev auth and a disposable localhost database with NODE_ENV=test');
}

const admin = 'catalog-admin@mantra.test';
const learner = 'catalog-learner@mantra.test';
const other = 'catalog-other@mantra.test';

async function call<T>(email: string, method: string, path: string, status = 200, body?: unknown): Promise<T> {
    const response = await app.request(`/api${path}`, {
        method,
        headers: {
            authorization: `Bearer dev:${email}`,
            'content-type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    const payload = await response.json();
    assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(payload)}`);
    return payload;
}

await call(admin, 'GET', '/me');
const { user } = await call<{ user: { id: string } }>(learner, 'GET', '/me');
await call(other, 'GET', '/me');
await db.update(users).set({ isAdmin: true }).where(eq(users.email, admin));

const input = {
    fileName: 'catalog.csv',
    testTitle: 'Published paper',
    newMagazine: { title: 'Catalog month', month: 1, year: 2026 },
    questions: [{
        stem: 'Which option is correct?',
        options: [{ key: 'A', text: 'First' }, { key: 'B', text: 'Second' }],
        correctKey: 'A',
        labels: { Subject: 'Polity' },
    }],
};

await call(learner, 'POST', '/imports', 403, input);
await call(learner, 'POST', '/magazines', 403, input.newMagazine);
await call(learner, 'PATCH', '/admin', 403, { email: learner, isAdmin: true });

const [{ id: privateId }] = await db.insert(questions)
    .values({ ...input.questions[0]!, ownerId: user.id, stem: 'Private question', contentHash: 'private-test' })
    .returning({ id: questions.id });
const published = await call<{ test: { id: string }; magazine: { id: string } }>(admin, 'POST', '/imports', 201, input);
const catalog = await call<{ questions: { id: string; shared: boolean }[] }>(other, 'POST', '/questions/search', 200, {});
assert.equal(catalog.questions.length, 1);
const sharedQuestion = catalog.questions[0]!;
assert.equal(sharedQuestion.shared, true);
await call(other, 'GET', `/questions/${privateId}`, 404);
await call(admin, 'GET', `/questions/${privateId}`, 404);
await call(other, 'DELETE', `/questions/${sharedQuestion.id}`, 404);
await call(other, 'DELETE', `/magazines/${published.magazine.id}`, 404);
await call(other, 'DELETE', `/tests/${published.test.id}`, 404);
await call(other, 'PUT', `/questions/${privateId}/note`, 404, { body: 'Private note' });
await call(learner, 'PUT', `/questions/${sharedQuestion.id}/bookmark`);
const otherBookmarks = await call<{ total: number }>(other, 'POST', '/questions/count', 200, { status: 'bookmarked' });
assert.equal(otherBookmarks.total, 0);

const { attempt } = await call<{ attempt: { id: string } }>(learner, 'POST', '/attempts', 201, {
    testId: published.test.id,
    mode: 'exam',
});
await call(other, 'GET', `/attempts/${attempt.id}`, 404);
await call(learner, 'POST', `/attempts/${attempt.id}/submit`, 200, {
    answers: [{ questionId: sharedQuestion.id, selectedKey: 'B', timeSpentMs: 1000 }],
    durationMs: 1000,
});
for (const [email, count] of [[learner, 1], [other, 0]] as const) {
    const { bank } = await call<{ bank: { attempted: number } }>(email, 'GET', '/stats/dashboard');
    assert.equal(bank.attempted, count);
    const { total } = await call<{ total: number }>(email, 'POST', '/questions/count', 200, { status: 'wrong' });
    assert.equal(total, count);
    const { magazine } = await call<{ magazine: { wrongCount: number } }>(email, 'GET', `/magazines/${published.magazine.id}`);
    assert.equal(magazine.wrongCount, count);
    const { test } = await call<{ test: { attemptCount: number } }>(email, 'GET', `/tests/${published.test.id}`);
    assert.equal(test.attemptCount, count);
}
const { test: drill } = await call<{ test: { id: string } }>(learner, 'POST', '/tests', 201, {
    title: 'Private magazine drill', kind: 'smart', filter: { magazineIds: [published.magazine.id] },
});
await call(other, 'GET', `/tests/${drill.id}`, 404);
const { attempt: drillAttempt } = await call<{ attempt: { id: string } }>(learner, 'POST', '/attempts', 201, { testId: drill.id });
await call(learner, 'POST', `/attempts/${drillAttempt.id}/submit`, 200, {
    answers: [{ questionId: sharedQuestion.id, selectedKey: 'A', timeSpentMs: 1000 }],
    durationMs: 1000,
});
const first = await call<{ magazine: { due: boolean; nextDueAt: string | null } }>(learner, 'GET', `/magazines/${published.magazine.id}`);
const second = await call<{ magazine: { due: boolean; nextDueAt: string | null } }>(other, 'GET', `/magazines/${published.magazine.id}`);
assert.equal(first.magazine.due, false);
assert.ok(first.magazine.nextDueAt);
assert.equal(second.magazine.due, true);
assert.equal(second.magazine.nextDueAt, null);

await call(admin, 'PATCH', '/admin', 200, { email: other, isAdmin: true });
await call(other, 'GET', '/admin');
await call(other, 'PATCH', '/admin', 400, { email: other, isAdmin: false });
await call(admin, 'PATCH', '/admin', 200, { email: other, isAdmin: false });
await call(other, 'GET', '/admin', 403);
// Signing in with a new uid but a known verified email keeps the same account.
const relogin = 'catalog-relogin@mantra.test';
const [existing] = await db.insert(users).values({ firebaseUid: 'previous-uid', email: relogin }).returning({ id: users.id });
const { user: returning } = await call<{ user: { id: string } }>(relogin, 'GET', '/me');
assert.equal(returning.id, existing!.id);

// A published test reports the capped size it really has, not the size of the CSV.
const oversized = await call<{ imported: number; test: { id: string } }>(admin, 'POST', '/imports', 201, {
    fileName: 'oversized.csv',
    testTitle: 'Oversized paper',
    questions: Array.from({ length: LIMITS.maxQuestionsPerTest + 1 }, (_, i) => ({ ...input.questions[0]!, stem: `Oversized ${i}` })),
});
assert.equal(oversized.imported, LIMITS.maxQuestionsPerTest + 1);
const { test: capped } = await call<{ test: { questionCount: number; config: { durationMinutes: number } } }>(learner, 'GET', `/tests/${oversized.test.id}`);
const { questions: cappedQuestions } = await call<{ questions: unknown[] }>(learner, 'GET', `/tests/${oversized.test.id}/questions`);
assert.equal(cappedQuestions.length, LIMITS.maxQuestionsPerTest);
assert.equal(capped.questionCount, cappedQuestions.length);
assert.equal(capped.config.durationMinutes, Math.round(LIMITS.maxQuestionsPerTest * 0.75));

// An attempt can still be closed after an admin deletes every question in it.
const removed = await call<{ magazine: { id: string } }>(admin, 'POST', '/imports', 201, {
    fileName: 'removed.csv',
    newMagazine: { title: 'Removed month', month: 2, year: 2026 },
    questions: [{ ...input.questions[0]!, stem: 'Soon deleted' }],
});
const { test: removedDrill } = await call<{ test: { id: string } }>(learner, 'POST', '/tests', 201, {
    title: 'Removed drill', kind: 'smart', filter: { magazineIds: [removed.magazine.id] },
});
const { attempt: orphan, questions: [doomed] } = await call<{ attempt: { id: string }; questions: { id: string }[] }>(learner, 'POST', '/attempts', 201, { testId: removedDrill.id });
await call(admin, 'DELETE', `/questions/${doomed!.id}`);
const { score: emptyScore } = await call<{ score: { total: number; percentage: number } }>(learner, 'POST', `/attempts/${orphan.id}/submit`, 200, { answers: [], durationMs: 1000 });
assert.deepEqual([emptyScore.total, emptyScore.percentage], [0, 0]);
const { magazine: untouched } = await call<{ magazine: { nextDueAt: string | null } }>(learner, 'GET', `/magazines/${removed.magazine.id}`);
assert.equal(untouched.nextDueAt, null);

console.log('Shared catalog and learner isolation passed.');
