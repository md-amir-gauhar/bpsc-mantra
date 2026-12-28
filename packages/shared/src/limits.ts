export interface PlanLimits {
    practicePerDay: number;
    revisionPerDay: number;
}

/** What the free plan gives each day. Pro has no daily limits. */
export const FREE_LIMITS: PlanLimits = { practicePerDay: 20, revisionPerDay: 20 };

const REVISION_SESSION = 50;

/** Practice questions left today. `null` limits mean there are none. */
export function practiceLeft(limits: PlanLimits | null, today: { questionsAnswered: number; reviewsDone: number }): number {
    if (!limits) return Infinity;
    return Math.max(0, limits.practicePerDay - (today.questionsAnswered - today.reviewsDone));
}

/** Size of the next revision session. Past their own `cap` the learner has chosen to carry on; the plan's limit is firm. */
export function revisionSession(limits: PlanLimits | null, { cap, done }: { cap: number; done: number }): number {
    const wanted = cap > done ? cap - done : REVISION_SESSION;
    const allowed = limits ? Math.max(0, limits.revisionPerDay - done) : Infinity;
    return Math.min(wanted, allowed, REVISION_SESSION);
}
