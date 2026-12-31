import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/** Our own sizes. Without this it takes `text-figure` for a colour, and drops it beside `text-ink`. */
const twMerge = extendTailwindMerge({
    extend: { classGroups: { 'font-size': [{ text: ['stem', 'figure', 'count', 'story', 'display', 'numeral'] }] } },
});

export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs));
}

export function formatMs(ms: number): string {
    const total = Math.round(ms / 1000);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h) return `${h}h ${m}m`;
    if (m) return `${m}m ${String(s).padStart(2, '0')}s`;
    return `${s}s`;
}

export function formatClock(ms: number): string {
    const total = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const mm = String(m).padStart(2, '0');
    const ss = String(s).padStart(2, '0');
    return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function pct(value: number, digits = 0): string {
    if (!Number.isFinite(value)) return '—';
    return `${(value * 100).toFixed(digits)}%`;
}

export function initials(name: string | null | undefined): string {
    if (!name) return '?';
    return name
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? '')
        .join('');
}

/** Marks as the papers print them: a third is "1/3", not 0.333. */
export function formatMarks(marks: number): string {
    const size = Math.abs(marks);
    const text = Math.abs(size - 1 / 3) < 0.001 ? '1/3' : String(Math.round(size * 100) / 100);
    return marks < 0 ? `−${text}` : text;
}

export function plural(count: number, noun: string): string {
    return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/** "31 March 2027". A plain date stays that date wherever the reader is. */
export function dayName(date: string): string {
    return new Date(date).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        ...(date.length === 10 && { timeZone: 'UTC' }),
    });
}

/** About how long a number of revision questions takes, at the learner's own pace. */
export function revisionMinutes({ msPerQuestion }: { msPerQuestion: number }, questions: number): number {
    return Math.max(1, Math.round((msPerQuestion * questions) / 60_000));
}

/** Brings something a tap has just opened into sight, when it opened below the fold. */
export function bringIntoSight(element: HTMLElement | null) {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    element?.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
}

/** Marks Hindi text, so it gets the right letter shapes, line height and screen-reader voice. */
export function langOf(text: string): 'hi' | undefined {
    return /[\u0900-\u097F]/.test(text) ? 'hi' : undefined;
}
