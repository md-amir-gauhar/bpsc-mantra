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
    const name = type ? `${QUESTION_TYPE_NAMES[type]} ` : '';
    const there = available === 0 ? 'There are no' : available === 1 ? 'There is only 1' : `There are only ${available}`;
    return `${there} ${name}question${available === 1 ? '' : 's'} here. You asked for ${wanted}.`;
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
