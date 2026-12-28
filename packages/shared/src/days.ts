/** Calendar days (`YYYY-MM-DD`) in the learner's own timezone. */

const DAY = 86_400_000;

export function formatDay(date: Date, timeZone: string): string {
    try {
        return new Intl.DateTimeFormat('en-CA', {
            timeZone,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).format(date);
    } catch {
        return date.toISOString().slice(0, 10);
    }
}

export function shiftDay(day: string, days: number): string {
    return new Date(Date.parse(day) + days * DAY).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
    return Math.round((Date.parse(to) - Date.parse(from)) / DAY);
}

/** The moment midnight strikes in that timezone. */
export function startOfDay(day: string, timeZone: string): Date {
    const utc = Date.parse(day);
    // The second pass corrects for a clock change between the guess and the answer.
    const guess = utc - offsetMs(utc, timeZone);
    return new Date(utc - offsetMs(guess, timeZone));
}

function offsetMs(at: number, timeZone: string): number {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone,
        hourCycle: 'h23',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric',
    }).formatToParts(at);
    const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
    const local = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
    return local - Math.floor(at / 1000) * 1000;
}
