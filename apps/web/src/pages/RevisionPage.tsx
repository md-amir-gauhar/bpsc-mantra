import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Timer } from 'lucide-react';
import { differenceInCalendarDays, format, parseISO, startOfToday } from 'date-fns';
import { WEAK_TOPIC } from '@mantra/shared';
import { api } from '@/lib/api';
import type { RevisionSummary, RevisionTopic } from '@/lib/types';
import { useLimits } from '@/lib/useMe';
import { useQuickTest } from '@/lib/useQuickTest';
import { langOf, pct, plural, revisionMinutes } from '@/lib/utils';
import { DrillRow } from '@/components/DrillRow';
import { DueMonths } from '@/components/Month';
import { ProNote } from '@/components/Pro';
import { RevisionTrack } from '@/components/RevisionTrack';
import { Badge, Button, Card, EmptyState, LoadError, Page, Progress, RowText, Skeleton, Tabs } from '@/components/ui';

type Tab = 'due' | 'upcoming' | 'weak';

export function RevisionPage() {
    return (
        <Page title="Revision">
            <Revision />
        </Page>
    );
}

function Revision() {
    const navigate = useNavigate();
    const [tab, setTab] = useState<Tab>('due');

    const limits = useLimits();
    const summary = useQuery({ queryKey: ['review-summary'], queryFn: api.reviews.summary, staleTime: 0 });
    const forecast = useQuery({ queryKey: ['forecast'], queryFn: api.reviews.forecast, staleTime: 0 });
    const dashboard = useQuery({ queryKey: ['dashboard'], queryFn: api.stats.dashboard });

    if (summary.isLoading) {
        return (
            <div className="space-y-7">
                <Skeleton className="h-44" />
                <Skeleton className="h-64" />
            </div>
        );
    }
    const data = summary.data;
    if (!data) {
        return <LoadError title="Could not load your revision" error={summary.error} onRetry={() => void summary.refetch()} />;
    }

    const upcoming = upcomingDays(forecast.data?.forecast ?? [], data.due);
    const weak = data.topics.filter((topic) => topic.weak);
    // A month never practised is new work, not revision.
    const months = (dashboard.data?.magazines ?? []).filter((month) => month.nextDueAt);

    return (
        <div className="space-y-7">
            {data.nextSession > 0 && (
                <Card className="overflow-hidden">
                    <div className="p-4 lg:p-6">
                        <h2 className="text-xl font-semibold">
                            {plural(data.due, 'question')} <span className="text-review">due</span>
                        </h2>
                        <p className="mt-0.5 text-ink-muted">
                            About {plural(revisionMinutes(data, data.due), 'minute')}
                            {data.overdue > 0 && `. ${data.overdue} ${data.overdue === 1 ? 'is' : 'are'} late`}.
                        </p>
                        <Button className="mt-4 w-full lg:w-auto lg:min-w-64" onClick={() => navigate('/review/session')}>
                            {data.nextSession < data.due ? `Revise the first ${data.nextSession}` : `Revise all ${data.due}`}
                        </Button>
                        {data.doneToday >= data.dailyLimit && (
                            <p className="mt-3 text-sm text-ink-muted">
                                You have revised {data.doneToday} questions today, which reaches your daily limit of{' '}
                                {data.dailyLimit}. You can stop here or carry on.
                            </p>
                        )}
                    </div>
                    {data.priority > 0 && data.priority < data.due && (
                        <div className="border-t">
                            <DrillRow
                                icon={Timer}
                                title={`Short on time? Revise ${data.priority > data.nextSession ? `the first ${data.nextSession}` : `these ${data.priority}`}`}
                                detail="Missed, guessed or often wrong"
                                end={`${revisionMinutes(data, data.priority)} min`}
                                onClick={() => navigate('/review/session?priority=1')}
                            />
                        </div>
                    )}
                </Card>
            )}

            {limits && data.due > 0 && data.nextSession === 0 && (
                <ProNote
                    title="You have done today's free revision"
                    body={`${plural(data.due, 'question')} still due. ${limits.revisionPerDay} more open at midnight. With Pro you can revise everything that is due.`}
                />
            )}

            {data.practised === 0 ? (
                <EmptyState
                    title="Nothing to revise yet"
                    description="Practise some questions first. Each one gets a revision date from how you answered."
                    action={<Button onClick={() => navigate('/practice')}>Go to Practice</Button>}
                />
            ) : (
                <Card>
                    <Tabs
                        className="rounded-b-none rounded-t-card border-b"
                        label="Show"
                        value={tab}
                        onChange={setTab}
                        options={[
                            { value: 'due', label: `Due ${data.due}` },
                            { value: 'upcoming', label: 'Coming up' },
                            { value: 'weak', label: `Weak ${weak.length}` },
                        ]}
                    />

                    {tab === 'due' && <Due data={data} next={upcoming[0]} />}
                    {tab === 'upcoming' &&
                        (forecast.data ? (
                            <Upcoming days={upcoming} />
                        ) : forecast.isError ? (
                            <Nothing
                                title="Could not load what is coming up"
                                note="Check your internet, then try again."
                                action={
                                    <Button variant="secondary" onClick={() => void forecast.refetch()}>
                                        Try again
                                    </Button>
                                }
                            />
                        ) : (
                            <p role="status" className="p-4 text-ink-muted lg:p-6">
                                Loading…
                            </p>
                        ))}
                    {tab === 'weak' && <Weak topics={weak} />}
                </Card>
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
            <Nothing
                title="Nothing is due"
                note={next && `Next revision: ${next.label.toLowerCase()}, ${plural(next.count, 'question')}.`}
                action={
                    <Button variant="secondary" onClick={() => navigate('/practice')}>
                        Practise new questions
                    </Button>
                }
            />
        );
    }
    return (
        <ul className={LIST}>
            {topics.map((topic) => (
                <DueTopic key={topic.id ?? 'none'} topic={topic} disabled={data.nextSession === 0} />
            ))}
        </ul>
    );
}

const LIST = 'divide-y overflow-hidden rounded-b-card';

function DueTopic({ topic, disabled }: { topic: RevisionTopic; disabled: boolean }) {
    const late = topic.overdue > 0 ? differenceInCalendarDays(new Date(), parseISO(topic.oldestDueAt)) : 0;
    const content = (
        <>
            <span className="flex items-start justify-between gap-3">
                <RowText
                    title={<span lang={langOf(topic.name)}>{topic.name}</span>}
                    note={[
                        `${plural(topic.due, 'question')} due`,
                        topic.missed > 0 && `${topic.missed} missed last time`,
                        topic.lastReviewedAt && `last practised ${format(parseISO(topic.lastReviewedAt), 'd MMM')}`,
                    ]
                        .filter(Boolean)
                        .join(', ')}
                />
                <span className="flex shrink-0 items-center gap-1">
                    {late > 0 && <Badge tone="review">{plural(late, 'day')} late</Badge>}
                    {!disabled && <ChevronRight className="size-5 text-ink-muted" />}
                </span>
            </span>
            {late > 0 && topic.oldestReviewedAt && (
                <RevisionTrack practisedAt={topic.oldestReviewedAt} dueAt={topic.oldestDueAt} />
            )}
        </>
    );
    return (
        <li>
            {disabled ? (
                <div className="px-4 py-3">{content}</div>
            ) : (
                <Link to={`/review/session?topic=${topic.id ?? 'none'}`} className="block px-4 py-3 hover:bg-raised">
                    {content}
                </Link>
            )}
        </li>
    );
}

function Upcoming({ days }: { days: UpcomingDay[] }) {
    if (!days.length) return <Nothing title="Nothing is scheduled in the next 30 days" />;
    const most = Math.max(...days.map((day) => day.count));
    return (
        <ul className="divide-y">
            {days.map((day) => (
                <li key={day.label} className="grid min-h-12 grid-cols-[6.5rem_1fr_3rem] items-center gap-3 px-4">
                    <span>{day.label}</span>
                    <Progress value={day.count / most} />
                    <b className="num text-right">
                        {day.count}
                        <span className="sr-only"> questions</span>
                    </b>
                </li>
            ))}
        </ul>
    );
}

function Weak({ topics }: { topics: RevisionTopic[] }) {
    const quickTest = useQuickTest();
    if (!topics.length) {
        return (
            <Nothing
                title="No weak topics so far"
                note={`A topic appears here once you have given at least ${WEAK_TOPIC.minAnswers} answers in it and fewer than ${pct(WEAK_TOPIC.maxAccuracy)} were right.`}
            />
        );
    }
    return (
        <ul className={LIST}>
            {topics.map((topic) => (
                <li key={topic.id ?? 'none'}>
                    <DrillRow
                        title={topic.name}
                        detail={`${pct(topic.correct / topic.answers)} right in ${topic.answers} answers`}
                        empty={!topic.id}
                        disabled={quickTest.isPending}
                        onClick={() =>
                            quickTest.mutate({
                                title: `${topic.name} practice`,
                                filter: { labelIds: [topic.id!], order: 'accuracy', limit: 20 },
                            })
                        }
                    />
                </li>
            ))}
        </ul>
    );
}

function Nothing({ title, note, action }: { title: string; note?: string; action?: ReactNode }) {
    return (
        <div className="p-4 lg:p-6">
            <p className="text-lg/snug font-semibold">{title}</p>
            {note && <p className="mt-1 max-w-[60ch] text-ink-muted">{note}</p>}
            {action && <div className="mt-4">{action}</div>}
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
