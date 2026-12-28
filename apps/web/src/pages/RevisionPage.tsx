import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { differenceInCalendarDays, format, parseISO, startOfToday } from 'date-fns';
import { CalendarCheck, RotateCcw, Target } from 'lucide-react';
import { WEAK_TOPIC } from '@mantra/shared';
import { api } from '@/lib/api';
import type { RevisionSummary, RevisionTopic } from '@/lib/types';
import { useLimits } from '@/lib/useMe';
import { useQuickTest } from '@/lib/useQuickTest';
import { pct, plural, revisionMinutes } from '@/lib/utils';
import { DueMonths } from '@/components/DueMonths';
import { ProNote } from '@/components/Pro';
import { RevisionTrack } from '@/components/RevisionTrack';
import { Badge, Button, Card, EmptyState, Progress, Segmented, Skeleton } from '@/components/ui';

type Tab = 'due' | 'upcoming' | 'weak';

export function RevisionPage() {
    const navigate = useNavigate();
    const [tab, setTab] = useState<Tab>('due');

    const limits = useLimits();
    const summary = useQuery({ queryKey: ['review-summary'], queryFn: api.reviews.summary, staleTime: 0 });
    const forecast = useQuery({ queryKey: ['forecast'], queryFn: api.reviews.forecast, staleTime: 0 });
    const dashboard = useQuery({ queryKey: ['dashboard'], queryFn: api.stats.dashboard });

    if (summary.isLoading) return <RevisionSkeleton />;
    const data = summary.data;
    if (!data) return <EmptyState title="Could not load your revision" description={summary.error?.message} />;

    const upcoming = upcomingDays(forecast.data?.forecast ?? [], data.due);
    const weak = data.topics.filter((topic) => topic.weak);
    // A month never practised is new work, not revision.
    const months = (dashboard.data?.magazines ?? []).filter((month) => month.nextDueAt);

    return (
        <div className="space-y-6">
            <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <h1 className="text-[26px] font-bold tracking-tight text-navy">Smart Revision</h1>
                    <p className="mt-1 text-ink-muted">
                        {data.due > 0
                            ? `${data.due} due now, about ${plural(revisionMinutes(data, data.due), 'minute')}${data.overdue > 0 ? `. ${data.overdue} overdue.` : ''}`
                            : 'Questions you have practised come back here when it is time to see them again.'}
                    </p>
                </div>
                {data.nextSession > 0 && (
                    <Button variant="accent" className="shrink-0" onClick={() => navigate('/review/session')}>
                        {data.nextSession < data.due ? `Revise the first ${data.nextSession}` : `Revise all ${data.due}`}
                    </Button>
                )}
            </header>

            {limits && data.due > 0 && data.nextSession === 0 && (
                <ProNote
                    title="You have done today's free revision"
                    body={`${plural(data.due, 'question')} still due. ${limits.revisionPerDay} more open at midnight. With Pro you can revise everything that is due.`}
                />
            )}

            {data.nextSession > 0 && data.doneToday >= data.dailyLimit && (
                <p className="rounded-xl border border-line bg-surface px-4 py-3 text-[13px] text-ink-muted">
                    You have revised {data.doneToday} questions today, which reaches your daily limit of {data.dailyLimit}. You
                    can stop here or carry on.
                </p>
            )}

            {data.practised === 0 ? (
                <EmptyState
                    icon={<RotateCcw className="h-5 w-5" />}
                    title="Nothing to revise yet"
                    description="Practise some questions first. Each one gets a revision date based on how you answered."
                    action={<Button onClick={() => navigate('/practice')}>Go to Practice</Button>}
                />
            ) : (
                <>
                    <Segmented
                        value={tab}
                        onChange={setTab}
                        options={[
                            { value: 'due', label: `Due ${data.due}` },
                            { value: 'upcoming', label: 'Upcoming' },
                            { value: 'weak', label: `Weak topics ${weak.length}` },
                        ]}
                    />

                    {tab === 'due' && <Due data={data} next={upcoming[0]} />}
                    {tab === 'upcoming' && <Upcoming days={upcoming} />}
                    {tab === 'weak' && <Weak topics={weak} />}
                </>
            )}

            <DueMonths months={months} />
        </div>
    );
}

function Due({ data, next }: { data: RevisionSummary; next?: UpcomingDay }) {
    const navigate = useNavigate();
    const topics = data.topics.filter((topic) => topic.due > 0);

    if (!topics.length) {
        return (
            <EmptyState
                icon={<CalendarCheck className="h-5 w-5" />}
                title="Nothing is due"
                description={next ? `Next revision: ${next.label}, ${plural(next.count, 'question')}.` : undefined}
                action={
                    <Button variant="secondary" onClick={() => navigate('/practice')}>
                        Practise new questions
                    </Button>
                }
            />
        );
    }

    return (
        <div className="space-y-4">
            {data.nextSession > 0 && data.priority > 0 && data.priority < data.due && (
                <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <h2 className="text-[15px] font-semibold text-navy">Short on time?</h2>
                        <p className="mt-0.5 text-[13px] text-ink-muted">
                            Start with the {plural(data.priority, 'question')} you missed or guessed last time, or keep missing.
                            About {plural(revisionMinutes(data, data.priority), 'minute')}.
                        </p>
                    </div>
                    <Button variant="secondary" onClick={() => navigate('/review/session?priority=1')}>
                        Revise {data.priority > data.nextSession ? `the first ${data.nextSession}` : `these ${data.priority}`}
                    </Button>
                </Card>
            )}
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {topics.map((topic) => (
                    <DueTopic key={topic.id ?? 'none'} topic={topic} disabled={data.nextSession === 0} />
                ))}
            </div>
        </div>
    );
}

function DueTopic({ topic, disabled }: { topic: RevisionTopic; disabled: boolean }) {
    const navigate = useNavigate();
    const late = topic.overdue > 0 ? differenceInCalendarDays(new Date(), parseISO(topic.oldestDueAt)) : 0;

    return (
        <Card className="flex flex-col p-4">
            <div className="flex items-start justify-between gap-3">
                <h2 className="text-[15px] font-semibold text-navy">{topic.name}</h2>
                <Badge tone={late > 0 ? 'warn' : 'neutral'} className="shrink-0">
                    {late > 0 ? `${plural(late, 'day')} late` : 'Due today'}
                </Badge>
            </div>
            <p className="mt-0.5 text-[13px] text-ink-muted">
                {topic.subject && `${topic.subject}, `}
                {plural(topic.due, 'question')} due
            </p>
            {late > 0 && topic.oldestReviewedAt && (
                <RevisionTrack practisedAt={topic.oldestReviewedAt} dueAt={topic.oldestDueAt} />
            )}
            <p className="mb-4 mt-1 text-[13px] text-ink-muted">
                {topic.lastReviewedAt && `Last practised ${format(parseISO(topic.lastReviewedAt), 'd MMM')}.`}
                {topic.missed > 0 && ` You missed ${topic.missed} of these last time.`}
            </p>
            <Button
                variant="secondary"
                className="mt-auto w-full"
                disabled={disabled}
                onClick={() => navigate(`/review/session?topic=${topic.id ?? 'none'}`)}
            >
                Start revision
            </Button>
        </Card>
    );
}

function Upcoming({ days }: { days: UpcomingDay[] }) {
    if (!days.length) {
        return <EmptyState icon={<CalendarCheck className="h-5 w-5" />} title="Nothing is scheduled in the next 30 days" />;
    }
    const most = Math.max(...days.map((day) => day.count));
    return (
        <Card className="divide-y divide-line-soft">
            {days.map((day) => (
                <div key={day.label} className="flex items-center gap-4 px-5 py-3 text-sm">
                    <span className="w-24 shrink-0 font-medium">{day.label}</span>
                    <Progress value={day.count / most} className="hidden flex-1 sm:block" />
                    <span className="num ml-auto shrink-0 text-ink-muted sm:w-28 sm:text-right">
                        {plural(day.count, 'question')}
                    </span>
                </div>
            ))}
        </Card>
    );
}

function Weak({ topics }: { topics: RevisionTopic[] }) {
    const quickTest = useQuickTest();
    if (!topics.length) {
        return (
            <EmptyState
                icon={<Target className="h-5 w-5" />}
                title="No weak topics so far"
                description={`A topic appears here once you have given at least ${WEAK_TOPIC.minAnswers} answers in it and fewer than ${pct(WEAK_TOPIC.maxAccuracy)} were right.`}
            />
        );
    }
    return (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {topics.map((topic) => (
                <Card key={topic.id ?? 'none'} className="flex flex-col p-4">
                    <h2 className="text-[15px] font-semibold text-navy">{topic.name}</h2>
                    <p className="mb-4 mt-0.5 text-[13px] text-ink-muted">
                        {topic.subject && `${topic.subject}. `}
                        {topic.correct} of {topic.answers} answers right ({pct(topic.correct / topic.answers)})
                    </p>
                    {topic.id && (
                        <Button
                            variant="secondary"
                            className="mt-auto w-full"
                            disabled={quickTest.isPending}
                            onClick={() =>
                                quickTest.mutate({
                                    title: `${topic.name} practice`,
                                    filter: { labelIds: [topic.id!], order: 'accuracy', limit: 20 },
                                })
                            }
                        >
                            Practise this topic
                        </Button>
                    )}
                </Card>
            ))}
        </div>
    );
}

interface UpcomingDay {
    label: string;
    count: number;
}

/** The forecast folds overdue work into today; take out what is already due and name the days. */
function upcomingDays(forecast: { day: string; count: number }[], due: number): UpcomingDay[] {
    return forecast.flatMap(({ day, count }) => {
        const date = parseISO(day);
        const away = differenceInCalendarDays(date, startOfToday());
        const left = away <= 0 ? count - due : count;
        if (left <= 0) return [];
        const label = away <= 0 ? 'Later today' : away === 1 ? 'Tomorrow' : format(date, 'EEE d MMM');
        return [{ label, count: left }];
    });
}

function RevisionSkeleton(): ReactNode {
    return (
        <div className="space-y-6">
            <Skeleton className="h-12 w-64" />
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                <Skeleton className="h-48" />
                <Skeleton className="h-48" />
            </div>
        </div>
    );
}
