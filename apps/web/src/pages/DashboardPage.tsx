import { useState, type ReactNode } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Check, ChevronDown, ChevronRight } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { dailyPlan, daysBetween, EXAMS, formatDay, practiceLeft, weekSummary, type DayStatus } from '@mantra/shared';
import { api } from '@/lib/api';
import type { Dashboard, RevisionSummary, RevisionTopic } from '@/lib/types';
import { useQuickTest } from '@/lib/useQuickTest';
import { useLimits, useMe } from '@/lib/useMe';
import { cn, langOf, pct, plural, revisionMinutes } from '@/lib/utils';
import { DrillRow } from '@/components/DrillRow';
import { DueMonths } from '@/components/DueMonths';
import { relativeDay } from '@/components/Heatmap';
import { RevisionTrack } from '@/components/RevisionTrack';
import { Badge, Button, EmptyState, linkClass, LoadError, Progress, rowClass, RowText, Section, Skeleton } from '@/components/ui';

const MAX_SET = 50;
const MOCK_EVERY_DAYS = 7;
/** A subject needs this many questions tried before its accuracy is worth showing. */
const MIN_SUBJECT_QUESTIONS = 10;

export function DashboardPage() {
    const navigate = useNavigate();
    const isAdmin = useMe().data?.user.isAdmin;
    const [showAll, setShowAll] = useState(false);

    const { data, isLoading, error, refetch } = useQuery({ queryKey: ['dashboard'], queryFn: api.stats.dashboard });
    const revision = useQuery({ queryKey: ['review-summary'], queryFn: api.reviews.summary, staleTime: 0 });

    if (isLoading) return <DashboardSkeleton />;
    if (!data) return <LoadError title="Could not load your plan" error={error} onRetry={() => void refetch()} />;
    if (!data.user.targetExam && data.bank.attempted === 0) return <Navigate to="/welcome" replace />;

    const today = formatDay(new Date(), data.user.timezone);

    if (data.bank.totalQuestions === 0) {
        return (
            <EmptyState
                title="No questions here yet"
                description={
                    isAdmin ? 'Upload a CSV of questions to start.' : 'Your plan appears here as soon as questions are added.'
                }
                action={isAdmin && <Button onClick={() => navigate('/import')}>Upload a CSV</Button>}
            />
        );
    }

    return (
        <div className="grid items-start gap-x-14 lg:grid-cols-[1.25fr_1fr]">
            <div>
                <Facts data={data} today={today} />
                <Today data={data} revision={revision.data} today={today} />
                <ShortSessions leeches={data.review.leeches} tried={data.bank.attempted > 0} />
            </div>

            <div className="mt-5 border-t border-line lg:mt-0 lg:border-0">
                <button
                    type="button"
                    aria-expanded={showAll}
                    onClick={() => setShowAll((open) => !open)}
                    className="flex min-h-14 w-full items-center justify-between text-left text-[17px] font-semibold lg:hidden"
                >
                    All your topics and this week
                    <ChevronDown className={cn('h-5 w-5 text-brand transition-transform', showAll && 'rotate-180')} />
                </button>
                <div className={cn('space-y-6', !showAll && 'hidden lg:block')}>
                    <Week data={data} today={today} />
                    {data.bank.attempted > 0 && (
                        <>
                            {revision.isError ? (
                                <LoadError
                                    title="Could not load your topics"
                                    error={revision.error}
                                    onRetry={() => void revision.refetch()}
                                />
                            ) : (
                                <LateRevision revision={revision.data} />
                            )}
                            <SubjectAccuracy mastery={data.labelMastery} />
                        </>
                    )}
                    <DueMonths months={data.magazines.filter((month) => month.nextDueAt)} />
                </div>
            </div>
        </div>
    );
}

/** Where the learner stands: the exam, the streak and this week. */
function Facts({ data, today }: { data: Dashboard; today: string }) {
    const { user } = data;
    const exam = user.targetExam ? EXAMS[user.targetExam].short : 'Your exam';
    const daysLeft = user.examDate ? daysBetween(today, user.examDate) : null;
    const { accuracy } = weekSummary(data.heatmap, today, user.dailyGoal);

    return (
        <dl className="grid grid-cols-3 gap-3 border-b border-line pb-3">
            <Fact label={exam}>
                {daysLeft === null ? (
                    <Link to={user.targetExam ? '/profile' : '/welcome'} className="text-brand">
                        {user.targetExam ? 'Set the date' : 'Choose it'}
                    </Link>
                ) : daysLeft < 0 ? (
                    <Link to="/profile" className="text-brand">
                        Date passed
                    </Link>
                ) : daysLeft === 0 ? (
                    'Today'
                ) : (
                    plural(daysLeft, 'day')
                )}
            </Fact>
            <Fact label="Streak">{plural(user.streak, 'day')}</Fact>
            <Fact label="This week">{accuracy === null ? 'No score yet' : `${pct(accuracy)} right`}</Fact>
        </dl>
    );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div>
            <dt className="text-sm text-ink-muted">{label}</dt>
            <dd className="num font-semibold leading-snug [&>a]:flex [&>a]:min-h-11 [&>a]:items-start">{children}</dd>
        </div>
    );
}

interface Step {
    title: string;
    detail?: string;
    action: string;
    run: () => void;
}

/** One thing to do now, then the rest of today. */
function Today({ data, revision, today }: { data: Dashboard; revision?: RevisionSummary; today: string }) {
    const navigate = useNavigate();
    const quickTest = useQuickTest();
    const limits = useLimits();
    const { resumable } = data;
    const mocks = useQuery({ queryKey: ['mocks'], queryFn: api.attempts.mocks, staleTime: 0, enabled: Boolean(resumable) });
    const openMock = mocks.data?.attempts.find((attempt) => attempt.id === resumable?.id);

    const answered = data.today.questionsAnswered;
    const reviewed = data.today.reviewsDone;
    const goal = data.user.dailyGoal;
    const left = practiceLeft(limits, data.today);
    const { revise, fresh, total } = dailyPlan({
        goal,
        answered,
        reviewed,
        due: data.review.dueNow,
        reviewCap: data.user.reviewDailyCap,
        unseen: Math.min(data.review.newCards, left),
    });
    const sinceMock = data.lastTimedTestAt
        ? daysBetween(formatDay(new Date(data.lastTimedTestAt), data.user.timezone), today)
        : null;
    const mockDue = !limits && data.bank.attempted > 0 && (sinceMock === null || sinceMock >= MOCK_EVERY_DAYS);

    const steps: Step[] = [];
    if (resumable && openMock) {
        steps.push({
            title: 'Finish your mock',
            detail: `${openMock.testTitle}, started ${relativeDay(openMock.startedAt)}. A timed paper keeps its clock running while you are away.`,
            action: 'Continue the mock',
            run: () => navigate(`/attempt/${openMock.id}`),
        });
    }
    if (revise > 0) {
        steps.push({
            title: `Revise ${plural(revise, 'question')}`,
            detail: revision && reviseDetail(revision, revise),
            action: 'Start revision',
            run: () => navigate('/review/session'),
        });
    }
    if (fresh > 0) {
        steps.push({
            title: `Practise ${plural(fresh, 'new question')}`,
            detail: fresh > MAX_SET ? `In sets of ${MAX_SET}.` : 'Questions you have not tried yet.',
            action: 'Start practice',
            run: () =>
                quickTest.mutate({
                    title: 'New questions',
                    filter: { status: 'unattempted', limit: Math.min(fresh, MAX_SET) },
                }),
        });
    }
    if (mockDue) {
        steps.push({
            title: 'Take a mock this week',
            detail: sinceMock === null ? 'You have not finished a timed test yet.' : `Your last one was ${sinceMock} days ago.`,
            action: 'Choose a mock',
            run: () => navigate('/tests'),
        });
    }

    const [now, ...later] = steps;
    const done = [
        reviewed > 0 && revise === 0 && `${plural(reviewed, 'question')} revised`,
        answered >= goal && `Daily target of ${goal} reached`,
        left === 0 && answered < goal && "Today's free practice done",
    ].filter((line) => typeof line === 'string');

    return (
        <>
            <section aria-label="Do this now" className="border-b border-line py-6">
                {now ? (
                    <>
                        <p className="font-semibold text-brand">Do this now</p>
                        <h1 className="mt-0.5 text-[30px] font-semibold leading-[1.15]">{now.title}</h1>
                        {now.detail && <p className="mt-1.5 text-ink-muted">{now.detail}</p>}
                        <Button className="mt-4 w-full sm:w-auto" loading={quickTest.isPending} onClick={now.run}>
                            {now.action}
                        </Button>
                    </>
                ) : (
                    <>
                        <h1 className="text-[30px] font-semibold leading-[1.15]">
                            {answered > 0 ? 'Done for today' : 'Nothing is due today'}
                        </h1>
                        <p className="mt-1.5 text-ink-muted">
                            {left === 0
                                ? 'More free practice opens at midnight. With Pro your plan is sized to your own target.'
                                : answered > 0
                                  ? `You answered ${plural(answered, 'question')}. Come back tomorrow, or keep going.`
                                  : 'Go over questions you have tried before, or take a timed test.'}
                        </p>
                        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                            {left === 0 ? (
                                <Button onClick={() => navigate('/plans')}>See Pro</Button>
                            ) : (
                                <Button variant={answered > 0 ? 'secondary' : 'primary'} onClick={() => navigate('/practice')}>
                                    {answered > 0 ? 'Practise more' : 'Practise'}
                                </Button>
                            )}
                            {!limits && (
                                <Button variant="secondary" onClick={() => navigate('/tests')}>
                                    Choose a mock
                                </Button>
                            )}
                        </div>
                    </>
                )}
            </section>

            {(total > 0 || later.length > 0 || done.length > 0) && (
                <section className="py-4">
                    <h2 className="text-[17px] font-semibold">Today</h2>
                    {total > 0 && (
                        <>
                            <Progress value={answered / total} className="mt-2" />
                            <p className="num mb-2 mt-1 text-sm text-ink-muted">
                                {answered} of {total} questions
                            </p>
                        </>
                    )}
                    {done.map((line) => (
                        <p key={line} className="flex min-h-12 items-center gap-3 border-t border-line text-ink-muted">
                            <Check className="h-5 w-5 shrink-0 text-good" aria-label="Done" /> {line}
                        </p>
                    ))}
                    {later.map((step) => (
                        <button key={step.title} type="button" disabled={quickTest.isPending} onClick={step.run} className={rowClass}>
                            <RowText title={step.title} note={step.detail} />
                            <ChevronRight className="h-5 w-5 shrink-0 text-brand" />
                        </button>
                    ))}
                </section>
            )}

            {resumable && mocks.isSuccess && !openMock && (
                <Section title="Unfinished">
                    <button type="button" className={rowClass} onClick={() => navigate(`/attempt/${resumable.id}`)}>
                        <RowText
                            title={resumable.testTitle}
                            note={`${plural(resumable.questionCount, 'question')}, started ${relativeDay(resumable.startedAt)}`}
                        />
                        <span className="shrink-0 font-semibold text-brand">Resume</span>
                    </button>
                </Section>
            )}
        </>
    );
}

function reviseDetail(revision: RevisionSummary, count: number): string {
    const names = revision.topics.filter((topic) => topic.due > 0 && topic.id).map((topic) => topic.name);
    const more = names.length - 2;
    const topics = more > 0 ? `${names[0]}, ${names[1]} and ${plural(more, 'more topic')}. ` : names.length ? `${names.join(' and ')}. ` : '';
    return `${topics}About ${plural(revisionMinutes(revision, count), 'minute')}.`;
}

function ShortSessions({ leeches, tried }: { leeches: number; tried: boolean }) {
    const quickTest = useQuickTest();
    const limits = useLimits();
    return (
        <Section title="Short on time?" className="mt-2">
            <DrillRow
                title="Fix your mistakes"
                detail="Up to 20 questions you got wrong, weakest first"
                empty={!tried}
                disabled={quickTest.isPending}
                onClick={() =>
                    quickTest.mutate({
                        title: 'Mistakes drill',
                        filter: { status: 'wrong', order: 'accuracy', limit: 20 },
                    })
                }
            />
            {leeches > 0 && (
                <DrillRow
                    title="Stubborn questions"
                    detail={`${plural(leeches, 'question')} wrong four times or more`}
                    disabled={quickTest.isPending}
                    onClick={() =>
                        quickTest.mutate({
                            title: 'Stubborn questions',
                            filter: { status: 'leech', order: 'due', limit: 20 },
                        })
                    }
                />
            )}
            {!limits && (
                <DrillRow
                    title="Random 25"
                    detail="25 mixed questions in 25 minutes"
                    disabled={quickTest.isPending}
                    onClick={() =>
                        quickTest.mutate({
                            title: 'Random 25',
                            filter: { status: 'all', order: 'random', limit: 25 },
                            mode: 'exam',
                            config: { durationMinutes: 25 },
                        })
                    }
                />
            )}
        </Section>
    );
}

function LateRevision({ revision }: { revision?: RevisionSummary }) {
    if (!revision) return <Skeleton className="h-52" />;
    const late = revision.topics.filter((topic) => topic.overdue > 0).slice(0, 3);

    return (
        <Section
            title={late.length ? 'Past their revision date' : 'Revision'}
            action={
                <Link to="/review" className={linkClass}>
                    All topics
                </Link>
            }
        >
            {late.length ? (
                late.map((topic) => <LateTopic key={topic.id ?? 'none'} topic={topic} />)
            ) : (
                <p className="text-ink-muted">
                    {revision.due > 0 ? `${plural(revision.due, 'question')} due today, none late.` : 'Nothing is due right now.'}
                </p>
            )}
        </Section>
    );
}

function LateTopic({ topic }: { topic: RevisionTopic }) {
    const days = daysBetween(format(parseISO(topic.oldestDueAt), 'yyyy-MM-dd'), format(new Date(), 'yyyy-MM-dd'));
    return (
        <div className="border-t border-line py-3">
            <div className="flex items-start justify-between gap-3">
                <RowText
                    lang={langOf(topic.name)}
                    title={topic.name}
                    note={`${plural(topic.overdue, 'question')}${topic.lastReviewedAt ? `, last practised ${format(parseISO(topic.lastReviewedAt), 'd MMM')}` : ''}`}
                />
                <Badge tone="warn">{plural(days, 'day')} late</Badge>
            </div>
            {topic.oldestReviewedAt && <RevisionTrack practisedAt={topic.oldestReviewedAt} dueAt={topic.oldestDueAt} />}
        </div>
    );
}

const DAY_MARK: Record<DayStatus, { className: string; label: string }> = {
    met: { className: 'border-brand bg-brand text-on-brand', label: 'target reached' },
    some: { className: 'border-brand bg-pick', label: 'some practice' },
    none: { className: 'border-edge', label: 'no practice' },
    ahead: { className: 'border-dashed border-line', label: 'still to come' },
};

function Week({ data, today }: { data: Dashboard; today: string }) {
    const { user } = data;
    const { days, goalDays, accuracy, lastAccuracy } = weekSummary(data.heatmap, today, user.dailyGoal);

    return (
        <Section title="This week" className="lg:border-t-0 lg:pt-0">
            <ul className="flex max-w-[420px] justify-between">
                {days.map(({ day, status }) => (
                    <li
                        key={day}
                        className={cn(
                            'flex flex-col items-center gap-1 text-sm',
                            day === today ? 'font-semibold' : 'text-ink-muted',
                        )}
                    >
                        <span className={cn('grid h-8 w-8 place-items-center rounded-full border-2', DAY_MARK[status].className)}>
                            {status === 'met' && <Check className="h-4 w-4" strokeWidth={3} />}
                        </span>
                        {format(parseISO(day), 'EEE')}
                        <span className="sr-only">{DAY_MARK[status].label}</span>
                    </li>
                ))}
            </ul>
            <p className="mt-3 text-ink-muted">
                {goalDays > 0
                    ? `You reached your daily target on ${plural(goalDays, 'day')}.`
                    : `Your daily target is ${plural(user.dailyGoal, 'question')}.`}
                {accuracy !== null && ` ${accuracyText(accuracy, lastAccuracy)}`} This is day{' '}
                {daysBetween(formatDay(new Date(user.createdAt), user.timezone), today) + 1} of your preparation.
            </p>
        </Section>
    );
}

function accuracyText(accuracy: number, last: number | null): string {
    const now = `Accuracy this week is ${pct(accuracy)}`;
    if (last === null) return `${now}.`;
    if (pct(accuracy) === pct(last)) return `${now}, the same as last week.`;
    return `${now}, ${accuracy > last ? 'up' : 'down'} from ${pct(last)} last week.`;
}

function SubjectAccuracy({ mastery }: { mastery: Dashboard['labelMastery'] }) {
    const subjects = mastery
        .filter((row) => row.group.toLowerCase() === 'subject' && row.attempted >= MIN_SUBJECT_QUESTIONS)
        .sort((a, b) => a.accuracy - b.accuracy)
        .slice(0, 5);
    if (!subjects.length) return null;

    return (
        <Section
            title="Accuracy by subject"
            action={
                <Link to="/progress" className={linkClass}>
                    All progress
                </Link>
            }
        >
            <dl className="space-y-3">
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
        </Section>
    );
}

function DashboardSkeleton() {
    return (
        <div className="max-w-[640px] space-y-6">
            <Skeleton className="h-11" />
            <Skeleton className="h-40" />
            <Skeleton className="h-52" />
        </div>
    );
}
