import { formatDay, shiftDay } from './days.ts';

/** Plans run on Indian days, wherever the learner is. */
const PLAN_TIMEZONE = 'Asia/Kolkata';

/** The date now, as plans count it. */
export const planDay = (now = new Date()) => formatDay(now, PLAN_TIMEZONE);

/** The same date some months later, or the last day of that month when it is shorter. */
export function addMonths(day: string, months: number): string {
    const [year, month, date] = day.split('-').map(Number) as [number, number, number];
    const firstOfNext = new Date(Date.UTC(year, month + months, 1)).toISOString().slice(0, 10);
    const lastDay = shiftDay(firstOfNext, -1);
    return `${lastDay.slice(0, 8)}${String(Math.min(date, Number(lastDay.slice(8)))).padStart(2, '0')}`;
}

/**
 * The last day of Pro these payments buy. Each starts when it was paid, or after the time already bought.
 * Always worked out from all of them, so hearing about one twice adds nothing and a refund takes away only its own time.
 */
export function lastProDay(paid: { paidAt: Date; months: number }[]): string | null {
    let last: string | null = null;
    for (const { paidAt, months } of [...paid].sort((a, b) => a.paidAt.getTime() - b.paidAt.getTime())) {
        const day = planDay(paidAt);
        last = addMonths(last && last > day ? last : day, months);
    }
    return last;
}

/** Whether paid Pro is still running. Its last day counts. */
export function isProOn(proUntil: string | null, now = new Date()): boolean {
    return proUntil !== null && planDay(now) <= proUntil;
}

export function planLength(months: number): string {
    const [count, unit] = months % 12 === 0 ? [months / 12, 'year'] : [months, 'month'];
    return `${count} ${unit}${count === 1 ? '' : 's'}`;
}

export function rupees(paise: number): string {
    return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        minimumFractionDigits: paise % 100 ? 2 : 0,
    }).format(paise / 100);
}
