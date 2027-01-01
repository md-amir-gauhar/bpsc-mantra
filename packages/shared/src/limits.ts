export interface PlanLimits {
    practicePerDay: number;
    revisionPerDay: number;
}

/** What is free each day, in the products a learner has not paid for. What they paid for has no daily limits. */
export const FREE_LIMITS: PlanLimits = { practicePerDay: 20, revisionPerDay: 20 };

const REVISION_SESSION = 50;

/** Practice questions left today. `null` limits mean there are none. A free test does not use them up. */
export function practiceLeft(
    limits: PlanLimits | null,
    today: { questionsAnswered: number; reviewsDone: number; freeTestAnswered?: number },
): number {
    if (!limits) return Infinity;
    return Math.max(0, limits.practicePerDay - (today.questionsAnswered - today.reviewsDone - (today.freeTestAnswered ?? 0)));
}

/** Size of the next revision session. Past their own `cap` the learner has chosen to carry on. */
export function revisionSession({ cap, done }: { cap: number; done: number }): number {
    return Math.min(cap > done ? cap - done : REVISION_SESSION, REVISION_SESSION);
}
