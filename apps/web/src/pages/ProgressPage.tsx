import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
    Area,
    AreaChart,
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
import { ChartNoAxesColumn } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { api } from '@/lib/api';
import { useQuickTest } from '@/lib/useQuickTest';
import { cn, pct } from '@/lib/utils';
import { Heatmap, relativeDay } from '@/components/Heatmap';
import { Button, Card, CardBody, CardHeader, CardTitle, EmptyState, Progress, Skeleton } from '@/components/ui';

const BLUE = '#315bce';
const GRID = '#e3e7ed';
const AXIS = { tick: { fill: '#4f5c73', fontSize: 12 }, axisLine: false, tickLine: false } as const;
const MARGIN = { top: 8, right: 8, left: -20, bottom: 0 };

export function ProgressPage() {
    const navigate = useNavigate();
    const quickTest = useQuickTest();

    const dashboard = useQuery({ queryKey: ['dashboard'], queryFn: api.stats.dashboard });
    const forecast = useQuery({ queryKey: ['forecast'], queryFn: api.reviews.forecast });
    const retention = useQuery({ queryKey: ['retention'], queryFn: api.reviews.retention });

    if (dashboard.isLoading) return <ProgressSkeleton />;

    const data = dashboard.data;
    if (!data) return <EmptyState title="Could not load your progress" description={dashboard.error?.message} />;

    const weakest = data.labelMastery
        .filter((label) => label.attempted > 0 && /^(subject|topic)$/i.test(label.group))
        .sort((a, b) => a.accuracy - b.accuracy)
        .slice(0, 7);

    return (
        <div className="space-y-6">
            <header>
                <h1 className="text-[26px] font-bold tracking-tight text-navy">My Progress</h1>
                {data.bank.attempted > 0 && (
                    <p className="mt-1 text-ink-muted">
                        You have tried {data.bank.attempted} of {data.bank.totalQuestions} questions.
                    </p>
                )}
            </header>

            {data.bank.attempted === 0 ? (
                <EmptyState
                    icon={<ChartNoAxesColumn className="h-5 w-5" />}
                    title="Nothing to show yet"
                    description="Answer a few questions and your accuracy, weak topics and revision schedule will appear here."
                    action={<Button onClick={() => navigate('/')}>Go to today's plan</Button>}
                />
            ) : (
                <>
                    <div className="grid gap-5 lg:grid-cols-2">
                        <Panel title="Weakest topics" note="Pick one to practise it">
                            {weakest.length ? (
                                <div className="space-y-1">
                                    {weakest.map((label) => (
                                        <button
                                            key={label.labelId}
                                            type="button"
                                            disabled={quickTest.isPending}
                                            onClick={() =>
                                                quickTest.mutate({
                                                    title: `${label.label} drill`,
                                                    filter: { labelIds: [label.labelId], order: 'accuracy', limit: 20 },
                                                })
                                            }
                                            className="group -mx-2 block w-[calc(100%+1rem)] rounded-lg px-2 py-2.5 text-left hover:bg-raised"
                                        >
                                            <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[13px]">
                                                <span>
                                                    <span className="font-semibold group-hover:text-brand">{label.label}</span>{' '}
                                                    <span className="text-ink-faint">{label.group}</span>
                                                </span>
                                                <span className="num text-ink-muted">{pct(label.accuracy)}</span>
                                            </div>
                                            <Progress value={label.accuracy} />
                                        </button>
                                    ))}
                                </div>
                            ) : (
                                <Quiet>The questions you have tried have no subject or topic yet.</Quiet>
                            )}
                        </Panel>

                        <Panel title="Recent sessions" note={<PanelLink to="/tests">Mock tests</PanelLink>}>
                            {data.recentAttempts.length ? (
                                <div className="space-y-1">
                                    {data.recentAttempts.map((attempt) => (
                                        <Link
                                            key={attempt.id}
                                            to={`/attempt/${attempt.id}/result`}
                                            className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-raised"
                                        >
                                            <span
                                                className={cn(
                                                    'num w-11 shrink-0 text-[15px] font-bold',
                                                    attempt.percentage >= 75
                                                        ? 'text-good'
                                                        : attempt.percentage >= 45
                                                            ? 'text-warn'
                                                            : 'text-bad',
                                                )}
                                            >
                                                {Math.round(attempt.percentage)}%
                                            </span>
                                            <span className="min-w-0 flex-1">
                                                <span className="block truncate text-[13px] font-medium">{attempt.testTitle}</span>
                                                <span className="block text-[12px] text-ink-faint">
                                                    {attempt.correctCount} correct, {attempt.wrongCount} wrong,{' '}
                                                    {attempt.skippedCount} skipped
                                                </span>
                                            </span>
                                            <span className="shrink-0 text-[12px] text-ink-faint">
                                                {relativeDay(attempt.submittedAt)}
                                            </span>
                                        </Link>
                                    ))}
                                </div>
                            ) : (
                                <Quiet>Finish a practice set or a test to see it here.</Quiet>
                            )}
                        </Panel>
                    </div>

                    <Panel title="Consistency" note={`Longest streak: ${data.user.longestStreak} ${data.user.longestStreak === 1 ? 'day' : 'days'}`}>
                        <Heatmap data={data.heatmap} />
                    </Panel>

                    <div className="grid gap-5 lg:grid-cols-2">
                        <Panel title="Score trend" note="Average score per day">
                            {data.trend.length > 1 ? (
                                <Chart>
                                    <LineChart data={data.trend} margin={MARGIN}>
                                        <CartesianGrid vertical={false} stroke={GRID} />
                                        <XAxis dataKey="day" tickFormatter={shortDay} minTickGap={28} {...AXIS} />
                                        <YAxis domain={[0, 100]} {...AXIS} />
                                        <Tooltip content={<ChartTooltip suffix="%" />} cursor={{ stroke: GRID }} />
                                        <Line
                                            type="monotone"
                                            dataKey="percentage"
                                            stroke={BLUE}
                                            strokeWidth={2.5}
                                            dot={{ r: 3, fill: BLUE, strokeWidth: 0 }}
                                        />
                                    </LineChart>
                                </Chart>
                            ) : (
                                <Quiet>Finish tests on two different days to see a trend.</Quiet>
                            )}
                        </Panel>

                        <Panel title="Revision ahead" note={`${forecast.data?.overdue ?? 0} due now, next 30 days shown`}>
                            {forecast.data?.forecast.length ? (
                                <Chart>
                                    <BarChart data={forecast.data.forecast} margin={MARGIN}>
                                        <CartesianGrid vertical={false} stroke={GRID} />
                                        <XAxis dataKey="day" tickFormatter={shortDay} minTickGap={24} {...AXIS} />
                                        <YAxis allowDecimals={false} {...AXIS} />
                                        <Tooltip content={<ChartTooltip suffix=" questions" />} cursor={{ fill: '#eef1f5' }} />
                                        <Bar dataKey="count" fill={BLUE} radius={[4, 4, 0, 0]} maxBarSize={22} />
                                    </BarChart>
                                </Chart>
                            ) : (
                                <Quiet>Nothing is scheduled in the next 30 days.</Quiet>
                            )}
                        </Panel>
                    </div>

                    <Panel title="What you still recall" note="Share answered correctly after each gap">
                        {retention.data?.curve.some((point) => point.reviews > 0) ? (
                            <Chart>
                                <AreaChart data={retention.data.curve} margin={MARGIN}>
                                    <CartesianGrid vertical={false} stroke={GRID} />
                                    <XAxis dataKey="bucket" {...AXIS} />
                                    <YAxis domain={[0, 1]} tickFormatter={(v: number) => `${Math.round(v * 100)}%`} {...AXIS} />
                                    <Tooltip content={<RetentionTooltip />} cursor={{ stroke: GRID }} />
                                    <Area
                                        type="monotone"
                                        dataKey="retention"
                                        stroke={BLUE}
                                        strokeWidth={2}
                                        fill={BLUE}
                                        fillOpacity={0.1}
                                    />
                                </AreaChart>
                            </Chart>
                        ) : (
                            <Quiet>Come back after a few revision sessions.</Quiet>
                        )}
                    </Panel>
                </>
            )}
        </div>
    );
}

function shortDay(value: string): string {
    return format(parseISO(value), 'd MMM');
}

function Panel({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
    return (
        <Card className="min-w-0">
            <CardHeader className="flex-col gap-0.5 sm:flex-row sm:items-baseline sm:gap-4">
                <CardTitle>{title}</CardTitle>
                <div className="text-[13px] text-ink-muted">{note}</div>
            </CardHeader>
            <CardBody className="pt-4">{children}</CardBody>
        </Card>
    );
}

function PanelLink({ to, children }: { to: string; children: ReactNode }) {
    return (
        <Link to={to} className="font-semibold text-brand underline-offset-4 hover:text-brand-strong hover:underline">
            {children}
        </Link>
    );
}

function Chart({ children }: { children: React.ReactElement }) {
    return (
        <div className="h-[210px]">
            <ResponsiveContainer width="100%" height="100%">
                {children}
            </ResponsiveContainer>
        </div>
    );
}

function Quiet({ children }: { children: ReactNode }) {
    return <p className="py-8 text-center text-[13px] text-ink-faint">{children}</p>;
}

function ChartTooltip({ active, payload, label, suffix = '' }: any) {
    if (!active || !payload?.length) return null;
    return (
        <div className="plate rounded-lg px-3 py-2 text-[12px]">
            <p className="text-ink-faint">{shortDay(label)}</p>
            <p className="num font-semibold">
                {Math.round(Number(payload[0].value))}
                {suffix}
            </p>
        </div>
    );
}

function RetentionTooltip({ active, payload }: any) {
    if (!active || !payload?.length) return null;
    const point = payload[0].payload;
    return (
        <div className="plate rounded-lg px-3 py-2 text-[12px]">
            <p className="text-ink-faint">Gap of {point.bucket}</p>
            <p className="num font-semibold">{pct(point.retention)} recalled</p>
            <p className="text-ink-faint">
                {point.recalled} of {point.reviews} answers
            </p>
        </div>
    );
}

function ProgressSkeleton() {
    return (
        <div className="space-y-6">
            <Skeleton className="h-10 w-64" />
            <div className="grid gap-5 lg:grid-cols-2">
                <Skeleton className="h-72" />
                <Skeleton className="h-72" />
            </div>
        </div>
    );
}
