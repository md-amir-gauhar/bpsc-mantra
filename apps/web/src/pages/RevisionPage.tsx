import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { differenceInCalendarDays, format, parseISO, startOfToday } from 'date-fns';
import { WEAK_TOPIC } from '@mantra/shared';
import { api } from '@/lib/api';
import type { RevisionSubject, RevisionSummary, RevisionTopic } from '@/lib/types';
import { useLimits } from '@/lib/useMe';
import { useQuickTest } from '@/lib/useQuickTest';
import { langOf, pct, plural, revisionMinutes } from '@/lib/utils';
import { DrillRow } from '@/components/DrillRow';
import { DueMonths } from '@/components/Month';
import { ProNote } from '@/components/Pro';
import { RevisionTrack } from '@/components/RevisionTrack';
import { DaysSkeleton, RevisionSkeleton } from '@/components/Skeletons';
import { Badge, Button, Card, EmptyState, LoadError, Page, Progress, RowText, Section, Select, Tabs, Ticket, WithTicket } from '@/components/ui';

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

    const subjectId = useSearchParams()[0].get('subject');

    const limits = useLimits();
    const summary = useQuery({
        queryKey: subjectId ? ['review-summary', subjectId] : ['review-summary'],
        queryFn: () => api.reviews.summary(subjectId),
        staleTime: 0,
        // The page stays as it is while another subject loads.
        placeholderData: keepPreviousData,
    });
    const forecast = useQuery({
        queryKey: subjectId ? ['forecast', subjectId] : ['forecast'],
        queryFn: () => api.reviews.forecast(subjectId),
        staleTime: 0,
        placeholderData: keepPreviousData,
    });
    const dashboard = useQuery({ queryKey: ['dashboard'], queryFn: api.stats.dashboard });

    if (summary.isLoading) {
        return <RevisionSkeleton />;
    }
    const data = summary.data;
    if (!data) {
        return <LoadError title="Could not load your revision" error={summary.error} onRetry={() => void summary.refetch()} />;
    }

    const subject = data.subjects.find(({ id }) => id === subjectId);
    if (subjectId && !subject) return <Navigate to="/review" replace />;
    const session = (scope: Record<string, string> = {}) =>
        `/review/session?${new URLSearchParams({ ...(subjectId && { subject: subjectId }), ...scope })}`;

    const upcoming = upcomingDays(forecast.data?.forecast ?? [], data.due);
    const weak = data.topics.filter((topic) => topic.weak);
    // A month never practised is new work, not revision.
    const months = (dashboard.data?.magazines ?? []).filter((month) => month.nextDueAt);

    const parts = (
        <>
            {limits && data.due > 0 && data.nextSession === 0 && (
                <ProNote
                    title="You have done today's free revision"
                    body={`${plural(data.due, 'question')} still due. ${limits.revisionPerDay} more open at midnight. With Pro you can revise everything that is due.`}
                />
            )}

            {data.practised === 0 ? (
                <EmptyState
                    scene="memory"
                    title="Nothing to revise yet"
                    description="Answer some questions first. Each one comes back here just before you would forget it: soon if you missed it, later if you were sure."
                    action={<Button onClick={() => navigate('/practice')}>Practise some questions</Button>}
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

                    {tab === 'due' && <Due data={data} next={upcoming[0]} session={session} />}
                    {tab === 'upcoming' &&
                        (forecast.data ? (
                            <Upcoming days={upcoming} />
                        ) : forecast.isError ? (
                            <LoadError
                                inside
                                title="Could not load what is coming up"
                                error={forecast.error}
                                onRetry={() => void forecast.refetch()}
                            />
                        ) : (
                            <DaysSkeleton />
                        ))}
                    {tab === 'weak' && <Weak topics={weak} />}
                </Card>
            )}

            {data.mistakes > 0 && <Mistakes count={data.mistakes} subject={subject} />}
            {!subject && <DueMonths months={months} />}
        </>
    );
    const filter = data.subjects.length > 1 && <SubjectFilter subjects={data.subjects} chosen={subject} />;
    if (data.nextSession === 0) {
        return (
            <>
                {filter}
                <div className="stagger space-y-8">{parts}</div>
            </>
        );
    }

    return (
        <>
            {filter}
            <WithTicket
                ticket={
                    <Ticket
                        tone="review"
                        title="Due for revision"
                        note={subject?.name}
                        count={data.due}
                        unit={data.due === 1 ? 'question' : 'questions'}
                        facts={[
                            { label: 'Time', value: `About ${revisionMinutes(data, data.due)} min` },
                            { label: 'Late', value: data.overdue },
                            { label: 'Done today', value: data.doneToday },
                        ]}
                    >
                        <div className="mt-6 space-y-2">
                            <Button variant="paper" className="w-full" onClick={() => navigate(session())}>
                                {data.nextSession < data.due ? `Revise the first ${data.nextSession}` : `Revise all ${data.due}`}
                            </Button>
                            {data.priority > 0 && data.priority < data.due && (
                                <Button variant="shade" className="w-full" onClick={() => navigate(session({ priority: '1' }))}>
                                    {plural(revisionMinutes(data, data.priority), 'minute')}: the {Math.min(data.priority, data.nextSession)} most urgent
                                </Button>
                            )}
                        </div>
                        {data.doneToday >= data.dailyLimit && (
                            <p className="mt-3 text-sm">
                                You have revised {data.doneToday} questions today, which reaches your daily limit of {data.dailyLimit}. You
                                can stop here or carry on.
                            </p>
                        )}
                    </Ticket>
                }
            >
                {parts}
            </WithTicket>
        </>
    );
}

/** Everything on this page, for one subject. Kept in the address, so a session comes back to it. */
function SubjectFilter({ subjects, chosen }: { subjects: RevisionSubject[]; chosen?: RevisionSubject }) {
    const navigate = useNavigate();
    return (
        <Select
            aria-label="Subject"
            className="mb-5 lg:mb-6 lg:max-w-sm"
            value={chosen?.id ?? ''}
            onChange={(event) => navigate(event.target.value ? `/review?subject=${event.target.value}` : '/review', { replace: true })}
        >
            <option value="">All subjects</option>
            {subjects.map(({ id, name, due }) => (
                <option key={id} value={id}>
                    {due > 0 ? `${name}, ${due} due` : name}
                </option>
            ))}
        </Select>
    );
}

function Mistakes({ count, subject }: { count: number; subject?: RevisionSubject }) {
    const quickTest = useQuickTest();
    return (
        <Section rows title="Saved mistakes">
            <DrillRow
                title={subject ? `${subject.name} mistakes` : 'Your mistakes'}
                detail={`${plural(count, 'question')} you got wrong at least once, weakest first`}
                disabled={quickTest.isPending}
                onClick={() =>
                    quickTest.mutate({
                        title: subject ? `${subject.name} mistakes` : 'Your mistakes',
                        filter: { status: 'wrong', order: 'accuracy', limit: 20, ...(subject && { labelIds: [subject.id] }) },
                    })
                }
            />
        </Section>
    );
}

function Due({
    data,
    next,
    session,
}: {
    data: RevisionSummary;
    next?: UpcomingDay;
    session: (scope: Record<string, string>) => string;
}) {
    const navigate = useNavigate();
    const topics = data.topics.filter((topic) => topic.due > 0);

    if (!topics.length) {
        return (
            <EmptyState
                inside
                scene="caught-up"
                title="You are up to date"
                description={next ? `Nothing is due now. Next: ${next.label.toLowerCase()}, ${plural(next.count, 'question')}.` : 'Nothing is due now.'}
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
                <DueTopic
                    key={topic.id ?? 'none'}
                    topic={topic}
                    to={data.nextSession > 0 ? session({ topic: topic.id ?? 'none' }) : null}
                />
            ))}
        </ul>
    );
}

const LIST = 'divide-y overflow-hidden rounded-b-card';

function DueTopic({ topic, to }: { topic: RevisionTopic; to: string | null }) {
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
                    {to && <ChevronRight className="size-5 text-ink-muted" />}
                </span>
            </span>
            {late > 0 && topic.oldestReviewedAt && (
                <RevisionTrack practisedAt={topic.oldestReviewedAt} dueAt={topic.oldestDueAt} />
            )}
        </>
    );
    return (
        <li>
            {to ? (
                <Link to={to} className="block px-4 py-3 hover:bg-raised">
                    {content}
                </Link>
            ) : (
                <div className="px-4 py-3">{content}</div>
            )}
        </li>
    );
}

function Upcoming({ days }: { days: UpcomingDay[] }) {
    if (!days.length) return <EmptyState inside scene="caught-up" title="Nothing in the next 30 days" description="Questions you practise get a day here." />;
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
            <EmptyState
                inside
                scene="chart"
                title="No weak topics so far"
                description={`A topic appears here once you have given at least ${WEAK_TOPIC.minAnswers} answers in it and fewer than ${pct(WEAK_TOPIC.maxAccuracy)} were right.`}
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
