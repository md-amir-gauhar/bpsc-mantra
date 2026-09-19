import { and, eq } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import type { Transaction } from '@mantra/db';
import { magazineSrs, magazines } from '@mantra/db';
import { MONTH_NAMES, newMagazineSrs, scheduleMagazine, type MagazineCreate } from '@mantra/shared';

export function monthLabel(month: number, year: number): string {
    const name = MONTH_NAMES[month - 1] ?? String(month);
    return `Month:${name} ${year}`;
}

export async function getOwnedMagazine(tx: Transaction, ownerId: string, magazineId: string) {
    const [row] = await tx
        .select()
        .from(magazines)
        .where(and(eq(magazines.id, magazineId), eq(magazines.ownerId, ownerId)));
    return row ?? null;
}

export async function createMagazine(
    tx: Transaction,
    ownerId: string,
    input: MagazineCreate,
    now: Date = new Date(),
) {
    const [magazine] = await tx
        .insert(magazines)
        .values({
            ownerId,
            title: input.title,
            month: input.month,
            year: input.year,
        })
        .onConflictDoNothing({
            target: [magazines.ownerId, magazines.year, magazines.month, magazines.title],
        })
        .returning();

    if (!magazine) {
        throw new HTTPException(409, { message: 'A magazine with that title already exists for this month' });
    }

    const seed = newMagazineSrs(now);
    await tx.insert(magazineSrs).values({
        magazineId: magazine.id,
        ownerId,
        box: seed.box,
        lastReviewedAt: seed.lastReviewedAt,
        nextDueAt: seed.nextDueAt,
    });

    return magazine;
}

export async function ensureMagazineSrs(
    tx: Transaction,
    ownerId: string,
    magazineId: string,
    now: Date = new Date(),
) {
    const seed = newMagazineSrs(now);
    await tx
        .insert(magazineSrs)
        .values({
            magazineId,
            ownerId,
            box: seed.box,
            lastReviewedAt: seed.lastReviewedAt,
            nextDueAt: seed.nextDueAt,
        })
        .onConflictDoNothing({ target: magazineSrs.magazineId });
}

export async function bumpMagazineSrs(
    tx: Transaction,
    ownerId: string,
    magazineId: string,
    passed: boolean,
    now: Date = new Date(),
) {
    await ensureMagazineSrs(tx, ownerId, magazineId, now);

    const [current] = await tx
        .select()
        .from(magazineSrs)
        .where(and(eq(magazineSrs.magazineId, magazineId), eq(magazineSrs.ownerId, ownerId)));

    if (!current) return null;

    const next = scheduleMagazine(
        {
            box: current.box,
            lastReviewedAt: current.lastReviewedAt,
            nextDueAt: current.nextDueAt,
        },
        passed,
        now,
    );

    const [updated] = await tx
        .update(magazineSrs)
        .set({
            box: next.box,
            lastReviewedAt: next.lastReviewedAt,
            nextDueAt: next.nextDueAt,
            updatedAt: now,
        })
        .where(eq(magazineSrs.magazineId, magazineId))
        .returning();

    return updated ?? null;
}

export async function resolveImportMagazine(
    tx: Transaction,
    ownerId: string,
    body: { magazineId?: string; newMagazine?: MagazineCreate },
) {
    if (body.magazineId) {
        const magazine = await getOwnedMagazine(tx, ownerId, body.magazineId);
        if (!magazine) throw new HTTPException(404, { message: 'Magazine not found' });
        await ensureMagazineSrs(tx, ownerId, magazine.id);
        return magazine;
    }
    if (body.newMagazine) {
        return createMagazine(tx, ownerId, body.newMagazine);
    }
    return null;
}
