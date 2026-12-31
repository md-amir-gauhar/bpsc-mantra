import { differenceInCalendarDays, parseISO } from 'date-fns';

/** Last practised, due date, today: where the wait went, in the colour of revision once it is late. Plots recorded dates, not predicted memory. */
export function RevisionTrack({ practisedAt, dueAt }: { practisedAt: string; dueAt: string }) {
    const today = new Date();
    const total = differenceInCalendarDays(today, parseISO(practisedAt));
    const late = differenceInCalendarDays(today, parseISO(dueAt));
    if (late <= 0 || total <= late) return null;
    const due = `${((total - late) / total) * 100}%`;

    return (
        <div className="relative my-3.5 h-1.5 rounded-full bg-review-solid" aria-hidden="true">
            <div className="h-full rounded-l-full bg-line" style={{ width: due }} />
            <span
                className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-surface bg-ink"
                style={{ left: due }}
            />
        </div>
    );
}
