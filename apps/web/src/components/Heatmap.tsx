import { useMemo } from 'react';
import { eachDayOfInterval, format, parseISO, startOfWeek, subDays } from 'date-fns';
import { cn } from '@/lib/utils';

interface HeatmapProps {
    data: { day: string; questionsAnswered: number }[];
    days?: number;
}

const LEVELS = [
    'bg-white/4',
    'bg-brand-900',
    'bg-brand-700',
    'bg-brand-500',
    'bg-brand-300',
] as const;

function level(count: number, ceiling: number): number {
    if (count <= 0) return 0;
    const ratio = count / Math.max(ceiling, 1);
    if (ratio > 0.75) return 4;
    if (ratio > 0.45) return 3;
    if (ratio > 0.2) return 2;
    return 1;
}

/** GitHub-style consistency grid — the single best nudge for daily practice. */
export function Heatmap({ data, days = 133 }: HeatmapProps) {
    const { weeks, ceiling } = useMemo(() => {
        const counts = new Map(data.map((d) => [d.day, d.questionsAnswered]));
        const end = new Date();
        const start = startOfWeek(subDays(end, days), { weekStartsOn: 1 });
        const all = eachDayOfInterval({ start, end });
        const max = Math.max(...data.map((d) => d.questionsAnswered), 1);

        const grouped: { date: Date; key: string; count: number }[][] = [];
        for (const date of all) {
            const key = format(date, 'yyyy-MM-dd');
            const weekIndex = Math.floor(
                (date.getTime() - start.getTime()) / (7 * 24 * 60 * 60 * 1000),
            );
            grouped[weekIndex] ??= [];
            grouped[weekIndex]!.push({ date, key, count: counts.get(key) ?? 0 });
        }

        return { weeks: grouped, ceiling: max };
    }, [data, days]);

    return (
        <div className="space-y-2">
            <div className="flex gap-[3px] overflow-x-auto pb-1">
                {weeks.map((week, weekIndex) => (
                    <div key={weekIndex} className="flex flex-col gap-[3px]">
                        {week.map(({ key, count, date }) => (
                            <div
                                key={key}
                                title={`${count} question${count === 1 ? '' : 's'} on ${format(date, 'd MMM yyyy')}`}
                                className={cn(
                                    'h-[11px] w-[11px] rounded-[3px] transition-transform hover:scale-125',
                                    LEVELS[level(count, ceiling)],
                                )}
                            />
                        ))}
                    </div>
                ))}
            </div>
            <div className="flex items-center justify-end gap-1.5 text-[11px] text-ink-faint">
                Less
                {LEVELS.map((cls, i) => (
                    <span key={i} className={cn('h-[10px] w-[10px] rounded-[3px]', cls)} />
                ))}
                More
            </div>
        </div>
    );
}

export function relativeDay(iso: string | null): string {
    if (!iso) return '—';
    try {
        return format(parseISO(iso), 'd MMM, h:mm a');
    } catch {
        return '—';
    }
}
