import type { ReactElement, ReactNode } from 'react';
import {
    Bar,
    BarChart,
    CartesianGrid,
    Line,
    LineChart,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import { format, parseISO } from 'date-fns';
import { shiftDay, type accuracyByWeek } from '@mantra/shared';
import { pct, plural } from '@/lib/utils';

/* Tokens, so the charts follow the theme. */
const BLUE = 'var(--color-brand)';
const GRID = 'var(--color-line)';
const RING = 'var(--color-surface)';
const AXIS = { tick: { fill: 'var(--color-ink-muted)', fontSize: 14 }, axisLine: false, tickLine: false } as const;
const MARGIN = { top: 8, right: 8, left: -8, bottom: 0 };

const shortDay = (day: string) => format(parseISO(day), 'd MMM');

type Week = ReturnType<typeof accuracyByWeek>[number];

const weekValue = (week: Week) =>
    week.accuracy !== null ? `${pct(week.accuracy)} right` : week.answers > 0 ? 'Too few to judge' : 'No practice';

export function AccuracyChart({ weeks }: { weeks: Week[] }) {
    return (
        <>
            <Frame>
                <LineChart data={weeks} margin={MARGIN}>
                    <CartesianGrid vertical={false} stroke={GRID} />
                    <XAxis tickMargin={6} dataKey="start" tickFormatter={shortDay} minTickGap={28} {...AXIS} />
                    <YAxis domain={[0, 1]} ticks={[0, 0.25, 0.5, 0.75, 1]} tickFormatter={(v: number) => pct(v)} {...AXIS} />
                    <Tooltip
                        filterNull={false}
                        cursor={{ stroke: 'var(--color-edge)' }}
                        content={({ active, payload }) => {
                            const week = payload?.[0]?.payload as Week | undefined;
                            if (!active || !week) return null;
                            return (
                                <Readout value={weekValue(week)}>
                                    Week of {shortDay(week.start)}, {plural(week.answers, 'answer')}
                                </Readout>
                            );
                        }}
                    />
                    <Line
                        type="linear"
                        dataKey="accuracy"
                        stroke={BLUE}
                        strokeWidth={2}
                        dot={{ r: 4, fill: BLUE, stroke: RING, strokeWidth: 2 }}
                        activeDot={{ r: 6, fill: BLUE, stroke: RING, strokeWidth: 2 }}
                        isAnimationActive={false}
                    />
                </LineChart>
            </Frame>
            <DataTable
                caption="Accuracy by week"
                rows={weeks.map((week) => [`Week of ${shortDay(week.start)}`, `${weekValue(week)}, ${plural(week.answers, 'answer')}`])}
            />
        </>
    );
}

const BACKLOG_DAYS = 14;

export function BacklogChart({ forecast, today }: { forecast: { day: string; count: number }[]; today: string }) {
    const counts = new Map(forecast.map((row) => [row.day, row.count]));
    const days = Array.from({ length: BACKLOG_DAYS }, (_, i) => {
        const day = shiftDay(today, i);
        return { day, count: counts.get(day) ?? 0 };
    });
    const name = (day: string) => (day === today ? 'Today' : shortDay(day));

    return (
        <>
            <Frame>
                <BarChart data={days} margin={MARGIN}>
                    <CartesianGrid vertical={false} stroke={GRID} />
                    <XAxis tickMargin={6} dataKey="day" tickFormatter={name} interval="preserveStart" minTickGap={16} {...AXIS} />
                    <YAxis allowDecimals={false} {...AXIS} />
                    <Tooltip
                        cursor={{ fill: 'var(--color-raised)' }}
                        content={({ active, payload }) => {
                            const row = payload?.[0]?.payload as (typeof days)[number] | undefined;
                            if (!active || !row) return null;
                            return <Readout value={plural(row.count, 'question')}>{name(row.day)}</Readout>;
                        }}
                    />
                    <Bar dataKey="count" fill={BLUE} radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
                </BarChart>
            </Frame>
            <DataTable
                caption="Revision due in the next 14 days"
                rows={days.map((row) => [name(row.day), plural(row.count, 'question')])}
            />
        </>
    );
}

/** One bar for each day. */
export function DayChart({ caption, days, show }: { caption: string; days: { day: string; value: number }[]; show: (value: number) => string }) {
    return (
        <>
            <Frame>
                <BarChart data={days} margin={{ ...MARGIN, left: 0 }}>
                    <CartesianGrid vertical={false} stroke={GRID} />
                    <XAxis tickMargin={6} dataKey="day" tickFormatter={shortDay} minTickGap={28} {...AXIS} />
                    <YAxis allowDecimals={false} width={48} tickFormatter={(value: number) => value.toLocaleString('en-IN')} {...AXIS} />
                    <Tooltip
                        cursor={{ fill: 'var(--color-raised)' }}
                        content={({ active, payload }) => {
                            const row = payload?.[0]?.payload as (typeof days)[number] | undefined;
                            if (!active || !row) return null;
                            return <Readout value={show(row.value)}>{shortDay(row.day)}</Readout>;
                        }}
                    />
                    <Bar dataKey="value" fill={BLUE} radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
                </BarChart>
            </Frame>
            <DataTable caption={caption} rows={days.map((row) => [shortDay(row.day), show(row.value)])} />
        </>
    );
}

function Frame({ children }: { children: ReactElement }) {
    return (
        <div className="h-[210px]" aria-hidden>
            <ResponsiveContainer width="100%" height="100%">
                {children}
            </ResponsiveContainer>
        </div>
    );
}

function Readout({ value, children }: { value: string; children: ReactNode }) {
    return (
        <div className="rounded-control border border-edge bg-surface px-3 py-2 text-sm">
            <p className="num font-semibold">{value}</p>
            <p className="text-ink-muted">{children}</p>
        </div>
    );
}

/** The chart's numbers for screen readers. */
function DataTable({ caption, rows }: { caption: string; rows: [string, string][] }) {
    return (
        <div className="sr-only">
            <table>
                <caption>{caption}</caption>
                <tbody>
                    {rows.map(([label, value]) => (
                        <tr key={label}>
                            <th scope="row">{label}</th>
                            <td>{value}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
