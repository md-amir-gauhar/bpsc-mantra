import { getApps, initializeApp, cert, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { and, eq, ne } from 'drizzle-orm';
import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';
import { users, type User } from '@mantra/db';
import type { Logged } from './admin-log.ts';
import { db } from './db.ts';
import { devBypassEnabled, env } from './env.ts';
import { CATALOG_OWNER_ID, isCatalogAdmin } from './lib/catalog.ts';
import { lackedBy } from './lib/plans.ts';

export type AuthVariables = { user: User; logged?: Logged };

let authReady = false;

function ensureFirebase() {
    if (authReady) return;
    if (getApps().length === 0) {
        const { FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY } = env;
        if (FIREBASE_PROJECT_ID && FIREBASE_CLIENT_EMAIL && FIREBASE_PRIVATE_KEY) {
            initializeApp({
                credential: cert({
                    projectId: FIREBASE_PROJECT_ID,
                    clientEmail: FIREBASE_CLIENT_EMAIL,
                    // Railway/Fly store the key with escaped newlines.
                    privateKey: FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
                }),
            });
        } else {
            initializeApp({ credential: applicationDefault(), projectId: FIREBASE_PROJECT_ID });
        }
    }
    authReady = true;
}

interface VerifiedIdentity {
    uid: string;
    email: string;
    name?: string | undefined;
    picture?: string | undefined;
}

async function verifyToken(token: string): Promise<VerifiedIdentity> {
    if (devBypassEnabled && token.startsWith('dev:')) {
        const email = token.slice(4).trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
            throw new HTTPException(401, { message: 'Dev token must be dev:<email>' });
        }
        return { uid: `dev_${email}`, email, name: email.split('@')[0] };
    }

    ensureFirebase();
    try {
        const decoded = await getAuth().verifyIdToken(token, true);
        if (!decoded.email || !decoded.email_verified) {
            throw new HTTPException(401, { message: 'A verified email is required' });
        }
        return {
            uid: decoded.uid,
            email: decoded.email.toLowerCase(),
            name: decoded.name as string | undefined,
            picture: decoded.picture,
        };
    } catch (error) {
        if (error instanceof HTTPException) throw error;
        throw new HTTPException(401, { message: 'Invalid or expired session' });
    }
}

/** Short-lived cache so we don't hit Postgres on every authenticated request. */
const userCache = new Map<string, { user: User; expiresAt: number }>();
const USER_CACHE_TTL_MS = 60_000;

export function invalidateUser(firebaseUid: string) {
    userCache.delete(firebaseUid);
}

/** Takes their name and email out of Firebase too, and ends every session. Local work never touches Firebase's accounts. */
export async function removeSignIn(firebaseUid: string) {
    if (devBypassEnabled) return;
    ensureFirebase();
    try {
        await getAuth().deleteUser(firebaseUid);
    } catch (error) {
        if ((error as { code?: string }).code === 'auth/user-not-found') return;
        console.error('[auth] could not delete a sign-in', error);
        throw new HTTPException(502, { message: 'Google sign-in is not answering, so nothing was deleted. Try again in a few minutes.' });
    }
}

async function upsertUser(identity: VerifiedIdentity): Promise<User> {
    const cached = userCache.get(identity.uid);
    if (cached && cached.expiresAt > Date.now()) {
        if (!lackedBy(cached.user).length) return cached.user;
        // Another server may have taken this learner's payment since, and they should not wait for what they bought.
        const [current] = await db.select().from(users).where(eq(users.id, cached.user.id));
        if (current) return current;
    }

    // The same verified email can return with a new uid (dev bypass, then Google) — keep the account.
    await db
        .update(users)
        .set({ firebaseUid: identity.uid })
        .where(and(eq(users.email, identity.email), ne(users.firebaseUid, identity.uid), ne(users.id, CATALOG_OWNER_ID)));

    // The app's first requests arrive together, and only one of them can create the account.
    await db
        .insert(users)
        .values({
            firebaseUid: identity.uid,
            email: identity.email,
            displayName: identity.name ?? identity.email.split('@')[0] ?? 'Aspirant',
            photoUrl: identity.picture ?? null,
        })
        .onConflictDoNothing();

    const [user] = await db
        .update(users)
        .set({
            email: identity.email,
            ...(identity.name ? { displayName: identity.name } : {}),
            ...(identity.picture ? { photoUrl: identity.picture } : {}),
            updatedAt: new Date(),
        })
        .where(eq(users.firebaseUid, identity.uid))
        .returning();

    if (!user) throw new HTTPException(500, { message: 'Could not resolve user' });

    userCache.set(identity.uid, { user, expiresAt: Date.now() + USER_CACHE_TTL_MS });
    return user;
}

export const requireAuth = createMiddleware<{ Variables: AuthVariables }>(async (c, next) => {
    const header = c.req.header('Authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';

    if (!token) {
        throw new HTTPException(401, { message: 'Missing bearer token' });
    }

    const identity = await verifyToken(token);
    if (identity.uid === 'mantra:catalog') throw new HTTPException(403, { message: 'Catalog account cannot sign in' });
    const user = await upsertUser(identity);
    if (user.id === CATALOG_OWNER_ID) throw new HTTPException(403, { message: 'Catalog account cannot sign in' });
    if (user.blockedAt) throw new HTTPException(403, { message: 'This account has been blocked' });
    c.set('user', user);
    await next();
});

export const requireAdmin = createMiddleware<{ Variables: AuthVariables }>(async (c, next) => {
    if (!(await isCatalogAdmin(c.get('user').id))) {
        throw new HTTPException(403, { message: 'Catalog admin access is required' });
    }
    await next();
});
