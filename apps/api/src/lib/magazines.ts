import { and, eq, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import type { Transaction } from '@mantra/db';
import { magazineFiles, magazineSrs, magazines, questions, reviewStates } from '@mantra/db';
import { MONTH_NAMES, newMagazineSrs, scheduleMagazine, type MagazineCreate } from '@mantra/shared';
import { CATALOG_OWNER_ID, visibleContent } from './catalog.ts';

export function magazineProgress(ownerId: string) {
    return {
        shared: sql<boolean>`${magazines.ownerId} = ${CATALOG_OWNER_ID}`,
        box: magazineSrs.box,
        lastReviewedAt: magazineSrs.lastReviewedAt,
        nextDueAt: magazineSrs.nextDueAt,
        questionCount: sql<number>`(
            SELECT COUNT(*)::int FROM ${questions}
            WHERE ${questions.magazineId} = ${magazines.id} AND ${questions.hiddenAt} IS NULL
        )`,
        wrongCount: sql<number>`(
            SELECT COUNT(*)::int FROM ${questions}
            INNER JOIN ${reviewStates} ON ${reviewStates.questionId} = ${questions.id}
                AND ${reviewStates.ownerId} = ${ownerId}
            WHERE ${questions.magazineId} = ${magazines.id} AND ${questions.hiddenAt} IS NULL
              AND ${reviewStates.timesCorrect} < ${reviewStates.reps}
        )`,
        fileCount: sql<number>`(
            SELECT COUNT(*)::int FROM ${magazineFiles}
            WHERE ${magazineFiles.magazineId} = ${magazines.id} AND ${magazineFiles.readyAt} IS NOT NULL
        )`,
    };
}

export function magazineReviewJoin(ownerId: string) {
    return and(eq(magazineSrs.magazineId, magazines.id), eq(magazineSrs.ownerId, ownerId));
}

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

    if (ownerId !== CATALOG_OWNER_ID) await ensureMagazineSrs(tx, ownerId, magazine.id, now);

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
        .onConflictDoNothing({ target: [magazineSrs.ownerId, magazineSrs.magazineId] });
}

export async function bumpMagazineSrs(
    tx: Transaction,
    ownerId: string,
    magazineId: string,
    passed: boolean,
    now: Date,
    timeZone: string,
) {
    const [accessible] = await tx.select({ id: magazines.id }).from(magazines)
        .where(and(eq(magazines.id, magazineId), visibleContent(magazines.ownerId, ownerId)));
    if (!accessible) return null;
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
        timeZone,
    );

    const [updated] = await tx
        .update(magazineSrs)
        .set({
            box: next.box,
            lastReviewedAt: next.lastReviewedAt,
            nextDueAt: next.nextDueAt,
            updatedAt: now,
        })
        .where(and(eq(magazineSrs.magazineId, magazineId), eq(magazineSrs.ownerId, ownerId)))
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
        return magazine;
    }
    if (body.newMagazine) {
        return createMagazine(tx, ownerId, body.newMagazine);
    }
    return null;
}
