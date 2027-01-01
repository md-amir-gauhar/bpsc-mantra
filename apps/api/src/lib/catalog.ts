import { and, eq, inArray, isNull, ne, notLike, type AnyColumn } from 'drizzle-orm';
import { questions, users } from '@mantra/db';
import { db } from '../db.ts';

// Matches the non-login catalog owner created by the database migration.
export const CATALOG_OWNER_ID = '00000000-0000-4000-8000-000000000001';

/** Stands in for a deleted learner whose payments have to be kept. */
export const DELETED = { uid: (id: string) => `deleted:${id}`, email: (id: string) => `deleted-${id}@mantra.invalid`, name: 'Deleted account' };

/** Someone who uses the app: not the catalog, and not what is left of a deleted account. */
export const isPerson = and(ne(users.id, CATALOG_OWNER_ID), notLike(users.firebaseUid, DELETED.uid('%')));

export function visibleContent(column: AnyColumn, userId: string) {
    return inArray(column, [userId, CATALOG_OWNER_ID]);
}

/** Questions this learner can still be given. Hidden ones stay out of practice but not out of past results. */
export function practisable(userId: string) {
    return and(visibleContent(questions.ownerId, userId), isNull(questions.hiddenAt));
}

export async function isCatalogAdmin(userId: string) {
    const [user] = await db.select({ isAdmin: users.isAdmin }).from(users).where(and(eq(users.id, userId), isNull(users.blockedAt)));
    return user?.isAdmin === true;
}

export async function writableContent(column: AnyColumn, userId: string) {
    return (await isCatalogAdmin(userId)) ? visibleContent(column, userId) : eq(column, userId);
}
