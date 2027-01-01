import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { labelGroups, labels, magazines, questions, tests, users } from '@mantra/db';
import { ADMIN_ACTIONS } from '../src/admin-log.ts';
import { app } from '../src/app.ts';
import { invalidateUser } from '../src/auth.ts';
import { db } from '../src/db.ts';
import { devBypassEnabled, env } from '../src/env.ts';
import { CATALOG_OWNER_ID } from '../src/lib/catalog.ts';
import { isTestDatabase } from './test-database.ts';

if (env.NODE_ENV !== 'test' || !devBypassEnabled || !isTestDatabase(env.DATABASE_URL)) {
    throw new Error('Run this with `pnpm test`, which sets up its own database');
}

const ask = async (token: string | null, method: string, path: string, body: unknown = {}) =>
    (
        await app.request(path, {
            method,
            headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
            body: method === 'GET' ? undefined : JSON.stringify(body),
        })
    ).status;
const as = (name: string) => `dev:guard-${name}@mantra.test`;

const ids: Record<string, string> = {};
for (const name of ['learner', 'paid', 'former', 'blocked']) {
    assert.equal(await ask(as(name), 'GET', '/api/me'), 200);
    const email = `guard-${name}@mantra.test`;
    ids[name] = (await db.select({ id: users.id }).from(users).where(eq(users.email, email)))[0]!.id;
}
const change = async (name: string, values: Partial<typeof users.$inferInsert>) => {
    await db.update(users).set(values).where(eq(users.id, ids[name]!));
};
await change('paid', { plan: 'pro' });
await change('blocked', { isAdmin: true, blockedAt: new Date() });
invalidateUser('dev_guard-blocked@mantra.test');
// The server still remembers this one as an admin from a moment ago.
await change('former', { isAdmin: true });
invalidateUser('dev_guard-former@mantra.test');
assert.equal(await ask(as('former'), 'GET', '/api/admin/overview'), 200);
await change('former', { isAdmin: false });

/* ------------------------------------------- every admin address there is */

const someId = '11111111-1111-4111-8111-111111111111';
// From the server itself, so an address added later is checked without touching this file.
const routes = [...new Map(app.routes.filter(({ method }) => method !== 'ALL').map(({ method, path }) => [`${method} ${path}`, { method, path }])).values()];
const adminOnly = [
    ...routes.filter(({ path }) => path.startsWith('/api/admin/')),
    { method: 'POST', path: '/api/imports' },
    { method: 'POST', path: '/api/imports/gs' },
    { method: 'POST', path: '/api/magazines' },
];
assert.ok(adminOnly.length > 25, `only ${adminOnly.length} admin addresses found`);

for (const { method, path } of adminOnly) {
    const url = path.replaceAll(/:\w+/g, someId);
    assert.equal(await ask(null, method, url), 401, `${method} ${path} without signing in`);
    assert.equal(await ask('dev:not-an-email', method, url), 401, `${method} ${path} with a made-up token`);
    for (const name of ['learner', 'paid', 'former', 'blocked']) {
        assert.equal(await ask(as(name), method, url), 403, `${method} ${path} as ${name}`);
    }
}

/* ------------------------------------------ nobody can make themselves one */

await ask(as('learner'), 'PATCH', '/api/me', { isAdmin: true, plan: 'pro', blockedAt: null, currentAffairsUntil: '2099-01-01', displayName: 'Learner' });
const [self] = await db.select().from(users).where(eq(users.id, ids.learner!));
assert.deepEqual([self!.isAdmin, self!.plan, self!.currentAffairsUntil], [false, 'free', null]);

/* ------------------------------ shared content, through learners' addresses */

const ownerId = CATALOG_OWNER_ID;
const [question] = await db
    .insert(questions)
    .values({ ownerId, stem: 'Guarded', options: [{ key: 'A', text: 'x' }, { key: 'B', text: 'y' }], correctKey: 'A', contentHash: 'guarded' })
    .returning();
const [magazine] = await db.insert(magazines).values({ ownerId, title: 'Guarded', month: 1, year: 2026 }).returning();
const [test] = await db.insert(tests).values({ ownerId, title: 'Guarded', config: {} as never }).returning();
const [group] = await db.insert(labelGroups).values({ ownerId, name: 'Guarded' }).returning();
const [label] = await db.insert(labels).values({ ownerId, groupId: group!.id, name: 'Guarded' }).returning();
for (const [path, row, body] of [
    ['questions', question!, { stem: 'Mine now' }],
    ['magazines', magazine!, { title: 'Mine now' }],
    ['tests', test!, { title: 'Mine now' }],
    ['labels', label!, { name: 'Mine now' }],
] as const) {
    assert.equal(await ask(as('learner'), 'PATCH', `/api/${path}/${row.id}`, body), 404, `changing shared ${path}`);
    assert.equal(await ask(as('learner'), 'DELETE', `/api/${path}/${row.id}`), 404, `deleting shared ${path}`);
}
assert.equal(await ask(as('learner'), 'DELETE', `/api/labels/groups/${group!.id}`), 404);
assert.equal((await db.select().from(questions).where(eq(questions.id, question!.id)))[0]!.stem, 'Guarded');
assert.equal((await db.select().from(magazines).where(eq(magazines.id, magazine!.id)))[0]!.title, 'Guarded');

/* ---------------------------------------- every change has words in the log */

for (const { method, path } of adminOnly.filter(({ method }) => method !== 'GET')) {
    assert.ok(ADMIN_ACTIONS[`${method} ${path}`], `${method} ${path} needs words in ADMIN_ACTIONS`);
}

console.log(`admin guard ok: ${adminOnly.length} addresses`);
process.exit(0);
