import { QUESTION_TYPES, QUESTION_TYPE_NAMES, type QuestionType } from './constants.ts';
import { hashToSeed, seededShuffle } from './scoring.ts';

/* -------------------------------------------------- What goes into a test */

export type TypeCounts = Record<QuestionType, number>;

/** How much of a test was asked in a real exam. Shares are percentages. */
export const PYQ_MIXES = {
    low: { name: 'Low', share: { direct_pyq: 20, pyq_based: 20, fresh: 60 } },
    balanced: { name: 'Balanced', share: { direct_pyq: 40, pyq_based: 30, fresh: 30 } },
    high: { name: 'High', share: { direct_pyq: 70, pyq_based: 20, fresh: 10 } },
    only: { name: 'PYQ only', share: { direct_pyq: 100, pyq_based: 0, fresh: 0 } },
} satisfies Record<string, { name: string; share: TypeCounts }>;

/** Whole numbers that add up to `total`. What rounding leaves over goes to the largest remainders. */
export function splitByShare<K extends string>(total: number, share: Record<K, number>): Record<K, number> {
    const keys = Object.keys(share) as K[];
    const whole = keys.reduce((sum, key) => sum + share[key], 0);
    const exact = keys.map((key) => ({ key, value: (total * share[key]) / whole }));
    const counts = Object.fromEntries(exact.map(({ key, value }) => [key, Math.floor(value)])) as Record<K, number>;
    const left = total - keys.reduce((sum, key) => sum + counts[key], 0);
    for (const { key } of exact.sort((a, b) => (b.value % 1) - (a.value % 1)).slice(0, left)) counts[key] += 1;
    return counts;
}

export interface Short {
    /** Null when any type would do. */
    type: QuestionType | null;
    wanted: number;
    available: number;
}

/** What is missing for a test of this size and mix. Empty when it can be made exactly as asked. */
export function shortOf(available: TypeCounts, size: number, mix: TypeCounts | null | undefined): Short[] {
    const wanted: Short[] = mix
        ? QUESTION_TYPES.map((type) => ({ type, wanted: mix[type], available: available[type] }))
        : [{ type: null, wanted: size, available: QUESTION_TYPES.reduce((sum, type) => sum + available[type], 0) }];
    return wanted.filter((part) => part.wanted > part.available);
}

export function shortText({ type, wanted, available }: Short): string {
    return notEnough(type && QUESTION_TYPE_NAMES[type], available, `You asked for ${wanted}.`);
}

export function notEnough(name: string | null, available: number, wanted: string): string {
    const there = available === 0 ? 'There are no' : available === 1 ? 'There is only 1' : `There are only ${available}`;
    return `${there} ${name ? `${name} ` : ''}question${available === 1 ? '' : 's'} here. ${wanted}`;
}

/* ------------------------------------------------------ Full-length test */

/** How many questions of each type each subject has, by subject ID. */
export type Stock = Record<string, TypeCounts>;

export const typesTotal = (counts: TypeCounts) => QUESTION_TYPES.reduce((sum, type) => sum + counts[type], 0);

export function stockTotal(stock: Stock): TypeCounts {
    const total: TypeCounts = { direct_pyq: 0, pyq_based: 0, fresh: 0 };
    for (const counts of Object.values(stock)) for (const type of QUESTION_TYPES) total[type] += counts[type];
    return total;
}

/**
 * Shares out `total` by weight, with no one over their limit. Whoever has no weight gets some only when the
 * others have no more to give. Adds up to less than `total` only when the limits do.
 */
export function spread(total: number, weights: Record<string, number>, limits?: Record<string, number>): Record<string, number> {
    const ids = Object.keys(weights);
    const counts = Object.fromEntries(ids.map((id) => [id, 0]));
    const limit = (id: string) => limits?.[id] ?? Infinity;

    /** Returns what these could not take. */
    const share = (amount: number, open: string[], weightOf: (id: string) => number): number => {
        if (!open.length) return amount;
        const part = splitByShare(amount, Object.fromEntries(open.map((id) => [id, weightOf(id)])));
        const full = open.filter((id) => part[id]! > limit(id));
        if (!full.length) {
            Object.assign(counts, part);
            return 0;
        }
        for (const id of full) counts[id] = limit(id);
        const rest = amount - full.reduce((sum, id) => sum + limit(id), 0);
        return share(rest, open.filter((id) => !full.includes(id)), weightOf);
    };

    const left = share(total, ids.filter((id) => weights[id]! > 0), (id) => weights[id]!);
    share(left, ids.filter((id) => !(weights[id]! > 0)), () => 1);
    return counts;
}

/** Counts for each subject that can be drawn, as near to the weights as the questions allow. */
export function fitSubjects(total: number, mix: TypeCounts | null, weights: Record<string, number>, stock: Stock): Record<string, number> {
    const limits = (of: (counts: TypeCounts) => number) => Object.fromEntries(Object.keys(weights).map((id) => [id, of(stock[id]!)]));
    if (!mix) return spread(total, weights, limits(typesTotal));
    const parts = QUESTION_TYPES.map((type) => spread(mix[type], weights, limits((counts) => counts[type])));
    return Object.fromEntries(Object.keys(weights).map((id) => [id, parts.reduce((sum, part) => sum + part[id]!, 0)]));
}

/**
 * How many of each type to take from each subject, so that both the subjects and the mix come out as asked.
 * `missing` is how many questions could not be placed: zero whenever any way of doing it exists.
 */
export function pickTypes(subjects: Record<string, number>, mix: TypeCounts, stock: Stock): { picks: Stock; missing: number } {
    const ids = Object.keys(subjects);
    const size = ids.reduce((sum, id) => sum + subjects[id]!, 0);
    const toGo = { ...mix };
    const picks: Stock = {};
    // Start with the same mix in every subject, as far as it goes.
    for (const id of ids) {
        picks[id] = { direct_pyq: 0, pyq_based: 0, fresh: 0 };
        for (const type of QUESTION_TYPES) {
            const count = Math.min(stock[id]?.[type] ?? 0, size ? Math.floor((subjects[id]! * mix[type]) / size) : 0);
            picks[id][type] = count;
            toGo[type] -= count;
        }
    }

    /** Gives a subject one more question, by swapping types with other subjects when that is the only way. */
    const place = (from: string): boolean => {
        const reached = new Map<QuestionType, { id: string; before: QuestionType | null }>();
        const queue: { id: string; before: QuestionType | null }[] = [{ id: from, before: null }];
        const visited = new Set([from]);
        for (const step of queue) {
            const types = QUESTION_TYPES.filter((type) => !reached.has(type) && picks[step.id]![type] < (stock[step.id]?.[type] ?? 0));
            for (const type of types.sort((a, b) => toGo[b] - toGo[a])) {
                reached.set(type, step);
                if (toGo[type] > 0) {
                    toGo[type] -= 1;
                    for (let at: QuestionType | null = type; at; ) {
                        const { id, before }: { id: string; before: QuestionType | null } = reached.get(at)!;
                        picks[id]![at] += 1;
                        if (before) picks[id]![before] -= 1;
                        at = before;
                    }
                    return true;
                }
                for (const id of ids) {
                    if (visited.has(id) || picks[id]![type] === 0) continue;
                    visited.add(id);
                    queue.push({ id, before: type });
                }
            }
        }
        return false;
    };

    let missing = 0;
    for (const id of ids) {
        for (let left = subjects[id]! - typesTotal(picks[id]!); left > 0; left--) {
            if (!place(id)) {
                missing += left;
                break;
            }
        }
    }
    return { picks, missing };
}

/* ------------------------------------------------------ Shuffled options */

/**
 * The order an attempt shows a question's options in, as the question's own letters: in "CADB" option C is
 * shown first, as A. Answers are stored with the question's own letters. Only the learner sees the others.
 */
export function optionOrder(keys: string[], seed: number): string {
    return seededShuffle(keys, hashToSeed(`${seed}:${keys.length}`)).join('');
}

const letters = (order: string) => [...order].sort();

/** The letter the learner sees for the question's own letter. */
export function showKey(order: string | undefined, key: string): string {
    const at = order?.indexOf(key) ?? -1;
    return at < 0 ? key : letters(order!)[at]!;
}

/** The question's own letter for the one the learner saw. */
export function readKey(order: string | undefined, shown: string): string {
    const at = order ? letters(order).indexOf(shown) : -1;
    return at < 0 ? shown : order![at]!;
}

export function showOptions<T extends { key: string; text: string }>(order: string | undefined, options: T[]): T[] {
    if (!order) return options;
    return options
        .map((option) => ({ ...option, key: showKey(order, option.key) }))
        .sort((a, b) => a.key.localeCompare(b.key));
}
