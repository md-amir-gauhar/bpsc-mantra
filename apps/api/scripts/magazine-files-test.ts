import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { magazineFileProgress, magazines, users } from '@mantra/db';
import { LIMITS } from '@mantra/shared';
import { app } from '../src/app.ts';
import { db } from '../src/db.ts';
import { devBypassEnabled, env } from '../src/env.ts';
import { isTestDatabase } from './test-database.ts';
import { startR2StandIn } from './r2-stand-in.ts';

const storage = new URL(env.R2_ENDPOINT || 'http://unset');
if (
    env.NODE_ENV !== 'test' ||
    !devBypassEnabled ||
    !isTestDatabase(env.DATABASE_URL) ||
    storage.hostname !== 'localhost'
) {
    throw new Error('Run this with `pnpm test`, which sets up its own database and storage');
}
const r2 = await startR2StandIn(Number(storage.port));

const admin = 'files-admin@mantra.test';
const learner = 'files-learner@mantra.test';
const other = 'files-other@mantra.test';
const someId = '11111111-1111-4111-8111-111111111111';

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
const learnerId = (await call(learner, 'GET', '/me')).user.id as string;
await call(other, 'GET', '/me');
await db.update(users).set({ isAdmin: true }).where(eq(users.id, adminId));

const pdf = Buffer.from('%PDF-1.7 a magazine');
const details = (name = 'July.pdf', sizeBytes = pdf.length, type = 'application/pdf') => ({ name, sizeBytes, type });
const send = (url: string, body = pdf, type = 'application/pdf') =>
    fetch(url, { method: 'PUT', headers: { 'content-type': type }, body: new Uint8Array(body) });
const month = (await call(admin, 'POST', '/magazines', 201, { title: 'July', month: 7, year: 2026 })).magazine.id as string;
const listed = async (email: string, id = month) => (await call(email, 'GET', `/magazines/${id}/files`)).files;
const add = (name?: string, id = month) => call(admin, 'POST', `/admin/magazines/${id}/files`, 201, details(name));
async function addReady(name?: string, id = month) {
    const { file, uploadUrl } = await add(name, id);
    await send(uploadUrl);
    await call(admin, 'POST', `/admin/files/${file.id}/finish`);
    return file.id as string;
}

/* ---------------------------------------------------------------- access */

await call(learner, 'POST', `/admin/magazines/${month}/files`, 403, details());
await call(learner, 'POST', `/admin/files/${someId}/finish`, 403);
await call(learner, 'DELETE', `/admin/files/${someId}`, 403);
await call(admin, 'POST', `/admin/magazines/${someId}/files`, 404, details());

const [privateMonth] = await db.insert(magazines).values({ ownerId: learnerId, title: 'Mine', month: 1, year: 2026 }).returning();
await call(admin, 'POST', `/admin/magazines/${privateMonth!.id}/files`, 404, details());
await call(other, 'GET', `/magazines/${privateMonth!.id}/files`, 404);

/* ---------------------------------------------------------------- upload */

await call(admin, 'POST', `/admin/magazines/${month}/files`, 400, details('page.svg', 10, 'image/svg+xml'));
await call(admin, 'POST', `/admin/magazines/${month}/files`, 400, details('big.pdf', LIMITS.magazineFileMaxBytes + 1));
await call(admin, 'POST', `/admin/magazines/${month}/files`, 400, details('empty.pdf', 0));

const oddName = 'जुलाई करेंट/अफेयर्स + #1.pdf';
const { file, uploadUrl } = await add(oddName);
const link = new URL(uploadUrl);
assert.equal(link.searchParams.get('X-Amz-Expires'), '900');
assert.equal(link.searchParams.get('X-Amz-SignedHeaders'), 'content-type;host', 'the link only takes the declared type');
assert.match(link.pathname, /^\/[\w-]+\/magazines\/[0-9a-f-]+$/, 'the file name is not part of the key');

await call(admin, 'POST', `/admin/files/${file.id}/finish`, 409);
assert.deepEqual(await listed(learner), [], 'learners do not see an unfinished upload');
assert.deepEqual((await listed(admin)).map((f: { name: string; ready: boolean }) => [f.name, f.ready]), [[oddName, false]]);
await call(learner, 'GET', `/magazines/files/${file.id}/link`, 404);
const count = async () =>
    (await call(learner, 'GET', '/magazines')).magazines.find((m: { id: string }) => m.id === month).fileCount;
assert.equal(await count(), 0);

await send(uploadUrl);
await call(admin, 'POST', `/admin/files/${file.id}/finish`);
await call(admin, 'POST', `/admin/files/${file.id}/finish`);
assert.deepEqual((await listed(learner)).map((f: { name: string }) => f.name), [oddName]);
assert.equal(await count(), 1);

for (const [body, type] of [[Buffer.from('%PDF longer than it said it was'), 'application/pdf'], [pdf, 'text/html']] as const) {
    const wrong = await add('wrong.pdf');
    await send(wrong.uploadUrl, body, type);
    await call(admin, 'POST', `/admin/files/${wrong.file.id}/finish`, 400);
}
assert.equal((await listed(admin)).length, 1, 'a file that is not what it said is removed');
assert.equal(r2.files.size, 1);

/* --------------------------------------------------------------- reading */

const opened = await call(learner, 'GET', `/magazines/files/${file.id}/link`);
assert.equal(new URL(opened.url).searchParams.get('X-Amz-Expires'), '3600');
assert.deepEqual([opened.file.name, opened.file.type, opened.file.page], [oddName, 'application/pdf', 1]);
assert.deepEqual(Buffer.from(await (await fetch(opened.url)).arrayBuffer()), pdf);

await call(learner, 'PUT', `/magazines/files/${file.id}/page`, 200, { page: 12 });
await call(learner, 'PUT', `/magazines/files/${file.id}/page`, 200, { page: 14 });
await call(learner, 'PUT', `/magazines/files/${file.id}/page`, 400, { page: 0 });
await call(learner, 'PUT', `/magazines/files/${someId}/page`, 404, { page: 2 });
assert.equal((await call(learner, 'GET', `/magazines/files/${file.id}/link`)).file.page, 14);
assert.equal((await call(other, 'GET', `/magazines/files/${file.id}/link`)).file.page, 1, 'each learner has their own page');

/* -------------------------------------------------------------- deleting */

await call(admin, 'DELETE', `/admin/files/${file.id}`);
await call(admin, 'DELETE', `/admin/files/${file.id}`, 404);
await call(learner, 'GET', `/magazines/files/${file.id}/link`, 404);
assert.equal(r2.files.size, 0);
assert.equal((await db.select().from(magazineFileProgress)).length, 0);

const upload = await call(admin, 'POST', '/imports', 201, {
    fileName: 'august.csv',
    newMagazine: { title: 'August', month: 8, year: 2026 },
    questions: [{ stem: 'One question', options: [{ key: 'A', text: 'a' }, { key: 'B', text: 'b' }], correctKey: 'A' }],
});
const august = upload.magazine.id as string;
await addReady('August.pdf', august);
await call(admin, 'DELETE', `/admin/imports/${upload.importId}`);
assert.equal((await listed(learner, august)).length, 1, 'undoing a CSV upload keeps a month that has files');

await add('half.pdf', august);
await call(admin, 'DELETE', `/magazines/${august}`);
assert.equal(r2.files.size, 0, 'deleting a month deletes its files');

const last = await addReady('July again.pdf');
r2.close();
await call(admin, 'DELETE', `/admin/files/${last}`);
assert.deepEqual(await listed(admin), [], 'a storage failure does not bring the file back');

console.log('magazine files: all checks passed');
process.exit(0);
