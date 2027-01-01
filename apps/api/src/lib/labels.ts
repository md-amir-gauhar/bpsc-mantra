import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Transaction } from '@mantra/db';
import { labelGroups, labels } from '@mantra/db';

export interface LabelRef {
    group: string;
    name: string;
}

export function labelKey(group: string, name: string): string {
    return `${group.trim().toLowerCase()}\u0000${name.trim().toLowerCase()}`;
}

/** `Subject:Polity` — the wire format used by CSV imports and bulk tagging. */
export function parseLabelRef(raw: string): LabelRef | null {
    const [group, ...rest] = raw.split(':');
    const name = rest.join(':').trim();
    if (!group?.trim() || !name) return null;
    return { group: group.trim(), name };
}

const GROUP_PALETTE = [
    '#8b5cf6',
    '#22d3ee',
    '#f59e0b',
    '#34d399',
    '#f472b6',
    '#60a5fa',
    '#fb7185',
    '#a3e635',
];

/**
 * Finds or creates every group/label pair in one pass and returns a lookup keyed
 * by `labelKey()`. Case-insensitive so "Polity" and "polity" stay one label.
 */
export async function resolveLabels(
    tx: Transaction,
    ownerId: string,
    refs: LabelRef[],
): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    if (!refs.length) return result;

    const groupNames = [...new Map(refs.map((r) => [r.group.trim().toLowerCase(), r.group.trim()])).values()];

    const existingGroups = await tx
        .select({ id: labelGroups.id, name: labelGroups.name })
        .from(labelGroups)
        .where(eq(labelGroups.ownerId, ownerId));

    const groupIdByName = new Map(existingGroups.map((g) => [g.name.trim().toLowerCase(), g.id]));

    const missingGroups = groupNames.filter((name) => !groupIdByName.has(name.toLowerCase()));
    if (missingGroups.length) {
        const inserted = await tx
            .insert(labelGroups)
            .values(
                missingGroups.map((name, i) => ({
                    ownerId,
                    name,
                    color: GROUP_PALETTE[(existingGroups.length + i) % GROUP_PALETTE.length] ?? '#8b5cf6',
                    position: existingGroups.length + i,
                })),
            )
            .onConflictDoNothing({ target: [labelGroups.ownerId, labelGroups.name] })
            .returning({ id: labelGroups.id, name: labelGroups.name });

        for (const group of inserted) groupIdByName.set(group.name.trim().toLowerCase(), group.id);
    }

    const groupIds = [...new Set(refs.map((r) => groupIdByName.get(r.group.trim().toLowerCase())).filter((v): v is string => Boolean(v)))];
    if (!groupIds.length) return result;

    const existingLabels = await tx
        .select({ id: labels.id, name: labels.name, groupId: labels.groupId })
        .from(labels)
        .where(and(eq(labels.ownerId, ownerId), inArray(labels.groupId, groupIds)));

    const idByGroupAndName = new Map(
        existingLabels.map((l) => [`${l.groupId}\u0000${l.name.trim().toLowerCase()}`, l.id]),
    );

    const missingLabels: { ownerId: string; groupId: string; name: string }[] = [];
    const seen = new Set<string>();

    for (const ref of refs) {
        const groupId = groupIdByName.get(ref.group.trim().toLowerCase());
        if (!groupId) continue;
        const composite = `${groupId}\u0000${ref.name.trim().toLowerCase()}`;
        if (idByGroupAndName.has(composite) || seen.has(composite)) continue;
        seen.add(composite);
        missingLabels.push({ ownerId, groupId, name: ref.name.trim() });
    }

    if (missingLabels.length) {
        const inserted = await tx
            .insert(labels)
            .values(missingLabels)
            .onConflictDoNothing({ target: [labels.groupId, labels.name] })
            .returning({ id: labels.id, name: labels.name, groupId: labels.groupId });

        for (const label of inserted) {
            idByGroupAndName.set(`${label.groupId}\u0000${label.name.trim().toLowerCase()}`, label.id);
        }
    }

    for (const ref of refs) {
        const groupId = groupIdByName.get(ref.group.trim().toLowerCase());
        if (!groupId) continue;
        const id = idByGroupAndName.get(`${groupId}\u0000${ref.name.trim().toLowerCase()}`);
        if (id) result.set(labelKey(ref.group, ref.name), id);
    }

    return result;
}

/** The label with this name in this group, however it is capitalised. */
export async function findByName(tx: Transaction, ownerId: string, { group, name }: LabelRef) {
    const [label] = await tx
        .select({ id: labels.id, name: labels.name, parentId: labels.parentId })
        .from(labels)
        .innerJoin(labelGroups, eq(labelGroups.id, labels.groupId))
        .where(
            and(
                eq(labelGroups.ownerId, ownerId),
                sql`lower(${labelGroups.name}) = lower(${group})`,
                sql`lower(${labels.name}) = lower(${name})`,
            ),
        );
    return label;
}
