import { eq, inArray, type AnyColumn } from 'drizzle-orm';
import { users } from '@mantra/db';
import { db } from '../db.ts';

// Matches the non-login catalog owner created by the database migration.
export const CATALOG_OWNER_ID = '00000000-0000-4000-8000-000000000001';

export function visibleContent(column: AnyColumn, userId: string) {
    return inArray(column, [userId, CATALOG_OWNER_ID]);
}

export async function isCatalogAdmin(userId: string) {
    const [user] = await db.select({ isAdmin: users.isAdmin }).from(users).where(eq(users.id, userId));
    return user?.isAdmin === true;
}

export async function writableContent(column: AnyColumn, userId: string) {
    return (await isCatalogAdmin(userId)) ? visibleContent(column, userId) : eq(column, userId);
}
