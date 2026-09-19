import type { MagazineBox, ReviewCardState, ReviewGrade } from './constants.ts';
import { MAGAZINE_BOX_DAYS } from './constants.ts';

/**
 * Adaptive-ladder scheduler.
 *
 * A fixed interval ladder keeps scheduling explainable to the user ("you'll see
 * this again in 7 days"), while a per-question ease factor stretches or
 * compresses each rung based on how the user actually performs. Grades are
 * derived from correctness + response time, because MCQ practice gives us no
 * Anki-style self rating.
 */

export const LADDER_DAYS = [1, 3, 7, 14, 30, 60, 120, 240] as const;

export const EASE_DEFAULT = 2.5;
export const EASE_MIN = 1.3;
export const EASE_MAX = 2.8;

const EASE_DELTA: Record<ReviewGrade, number> = {
    again: -0.2,
    hard: -0.15,
    good: 0,
    easy: 0.15,
};

export const LEECH_THRESHOLD = 4;
export const EASY_BONUS = 1.3;
export const HARD_MULTIPLIER = 1.2;
export const MAX_INTERVAL_DAYS = 365 * 2;
export const DAY_MS = 86_400_000;

/** Fallback when a question has no aggregated timing data yet. */
export const DEFAULT_MEDIAN_MS = 30_000;
const FAST_RATIO = 0.6;
const SLOW_RATIO = 1.5;

export interface ReviewCard {
    rung: number;
    ease: number;
    intervalDays: number;
    reps: number;
    lapses: number;
    state: ReviewCardState;
    dueAt: Date;
    lastReviewedAt: Date | null;
}

export interface ScheduleOptions {
    now?: Date;
    /** Spread due dates by ±5% so a big import doesn't all come back on one day. */
    fuzz?: boolean;
    rng?: () => number;
    /**
     * Exam date. Intervals are clamped so every card gets one last pass before it.
     */
    examDate?: Date | null;
    maxIntervalDays?: number;
}

export function newCard(now: Date = new Date()): ReviewCard {
    return {
        rung: -1,
        ease: EASE_DEFAULT,
        intervalDays: 0,
        reps: 0,
        lapses: 0,
        state: 'new',
        dueAt: now,
        lastReviewedAt: null,
    };
}

export interface GradeInput {
    isCorrect: boolean;
    timeSpentMs: number;
    /** Median response time across all users for this question, if known. */
    medianTimeMs?: number | null;
    /** User explicitly tapped "I guessed" — never reward a lucky hit. */
    guessed?: boolean;
}

export function gradeFromOutcome({
    isCorrect,
    timeSpentMs,
    medianTimeMs,
    guessed = false,
}: GradeInput): ReviewGrade {
    if (!isCorrect) return 'again';
    if (guessed) return 'hard';

    const median =
        medianTimeMs && medianTimeMs > 0 ? medianTimeMs : DEFAULT_MEDIAN_MS;

    if (timeSpentMs <= median * FAST_RATIO) return 'easy';
    if (timeSpentMs <= median * SLOW_RATIO) return 'good';
    return 'hard';
}

function clampEase(ease: number): number {
    return Math.min(EASE_MAX, Math.max(EASE_MIN, Number(ease.toFixed(2))));
}

function ladderAt(rung: number): number {
    const index = Math.min(Math.max(rung, 0), LADDER_DAYS.length - 1);
    return LADDER_DAYS[index] ?? 1;
}

export function addDays(from: Date, days: number): Date {
    return new Date(from.getTime() + days * DAY_MS);
}

export interface ScheduleResult {
    card: ReviewCard;
    grade: ReviewGrade;
    previousIntervalDays: number;
}

export function schedule(
    card: ReviewCard,
    grade: ReviewGrade,
    options: ScheduleOptions = {},
): ScheduleResult {
    const {
        now = new Date(),
        fuzz = true,
        rng = Math.random,
        examDate = null,
        maxIntervalDays = MAX_INTERVAL_DAYS,
    } = options;

    const previousIntervalDays = card.intervalDays;
    const ease = clampEase(card.ease + EASE_DELTA[grade]);

    let rung = card.rung;
    let lapses = card.lapses;
    let intervalDays: number;

    switch (grade) {
        case 'again':
            rung = 0;
            lapses += 1;
            intervalDays = 1;
            break;
        case 'hard':
            rung = Math.max(rung, 0);
            intervalDays = Math.max(1, Math.round(Math.max(card.intervalDays, 1) * HARD_MULTIPLIER));
            break;
        case 'good':
            rung = rung + 1;
            intervalDays = Math.round(ladderAt(rung) * (ease / EASE_DEFAULT));
            break;
        case 'easy':
            rung = rung + 2;
            intervalDays = Math.round(ladderAt(rung) * (ease / EASE_DEFAULT) * EASY_BONUS);
            break;
    }

    intervalDays = Math.min(Math.max(1, intervalDays), maxIntervalDays);

    if (fuzz && intervalDays >= 7) {
        const spread = Math.round(intervalDays * 0.05);
        intervalDays += Math.round((rng() * 2 - 1) * spread);
        intervalDays = Math.max(1, intervalDays);
    }

    let dueAt = addDays(now, intervalDays);

    // Never let a card fall due after the exam — pull it back to the day before.
    if (examDate && dueAt > examDate) {
        const lastChance = addDays(examDate, -1);
        if (lastChance > now) {
            dueAt = lastChance;
            intervalDays = Math.max(1, Math.round((dueAt.getTime() - now.getTime()) / DAY_MS));
        }
    }

    const reps = card.reps + 1;
    let state: ReviewCardState;
    if (lapses >= LEECH_THRESHOLD) state = 'leech';
    else if (grade === 'again' || rung < 2) state = 'learning';
    else state = 'review';

    return {
        card: {
            rung: Math.min(rung, LADDER_DAYS.length - 1),
            ease,
            intervalDays,
            reps,
            lapses,
            state,
            dueAt,
            lastReviewedAt: now,
        },
        grade,
        previousIntervalDays,
    };
}

/** Convenience wrapper: outcome in, next card out. */
export function review(
    card: ReviewCard,
    outcome: GradeInput,
    options: ScheduleOptions = {},
): ScheduleResult {
    return schedule(card, gradeFromOutcome(outcome), options);
}

export function isDue(card: ReviewCard, now: Date = new Date()): boolean {
    return card.dueAt.getTime() <= now.getTime();
}

/**
 * Human-friendly interval label for the answer-feedback toast.
 */
export function formatInterval(days: number): string {
    if (days < 1) return 'today';
    if (days === 1) return '1 day';
    if (days < 30) return `${days} days`;
    if (days < 365) {
        const months = Math.round(days / 30);
        return months === 1 ? '1 month' : `${months} months`;
    }
    const years = (days / 365).toFixed(1).replace(/\.0$/, '');
    return `${years} yr`;
}

/**
 * Retention curve: bucket review logs by how long the gap was, and report the
 * share the user still got right. This is what actually proves the app works.
 */
export interface RetentionPoint {
    bucket: string;
    minDays: number;
    reviews: number;
    recalled: number;
    retention: number;
}

const RETENTION_BUCKETS: ReadonlyArray<[label: string, min: number, max: number]> = [
    ['1d', 0, 1],
    ['2-3d', 1, 3],
    ['4-7d', 3, 7],
    ['1-2w', 7, 14],
    ['2-4w', 14, 30],
    ['1-2m', 30, 60],
    ['2m+', 60, Infinity],
];

export interface MagazineSrsCard {
    box: number;
    lastReviewedAt: Date | null;
    nextDueAt: Date;
}

export function newMagazineSrs(now: Date = new Date()): MagazineSrsCard {
    return { box: 0, lastReviewedAt: null, nextDueAt: now };
}

/**
 * Outer magazine Leitner: a clean full/wrongs attempt with no remaining
 * wrongs promotes the month; any remaining miss resets to box 0 (1 day).
 * Unreviewed months start due now; the first pass schedules the 1-day box.
 */
export function scheduleMagazine(
    card: MagazineSrsCard,
    passed: boolean,
    now: Date = new Date(),
): MagazineSrsCard {
    const maxBox = MAGAZINE_BOX_DAYS.length - 1;
    let nextBox: number;
    if (!passed) nextBox = 0;
    else if (card.lastReviewedAt === null) nextBox = 0;
    else nextBox = Math.min(card.box + 1, maxBox);

    const days = MAGAZINE_BOX_DAYS[nextBox as MagazineBox] ?? MAGAZINE_BOX_DAYS[0];
    return {
        box: nextBox,
        lastReviewedAt: now,
        nextDueAt: new Date(now.getTime() + days * DAY_MS),
    };
}

export function isMagazineDue(card: MagazineSrsCard, now: Date = new Date()): boolean {
    return card.nextDueAt.getTime() <= now.getTime();
}

export function retentionCurve(
    logs: ReadonlyArray<{ elapsedDays: number; isCorrect: boolean }>,
): RetentionPoint[] {
    return RETENTION_BUCKETS.map(([bucket, min, max]) => {
        const inBucket = logs.filter((l) => l.elapsedDays > min && l.elapsedDays <= max);
        const recalled = inBucket.filter((l) => l.isCorrect).length;
        return {
            bucket,
            minDays: min,
            reviews: inBucket.length,
            recalled,
            retention: inBucket.length ? recalled / inBucket.length : 0,
        };
    });
}
