import { daysBetween, shiftDay } from './days.ts';

export interface PlanInput {
    /** Questions the learner wants to answer each day. */
    goal: number;
    answered: number;
    reviewed: number;
    due: number;
    reviewCap: number;
    /** Questions never answered. */
    unseen: number;
}

/** What is left to do today: revision first, then new questions up to the daily target. */
export function dailyPlan({ goal, answered, reviewed, due, reviewCap, unseen }: PlanInput) {
    const revise = Math.min(due, Math.max(0, reviewCap - reviewed));
    const fresh = Math.min(unseen, Math.max(0, goal - answered - revise));
    return { revise, fresh, total: answered + revise + fresh };
}

/** Fewer answers than this say too little about accuracy to put a number on it. */
const MIN_WEEK_ANSWERS = 20;

export type DayStatus = 'met' | 'some' | 'none' | 'ahead';

interface Activity {
    day: string;
    questionsAnswered: number;
    correctCount: number;
}

/** Monday to Sunday around `today`, with last week's accuracy for comparison. */
export function weekSummary(activity: Activity[], today: string, goal: number) {
    const monday = shiftDay(today, -((new Date(today).getUTCDay() + 6) % 7));
    const byDay = new Map(activity.map((row) => [row.day, row]));

    const days = Array.from({ length: 7 }, (_, i) => {
        const day = shiftDay(monday, i);
        const answered = byDay.get(day)?.questionsAnswered ?? 0;
        let status: DayStatus = 'none';
        if (day > today) status = 'ahead';
        else if (answered >= goal) status = 'met';
        else if (answered > 0) status = 'some';
        return { day, answered, status };
    });

    const accuracyFrom = (start: string) => {
        const rows = activity.filter((row) => {
            const offset = daysBetween(start, row.day);
            return offset >= 0 && offset < 7;
        });
        const answered = rows.reduce((sum, row) => sum + row.questionsAnswered, 0);
        const correct = rows.reduce((sum, row) => sum + row.correctCount, 0);
        return answered >= MIN_WEEK_ANSWERS ? correct / answered : null;
    };

    const accuracy = accuracyFrom(monday);
    return {
        days,
        goalDays: days.filter((day) => day.status === 'met').length,
        accuracy,
        lastAccuracy: accuracy === null ? null : accuracyFrom(shiftDay(monday, -7)),
    };
}
