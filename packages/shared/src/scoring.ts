import type { OptionKey } from './constants.ts';

export interface ScoreConfig {
    marksPerCorrect: number;
    negativeMarks: number;
}

export interface ScorableAnswer {
    selectedKey: OptionKey | null;
    correctKey: OptionKey;
    timeSpentMs?: number;
}

export interface AttemptScore {
    score: number;
    maxScore: number;
    correct: number;
    wrong: number;
    skipped: number;
    total: number;
    /** Share of *attempted* questions answered correctly. */
    accuracy: number;
    percentage: number;
    averageTimeMs: number;
}

export function scoreAttempt(
    answers: ReadonlyArray<ScorableAnswer>,
    config: ScoreConfig,
): AttemptScore {
    let correct = 0;
    let wrong = 0;
    let skipped = 0;
    let totalTime = 0;

    for (const answer of answers) {
        totalTime += answer.timeSpentMs ?? 0;
        if (answer.selectedKey === null) skipped += 1;
        else if (answer.selectedKey === answer.correctKey) correct += 1;
        else wrong += 1;
    }

    const total = answers.length;
    const attempted = correct + wrong;
    const rawScore = correct * config.marksPerCorrect - wrong * config.negativeMarks;
    const score = Math.round(rawScore * 100) / 100;
    const maxScore = Math.round(total * config.marksPerCorrect * 100) / 100;

    return {
        score,
        maxScore,
        correct,
        wrong,
        skipped,
        total,
        accuracy: attempted ? correct / attempted : 0,
        percentage: maxScore > 0 ? Math.max(0, (score / maxScore) * 100) : 0,
        averageTimeMs: total ? Math.round(totalTime / total) : 0,
    };
}

/** Deterministic shuffle so a resumed attempt keeps its question order. */
export function seededShuffle<T>(items: readonly T[], seed: number): T[] {
    const result = [...items];
    let state = seed >>> 0 || 1;
    const next = () => {
        state ^= state << 13;
        state ^= state >>> 17;
        state ^= state << 5;
        return (state >>> 0) / 0xffffffff;
    };
    for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        const a = result[i] as T;
        const b = result[j] as T;
        result[i] = b;
        result[j] = a;
    }
    return result;
}

export function hashToSeed(input: string): number {
    let hash = 2166136261;
    for (let i = 0; i < input.length; i++) {
        hash ^= input.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
}
