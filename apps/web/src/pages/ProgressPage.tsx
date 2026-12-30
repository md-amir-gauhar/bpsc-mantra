import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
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
import { langOf, pct, plural } from '@/lib/utils';
import { Heatmap, relativeDay } from '@/components/Heatmap';
import { AccuracyChart, BacklogChart } from '@/components/ProgressCharts';
import { ProOnly } from '@/components/Pro';
import { TopicProgress } from '@/components/TopicProgress';
import { Button, EmptyState, Ledger, LoadError, PageTitle, Progress, rowClass, RowText, Section, Skeleton } from '@/components/ui';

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
    if (!data) {
        return <LoadError title="Could not load your progress" error={dashboard.error} onRetry={() => void dashboard.refetch()} />;
    }
    const today = formatDay(new Date(), data.user.timezone);

    if (data.bank.attempted === 0) {
        return (
            <div className="space-y-6">
                <PageTitle>Progress</PageTitle>
                <EmptyState
                    title="Nothing to show yet"
                    description="Answer a few questions and your accuracy, weak topics and revision will appear here."
                    action={<Button onClick={() => navigate('/')}>Go to today's plan</Button>}
                />
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <PageTitle note={`You have tried ${data.bank.attempted} of ${plural(data.bank.totalQuestions, 'question')}.`}>
                Progress
            </PageTitle>

            <div className="grid grid-cols-1 items-start gap-x-14 gap-y-6 lg:grid-cols-2">
                <Accuracy data={data} today={today} />
                <Consistency data={data} today={today} />
            </div>

            <ProOnly feature="analysis">
                <Topics />
            </ProOnly>

            <div className="grid grid-cols-1 items-start gap-x-14 gap-y-6 lg:grid-cols-2">
                <Loaded title="Could not load your revision" query={summary}>
                    {(revision) => (
                        <Loaded title="Could not load what is coming up" query={forecast}>
                            {(ahead) => <Backlog summary={revision} forecast={ahead.forecast} today={today} />}
                        </Loaded>
                    )}
                </Loaded>
                <div className="min-w-0 space-y-6">
                    {!limits && <Recall />}
                    <RecentSessions attempts={data.recentAttempts} />
                </div>
            </div>
        </div>
    );
}

function Topics() {
    const query = useQuery({ queryKey: ['topics'], queryFn: api.stats.topics, staleTime: 0 });
    return (
        <Panel title="Subjects and topics" lead="Weakest first, from every answer you have given.">
            <Loaded title="Could not load your topics" query={query}>{({ topics }) => <TopicProgress topics={topics} />}</Loaded>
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
                    <p className="mt-2 text-sm text-ink-muted">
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
            <Ledger
                className="mt-3"
                rows={[
                    { label: `Reached your target of ${user.dailyGoal} questions`, value: plural(goalDays, 'day') },
                    { label: 'Streak now', value: plural(user.streak, 'day') },
                    { label: 'Longest streak', value: plural(user.longestStreak, 'day') },
                ]}
            />
        </Panel>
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

    const waiting = `${plural(due, 'question')} due${overdue > 0 ? `, ${overdue} of them late` : ''}.`;
    const pace =
        days === 1
            ? 'That fits in today.'
            : days === null
                ? `At your limit of ${dailyLimit} a day this will not clear within a month. ${limits && dailyLimit >= limits.revisionPerDay ? 'Pro has no daily limit.' : 'You can raise the limit in Profile.'}`
                : `At your limit of ${dailyLimit} a day you catch up in about ${days} days.`;

    return (
        <Panel title="Revision waiting" lead={due > 0 ? `${waiting} ${pace}` : 'Nothing is waiting for you right now.'}>
            {forecast.length > 0 ? (
                <BacklogChart forecast={forecast} today={today} />
            ) : (
                <Quiet>Nothing is scheduled in the next 30 days.</Quiet>
            )}
            {summary.nextSession > 0 && (
                <Button
                    variant="secondary"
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
    return <Loaded title="Could not load your recall" query={query}>{({ curve }) => <RecallPanel curve={curve} />}</Loaded>;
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
                            <div className="mb-1 flex items-baseline justify-between gap-3">
                                <span>{GAP_NAMES[gap.bucket]}</span>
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
                <Quiet>This fills in as questions come back in Revise.</Quiet>
            )}
        </Panel>
    );
}

function RecentSessions({ attempts }: { attempts: Dashboard['recentAttempts'] }) {
    return (
        <Panel title="Recent sessions">
            {attempts.length ? (
                attempts.map((attempt) => (
                    <Link key={attempt.id} to={`/attempt/${attempt.id}/result`} className={rowClass}>
                        <RowText
                            title={<span lang={langOf(attempt.testTitle)}>{attempt.testTitle}</span>}
                            note={relativeDay(attempt.submittedAt)}
                        />
                        <span className="num shrink-0 text-ink-muted">
                            {attempt.correctCount + attempt.wrongCount
                                ? `${attempt.correctCount} of ${attempt.correctCount + attempt.wrongCount + attempt.skippedCount} right`
                                : 'Nothing answered'}
                        </span>
                    </Link>
                ))
            ) : (
                <Quiet>Finish a practice set or a mock to see it here.</Quiet>
            )}
        </Panel>
    );
}

/** One part that fails to load should not take the page with it. */
function Loaded<T>({
    title,
    query,
    children,
}: {
    title: string;
    query: UseQueryResult<T>;
    children: (data: T) => ReactNode;
}) {
    if (query.data) return children(query.data);
    if (query.isLoading) return <Skeleton className="h-64" />;
    return <LoadError title={title} error={query.error} onRetry={() => void query.refetch()} />;
}

function Panel({ title, lead, children }: { title: string; lead?: string; children: ReactNode }) {
    return (
        <Section title={title} className="min-w-0">
            {lead && <p className="-mt-1 mb-4">{lead}</p>}
            {children}
        </Section>
    );
}

function Quiet({ children }: { children: ReactNode }) {
    return <p className="text-ink-muted">{children}</p>;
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
