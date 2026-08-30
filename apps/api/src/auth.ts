import { getApps, initializeApp, cert, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';
import { users, type User } from '@mantra/db';
import { db } from './db.ts';
import { devBypassEnabled, env } from './env.ts';

export type AuthVariables = { user: User };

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
        if (!decoded.email) {
            throw new HTTPException(401, { message: 'Token has no email claim' });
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

async function upsertUser(identity: VerifiedIdentity): Promise<User> {
    const cached = userCache.get(identity.uid);
    if (cached && cached.expiresAt > Date.now()) return cached.user;

    const [user] = await db
        .insert(users)
        .values({
            firebaseUid: identity.uid,
            email: identity.email,
            displayName: identity.name ?? identity.email.split('@')[0] ?? 'Aspirant',
            photoUrl: identity.picture ?? null,
        })
        .onConflictDoUpdate({
            target: users.firebaseUid,
            set: {
                email: identity.email,
                ...(identity.name ? { displayName: identity.name } : {}),
                ...(identity.picture ? { photoUrl: identity.picture } : {}),
                updatedAt: new Date(),
            },
        })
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
    c.set('user', await upsertUser(identity));
    await next();
});

/** Placeholder gate so paid features are one line to add once billing lands. */
export const requirePro = createMiddleware<{ Variables: AuthVariables }>(async (c, next) => {
    if (c.get('user').plan !== 'pro') {
        throw new HTTPException(402, { message: 'This feature needs a Pro plan' });
    }
    await next();
});
