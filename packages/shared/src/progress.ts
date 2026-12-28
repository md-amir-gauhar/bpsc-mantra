import { daysBetween, shiftDay } from './days.ts';
import { MIN_ACCURACY_ANSWERS } from './constants.ts';

export interface Tally {
    answers: number;
    correct: number;
}

interface Activity {
    day: string;
    questionsAnswered: number;
    correctCount: number;
}

/** 90% confidence: a smaller gap is as likely to be luck as learning. */
const CHANGE_Z = 1.64;

/** How accuracy moved between two periods, or null when either has too few answers to say. */
export function compareAccuracy(recent: Tally, earlier: Tally): 'up' | 'down' | 'same' | null {
    if (Math.min(recent.answers, earlier.answers) < MIN_ACCURACY_ANSWERS) return null;
    const pooled = (recent.correct + earlier.correct) / (recent.answers + earlier.answers);
    const error = Math.sqrt(pooled * (1 - pooled) * (1 / recent.answers + 1 / earlier.answers));
    const change = recent.correct / recent.answers - earlier.correct / earlier.answers;
    if (Math.abs(change) <= CHANGE_Z * error) return 'same';
    return change > 0 ? 'up' : 'down';
}

/** What was done in the `days` days starting at `from`. */
export function activityTotals(activity: Activity[], from: string, days: number, goal: number) {
    const rows = activity.filter((row) => {
        const offset = daysBetween(from, row.day);
        return offset >= 0 && offset < days && row.questionsAnswered > 0;
    });
    return {
        answers: rows.reduce((sum, row) => sum + row.questionsAnswered, 0),
        correct: rows.reduce((sum, row) => sum + row.correctCount, 0),
        activeDays: rows.length,
        goalDays: rows.filter((row) => row.questionsAnswered >= goal).length,
    };
}

/** Accuracy per week, Monday first, up to the week of `today`. Weeks with too few answers get no number. */
export function accuracyByWeek(activity: Activity[], today: string, weeks: number) {
    const monday = shiftDay(today, -((new Date(today).getUTCDay() + 6) % 7));
    const all = Array.from({ length: weeks }, (_, i) => {
        const start = shiftDay(monday, (i - weeks + 1) * 7);
        const { answers, correct } = activityTotals(activity, start, 7, 1);
        return { start, answers, accuracy: answers >= MIN_ACCURACY_ANSWERS ? correct / answers : null };
    });
    const first = all.findIndex((week) => week.answers > 0);
    return first < 0 ? [] : all.slice(first);
}

const FORECAST_DAYS = 30;

/** Days until nothing is left over, doing `limit` a day; 1 is today, null is not within the forecast. */
export function catchUpDays(
    forecast: { day: string; count: number }[],
    today: string,
    limit: number,
    doneToday: number,
): number | null {
    const arriving = new Map(forecast.map((row) => [row.day, row.count]));
    let left = 0;
    for (let i = 0; i < FORECAST_DAYS; i += 1) {
        left += arriving.get(shiftDay(today, i)) ?? 0;
        left -= i === 0 ? Math.max(0, limit - doneToday) : limit;
        if (left <= 0) return i + 1;
    }
    return null;
}
