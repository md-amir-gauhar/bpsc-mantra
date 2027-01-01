import assert from 'node:assert/strict';
import { and, eq, inArray } from 'drizzle-orm';
import { DIFFICULTIES, FREE_LIMITS, formatDay, GS_DEFAULTS, type Product } from '@mantra/shared';
import { questions, reviewStates, users } from '@mantra/db';
import { app } from '../src/app.ts';
import { invalidateUser } from '../src/auth.ts';
import { db } from '../src/db.ts';
import { devBypassEnabled, env } from '../src/env.ts';
import { isTestDatabase } from './test-database.ts';

if (env.NODE_ENV !== 'test' || !devBypassEnabled || !isTestDatabase(env.DATABASE_URL)) {
    throw new Error('Run this with `pnpm test`, which sets up its own database');
}

const admin = 'products-admin@mantra.test';
const PRACTICE = FREE_LIMITS.practicePerDay;
const REVISION = FREE_LIMITS.revisionPerDay;
const EACH = 30;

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

/* ------------------------------------------------- 30 questions of each product */

await call(admin, 'GET', '/me');
await db.update(users).set({ isAdmin: true }).where(eq(users.email, admin));
const numbers = Array.from({ length: EACH }, (_, i) => i);
const options = (code: string) => ['right', 'two', 'three', 'four'].map((text, i) => ({ key: 'ABCD'[i]!, text: `${code} ${text}` }));
await call(admin, 'POST', '/imports/gs', 201, {
    fileName: 'gs.csv',
    questions: numbers.map((i) => ({
        code: `gs-${i}`, subject: 'Science', stem: `Science ${i}?`, options: options(`gs${i}`), correctKey: 'A', explanation: 'Because',
        difficulty: DIFFICULTIES[i % 3], questionType: 'fresh', keepOptionOrder: true,
    })),
});
await call(admin, 'POST', '/imports', 201, {
    fileName: 'news.csv', newMagazine: { title: 'June 2026', month: 6, year: 2026 },
    questions: numbers.map((i) => ({ stem: `News ${i}?`, options: options(`ca${i}`), correctKey: 'A', labels: { Subject: 'National' } })),
});
const bank = new Map<string, Product>(
    (await db.select().from(questions)).map(({ id, questionType }) => [id, questionType ? 'general_studies' : 'current_affairs']),
);
const { subjects } = await call(admin, 'GET', '/practice');
const idOf = (name: string): string => subjects.find((subject: { name: string }) => subject.name === name).id;
const subjectOf: Record<Product, string> = { current_affairs: idOf('National'), general_studies: idOf('Science') };
const allIds = [...bank.keys()];
const mixedPaper = async (email: string) =>
    (await call(email, 'POST', '/tests', 201, { title: 'Mixed paper', kind: 'static', questionIds: allIds })).test.id as string;

await call(admin, 'PUT', '/admin/gs-settings', 200, { ...GS_DEFAULTS, questions: 10 });

env.PLAN_LIMITS = true;

const count = (shown: { id: string }[], product: Product) => shown.filter(({ id }) => bank.get(id) === product).length;
const practise = (email: string, labelIds: string[], status = 201) =>
    call(email, 'POST', '/attempts', status, { title: 'Set', mode: 'practice', filter: { limit: 200, labelIds }, config: {} });
const submit = (email: string, { attempt, questions: shown }: { attempt: { id: string }; questions: { id: string }[] }) =>
    call(email, 'POST', `/attempts/${attempt.id}/submit`, 200, {
        durationMs: 1000,
        answers: shown.map(({ id }) => ({ questionId: id, selectedKey: 'B', timeSpentMs: 1000 })),
    });
const exam = (email: string, labelIds: string[], status = 201) =>
    call(email, 'POST', '/attempts', status, { title: 'Mock', mode: 'exam', filter: { limit: 200, labelIds }, config: {} });

/* ---------------------------------------- the same rules, whichever one was bought */

const today = formatDay(new Date(), 'Asia/Kolkata');
const cases: { has: Product; lacks: Product; column: 'currentAffairsUntil' | 'generalStudiesUntil'; lacksName: string }[] = [
    { has: 'current_affairs', lacks: 'general_studies', column: 'currentAffairsUntil', lacksName: 'General Studies' },
    { has: 'general_studies', lacks: 'current_affairs', column: 'generalStudiesUntil', lacksName: 'Current Affairs' },
];
for (const { has, lacks, column, lacksName } of cases) {
    const learner = `${has}@mantra.test`.replace('_', '-');
    await call(learner, 'GET', '/me');
    await db.update(users).set({ [column]: today }).where(eq(users.email, learner));
    invalidateUser(`dev_${learner}`);
    const { user } = await call(learner, 'GET', '/me');
    assert.deepEqual([user.access[has], user.access[lacks], user.limits], [true, false, null]);

    // Practice: no limit in what they bought, and it does not use up the free questions of the other product.
    const own = await practise(learner, [subjectOf[has]]);
    assert.deepEqual([own.questions.length, own.shortened], [EACH, false]);
    await submit(learner, own);
    const mixed = await practise(learner, []);
    assert.deepEqual([count(mixed.questions, has), count(mixed.questions, lacks), mixed.shortened], [EACH, PRACTICE, true]);
    const free = await practise(learner, [subjectOf[lacks]]);
    assert.deepEqual([free.questions.length, free.shortened], [PRACTICE, true]);
    await submit(learner, free);
    const { error } = await practise(learner, [subjectOf[lacks]], 402);
    assert.match(error, new RegExp(`free ${lacksName} practice`));
    assert.equal((await practise(learner, [subjectOf[has]])).questions.length, EACH);
    assert.equal((await practise(learner, [])).questions.length, EACH, 'a mixed set is then only what they bought');

    // Mocks and search hold only what they bought.
    const mock = await exam(learner, []);
    assert.deepEqual([mock.questions.length, count(mock.questions, has)], [EACH, EACH]);
    assert.match((await exam(learner, [subjectOf[lacks]], 402)).error, new RegExp(lacksName));
    assert.match((await call(learner, 'POST', '/attempts', 402, { testId: await mixedPaper(learner), mode: 'exam' })).error, new RegExp(lacksName));
    assert.equal((await call(learner, 'POST', '/questions/count', 200, {})).total, EACH);
    const found = await call(learner, 'POST', '/questions/search', 200, { limit: 200 });
    assert.deepEqual([found.total, count(found.questions, has)], [EACH, EACH]);
    assert.equal((await call(learner, 'GET', '/practice')).total, EACH * 2, 'there is still free practice in the other');
    const forMocks = await call(learner, 'GET', '/practice?mocks=1');
    assert.deepEqual([forMocks.total, forMocks.subjects.map(({ id }: { id: string }) => id)], [EACH, [subjectOf[has]]]);

    // General Studies tests and their report belong to General Studies.
    const gsStatus = has === 'general_studies';
    await call(learner, 'POST', '/attempts', gsStatus ? 201 : 402, { gs: { subjectId: subjectOf.general_studies, size: 10 } });
    await call(learner, 'POST', '/attempts', gsStatus ? 201 : 402, { gsFull: { subjects: { [subjectOf.general_studies]: 10 } } });
    await call(learner, 'GET', '/stats/gs', gsStatus ? 200 : 402);
    await call(learner, 'GET', '/stats/topics');
    await call(learner, 'GET', '/reviews/retention');

    // Revision: everything they bought, and the free questions of the other.
    const { id: ownerId } = user;
    const dueAgain = () => db.update(reviewStates).set({ dueAt: new Date(Date.now() - 1000) }).where(eq(reviewStates.ownerId, ownerId));
    await db.insert(reviewStates).values(allIds.map((questionId) => ({ ownerId, questionId, dueAt: new Date() }))).onConflictDoNothing();
    await dueAgain();
    const summary = () => call(learner, 'GET', '/reviews/summary');
    assert.deepEqual([(await summary()).due, (await summary()).nextSession], [EACH * 2, EACH + REVISION]);
    const queue = (await call(learner, 'GET', '/reviews/queue?limit=200')).questions;
    assert.deepEqual([count(queue, has), count(queue, lacks)], [EACH, REVISION]);
    for (const { id } of queue.filter(({ id }: { id: string }) => bank.get(id) === lacks)) {
        await call(learner, 'POST', '/reviews/grade', 200, { questionId: id, selectedKey: 'A', timeSpentMs: 10 });
    }
    await dueAgain();
    assert.equal((await summary()).nextSession, EACH);
    const rest = (await call(learner, 'GET', '/reviews/queue?limit=200')).questions;
    assert.deepEqual([count(rest, has), count(rest, lacks)], [EACH, 0]);
    await call(learner, 'GET', `/reviews/queue?subject=${subjectOf[lacks]}`, 402);
    const ownIds = allIds.filter((id) => bank.get(id) === has);
    await db.delete(reviewStates).where(and(eq(reviewStates.ownerId, ownerId), inArray(reviewStates.questionId, ownIds)));
    assert.deepEqual([(await summary()).due, (await summary()).nextSession], [EACH, 0], 'so the page can say why nothing opens');
}

/* -------------------------------------------------------- neither, and both */

const nobody = 'nobody@mantra.test';
const { user: free } = await call(nobody, 'GET', '/me');
assert.deepEqual([free.access, free.limits], [{ current_affairs: false, general_studies: false }, FREE_LIMITS]);
const shared = await practise(nobody, []);
assert.equal(shared.questions.length, PRACTICE, 'one allowance for everything');
await submit(nobody, shared);
await practise(nobody, [subjectOf.current_affairs], 402);
await practise(nobody, [subjectOf.general_studies], 402);
await call(nobody, 'POST', '/attempts', 402, { gs: { subjectId: subjectOf.general_studies, size: 10 } });

await db.update(users).set({ currentAffairsUntil: today, generalStudiesUntil: today }).where(eq(users.email, nobody));
invalidateUser(`dev_${nobody}`);
assert.equal((await practise(nobody, [])).questions.length, EACH * 2);
assert.equal((await call(nobody, 'POST', '/attempts', 201, { testId: await mixedPaper(nobody), mode: 'exam' })).questions.length, EACH * 2);

console.log('Access by product passed.');
process.exit(0);
