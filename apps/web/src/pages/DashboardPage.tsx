import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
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
import {
    AlertTriangle,
    ArrowRight,
    BrainCircuit,
    CalendarClock,
    Flame,
    Library,
    Play,
    Shuffle,
    Target,
    TrendingUp,
    Upload,
    Zap,
    type LucideIcon,
} from 'lucide-react';
import { MONTH_NAMES } from '@mantra/shared';
import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import { api } from '@/lib/api';
import { useQuickTest } from '@/lib/useQuickTest';
import { useMe } from '@/lib/useMe';
import { cn, formatMs, pct } from '@/lib/utils';
import { Heatmap, relativeDay } from '@/components/Heatmap';
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, EmptyState, Progress, Skeleton } from '@/components/ui';

export function DashboardPage() {
    const navigate = useNavigate();
    const quickTest = useQuickTest();
    const isAdmin = useMe().data?.user.isAdmin;

    const dashboard = useQuery({ queryKey: ['dashboard'], queryFn: api.stats.dashboard });
    const forecast = useQuery({ queryKey: ['forecast'], queryFn: api.reviews.forecast });
    const retention = useQuery({ queryKey: ['retention'], queryFn: api.reviews.retention });

    if (dashboard.isLoading) return <DashboardSkeleton />;

    const data = dashboard.data;
    if (!data) return null;

    const goalProgress = data.today.questionsAnswered / Math.max(data.user.dailyGoal, 1);
    const daysToExam = data.user.examDate
        ? differenceInCalendarDays(parseISO(data.user.examDate), new Date())
        : null;

    const isEmpty = data.bank.totalQuestions === 0;

    return (
        <div className="space-y-6">
            <header className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <p className="text-[13px] text-ink-faint">{format(new Date(), 'EEEE, d MMMM')}</p>
                    <h1 className="mt-1 text-[26px] font-bold tracking-tight">
                        {greeting()}, {data.user.displayName?.split(' ')[0] ?? 'aspirant'}
                    </h1>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {daysToExam !== null && daysToExam >= 0 && (
                        <Badge tone="aqua">
                            <CalendarClock className="h-3 w-3" /> {daysToExam} days to exam
                        </Badge>
                    )}
                    {data.user.streak > 0 && (
                        <Badge tone="warn">
                            <Flame className="h-3 w-3" /> {data.user.streak} day streak
                        </Badge>
                    )}
                    {isAdmin && <Button variant="outline" size="sm" onClick={() => navigate('/import')}>
                        <Upload className="h-4 w-4" /> Import CSV
                    </Button>}
                </div>
            </header>

            {isEmpty ? (
                <EmptyState
                    icon={<Library className="h-5 w-5" />}
                    title="Your question bank is empty"
                    description={isAdmin ? 'Upload a CSV of MCQs to start the shared catalog.' : 'Questions will appear when a catalog admin adds them.'}
                    action={
                        isAdmin && <Button onClick={() => navigate('/import')}>
                            <Upload className="h-4 w-4" /> Import your first CSV
                        </Button>
                    }
                />
            ) : (
                <>
                    {data.resumable && (
                        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}>
                            <Card className="flex flex-wrap items-center justify-between gap-4 border-brand-500/30 bg-brand-500/[0.06] p-4">
                                <div className="flex items-center gap-3">
                                    <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-500/15 text-brand-300">
                                        <Play className="h-4 w-4" />
                                    </div>
                                    <div>
                                        <p className="text-sm font-semibold">Unfinished attempt</p>
                                        <p className="text-[13px] text-ink-muted">
                                            {data.resumable.testTitle} · {data.resumable.questionCount} questions · started{' '}
                                            {relativeDay(data.resumable.startedAt)}
                                        </p>
                                    </div>
                                </div>
                                <Button size="sm" onClick={() => navigate(`/attempt/${data.resumable!.id}`)}>
                                    Resume <ArrowRight className="h-4 w-4" />
                                </Button>
                            </Card>
                        </motion.div>
                    )}

                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        <StatTile
                            icon={BrainCircuit}
                            tone="brand"
                            label="To practise"
                            value={data.review.dueNow + data.review.newCards}
                            hint={
                                data.review.leeches > 0
                                    ? `${data.review.leeches} leeches need attention`
                                    : `${data.review.dueNow} due · ${data.review.newCards} new`
                            }
                            onClick={() => navigate('/review')}
                        />
                        <StatTile
                            icon={Target}
                            tone="aqua"
                            label="Today's goal"
                            value={`${data.today.questionsAnswered}/${data.user.dailyGoal}`}
                            hint={`${formatMs(data.today.timeSpentMs)} studied`}
                            progress={goalProgress}
                        />
                        <StatTile
                            icon={Library}
                            tone="good"
                            label="Questions mastered"
                            value={data.bank.mastered}
                            hint={`of ${data.bank.totalQuestions} in your bank`}
                            progress={data.bank.mastered / Math.max(data.bank.totalQuestions, 1)}
                        />
                        <StatTile
                            icon={TrendingUp}
                            tone="warn"
                            label="Recent accuracy"
                            value={pct(data.recentAttempts[0]?.accuracy ?? 0)}
                            hint={
                                data.recentAttempts.length
                                    ? `last: ${data.recentAttempts[0]!.testTitle}`
                                    : 'no attempts yet'
                            }
                        />
                    </div>

                    <section>
                        <h2 className="mb-3 text-[13px] font-semibold uppercase tracking-wide text-ink-faint">
                            Jump straight in
                        </h2>
                        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                            <QuickAction
                                icon={BrainCircuit}
                                title="Due today"
                                subtitle={`${data.review.dueNow + data.review.newCards} questions`}
                                accent="from-brand-600/25"
                                disabled={data.review.dueNow + data.review.newCards === 0}
                                onClick={() => navigate('/review')}
                            />
                            <QuickAction
                                icon={AlertTriangle}
                                title="Fix weak areas"
                                subtitle="Lowest accuracy first"
                                accent="from-bad/20"
                                loading={quickTest.isPending}
                                onClick={() =>
                                    quickTest.mutate({
                                        title: 'Weak areas drill',
                                        filter: { status: 'wrong', order: 'accuracy', limit: 20 },
                                    })
                                }
                            />
                            <QuickAction
                                icon={Zap}
                                title="Leech hunt"
                                subtitle={`${data.review.leeches} stubborn questions`}
                                accent="from-warn/20"
                                disabled={data.review.leeches === 0}
                                loading={quickTest.isPending}
                                onClick={() =>
                                    quickTest.mutate({
                                        title: 'Leech hunt',
                                        filter: { status: 'leech', order: 'due', limit: 20 },
                                    })
                                }
                            />
                            <QuickAction
                                icon={Shuffle}
                                title="Random 25"
                                subtitle="Full-bank shuffle"
                                accent="from-aqua/20"
                                loading={quickTest.isPending}
                                onClick={() =>
                                    quickTest.mutate({
                                        title: 'Random 25',
                                        filter: { status: 'all', order: 'random', limit: 25 },
                                        mode: 'exam',
                                        durationMinutes: 25,
                                    })
                                }
                            />
                        </div>
                    </section>

                    {(data.magazines ?? []).length > 0 && (
                        <section>
                            <div className="mb-3 flex items-center justify-between">
                                <h2 className="text-[13px] font-semibold uppercase tracking-wide text-ink-faint">
                                    Magazine curriculum
                                </h2>
                                <Link to="/magazines" className="text-[13px] text-brand-300 hover:text-brand-200">
                                    All months
                                </Link>
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                                {((data.magazines ?? []).some((m) => m.due)
                                    ? (data.magazines ?? []).filter((m) => m.due)
                                    : (data.magazines ?? [])
                                )
                                    .slice(0, 6)
                                    .map((magazine) => (
                                        <Card key={magazine.id} className="flex flex-col p-4">
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0">
                                                    <p className="truncate text-[14px] font-semibold">{magazine.title}</p>
                                                    <p className="mt-0.5 text-[12px] text-ink-faint">
                                                        {MONTH_NAMES[magazine.month - 1]} {magazine.year} ·{' '}
                                                        {magazine.questionCount} questions
                                                    </p>
                                                </div>
                                                <Badge tone={magazine.due ? 'warn' : 'neutral'}>
                                                    {magazine.due ? 'Due' : `Box ${magazine.box + 1}`}
                                                </Badge>
                                            </div>
                                            <div className="mt-3 flex justify-end gap-1.5">
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    disabled={magazine.wrongCount === 0 || quickTest.isPending}
                                                    onClick={() =>
                                                        quickTest.mutate({
                                                            title: `${magazine.title} · Wrongs`,
                                                            filter: {
                                                                magazineIds: [magazine.id],
                                                                status: 'wrong',
                                                                limit: 300,
                                                            },
                                                        })
                                                    }
                                                >
                                                    Wrongs
                                                </Button>
                                                <Button
                                                    size="sm"
                                                    variant="secondary"
                                                    disabled={magazine.questionCount === 0 || quickTest.isPending}
                                                    onClick={() =>
                                                        quickTest.mutate({
                                                            title: `${magazine.title} · Full`,
                                                            filter: {
                                                                magazineIds: [magazine.id],
                                                                status: 'all',
                                                                limit: 300,
                                                            },
                                                        })
                                                    }
                                                >
                                                    Full
                                                </Button>
                                            </div>
                                        </Card>
                                    ))}
                            </div>
                        </section>
                    )}

                    <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
                        <Card>
                            <CardHeader>
                                <div>
                                    <CardTitle>Consistency</CardTitle>
                                    <p className="mt-0.5 text-[13px] text-ink-muted">
                                        Longest streak {data.user.longestStreak} days
                                    </p>
                                </div>
                            </CardHeader>
                            <CardBody className="pt-4">
                                <Heatmap data={data.heatmap} />
                            </CardBody>
                        </Card>

                        <Card>
                            <CardHeader>
                                <div>
                                    <CardTitle>Review forecast</CardTitle>
                                    <p className="mt-0.5 text-[13px] text-ink-muted">
                                        {forecast.data?.overdue ?? 0} overdue · next 30 days
                                    </p>
                                </div>
                            </CardHeader>
                            <CardBody className="h-[190px] pt-2">
                                {forecast.data?.forecast.length ? (
                                    <ResponsiveContainer width="100%" height="100%">
                                        <BarChart data={forecast.data.forecast} margin={{ top: 8, right: 4, left: -24, bottom: 0 }}>
                                            <CartesianGrid vertical={false} stroke="#1a1a2c" />
                                            <XAxis
                                                dataKey="day"
                                                tickFormatter={(value: string) => format(parseISO(value), 'd MMM')}
                                                tick={{ fill: '#66667e', fontSize: 11 }}
                                                axisLine={false}
                                                tickLine={false}
                                                minTickGap={24}
                                            />
                                            <YAxis tick={{ fill: '#66667e', fontSize: 11 }} axisLine={false} tickLine={false} />
                                            <Tooltip content={<ChartTooltip suffix=" due" />} cursor={{ fill: '#ffffff08' }} />
                                            <Bar dataKey="count" fill="#7439e8" radius={[4, 4, 0, 0]} maxBarSize={22} />
                                        </BarChart>
                                    </ResponsiveContainer>
                                ) : (
                                    <ChartEmpty message="Answer a few questions to build a schedule." />
                                )}
                            </CardBody>
                        </Card>
                    </div>

                    <div className="grid gap-5 lg:grid-cols-2">
                        <Card>
                            <CardHeader>
                                <div>
                                    <CardTitle>Retention curve</CardTitle>
                                    <p className="mt-0.5 text-[13px] text-ink-muted">
                                        How much you actually recall after each gap
                                    </p>
                                </div>
                            </CardHeader>
                            <CardBody className="h-[210px] pt-2">
                                {retention.data?.curve.some((p) => p.reviews > 0) ? (
                                    <ResponsiveContainer width="100%" height="100%">
                                        <AreaChart data={retention.data.curve} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                                            <defs>
                                                <linearGradient id="retention" x1="0" y1="0" x2="0" y2="1">
                                                    <stop offset="0%" stopColor="#22d3ee" stopOpacity={0.45} />
                                                    <stop offset="100%" stopColor="#22d3ee" stopOpacity={0} />
                                                </linearGradient>
                                            </defs>
                                            <CartesianGrid vertical={false} stroke="#1a1a2c" />
                                            <XAxis dataKey="bucket" tick={{ fill: '#66667e', fontSize: 11 }} axisLine={false} tickLine={false} />
                                            <YAxis
                                                domain={[0, 1]}
                                                tickFormatter={(v: number) => `${Math.round(v * 100)}%`}
                                                tick={{ fill: '#66667e', fontSize: 11 }}
                                                axisLine={false}
                                                tickLine={false}
                                            />
                                            <Tooltip content={<RetentionTooltip />} cursor={{ stroke: '#23233a' }} />
                                            <Area
                                                type="monotone"
                                                dataKey="retention"
                                                stroke="#22d3ee"
                                                strokeWidth={2}
                                                fill="url(#retention)"
                                            />
                                        </AreaChart>
                                    </ResponsiveContainer>
                                ) : (
                                    <ChartEmpty message="Come back after a few review sessions." />
                                )}
                            </CardBody>
                        </Card>

                        <Card>
                            <CardHeader>
                                <div>
                                    <CardTitle>Score trend</CardTitle>
                                    <p className="mt-0.5 text-[13px] text-ink-muted">Average percentage per day</p>
                                </div>
                            </CardHeader>
                            <CardBody className="h-[210px] pt-2">
                                {data.trend.length > 1 ? (
                                    <ResponsiveContainer width="100%" height="100%">
                                        <LineChart data={data.trend} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                                            <CartesianGrid vertical={false} stroke="#1a1a2c" />
                                            <XAxis
                                                dataKey="day"
                                                tickFormatter={(value: string) => format(parseISO(value), 'd MMM')}
                                                tick={{ fill: '#66667e', fontSize: 11 }}
                                                axisLine={false}
                                                tickLine={false}
                                                minTickGap={28}
                                            />
                                            <YAxis domain={[0, 100]} tick={{ fill: '#66667e', fontSize: 11 }} axisLine={false} tickLine={false} />
                                            <Tooltip content={<ChartTooltip suffix="%" />} cursor={{ stroke: '#23233a' }} />
                                            <Line
                                                type="monotone"
                                                dataKey="percentage"
                                                stroke="#8b5cf6"
                                                strokeWidth={2.5}
                                                dot={{ r: 3, fill: '#8b5cf6', strokeWidth: 0 }}
                                                activeDot={{ r: 5 }}
                                            />
                                        </LineChart>
                                    </ResponsiveContainer>
                                ) : (
                                    <ChartEmpty message="Finish two tests to see a trend." />
                                )}
                            </CardBody>
                        </Card>
                    </div>

                    <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
                        <Card>
                            <CardHeader>
                                <div>
                                    <CardTitle>Weakest topics</CardTitle>
                                    <p className="mt-0.5 text-[13px] text-ink-muted">Accuracy across your labels</p>
                                </div>
                                <Link to="/library" className="text-[13px] text-brand-300 hover:text-brand-200">
                                    Browse
                                </Link>
                            </CardHeader>
                            <CardBody className="space-y-3 pt-4">
                                {data.labelMastery.length ? (
                                    data.labelMastery
                                        .filter((l) => l.attempted > 0)
                                        .slice(0, 7)
                                        .map((label) => (
                                            <button
                                                key={label.labelId}
                                                type="button"
                                                onClick={() =>
                                                    quickTest.mutate({
                                                        title: `${label.label} drill`,
                                                        filter: { labelIds: [label.labelId], order: 'accuracy', limit: 20 },
                                                    })
                                                }
                                                className="group w-full text-left"
                                            >
                                                <div className="mb-1.5 flex items-baseline justify-between gap-3">
                                                    <span className="flex items-center gap-2 text-[13px]">
                                                        <span
                                                            className="h-2 w-2 rounded-full"
                                                            style={{ backgroundColor: label.color }}
                                                        />
                                                        <span className="font-medium group-hover:text-brand-200">{label.label}</span>
                                                        <span className="text-[11px] text-ink-faint">{label.group}</span>
                                                    </span>
                                                    <span className="num text-[13px] text-ink-muted">{pct(label.accuracy)}</span>
                                                </div>
                                                <Progress
                                                    value={label.accuracy}
                                                    tone={label.accuracy < 0.5 ? 'bad' : label.accuracy < 0.75 ? 'warn' : 'good'}
                                                />
                                            </button>
                                        ))
                                ) : (
                                    <p className="py-6 text-center text-[13px] text-ink-faint">
                                        Label your questions to unlock topic-level insight.
                                    </p>
                                )}
                            </CardBody>
                        </Card>

                        <Card>
                            <CardHeader>
                                <CardTitle>Recent attempts</CardTitle>
                                <Link to="/tests" className="text-[13px] text-brand-300 hover:text-brand-200">
                                    All tests
                                </Link>
                            </CardHeader>
                            <CardBody className="space-y-1.5 pt-3">
                                {data.recentAttempts.length ? (
                                    data.recentAttempts.map((attempt) => (
                                        <Link
                                            key={attempt.id}
                                            to={`/attempt/${attempt.id}/result`}
                                            className="flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-white/4"
                                        >
                                            <div
                                                className={cn(
                                                    'grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[12px] font-bold num',
                                                    attempt.percentage >= 75
                                                        ? 'bg-good/12 text-good'
                                                        : attempt.percentage >= 45
                                                            ? 'bg-warn/12 text-warn'
                                                            : 'bg-bad/12 text-bad',
                                                )}
                                            >
                                                {Math.round(attempt.percentage)}
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <p className="truncate text-[13px] font-medium">{attempt.testTitle}</p>
                                                <p className="text-[11px] text-ink-faint">
                                                    {attempt.correctCount} correct · {attempt.wrongCount} wrong ·{' '}
                                                    {attempt.skippedCount} skipped
                                                </p>
                                            </div>
                                            <span className="shrink-0 text-[11px] text-ink-faint">
                                                {relativeDay(attempt.submittedAt)}
                                            </span>
                                        </Link>
                                    ))
                                ) : (
                                    <p className="py-6 text-center text-[13px] text-ink-faint">No attempts yet.</p>
                                )}
                            </CardBody>
                        </Card>
                    </div>
                </>
            )}
        </div>
    );
}

function greeting(): string {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
}

const toneStyles = {
    brand: 'bg-brand-500/12 text-brand-300',
    aqua: 'bg-aqua/12 text-aqua',
    good: 'bg-good/12 text-good',
    warn: 'bg-warn/12 text-warn',
} as const;

function StatTile({
    icon: Icon,
    tone,
    label,
    value,
    hint,
    progress,
    onClick,
}: {
    icon: LucideIcon;
    tone: keyof typeof toneStyles;
    label: string;
    value: string | number;
    hint?: string;
    progress?: number;
    onClick?: () => void;
}) {
    const Tag = onClick ? 'button' : 'div';
    return (
        <Tag
            onClick={onClick}
            className={cn(
                'plate rounded-card p-4 text-left transition-colors',
                onClick && 'cursor-pointer hover:border-brand-500/30',
            )}
        >
            <div className="flex items-center gap-2.5">
                <span className={cn('grid h-8 w-8 place-items-center rounded-lg', toneStyles[tone])}>
                    <Icon className="h-4 w-4" />
                </span>
                <span className="text-[12px] font-medium uppercase tracking-wide text-ink-faint">{label}</span>
            </div>
            <p className="num mt-3 text-[28px] font-bold leading-none tracking-tight">{value}</p>
            {progress !== undefined && (
                <Progress className="mt-3" value={progress} tone={tone === 'warn' ? 'warn' : 'brand'} />
            )}
            {hint && <p className="mt-2 text-[12px] text-ink-faint">{hint}</p>}
        </Tag>
    );
}

function QuickAction({
    icon: Icon,
    title,
    subtitle,
    accent,
    onClick,
    disabled,
    loading,
}: {
    icon: LucideIcon;
    title: string;
    subtitle: string;
    accent: string;
    onClick: () => void;
    disabled?: boolean;
    loading?: boolean;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled || loading}
            className={cn(
                'group relative overflow-hidden rounded-card border border-line-soft bg-surface p-4 text-left transition-all',
                'hover:-translate-y-0.5 hover:border-brand-500/35 disabled:pointer-events-none disabled:opacity-45',
            )}
        >
            <div className={cn('absolute inset-0 bg-gradient-to-br to-transparent opacity-0 transition-opacity group-hover:opacity-100', accent)} />
            <div className="relative flex items-center gap-3">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-white/5 text-ink">
                    <Icon className="h-[18px] w-[18px]" />
                </span>
                <div className="min-w-0">
                    <p className="truncate text-[13px] font-semibold">{title}</p>
                    <p className="truncate text-[12px] text-ink-faint">{subtitle}</p>
                </div>
                <ArrowRight className="ml-auto h-4 w-4 shrink-0 text-ink-faint transition-transform group-hover:translate-x-0.5" />
            </div>
        </button>
    );
}

function ChartTooltip({ active, payload, label, suffix = '' }: any) {
    if (!active || !payload?.length) return null;
    return (
        <div className="plate rounded-lg px-3 py-2 text-[12px]">
            <p className="text-ink-faint">{label}</p>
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
                {point.recalled}/{point.reviews} reviews
            </p>
        </div>
    );
}

function ChartEmpty({ message }: { message: string }) {
    return (
        <div className="grid h-full place-items-center text-center text-[13px] text-ink-faint">{message}</div>
    );
}

function DashboardSkeleton() {
    return (
        <div className="space-y-6">
            <Skeleton className="h-10 w-64" />
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {Array.from({ length: 4 }).map((_, i) => (
                    <Skeleton key={i} className="h-[124px]" />
                ))}
            </div>
            <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
                <Skeleton className="h-[220px]" />
                <Skeleton className="h-[220px]" />
            </div>
        </div>
    );
}
