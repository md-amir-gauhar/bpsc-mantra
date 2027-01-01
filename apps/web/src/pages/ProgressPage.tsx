import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import { Check } from 'lucide-react';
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
    weekSummary,
    type DayStatus,
} from '@mantra/shared';
import { api } from '@/lib/api';
import type { Dashboard, RevisionSummary } from '@/lib/types';
import { useLimits } from '@/lib/useMe';
import { cn, langOf, pct, plural } from '@/lib/utils';
import { Heatmap, relativeDay } from '@/components/Heatmap';
import { AccuracyChart, BacklogChart } from '@/components/ProgressCharts';
import { PlanOnly } from '@/components/PlanOnly';
import { TopicProgress } from '@/components/TopicProgress';
import { PanelSkeleton, ProgressSkeleton } from '@/components/Skeletons';
import { Button, Card, EmptyState, Ledger, LoadError, Page, Progress, rowClass, RowText, Section, Ticket, WithTicket } from '@/components/ui';

/** Four whole weeks, so every weekday counts the same number of times. */
const PERIOD = 28;
const CHART_WEEKS = 12;
/** A subject needs this many questions tried before its accuracy is worth showing. */
const MIN_SUBJECT_QUESTIONS = 10;

export function ProgressPage() {
    return (
        <Page title="Progress">
            <Everything />
        </Page>
    );
}

function Everything() {
    const navigate = useNavigate();
    const limits = useLimits();
    const dashboard = useQuery({ queryKey: ['dashboard'], queryFn: api.stats.dashboard, staleTime: 0 });
    const summary = useQuery({ queryKey: ['review-summary'], queryFn: () => api.reviews.summary(), staleTime: 0 });
    const forecast = useQuery({ queryKey: ['forecast'], queryFn: () => api.reviews.forecast(), staleTime: 0 });

    if (dashboard.isLoading) return <ProgressSkeleton />;

    const data = dashboard.data;
    if (!data) {
        return <LoadError title="Could not load your progress" error={dashboard.error} onRetry={() => void dashboard.refetch()} />;
    }
    const today = formatDay(new Date(), data.user.timezone);

    if (data.bank.attempted === 0) {
        return (
            <EmptyState
                scene="chart"
                title="Your progress starts with one set"
                description="Answer a few questions and this page shows how accurate you are, which topics are weak and how steady you have been."
                action={<Button onClick={() => navigate('/')}>Go to today's plan</Button>}
            />
        );
    }

    return (
        <div className="stagger space-y-8">
            <WithTicket ticket={<LastWeeks data={data} today={today} />}>
                <Accuracy data={data} today={today} />
            </WithTicket>

            {limits && <SubjectAccuracy mastery={data.labelMastery} />}
            <PlanOnly feature="analysis">
                <Topics />
            </PlanOnly>

            <div className="grid grid-cols-1 items-start gap-x-6 gap-y-8 lg:grid-cols-2 stagger">
                <Consistency data={data} today={today} />
                <div className="min-w-0 stagger space-y-8">
                    <Loaded title="Could not load your revision" query={summary}>
                        {(revision) => (
                            <Loaded title="Could not load what is coming up" query={forecast}>
                                {(ahead) => <Backlog summary={revision} forecast={ahead.forecast} today={today} />}
                            </Loaded>
                        )}
                    </Loaded>
                    {!limits && <Recall />}
                </div>
            </div>
            <RecentSessions attempts={data.recentAttempts} />
        </div>
    );
}

/** The free plan's short version of the topic analysis. */
function SubjectAccuracy({ mastery }: { mastery: Dashboard['labelMastery'] }) {
    const subjects = mastery
        .filter((row) => row.group.toLowerCase() === 'subject' && row.attempted >= MIN_SUBJECT_QUESTIONS)
        .sort((a, b) => a.accuracy - b.accuracy)
        .slice(0, 5);
    if (!subjects.length) return null;
    return (
        <Panel title="Accuracy by subject" lead="Weakest first.">
            <dl className="grid gap-x-10 gap-y-4 lg:grid-cols-2">
                {subjects.map((row) => (
                    <div key={row.labelId}>
                        <div className="flex justify-between gap-3">
                            <dt lang={langOf(row.label)}>{row.label}</dt>
                            <dd className="num font-semibold">{pct(row.accuracy)}</dd>
                        </div>
                        <Progress value={row.accuracy} className="mt-1" />
                    </div>
                ))}
            </dl>
        </Panel>
    );
}

function Topics() {
    const query = useQuery({ queryKey: ['topics'], queryFn: api.stats.topics, staleTime: 0 });
    return (
        <Panel title="Subjects and topics" lead="Weakest first, from every answer you have given.">
            <Loaded inside title="Could not load your topics" query={query}>{({ topics }) => <TopicProgress topics={topics} />}</Loaded>
        </Panel>
    );
}

/** The key number: how often the learner has been right lately. */
function LastWeeks({ data, today }: { data: Dashboard; today: string }) {
    const { dailyGoal, streak } = data.user;
    const recent = activityTotals(data.heatmap, shiftDay(today, 1 - PERIOD), PERIOD, dailyGoal);
    const before = activityTotals(data.heatmap, shiftDay(today, 1 - 2 * PERIOD), PERIOD, dailyGoal);
    const change = compareAccuracy(recent, before);
    const then = pct(before.correct / before.answers);
    const enough = recent.answers >= MIN_ACCURACY_ANSWERS;

    return (
        <Ticket
            title="Last 4 weeks"
            note={
                enough
                    ? change === 'same'
                        ? `About the same as the 4 weeks before (${then})`
                        : change && `${change === 'up' ? 'Up' : 'Down'} from ${then} in the 4 weeks before`
                    : `Answer ${plural(MIN_ACCURACY_ANSWERS - recent.answers, 'more question')} to see your accuracy.`
            }
            count={enough ? pct(recent.correct / recent.answers) : recent.answers}
            unit={
                enough ? (
                    <>
                        answers
                        <br />
                        right
                    </>
                ) : (
                    'answers'
                )
            }
            facts={[
                { label: 'Answers', value: recent.answers },
                { label: 'Days practised', value: recent.activeDays },
                { label: 'Streak', value: plural(streak, 'day') },
            ]}
        />
    );
}

function Accuracy({ data, today }: { data: Dashboard; today: string }) {
    const weeks = accuracyByWeek(data.heatmap, today, CHART_WEEKS);

    return (
        <Panel title="Accuracy by week">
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
            <Week data={data} today={today} />
            <Heatmap data={heatmap} />
            <Ledger
                className="mt-3"
                rows={[
                    { label: 'Questions tried', value: `${data.bank.attempted} of ${data.bank.totalQuestions}` },
                    { label: `Reached your target of ${user.dailyGoal} questions`, value: plural(goalDays, 'day') },
                    { label: 'Streak now', value: plural(user.streak, 'day') },
                    { label: 'Longest streak', value: plural(user.longestStreak, 'day') },
                ]}
            />
        </Panel>
    );
}

const DAY_MARK: Record<DayStatus, { className: string; label: string }> = {
    met: { className: 'border-brand bg-brand text-on-brand', label: 'target reached' },
    some: { className: 'border-brand bg-pick', label: 'some practice' },
    none: { className: 'border-edge', label: 'no practice' },
    ahead: { className: 'border-dashed border-edge', label: 'still to come' },
};

function Week({ data, today }: { data: Dashboard; today: string }) {
    const { days, goalDays, accuracy } = weekSummary(data.heatmap, today, data.user.dailyGoal);
    return (
        <div className="mb-5 border-b pb-5">
            <ul aria-label="This week" className="flex justify-between">
                {days.map(({ day, status }) => (
                    <li key={day} className={cn('flex flex-col items-center gap-1 text-sm', day === today ? 'font-semibold' : 'text-ink-muted')}>
                        <span className={cn('grid size-8 place-items-center rounded-full border-2', DAY_MARK[status].className)}>
                            {status === 'met' && <Check className="size-4" strokeWidth={3} />}
                            {status === 'some' && <span className="size-2 rounded-full bg-brand" />}
                        </span>
                        {format(parseISO(day), 'EEE')}
                        <span className="sr-only">{DAY_MARK[status].label}</span>
                    </li>
                ))}
            </ul>
            <p className="mt-3 text-sm text-ink-muted">
                This week you reached your target on {plural(goalDays, 'day')}
                {accuracy !== null && ` and got ${pct(accuracy)} right`}.
            </p>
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

    const waiting = `${plural(due, 'question')} due${overdue > 0 ? `, ${overdue} of them late` : ''}.`;
    const pace =
        days === 1
            ? 'That fits in today.'
            : days === null
                ? `At your limit of ${dailyLimit} a day this will not clear within a month. ${limits && dailyLimit >= limits.revisionPerDay ? 'Paid plans have no daily limit.' : 'You can raise the limit in Profile.'}`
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
                <Quiet>This fills in as questions come back in Revision.</Quiet>
            )}
        </Panel>
    );
}

function RecentSessions({ attempts }: { attempts: Dashboard['recentAttempts'] }) {
    return (
        <Section rows title="Recent sessions">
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
                <p className="p-4 text-ink-muted">Finish a practice set or a mock to see it here.</p>
            )}
        </Section>
    );
}

/** One part that fails to load should not take the page with it. */
function Loaded<T>({
    title,
    query,
    inside,
    children,
}: {
    title: string;
    /** In a panel that is already on the page. */
    inside?: boolean;
    query: UseQueryResult<T>;
    children: (data: T) => ReactNode;
}) {
    if (query.data) return children(query.data);
    if (query.isLoading) return <PanelSkeleton inside={inside} />;
    return <LoadError compact inside={inside} title={title} error={query.error} onRetry={() => void query.refetch()} />;
}

/** Its heading is inside, since a chart needs its words close by. */
function Panel({ title, lead, children }: { title: string; lead?: string; children: ReactNode }) {
    return (
        <Card className="min-w-0 p-4 lg:p-6">
            <h2 className="text-xl font-bold">{title}</h2>
            {lead && <p className="mt-0.5 text-ink-muted">{lead}</p>}
            <div className="mt-4">{children}</div>
        </Card>
    );
}

function Quiet({ children }: { children: ReactNode }) {
    return <p className="text-ink-muted">{children}</p>;
}
