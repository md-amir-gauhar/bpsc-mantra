import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { ChartNoAxesColumn } from 'lucide-react';
import {
    accuracyByWeek,
    activityTotals,
    catchUpDays,
    compareAccuracy,
    daysBetween,
    formatDay,
    MIN_ACCURACY_ANSWERS,
    shiftDay,
    WEAK_TOPIC,
} from '@mantra/shared';
import { api } from '@/lib/api';
import type { Dashboard, RevisionSummary } from '@/lib/types';
import { useLimits } from '@/lib/useMe';
import { cn, pct, plural } from '@/lib/utils';
import { Heatmap, relativeDay } from '@/components/Heatmap';
import { AccuracyChart, BacklogChart } from '@/components/ProgressCharts';
import { ProOnly } from '@/components/Pro';
import { TopicProgress } from '@/components/TopicProgress';
import { Button, Card, CardBody, CardHeader, CardTitle, EmptyState, Progress, Skeleton } from '@/components/ui';

/** Four whole weeks, so every weekday counts the same number of times. */
const PERIOD = 28;
const CHART_WEEKS = 12;

export function ProgressPage() {
    const navigate = useNavigate();
    const limits = useLimits();
    const dashboard = useQuery({ queryKey: ['dashboard'], queryFn: api.stats.dashboard, staleTime: 0 });
    const summary = useQuery({ queryKey: ['review-summary'], queryFn: api.reviews.summary, staleTime: 0 });
    const forecast = useQuery({ queryKey: ['forecast'], queryFn: api.reviews.forecast, staleTime: 0 });

    if (dashboard.isLoading) return <ProgressSkeleton />;

    const data = dashboard.data;
    if (!data) return <EmptyState title="Could not load your progress" description={dashboard.error?.message} />;
    const today = formatDay(new Date(), data.user.timezone);

    return (
        <div className="space-y-6">
            <header>
                <h1 className="text-[26px] font-bold tracking-tight text-navy">My Progress</h1>
                {data.bank.attempted > 0 && (
                    <p className="mt-1 text-ink-muted">
                        You have tried {data.bank.attempted} of {plural(data.bank.totalQuestions, 'question')}.
                    </p>
                )}
            </header>

            {data.bank.attempted === 0 ? (
                <EmptyState
                    icon={<ChartNoAxesColumn className="h-5 w-5" />}
                    title="Nothing to show yet"
                    description="Answer a few questions and your accuracy, weak topics and revision will appear here."
                    action={<Button onClick={() => navigate('/')}>Go to today's plan</Button>}
                />
            ) : (
                <>
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                        <Accuracy data={data} today={today} />
                        <Consistency data={data} today={today} />
                    </div>

                    <ProOnly feature="analysis">
                        <Topics />
                    </ProOnly>

                    <div className={cn('grid grid-cols-1 gap-5', !limits && 'lg:grid-cols-2')}>
                        <Loaded query={summary}>
                            {(revision) => (
                                <Loaded query={forecast}>
                                    {(ahead) => <Backlog summary={revision} forecast={ahead.forecast} today={today} />}
                                </Loaded>
                            )}
                        </Loaded>
                        {!limits && <Recall />}
                    </div>

                    <RecentSessions attempts={data.recentAttempts} />
                </>
            )}
        </div>
    );
}

function Topics() {
    const query = useQuery({ queryKey: ['topics'], queryFn: api.stats.topics, staleTime: 0 });
    return (
        <Panel title="Subjects and topics" lead="Weakest first, from every answer you have given.">
            <Loaded query={query}>{({ topics }) => <TopicProgress topics={topics} />}</Loaded>
        </Panel>
    );
}

function Accuracy({ data, today }: { data: Dashboard; today: string }) {
    const { dailyGoal } = data.user;
    const recent = activityTotals(data.heatmap, shiftDay(today, 1 - PERIOD), PERIOD, dailyGoal);
    const before = activityTotals(data.heatmap, shiftDay(today, 1 - 2 * PERIOD), PERIOD, dailyGoal);
    const change = compareAccuracy(recent, before);
    const weeks = accuracyByWeek(data.heatmap, today, CHART_WEEKS);

    const then = pct(before.correct / before.answers);
    const comparison =
        change === 'same'
            ? `, about the same as the 4 weeks before (${then})`
            : change
                ? `, ${change} from ${then} in the 4 weeks before`
                : '';

    return (
        <Panel
            title="Accuracy"
            lead={
                recent.answers >= MIN_ACCURACY_ANSWERS
                    ? `${pct(recent.correct / recent.answers)} right in the last 4 weeks${comparison}.`
                    : `Answer ${plural(MIN_ACCURACY_ANSWERS - recent.answers, 'more question')} to see your accuracy for the last 4 weeks.`
            }
        >
            {weeks.filter((week) => week.accuracy !== null).length > 1 ? (
                <>
                    <AccuracyChart weeks={weeks} />
                    <p className="mt-3 text-[12px] text-ink-muted">
                        Counts every answer, including questions you had seen before. Weeks with fewer than{' '}
                        {MIN_ACCURACY_ANSWERS} answers are left out.
                    </p>
                </>
            ) : (
                <Quiet>
                    The week by week chart starts once you have {MIN_ACCURACY_ANSWERS} answers in each of two weeks.
                </Quiet>
            )}
        </Panel>
    );
}

function Consistency({ data, today }: { data: Dashboard; today: string }) {
    const { user, heatmap } = data;
    const sinceJoining = daysBetween(formatDay(new Date(user.createdAt), user.timezone), today) + 1;
    const days = Math.min(PERIOD, Math.max(1, sinceJoining));
    const { activeDays, goalDays } = activityTotals(heatmap, shiftDay(today, 1 - days), days, user.dailyGoal);

    return (
        <Panel
            title="Consistency"
            lead={
                days === 1
                    ? 'You started today. Your practice days will fill in here.'
                    : `You practised on ${activeDays} of the last ${days} days.`
            }
        >
            <Heatmap data={heatmap} />
            <dl className="mt-4 divide-y divide-line-soft text-[13px]">
                <Fact name={`Reached your target of ${user.dailyGoal} questions`} value={plural(goalDays, 'day')} />
                <Fact name="Current streak" value={plural(user.streak, 'day')} />
                <Fact name="Longest streak" value={plural(user.longestStreak, 'day')} />
            </dl>
        </Panel>
    );
}

function Fact({ name, value }: { name: string; value: string }) {
    return (
        <div className="flex justify-between gap-4 py-2.5">
            <dt className="text-ink-muted">{name}</dt>
            <dd className="num font-semibold">{value}</dd>
        </div>
    );
}

function Backlog({
    summary,
    forecast,
    today,
}: {
    summary: RevisionSummary;
    forecast: { day: string; count: number }[];
    today: string;
}) {
    const navigate = useNavigate();
    const limits = useLimits();
    const { due, overdue, dailyLimit, doneToday } = summary;
    const days = catchUpDays(forecast, today, dailyLimit, doneToday);

    const waiting = `${due} due now${overdue > 0 ? `, ${overdue} of them overdue` : ''}.`;
    const pace =
        days === 1
            ? 'That fits in today.'
            : days === null
                ? `At your limit of ${dailyLimit} a day this will not clear within a month. ${limits && dailyLimit >= limits.revisionPerDay ? 'Pro has no daily limit.' : 'You can raise the limit in Profile.'}`
                : `At your limit of ${dailyLimit} a day you catch up in about ${days} days.`;

    return (
        <Panel title="Revision backlog" lead={due > 0 ? `${waiting} ${pace}` : 'Nothing is waiting for you right now.'}>
            {forecast.length > 0 ? (
                <BacklogChart forecast={forecast} today={today} />
            ) : (
                <Quiet>Nothing is scheduled in the next 30 days.</Quiet>
            )}
            {summary.nextSession > 0 && (
                <Button
                    variant={overdue > 0 ? 'accent' : 'secondary'}
                    className="mt-4 w-full sm:w-auto"
                    onClick={() => navigate('/review/session')}
                >
                    Revise {summary.nextSession} now
                </Button>
            )}
        </Panel>
    );
}

const GAP_NAMES: Record<string, string> = {
    '1d': 'Up to a day',
    '2-3d': '1 to 3 days',
    '4-7d': '3 to 7 days',
    '1-2w': '1 to 2 weeks',
    '2-4w': '2 to 4 weeks',
    '1-2m': '1 to 2 months',
    '2m+': 'Over 2 months',
};

function Recall() {
    const query = useQuery({ queryKey: ['retention'], queryFn: api.reviews.retention, staleTime: 0 });
    return <Loaded query={query}>{({ curve }) => <RecallPanel curve={curve} />}</Loaded>;
}

function RecallPanel({ curve }: { curve: { bucket: string; reviews: number; recalled: number; retention: number }[] }) {
    const gaps = curve.filter((gap) => gap.reviews > 0);
    const longest = gaps.filter((gap) => gap.reviews >= WEAK_TOPIC.minAnswers).at(-1);

    return (
        <Panel
            title="Recall after a gap"
            lead={
                longest
                    ? `${pct(longest.retention)} right after a gap of ${GAP_NAMES[longest.bucket]?.toLowerCase()}.`
                    : 'How often you are right when a question comes back.'
            }
        >
            {gaps.length ? (
                <ul className="space-y-4">
                    {gaps.map((gap) => (
                        <li key={gap.bucket}>
                            <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[13px]">
                                <span className="font-medium">{GAP_NAMES[gap.bucket]}</span>
                                <span className="num text-ink-muted">
                                    {gap.reviews >= WEAK_TOPIC.minAnswers
                                        ? `${pct(gap.retention)}, ${gap.recalled} of ${gap.reviews}`
                                        : `${plural(gap.reviews, 'answer')}, ${WEAK_TOPIC.minAnswers} needed`}
                                </span>
                            </div>
                            <Progress value={gap.reviews >= WEAK_TOPIC.minAnswers ? gap.retention : 0} />
                        </li>
                    ))}
                </ul>
            ) : (
                <Quiet>This fills in as questions come back in Smart Revision.</Quiet>
            )}
        </Panel>
    );
}

function RecentSessions({ attempts }: { attempts: Dashboard['recentAttempts'] }) {
    return (
        <Panel title="Recent sessions">
            {attempts.length ? (
                <ul className="-my-1 divide-y divide-line-soft">
                    {attempts.map((attempt) => (
                        <li key={attempt.id}>
                            <Link
                                to={`/attempt/${attempt.id}/result`}
                                className="-mx-2 flex items-center justify-between gap-4 rounded-lg px-2 py-3 hover:bg-raised"
                            >
                                <span className="min-w-0">
                                    <span className="block truncate text-sm font-medium">{attempt.testTitle}</span>
                                    <span className="block text-[13px] text-ink-muted">{relativeDay(attempt.submittedAt)}</span>
                                </span>
                                <span className="num shrink-0 text-[13px] text-ink-muted">
                                    {attempt.correctCount + attempt.wrongCount
                                        ? `${attempt.correctCount} of ${attempt.correctCount + attempt.wrongCount + attempt.skippedCount} right`
                                        : 'Nothing answered'}
                                </span>
                            </Link>
                        </li>
                    ))}
                </ul>
            ) : (
                <Quiet>Finish a practice set or a mock to see it here.</Quiet>
            )}
        </Panel>
    );
}

/** One panel that fails to load should not take the page with it. */
function Loaded<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
    if (query.data) return children(query.data);
    if (query.isLoading) return <Skeleton className="h-64" />;
    return <Quiet>Could not load this part. {query.error?.message}</Quiet>;
}

function Panel({ title, lead, children }: { title: string; lead?: string; children: ReactNode }) {
    return (
        <Card className="min-w-0">
            <CardHeader className="flex-col gap-1">
                <CardTitle>{title}</CardTitle>
                {lead && <p className="text-sm text-ink-muted">{lead}</p>}
            </CardHeader>
            <CardBody className="pt-4">{children}</CardBody>
        </Card>
    );
}

function Quiet({ children }: { children: ReactNode }) {
    return <p className="py-2 text-[13px] text-ink-muted">{children}</p>;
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
