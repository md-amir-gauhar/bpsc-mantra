import { api, ApiError } from './api';
import type { AttemptRecord, PlayableQuestion } from './types';

/**
 * The paper and the learner's answers, kept on the phone while a set is open.
 * They survive a lost connection, a reload and a dead battery. The server stays the judge of time and marks.
 */

export interface AnswerState {
    selectedKey: string | null;
    timeSpentMs: number;
    markedForReview: boolean;
    guessed: boolean;
}

export type Answers = Record<string, AnswerState>;

export interface Paper {
    attempt: AttemptRecord;
    questions: PlayableQuestion[];
}

interface Kept {
    answers: Answers;
    /** Questions whose answer the server does not have yet. */
    unsent: string[];
}

const PREFIX = 'mantra.attempt.';
/** By owner, so a shared phone never shows one learner's paper to another. */
const paperKey = (owner: string, id: string) => `${PREFIX}${owner}.${id}.paper`;
const answersKey = (owner: string, id: string) => `${PREFIX}${owner}.${id}.answers`;

function read<T>(key: string): T | null {
    try {
        return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null;
    } catch {
        return null;
    }
}

/** False when the phone has no room or does not allow it. */
function write(key: string, value: unknown): boolean {
    try {
        localStorage.setItem(key, JSON.stringify(value));
        return true;
    } catch {
        return false;
    }
}

export const keepPaper = (owner: string, id: string, paper: Paper) => write(paperKey(owner, id), paper);
export const keptPaper = (owner: string, id: string) => read<Paper>(paperKey(owner, id));

export const keepAnswers = (owner: string, id: string, answers: Answers, unsent: Iterable<string>) =>
    write(answersKey(owner, id), { answers, unsent: [...unsent] } satisfies Kept);
export const keptAnswers = (owner: string, id: string) => read<Kept>(answersKey(owner, id));

export function forgetAttempt(owner: string, id: string) {
    localStorage.removeItem(paperKey(owner, id));
    localStorage.removeItem(answersKey(owner, id));
}

export function toPayload(answers: Answers, ids: Iterable<string>) {
    return [...ids].flatMap((questionId) => {
        const answer = answers[questionId];
        return answer ? [{ questionId, ...answer, timeSpentMs: Math.round(answer.timeSpentMs) }] : [];
    });
}

/** Sends answers left behind by sets that are not open, and clears the ones already sent. */
export async function sendKeptAnswers(owner: string) {
    const start = `${PREFIX}${owner}.`;
    const ids = Object.keys(localStorage)
        .filter((key) => key.startsWith(start) && key.endsWith('.answers'))
        .map((key) => key.slice(start.length, -'.answers'.length));

    for (const id of ids) {
        const kept = keptAnswers(owner, id);
        try {
            if (kept?.unsent.length) await api.attempts.sync(id, toPayload(kept.answers, kept.unsent));
            forgetAttempt(owner, id);
        } catch (error) {
            // Submitted or deleted elsewhere: there is nothing left to send. Otherwise try another time.
            if (error instanceof ApiError && (error.status === 404 || error.status === 409)) forgetAttempt(owner, id);
        }
    }
}
