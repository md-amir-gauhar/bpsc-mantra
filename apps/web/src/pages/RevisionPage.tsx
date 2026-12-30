import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { differenceInCalendarDays, format, parseISO, startOfToday } from 'date-fns';
import { WEAK_TOPIC } from '@mantra/shared';
import { api } from '@/lib/api';
import type { RevisionSummary, RevisionTopic } from '@/lib/types';
import { useLimits } from '@/lib/useMe';
import { useQuickTest } from '@/lib/useQuickTest';
import { cn, langOf, pct, plural, revisionMinutes } from '@/lib/utils';
import { DrillRow } from '@/components/DrillRow';
import { DueMonths } from '@/components/DueMonths';
import { ProNote } from '@/components/Pro';
import { RevisionTrack } from '@/components/RevisionTrack';
import { Badge, Button, EmptyState, LoadError, PageTitle, Progress, rowClass, RowText, Skeleton, Tabs } from '@/components/ui';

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
    if (!data) {
        return <LoadError title="Could not load your revision" error={summary.error} onRetry={() => void summary.refetch()} />;
    }

    const upcoming = upcomingDays(forecast.data?.forecast ?? [], data.due);
    const weak = data.topics.filter((topic) => topic.weak);
    // A month never practised is new work, not revision.
    const months = (dashboard.data?.magazines ?? []).filter((month) => month.nextDueAt);

    return (
        <div className="space-y-6">
            <header>
                <PageTitle
                    note={
                        data.due > 0
                            ? `${plural(data.due, 'question')} due, about ${plural(revisionMinutes(data, data.due), 'minute')}.${data.overdue > 0 ? ` ${data.overdue} are late.` : ''}`
                            : 'Questions you have practised come back here when it is time to see them again.'
                    }
                >
                    Revise
                </PageTitle>
                {data.nextSession > 0 && (
                    <Button className="mt-4 w-full sm:w-auto" onClick={() => navigate('/review/session')}>
                        {data.nextSession < data.due ? `Revise the first ${data.nextSession}` : `Revise all ${data.due}`}
                    </Button>
                )}
                {data.nextSession > 0 && data.doneToday >= data.dailyLimit && (
                    <p className="mt-3 text-ink-muted">
                        You have revised {data.doneToday} questions today, which reaches your daily limit of {data.dailyLimit}.
                        You can stop here or carry on.
                    </p>
                )}
                {data.nextSession > 0 && data.priority > 0 && data.priority < data.due && (
                    <button
                        type="button"
                        className={cn(rowClass, 'mt-5 border-b')}
                        onClick={() => navigate('/review/session?priority=1')}
                    >
                        <RowText
                            title={`Short on time? Revise ${data.priority > data.nextSession ? `the first ${data.nextSession}` : `these ${data.priority}`}`}
                            note={`The ones you missed or guessed last time, or keep missing. About ${plural(revisionMinutes(data, data.priority), 'minute')}.`}
                        />
                        <ChevronRight className="h-5 w-5 shrink-0 text-brand" />
                    </button>
                )}
            </header>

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
                <div>
                    <Tabs
                        label="Show"
                        value={tab}
                        onChange={setTab}
                        options={[
                            { value: 'due', label: `Due ${data.due}` },
                            { value: 'upcoming', label: 'Coming up' },
                            { value: 'weak', label: `Weak topics ${weak.length}` },
                        ]}
                    />

                    {tab === 'due' && <Due data={data} next={upcoming[0]} />}
                    {tab === 'upcoming' &&
                        (forecast.data ? (
                            <Upcoming days={upcoming} />
                        ) : forecast.isError ? (
                            <LoadError title="Could not load what is coming up" error={forecast.error} onRetry={() => void forecast.refetch()} />
                        ) : (
                            <Skeleton className="mt-4 h-48" />
                        ))}
                    {tab === 'weak' && <Weak topics={weak} />}
                </div>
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

/** One column on a phone, two where there is room. */
const LIST = 'grid gap-x-14 lg:grid-cols-2 [&>li]:border-b [&>li]:border-line';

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
                    {late > 0 && <Badge tone="warn">{plural(late, 'day')} late</Badge>}
                    {!disabled && <ChevronRight className="h-5 w-5 text-brand" />}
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
                <div className="py-3">{content}</div>
            ) : (
                <Link to={`/review/session?topic=${topic.id ?? 'none'}`} className="block h-full py-3 hover:bg-raised">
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
        <ul>
            {days.map((day) => (
                <li key={day.label} className="grid min-h-12 grid-cols-[6.5rem_1fr_3rem] items-center gap-3 border-b border-line lg:max-w-[720px]">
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
        <ul className={cn(LIST, '[&_button]:border-t-0')}>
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
        <div className="py-6">
            <p className="text-[17px] font-semibold">{title}</p>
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

function RevisionSkeleton() {
    return (
        <div className="space-y-6">
            <Skeleton className="h-28 max-w-[640px]" />
            <Skeleton className="h-64" />
        </div>
    );
}
