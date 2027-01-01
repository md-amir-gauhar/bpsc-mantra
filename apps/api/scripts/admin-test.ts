import assert from 'node:assert/strict';
import { and, eq, sql } from 'drizzle-orm';
import { labels, questions, tests, users } from '@mantra/db';
import { app } from '../src/app.ts';
import { db } from '../src/db.ts';
import { devBypassEnabled, env } from '../src/env.ts';
import { isTestDatabase } from './test-database.ts';
import { CATALOG_OWNER_ID } from '../src/lib/catalog.ts';

if (env.NODE_ENV !== 'test' || !devBypassEnabled || !isTestDatabase(env.DATABASE_URL)) {
    throw new Error('Run this with `pnpm test`, which sets up its own database');
}

const admin = 'admin-boss@mantra.test';
const second = 'admin-second@mantra.test';
const learner = 'admin-learner@mantra.test';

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

const adminId = (await call(admin, 'GET', '/me')).user.id as string;
const secondId = (await call(second, 'GET', '/me')).user.id as string;
const learnerId = (await call(learner, 'GET', '/me')).user.id as string;
await db.update(users).set({ isAdmin: true }).where(eq(users.id, adminId));

const make = (n: number, topic?: string) => ({
    stem: `Admin question ${n}`,
    options: [{ key: 'A', text: `First ${n}` }, { key: 'B', text: `Second ${n}` }],
    correctKey: 'A',
    labels: { Subject: 'Polity', ...(topic ? { Topic: topic } : {}) },
});
const blank = { explanation: null, sourceRef: null, difficulty: null, magazineId: null, labels: [] };
const someId = '11111111-1111-4111-8111-111111111111';

/* ---------------------------------------------------------------- access */

for (const [method, path, body] of [
    ['GET', '/admin/overview'],
    ['GET', '/admin/users'],
    ['PATCH', `/admin/users/${learnerId}`, { isAdmin: true }],
    ['GET', '/admin/questions'],
    ['POST', '/admin/questions', { ...make(0), ...blank }],
    ['PUT', `/admin/questions/${someId}`, { ...make(0), ...blank }],
    ['POST', '/admin/questions/bulk', { ids: [someId], action: 'delete' }],
    ['PATCH', `/admin/labels/${someId}`, { name: 'x' }],
    ['POST', `/admin/labels/${someId}/merge`, { intoId: someId }],
    ['DELETE', `/admin/labels/${someId}`],
    ['DELETE', `/admin/labels/groups/${someId}`],
    ['GET', '/admin/tests'],
    ['GET', '/admin/imports'],
    ['DELETE', `/admin/imports/${someId}`],
] as const) {
    await call(learner, method, path, 403, body);
}

/* ----------------------------------------------------------------- users */

const everyone = await call(admin, 'GET', '/admin/users');
assert.equal(everyone.total, 3, 'the catalog account is not a user');
assert.deepEqual(
    Object.keys(everyone.users[0]).sort(),
    ['blockedAt', 'createdAt', 'currentAffairsUntil', 'displayName', 'email', 'generalStudiesUntil', 'id', 'isAdmin', 'lastSeenAt', 'plan'],
    'no answers, scores or streaks',
);
assert.deepEqual((await call(admin, 'GET', '/admin/users?search=LEARNER')).users.map((u: { email: string }) => u.email), [learner]);
assert.equal((await call(admin, 'GET', '/admin/users?search=%25')).total, 0, 'a % is searched for, not a wildcard');
assert.equal((await call(admin, 'GET', '/admin/users?page=2')).users.length, 0);

const lastSeen = async () => (await call(admin, 'GET', '/admin/users?search=learner')).users[0].lastSeenAt;
const seen = await lastSeen();
await call(admin, 'PATCH', `/admin/users/${learnerId}`, 200, { plan: 'pro' });
assert.equal(await lastSeen(), seen, 'an admin change does not count as the learner being active');
assert.equal((await call(learner, 'GET', '/me')).user.plan, 'pro');
assert.equal((await call(admin, 'GET', '/admin/users?show=paid')).total, 1);
await call(admin, 'PATCH', `/admin/users/${learnerId}`, 200, { plan: 'free' });
await call(admin, 'PATCH', `/admin/users/${someId}`, 404, { plan: 'pro' });
await call(admin, 'PATCH', `/admin/users/${CATALOG_OWNER_ID}`, 404, { isAdmin: true });

await call(admin, 'PATCH', `/admin/users/${adminId}`, 400, { isAdmin: false });
await call(admin, 'PATCH', `/admin/users/${adminId}`, 400, { blocked: true });
await call(admin, 'PATCH', `/admin/users/${secondId}`, 200, { isAdmin: true });
await call(second, 'GET', '/admin/overview');
assert.equal((await call(admin, 'GET', '/admin/users?show=admin')).total, 2);

await call(admin, 'PATCH', `/admin/users/${secondId}`, 200, { blocked: true });
await call(second, 'GET', '/admin/overview', 403);
assert.equal((await call(second, 'GET', '/me', 403)).error, 'This account has been blocked');
assert.equal((await call(admin, 'GET', '/admin/users?show=blocked')).total, 1);
await call(admin, 'PATCH', `/admin/users/${secondId}`, 200, { blocked: false, isAdmin: false });
await call(second, 'GET', '/me');
await call(second, 'GET', '/admin/overview', 403);

/* ------------------------------------------------------------- questions */

const upload = await call(admin, 'POST', '/imports', 201, {
    fileName: 'first.csv',
    testTitle: 'First paper',
    newMagazine: { title: 'First month', month: 3, year: 2026 },
    questions: [make(1, 'Rights'), make(2, 'Right'), make(3)],
});
const [privateQuestion] = await db
    .insert(questions)
    .values({ ownerId: learnerId, stem: 'Private question', options: make(9).options, correctKey: 'A', contentHash: 'private' })
    .returning({ id: questions.id });

const list = (query = '') => call(admin, 'GET', `/admin/questions${query}`);
assert.equal((await list()).total, 3, 'private questions are not listed');
await call(admin, 'PUT', `/admin/questions/${privateQuestion!.id}`, 404, { ...make(9), ...blank });
assert.equal((await call(admin, 'POST', '/admin/questions/bulk', 200, { ids: [privateQuestion!.id], action: 'delete' })).changed, 0);

let overview = await call(admin, 'GET', '/admin/overview');
assert.deepEqual(overview.questions, { live: 3, hidden: 0, noTopic: 1, noExplanation: 3 });
assert.deepEqual(overview.users, { total: 3, newThisWeek: 3, activeThisWeek: 3, blocked: 0 });
assert.equal((await list('?show=no-topic')).questions[0].stem, 'Admin question 3');

const byStem = async (n: number) => (await list(`?search=question ${n}`)).questions[0];
const third = await byStem(3);
const fixed = {
    stem: 'Corrected question 3',
    options: [...third.options, { key: 'C', text: 'Third' }],
    correctKey: 'C',
    explanation: 'Because.',
    sourceRef: 'p. 4',
    difficulty: 'hard',
    magazineId: third.magazineId,
    labels: [{ group: 'subject', name: 'POLITY' }, { group: 'Topic', name: 'Rights' }],
};
await call(admin, 'PUT', `/admin/questions/${third.id}`, 400, { ...fixed, correctKey: 'D' });
await call(admin, 'PUT', `/admin/questions/${third.id}`, 404, { ...fixed, magazineId: someId });
await call(admin, 'PUT', `/admin/questions/${third.id}`, 200, fixed);
const corrected = (await list('?search=Corrected')).questions[0];
assert.equal(corrected.correctKey, 'C');
assert.equal(corrected.explanation, 'Because.');
assert.deepEqual(corrected.labels.map((l: { name: string }) => l.name).sort(), ['Polity', 'Rights'], 'existing labels are reused');

// The old CSV still recognises the corrected question instead of adding the mistake back.
const again = await call(admin, 'POST', '/imports', 201, { fileName: 'again.csv', questions: [make(3)] });
assert.deepEqual([again.imported, again.duplicates], [0, 1]);
assert.equal((await list()).total, 3);

const added = await call(admin, 'POST', '/admin/questions', 201, { ...make(4), ...blank, labels: [{ group: 'Topic', name: 'New topic' }] });
await call(admin, 'POST', '/admin/questions', 409, { ...make(4), ...blank });
assert.equal((await list(`?labelId=${(await byStem(4)).labels[0].id}`)).total, 1);

/* -------------------------------------------------- hiding keeps history */

const { attempt } = await call(learner, 'POST', '/attempts', 201, { testId: upload.test.id, mode: 'practice' });
const first = await byStem(1);
await call(learner, 'POST', `/attempts/${attempt.id}/submit`, 200, {
    answers: [{ questionId: first.id, selectedKey: 'B', timeSpentMs: 1000 }],
    durationMs: 1000,
});
await db.execute(sql`UPDATE review_states SET due_at = now() - interval '1 hour'`);
assert.equal((await byStem(1)).learners, 1);

const { attempt: open } = await call(learner, 'POST', '/attempts', 201, { testId: upload.test.id, mode: 'practice' });

const learnerSees = async () => {
    const [practice, dashboard, summary, queue, forecast, search, paper, paperQuestions, month] = await Promise.all([
        call(learner, 'GET', '/practice'),
        call(learner, 'GET', '/stats/dashboard'),
        call(learner, 'GET', '/reviews/summary'),
        call(learner, 'GET', '/reviews/queue'),
        call(learner, 'GET', '/reviews/forecast'),
        call(learner, 'POST', '/questions/search', 200, {}),
        call(learner, 'GET', `/tests/${upload.test.id}`),
        call(learner, 'GET', `/tests/${upload.test.id}/questions`),
        call(learner, 'GET', `/magazines/${upload.magazine.id}`),
    ]);
    return {
        practice: practice.total,
        bank: dashboard.bank.totalQuestions,
        dueNow: dashboard.review.dueNow,
        due: summary.due,
        queue: queue.questions.length,
        overdue: forecast.overdue,
        search: search.total,
        paper: paper.test.questionCount,
        available: paper.test.availableQuestions,
        paperQuestions: paperQuestions.questions.length,
        month: month.magazine.questionCount,
    };
};
const before = await learnerSees();
assert.deepEqual(before, {
    practice: 5, bank: 5, dueNow: 1, due: 1, queue: 1, overdue: 1, search: 5, paper: 3, available: 3, paperQuestions: 3, month: 3,
});

assert.equal((await call(admin, 'POST', '/admin/questions/bulk', 200, { ids: [first.id], action: 'hide' })).changed, 1);
assert.deepEqual(await learnerSees(), {
    practice: 4, bank: 4, dueNow: 0, due: 0, queue: 0, overdue: 0, search: 4, paper: 2, available: 2, paperQuestions: 2, month: 2,
});
const result = await call(learner, 'GET', `/attempts/${attempt.id}/result`);
assert.equal(result.questions.length, 3, 'past results still show a hidden question');
assert.equal((await call(learner, 'GET', `/attempts/${open.id}`)).questions.length, 3, 'so does an attempt under way');
const { attempt: fresh } = await call(learner, 'POST', '/attempts', 201, { testId: upload.test.id, mode: 'practice' });
assert.equal(fresh.questionOrder.length, 2, 'a new attempt leaves it out');
overview = await call(admin, 'GET', '/admin/overview');
assert.deepEqual([overview.questions.live, overview.questions.hidden], [3, 1]);
assert.equal((await list('?show=hidden')).total, 1);

await call(admin, 'POST', '/admin/questions/bulk', 200, { ids: [first.id], action: 'show' });
assert.deepEqual(await learnerSees(), before, 'showing it again restores everything');

/* ---------------------------------------------------------------- labels */

const topicNamed = async (name: string) => (await db.select().from(labels).where(and(eq(labels.name, name), eq(labels.ownerId, CATALOG_OWNER_ID))))[0]!;
const right = await topicNamed('Right');
const rights = await topicNamed('Rights');
const polity = await topicNamed('Polity');
const { test: saved } = await call(learner, 'POST', '/tests', 201, {
    title: 'My rights', kind: 'smart', filter: { labelIds: [right.id, rights.id], labelMode: 'all' },
});
assert.match((await call(admin, 'PATCH', `/admin/labels/${right.id}`, 409, { name: 'rights' })).error, /Merge/);
await call(admin, 'PATCH', `/admin/labels/${rights.id}`, 200, { name: 'Fundamental Rights' });
await call(admin, 'POST', `/admin/labels/${right.id}/merge`, 400, { intoId: right.id });
await call(admin, 'POST', `/admin/labels/${right.id}/merge`, 400, { intoId: polity.id });
await call(admin, 'POST', `/admin/labels/${right.id}/merge`, 200, { intoId: rights.id });
assert.equal((await list(`?labelId=${rights.id}`)).total, 3);
const [savedNow] = await db.select().from(tests).where(eq(tests.id, saved.id));
assert.deepEqual(savedNow!.filter!.labelIds, [rights.id], 'a saved test follows the merge');
assert.equal((await call(learner, 'GET', `/tests/${saved.id}`)).test.availableQuestions, 3);

const mine = await call(learner, 'POST', '/labels/groups', 201, { name: 'Mine' });
await call(admin, 'DELETE', `/admin/labels/groups/${mine.group.id}`, 404);
await call(admin, 'DELETE', `/admin/labels/${(await topicNamed('New topic')).id}`);
assert.equal((await list()).total, 4, 'deleting a topic keeps its questions');

/* ------------------------------------------------- tests, months, uploads */

await call(admin, 'PATCH', `/tests/${upload.test.id}`, 200, { title: 'Renamed paper', config: { durationMinutes: 90 } });
const paper = (await call(admin, 'GET', '/admin/tests')).tests[0];
assert.deepEqual([paper.title, paper.config.durationMinutes, paper.questionCount], ['Renamed paper', 90, 3]);

const bad = await call(admin, 'POST', '/imports', 201, {
    fileName: 'bad.csv',
    testTitle: 'Bad paper',
    newMagazine: { title: 'Bad month', month: 4, year: 2026 },
    questions: [make(1, 'Junk'), { ...make(20, 'Junk'), labels: { Page: '12', Subject: 'Polity' } }],
});
assert.deepEqual([bad.imported, bad.duplicates], [1, 1]);
const uploads = (await call(admin, 'GET', '/admin/imports')).imports;
assert.deepEqual(uploads.map((u: { fileName: string }) => u.fileName), ['bad.csv', 'again.csv', 'first.csv']);
assert.deepEqual([uploads[0].questionCount, uploads[0].learners], [1, 0]);
assert.deepEqual([uploads[2].questionCount, uploads[2].learners], [3, 1]);
assert.equal((await list(`?importId=${bad.importId}`)).total, 1);

assert.equal((await call(admin, 'DELETE', `/admin/imports/${bad.importId}`)).removed, 1);
await call(admin, 'DELETE', `/admin/imports/${bad.importId}`, 404);
assert.equal((await list()).total, 4, 'questions from before the upload stay');
assert.equal((await call(admin, 'GET', '/admin/tests')).tests.length, 1);
assert.deepEqual((await call(admin, 'GET', '/magazines')).magazines.map((m: { title: string }) => m.title), ['First month']);
const groups = (await call(admin, 'GET', '/labels')).groups.map((g: { name: string }) => g.name);
assert.ok(!groups.includes('Page'), 'a group only that upload used is gone');
assert.ok(groups.includes('Subject') && groups.includes('Topic'));
assert.ok(await topicNamed('Junk'), 'a label still used by an older question stays');

/* ---------------------------------------------------------------- delete */

assert.equal((await call(admin, 'POST', '/admin/questions/bulk', 200, { ids: [added.id, first.id], action: 'delete' })).changed, 2);
assert.equal((await list()).total, 2);

console.log('admin: all checks passed');
process.exit(0);
