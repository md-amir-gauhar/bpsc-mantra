import type { Confidence, MagazineBox, ReviewCardState, ReviewGrade } from './constants.ts';
import { MAGAZINE_BOX_DAYS } from './constants.ts';
import { daysBetween, formatDay, shiftDay, startOfDay } from './days.ts';

/**
 * Adaptive-ladder scheduler.
 *
 * A fixed interval ladder keeps scheduling explainable to the user ("you'll see
 * this again in 7 days"), while a per-question ease factor compresses each rung
 * for questions the learner keeps missing. After a right answer the learner says
 * how sure they were; tests have no rating, so a slow answer counts as unsure.
 * The steps are starting points, not a prediction of when something is forgotten.
 */

export const LADDER_DAYS = [1, 3, 7, 14, 30, 60, 120, 240] as const;

export const EASE_DEFAULT = 2.5;
export const EASE_MIN = 1.3;
export const EASE_MAX = 2.8;

/** What an answer says about memory: a miss, or a right answer and how sure it was. */
export type Recall = 'wrong' | Confidence;

const EASE_DELTA: Record<Recall, number> = {
    wrong: -0.2,
    guessed: -0.15,
    unsure: -0.15,
    sure: 0.1,
};

const GRADE: Record<Recall, ReviewGrade> = {
    wrong: 'again',
    guessed: 'hard',
    unsure: 'hard',
    sure: 'good',
};

export const LEECH_THRESHOLD = 4;
export const UNSURE_MULTIPLIER = 1.2;
export const MAX_INTERVAL_DAYS = 365 * 2;
export const DAY_MS = 86_400_000;

/** Fallback when a question has no aggregated timing data yet. */
export const DEFAULT_MEDIAN_MS = 30_000;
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
    /** Exam day (`YYYY-MM-DD`). Intervals are clamped so every card gets one last pass before it. */
    examDate?: string | null;
    /** Due dates land at the start of a day here, so a question never waits for the hour it was last seen. */
    timeZone?: string;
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

export interface Outcome {
    isCorrect: boolean;
    timeSpentMs: number;
    /** The learner's average time on this question, if known. */
    medianTimeMs?: number | null;
    /** The learner's own rating. Absent for tests. */
    confidence?: Confidence | null;
}

export function recallFromOutcome({ isCorrect, timeSpentMs, medianTimeMs, confidence }: Outcome): Recall {
    if (!isCorrect) return 'wrong';
    if (confidence) return confidence;

    const median = medianTimeMs && medianTimeMs > 0 ? medianTimeMs : DEFAULT_MEDIAN_MS;
    return timeSpentMs > median * SLOW_RATIO ? 'unsure' : 'sure';
}

function clampEase(ease: number): number {
    return Math.min(EASE_MAX, Math.max(EASE_MIN, Number(ease.toFixed(2))));
}

function ladderAt(rung: number): number {
    const index = Math.min(Math.max(rung, 0), LADDER_DAYS.length - 1);
    return LADDER_DAYS[index] ?? 1;
}

export interface ScheduleResult {
    card: ReviewCard;
    grade: ReviewGrade;
    previousIntervalDays: number;
}

export function schedule(card: ReviewCard, recall: Recall, options: ScheduleOptions = {}): ScheduleResult {
    const {
        now = new Date(),
        fuzz = true,
        rng = Math.random,
        examDate = null,
        timeZone = 'UTC',
        maxIntervalDays = MAX_INTERVAL_DAYS,
    } = options;

    const previous = card.intervalDays;
    const topRung = LADDER_DAYS.length - 1;
    let ease = clampEase(card.ease + EASE_DELTA[recall]);
    // Sure answers win back lost ease, but never push it past the default.
    if (recall === 'sure') ease = Math.max(card.ease, Math.min(ease, EASE_DEFAULT));

    let rung = card.rung;
    let lapses = card.lapses;
    let intervalDays: number;

    switch (recall) {
        case 'wrong':
            rung = 0;
            lapses += 1;
            intervalDays = 1;
            break;
        case 'guessed':
            rung = 0;
            intervalDays = 1;
            break;
        case 'unsure':
            rung = Math.max(rung, 0);
            intervalDays = Math.max(previous + 1, Math.round(previous * UNSURE_MULTIPLIER));
            break;
        case 'sure': {
            const daysAt = (step: number) => Math.round(ladderAt(step) * (ease / EASE_DEFAULT));
            rung = Math.min(rung + 1, topRung);
            // Unsure answers can carry the gap past the next step; skip the ones already behind.
            while (rung < topRung && daysAt(rung) <= previous) rung += 1;
            intervalDays = Math.max(daysAt(rung), previous);
            break;
        }
    }

    intervalDays = Math.min(Math.max(1, intervalDays), maxIntervalDays);

    if (fuzz && intervalDays >= 7) {
        const spread = Math.round(intervalDays * 0.05);
        intervalDays += Math.round((rng() * 2 - 1) * spread);
    }

    const today = formatDay(now, timeZone);

    // Never let a card fall due on or after the exam; use the day before while there is one.
    if (examDate) {
        const daysLeft = daysBetween(today, examDate);
        if (daysLeft >= 2) intervalDays = Math.min(intervalDays, daysLeft - 1);
    }

    let state: ReviewCardState;
    if (lapses >= LEECH_THRESHOLD) state = 'leech';
    else if (rung < 2) state = 'learning';
    else state = 'review';

    return {
        card: {
            rung,
            ease,
            intervalDays,
            reps: card.reps + 1,
            lapses,
            state,
            dueAt: startOfDay(shiftDay(today, intervalDays), timeZone),
            lastReviewedAt: now,
        },
        grade: GRADE[recall],
        previousIntervalDays: previous,
    };
}

/** Days until the next revision for each rating, before the small random spread. */
export function previewIntervals(card: ReviewCard, options: ScheduleOptions = {}): Record<Confidence, number> {
    const days = (recall: Confidence) => schedule(card, recall, { ...options, fuzz: false }).card.intervalDays;
    return { guessed: days('guessed'), unsure: days('unsure'), sure: days('sure') };
}

export interface RevisionHistory {
    /** The most recent answer, if one was logged. */
    last: { isCorrect: boolean; confidence: Confidence | null } | null;
    lastDay: string | null;
    dueDay: string;
    today: string;
    lapses: number;
}

/** Why a question is in the queue, told from recorded answers only. */
export function revisionReason({ last, lastDay, dueDay, today, lapses }: RevisionHistory): string {
    const ago = (day: string) => {
        const days = daysBetween(day, today);
        if (days <= 0) return 'today';
        return days === 1 ? 'yesterday' : `${days} days ago`;
    };

    const sentences: string[] = [];
    if (last && lastDay) {
        const when = ago(lastDay);
        if (!last.isCorrect) sentences.push(`You missed this ${when}.`);
        else if (last.confidence === 'guessed') sentences.push(`You guessed this right ${when}.`);
        else if (last.confidence === 'unsure') sentences.push(`You were unsure of this ${when}.`);
        else sentences.push(`You got this right ${when}.`);
    }
    sentences.push(dueDay >= today ? 'It is due today.' : `It was due ${ago(dueDay)}.`);
    if (lapses >= LEECH_THRESHOLD) sentences.push(`You have missed it ${lapses} times in all.`);
    return sentences.join(' ');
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
    timeZone = 'UTC',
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
        nextDueAt: startOfDay(shiftDay(formatDay(now, timeZone), days), timeZone),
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
