import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { DIFFICULTIES, FREE_LIMITS, formatDay, GS_DEFAULTS } from '@mantra/shared';
import { magazineFiles, users } from '@mantra/db';
import { app } from '../src/app.ts';
import { invalidateUser } from '../src/auth.ts';
import { db } from '../src/db.ts';
import { devBypassEnabled, env } from '../src/env.ts';
import { isTestDatabase } from './test-database.ts';

if (env.NODE_ENV !== 'test' || !devBypassEnabled || !isTestDatabase(env.DATABASE_URL)) {
    throw new Error('Run this with `pnpm test`, which sets up its own database');
}

const PRACTICE = FREE_LIMITS.practicePerDay;
const admin = 'tries-admin@mantra.test';
const today = formatDay(new Date(), 'Asia/Kolkata');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function request(email: string, method: string, path: string, body?: unknown): Promise<{ status: number; payload: any }> {
    const response = await app.request(`/api${path}`, {
        method,
        headers: { authorization: `Bearer dev:${email}`, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, payload: await response.json() };
}
async function call(email: string, method: string, path: string, status = 200, body?: unknown) {
    const answer = await request(email, method, path, body);
    assert.equal(answer.status, status, `${method} ${path}: ${JSON.stringify(answer.payload)}`);
    return answer.payload;
}
/** Everyone joins while limits are off, and some have paid. */
async function join(name: string, until: Partial<Record<'currentAffairsUntil' | 'generalStudiesUntil', string>> = {}) {
    const email = `tries-${name}@mantra.test`;
    await call(email, 'GET', '/me');
    if (Object.keys(until).length) await db.update(users).set(until).where(eq(users.email, email));
    invalidateUser(`dev_${email}`);
    return email;
}
const used = async (email: string) =>
    Object.fromEntries((await call(email, 'GET', '/me')).user.tries.map((row: { kind: string; fileId: string; attemptId: string }) => [row.kind, row.fileId ?? row.attemptId]));

await call(admin, 'GET', '/me');
await db.update(users).set({ isAdmin: true }).where(eq(users.email, admin));
const options = (code: string) => ['right', 'two', 'three', 'four'].map((text, i) => ({ key: 'ABCD'[i]!, text: `${code} ${text}` }));
await call(admin, 'POST', '/imports/gs', 201, {
    fileName: 'gs.csv',
    questions: Array.from({ length: 60 }, (_, i) => ({
        code: `gs-${i}`, subject: 'Science', stem: `Science ${i}?`, options: options(`gs${i}`), correctKey: 'A', explanation: 'Because',
        difficulty: DIFFICULTIES[i % 3], questionType: 'fresh', keepOptionOrder: true,
    })),
});
const upload = await call(admin, 'POST', '/imports', 201, {
    fileName: 'news.csv', newMagazine: { title: 'June 2026', month: 6, year: 2026 },
    questions: Array.from({ length: 30 }, (_, i) => ({ stem: `News ${i}?`, options: options(`ca${i}`), correctKey: 'A', labels: { Subject: 'National' } })),
});
await call(admin, 'PUT', '/admin/gs-settings', 200, { ...GS_DEFAULTS, questions: 30 });
const subjectId = (await call(admin, 'GET', '/practice')).subjects.find(({ name }: { name: string }) => name === 'Science').id;
const sections = await db
    .insert(magazineFiles)
    .values(['one', 'two'].map((name) => ({ magazineId: upload.magazine.id, key: `magazines/${name}`, name, type: 'application/pdf', sizeBytes: 1, readyAt: new Date() })))
    .returning({ id: magazineFiles.id });
const [one, two] = sections.map(({ id }) => id) as [string, string];

const subjectTest = { gs: { subjectId, size: 30 } };
const fullTest = { gsFull: { subjects: { [subjectId]: 30 } } };
const mixedTest = { gsFull: { subjects: { [subjectId]: 10 }, currentAffairs: { count: 20, monthIds: [upload.magazine.id] } } };
const practise = (email: string, status = 201, filter = {}) =>
    call(email, 'POST', '/attempts', status, { title: 'Set', mode: 'practice', filter: { limit: 200, ...filter }, config: {} });
const submit = (email: string, { attempt, questions }: { attempt: { id: string }; questions: { id: string }[] }) =>
    call(email, 'POST', `/attempts/${attempt.id}/submit`, 200, {
        durationMs: 1000,
        answers: questions.map(({ id }) => ({ questionId: id, selectedKey: 'B', timeSpentMs: 1000 })),
    });

const early = await join('early');
const free = await join('free');
const paid = await join('paid', { currentAffairsUntil: today, generalStudiesUntil: today });
const news = await join('news', { currentAffairsUntil: today });
const gs = await join('gs', { generalStudiesUntil: today });

/* ------------------------------------------ while everything is free, nothing is used up */

await call(early, 'POST', '/attempts', 201, subjectTest);
await call(early, 'GET', `/magazines/files/${one}/link`);
assert.deepEqual(await used(early), {});

env.PLAN_LIMITS = true;

/* --------------------------------------------------------------- one magazine section */

assert.deepEqual(await used(free), {});
assert.equal((await call(free, 'GET', `/magazines/${upload.magazine.id}/files`)).files.length, 2, 'what there is to read stays visible');
await call(free, 'GET', `/magazines/files/${one}/link`, 402);
assert.deepEqual(await used(free), {}, 'looking does not use it up');
await call(free, 'POST', `/magazines/files/${one}/free`);
await call(free, 'POST', `/magazines/files/${one}/free`);
assert.deepEqual(await used(free), { magazine: one });
await call(free, 'GET', `/magazines/files/${one}/link`);
await call(free, 'PUT', `/magazines/files/${one}/page`, 200, { page: 3 });
assert.equal((await call(free, 'GET', `/magazines/files/${one}/link`)).file.page, 3, 'it stays open');
assert.match((await call(free, 'POST', `/magazines/files/${two}/free`, 402)).error, /Current Affairs/);
await call(free, 'GET', `/magazines/files/${two}/link`, 402);
await call(free, 'PUT', `/magazines/files/${two}/page`, 402, { page: 2 });
await call(free, 'POST', '/magazines/files/11111111-1111-4111-8111-111111111111/free', 404);

// General Studies alone does not open magazines, and Current Affairs needs no free section.
await call(gs, 'GET', `/magazines/files/${one}/link`, 402);
for (const email of [paid, news, admin]) {
    await call(email, 'GET', `/magazines/files/${two}/link`);
    await call(email, 'POST', `/magazines/files/${two}/free`);
    assert.deepEqual(await used(email), {}, `${email} keeps the free section`);
}

// Two taps at once still open only one.
const racer = await join('racer');
const taps = await Promise.all([one, two].map((id) => request(racer, 'POST', `/magazines/files/${id}/free`)));
assert.deepEqual(taps.map(({ status }) => status).sort(), [200, 402]);

/* ------------------------------------------------------- one subject test and one full */

await call(free, 'POST', '/attempts', 409, { gs: { subjectId, size: 30, difficulty: 'hard' } });
assert.deepEqual(await used(free), { magazine: one }, 'a test that could not start is not used up');
const first = await call(free, 'POST', '/attempts', 201, subjectTest);
assert.equal((await used(free)).subject_test, first.attempt.id);
assert.match((await call(free, 'POST', '/attempts', 402, subjectTest)).error, /free subject test/);
await call(free, 'GET', `/attempts/${first.attempt.id}`);

// A free test does not use up the day's free practice.
const left = async (email: string) => (await call(email, 'GET', '/stats/dashboard')).today;
await submit(free, first);
const after = await left(free);
assert.deepEqual([after.questionsAnswered, after.freeTestAnswered], [30, 30]);
const mistakes = await practise(free, 201, { status: 'wrong' });
assert.equal(mistakes.questions.length, PRACTICE, 'so the mistakes can be practised at once');
await submit(free, mistakes);
await practise(free, 402);

const full = await call(free, 'POST', '/attempts', 201, fullTest);
assert.match((await call(free, 'POST', '/attempts', 402, fullTest)).error, /free full-length test/);
await submit(free, full);
await practise(free, 402);
await call(free, 'DELETE', `/attempts/${full.attempt.id}`);
await call(free, 'POST', '/attempts', 402, fullTest);
await call(free, 'GET', '/stats/gs', 402);
await call(free, 'POST', '/attempts', 402, { title: 'Mock', mode: 'exam', filter: { limit: 10 }, config: {} });

const both = await Promise.all([1, 2].map(() => request(racer, 'POST', '/attempts', subjectTest)));
assert.deepEqual(both.map(({ status }) => status).sort(), [201, 402]);

// With Current Affairs, only the General Studies part of a mixed test would have counted.
const mixed = await call(news, 'POST', '/attempts', 201, mixedTest);
await submit(news, mixed);
assert.equal((await left(news)).freeTestAnswered, 10);
assert.equal((await practise(news, 201, { labelIds: [subjectId] })).questions.length, PRACTICE);

// What they paid for is never counted.
for (const email of [paid, gs]) {
    await call(email, 'POST', '/attempts', 201, subjectTest);
    await submit(email, await call(email, 'POST', '/attempts', 201, subjectTest));
    await call(email, 'POST', '/attempts', 201, fullTest);
    assert.deepEqual(await used(email), {});
    assert.equal((await left(email)).freeTestAnswered, 0);
}

/* ---------------------------------------------- a section the admin takes away is given back */

await db.delete(magazineFiles).where(eq(magazineFiles.id, one));
await call(free, 'POST', `/magazines/files/${two}/free`);
await call(free, 'GET', `/magazines/files/${two}/link`);

console.log('Free tries passed.');
process.exit(0);
