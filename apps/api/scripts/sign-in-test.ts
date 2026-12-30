import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { users } from '@mantra/db';
import { app } from '../src/app.ts';
import { invalidateUser } from '../src/auth.ts';
import { db } from '../src/db.ts';
import { devBypassEnabled, env } from '../src/env.ts';
import { CATALOG_OWNER_ID } from '../src/lib/catalog.ts';
import { isTestDatabase } from './test-database.ts';

if (env.NODE_ENV !== 'test' || !devBypassEnabled || !isTestDatabase(env.DATABASE_URL)) {
    throw new Error('Run this with `pnpm test`, which sets up its own database');
}

/** The app asks for several things at once when it opens. Returns the account ids they were answered for. */
async function openApp(email: string): Promise<string[]> {
    return Promise.all(
        Array.from({ length: 8 }, async () => {
            const response = await app.request('/api/me', { headers: { authorization: `Bearer dev:${email}` } });
            const body = await response.json();
            assert.equal(response.status, 200, `${email}: ${JSON.stringify(body)}`);
            return body.user.id as string;
        }),
    );
}

// A new learner's first requests arrive together and make one account.
for (let i = 0; i < 20; i += 1) {
    const email = `new-${i}@mantra.test`;
    assert.equal(new Set(await openApp(email)).size, 1);
    assert.equal((await db.select().from(users).where(eq(users.email, email))).length, 1);
}

// The same verified email with a new sign-in keeps its account.
const [before] = await db.update(users).set({ firebaseUid: 'an-older-sign-in' }).where(eq(users.email, 'new-0@mantra.test')).returning();
invalidateUser('dev_new-0@mantra.test');
assert.deepEqual([...new Set(await openApp('new-0@mantra.test'))], [before!.id]);

// Nobody becomes the account that owns the shared questions by having its email.
const [catalog] = await db.select().from(users).where(eq(users.id, CATALOG_OWNER_ID));
await db.update(users).set({ email: 'catalog@mantra.test' }).where(eq(users.id, CATALOG_OWNER_ID));
const taken = await app.request('/api/me', { headers: { authorization: 'Bearer dev:catalog@mantra.test' } });
assert.notEqual(taken.status, 200);
const [after] = await db.select().from(users).where(eq(users.id, CATALOG_OWNER_ID));
assert.equal(after!.firebaseUid, catalog!.firebaseUid);

console.log('Signing in passed.');
process.exit(0);
