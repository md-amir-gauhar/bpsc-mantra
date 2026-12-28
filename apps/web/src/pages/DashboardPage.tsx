import type { ReactNode } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Check, Library, Upload } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { dailyPlan, daysBetween, EXAMS, formatDay, practiceLeft, weekSummary, type DayStatus } from '@mantra/shared';
import { api } from '@/lib/api';
import type { Dashboard, RevisionSummary, RevisionTopic } from '@/lib/types';
import { useQuickTest } from '@/lib/useQuickTest';
import { useLimits, useMe } from '@/lib/useMe';
import { cn, pct, plural, revisionMinutes } from '@/lib/utils';
import { DrillRow } from '@/components/DrillRow';
import { DueMonths } from '@/components/DueMonths';
import { relativeDay } from '@/components/Heatmap';
import { RevisionTrack } from '@/components/RevisionTrack';
import { Badge, Button, Card, EmptyState, Progress, Skeleton } from '@/components/ui';

const MAX_SET = 50;
const MOCK_EVERY_DAYS = 7;
/** A subject needs this many questions tried before its accuracy is worth showing. */
const MIN_SUBJECT_QUESTIONS = 10;

export function DashboardPage() {
    const navigate = useNavigate();
    const quickTest = useQuickTest();
    const isAdmin = useMe().data?.user.isAdmin;
    const limits = useLimits();

    const { data, isLoading, error } = useQuery({ queryKey: ['dashboard'], queryFn: api.stats.dashboard });
    const revision = useQuery({ queryKey: ['review-summary'], queryFn: api.reviews.summary, staleTime: 0 }).data;

    if (isLoading) return <DashboardSkeleton />;
    if (!data) return <EmptyState title="Could not load your plan" description={error?.message} />;
    if (!data.user.targetExam && data.bank.attempted === 0) return <Navigate to="/welcome" replace />;

    const today = formatDay(new Date(), data.user.timezone);
    const { leeches } = data.review;

    return (
        <div className="space-y-6">
            <header>
                <h1 className="text-[26px] font-bold tracking-tight text-navy">
                    {greeting()}, {data.user.displayName?.split(' ')[0] ?? 'aspirant'}
                </h1>
                <Countdown user={data.user} today={today} />
            </header>

            {data.bank.totalQuestions === 0 ? (
                <EmptyState
                    icon={<Library className="h-5 w-5" />}
                    title="No questions here yet"
                    description={
                        isAdmin
                            ? 'Upload a CSV of MCQs to start the shared catalog.'
                            : 'Your plan will appear here as soon as questions are added.'
                    }
                    action={
                        isAdmin && (
                            <Button onClick={() => navigate('/import')}>
                                <Upload className="h-4 w-4" /> Import your first CSV
                            </Button>
                        )
                    }
                />
            ) : (
                <>
                    <Plan data={data} revision={revision} today={today} />

                    {!data.user.targetExam && (
                        <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
                            <div>
                                <h2 className="text-[15px] font-semibold text-navy">Which exam are you preparing for?</h2>
                                <p className="mt-0.5 text-[13px] text-ink-muted">
                                    Add it with the date and Home counts down to it.
                                </p>
                            </div>
                            <Button variant="secondary" onClick={() => navigate('/welcome')}>
                                Set your exam
                            </Button>
                        </Card>
                    )}

                    {data.resumable && (
                        <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
                            <div className="min-w-0">
                                <h2 className="text-[15px] font-semibold text-navy">Continue where you stopped</h2>
                                <p className="mt-0.5 text-[13px] text-ink-muted">
                                    {data.resumable.testTitle}, {plural(data.resumable.questionCount, 'question')}, started{' '}
                                    {relativeDay(data.resumable.startedAt)}
                                </p>
                            </div>
                            <Button variant="secondary" onClick={() => navigate(`/attempt/${data.resumable!.id}`)}>
                                Resume
                            </Button>
                        </Card>
                    )}

                    {data.bank.attempted > 0 && (
                        <div className="grid items-start gap-4 lg:grid-cols-2">
                            <LateRevision revision={revision} />
                            <div className="space-y-4">
                                <Week data={data} today={today} />
                                <SubjectAccuracy mastery={data.labelMastery} />
                            </div>
                        </div>
                    )}

                    <section>
                        <h2 className="mb-3 text-[15px] font-semibold text-navy">Short sessions</h2>
                        <Card className="divide-y divide-line-soft">
                            <DrillRow
                                title="Fix your mistakes"
                                detail="Up to 20 questions you have missed, weakest first"
                                empty={data.bank.attempted === 0}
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
                                    detail={`${plural(leeches, 'question')} missed four times or more`}
                                    disabled={quickTest.isPending}
                                    onClick={() =>
                                        quickTest.mutate({
                                            title: 'Stubborn questions',
                                            filter: { status: 'leech', order: 'due', limit: 20 },
                                        })
                                    }
                                />
                            )}
                            {!limits && <DrillRow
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
                            />}
                        </Card>
                    </section>

                    <DueMonths months={data.magazines.filter((month) => month.nextDueAt)} />
                </>
            )}
        </div>
    );
}

/** Where the learner stands: day count, exam and streak. */
function Countdown({ user, today }: { user: Dashboard['user']; today: string }) {
    const exam = user.targetExam ? EXAMS[user.targetExam].short : 'Your exam';
    const daysLeft = user.examDate ? daysBetween(today, user.examDate) : null;
    const parts = [`Day ${daysBetween(formatDay(new Date(user.createdAt), user.timezone), today) + 1} of your preparation.`];
    if (daysLeft === 0) parts.push(`${exam} is today.`);
    if (daysLeft !== null && daysLeft > 0) parts.push(`${exam} is ${plural(daysLeft, 'day')} away.`);
    if (user.streak > 1) parts.push(`${user.streak} days in a row.`);

    return (
        <p className="mt-1 text-ink-muted">
            {parts.join(' ')}
            {daysLeft !== null && daysLeft < 0 && (
                <>
                    {' '}
                    Your exam date has passed.{' '}
                    <Link to="/profile" className="font-semibold text-brand underline underline-offset-4 hover:text-brand-strong">
                        Update it
                    </Link>
                </>
            )}
        </p>
    );
}

function Plan({ data, revision, today }: { data: Dashboard; revision?: RevisionSummary; today: string }) {
    const navigate = useNavigate();
    const quickTest = useQuickTest();

    const answered = data.today.questionsAnswered;
    const reviewed = data.today.reviewsDone;
    const limits = useLimits();
    const left = practiceLeft(limits, data.today);
    const { revise, fresh, total } = dailyPlan({
        goal: data.user.dailyGoal,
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
    const finished = revise === 0 && fresh === 0;

    return (
        <section className="rounded-2xl bg-navy px-5 py-6 text-white sm:px-7" aria-label="Today's plan">
            <div className="flex items-baseline justify-between gap-4">
                <h2 className="text-lg font-semibold">Today's plan</h2>
                {total > 0 && (
                    <p className="num text-[13px] text-white/75">
                        {finished ? `Done, ${plural(answered, 'question')}` : `${answered} of ${total} questions`}
                    </p>
                )}
            </div>
            {total > 0 && (
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/15">
                    <div className="h-full rounded-full bg-white" style={{ width: `${(answered / total) * 100}%` }} />
                </div>
            )}

            <div className="mt-3 divide-y divide-white/15">
                {revise > 0 ? (
                    <PlanStep
                        title={`Revise ${plural(revise, 'question')} due now`}
                        detail={revision && reviseDetail(revision, revise)}
                    >
                        <Button variant="accent" onClick={() => navigate('/review/session')}>
                            Start revision
                        </Button>
                    </PlanStep>
                ) : (
                    reviewed > 0 && <PlanStep done title={`${plural(reviewed, 'question')} revised`} />
                )}

                {fresh > 0 ? (
                    <PlanStep
                        title={`Practise ${plural(fresh, 'new question')}`}
                        detail={fresh > MAX_SET ? `In sets of ${MAX_SET}.` : 'Questions you have not tried yet.'}
                    >
                        <Button
                            variant={revise > 0 ? 'onNavy' : 'accent'}
                            loading={quickTest.isPending}
                            onClick={() =>
                                quickTest.mutate({
                                    title: 'New questions',
                                    filter: { status: 'unattempted', limit: Math.min(fresh, MAX_SET) },
                                })
                            }
                        >
                            Practise
                        </Button>
                    </PlanStep>
                ) : (
                    answered >= data.user.dailyGoal && (
                        <PlanStep done title={`Daily target of ${data.user.dailyGoal} reached`} />
                    )
                )}

                {left === 0 && answered < data.user.dailyGoal && (
                    <PlanStep
                        done
                        title="Today's free practice done"
                        detail="More opens at midnight. With Pro your plan is sized to your own target."
                    >
                        <Button variant="onNavy" onClick={() => navigate('/plans')}>
                            See Pro
                        </Button>
                    </PlanStep>
                )}

                {limits && finished && answered === 0 && (
                    <PlanStep title="Nothing is due today" detail="Go over questions you have tried before.">
                        <Button variant="accent" onClick={() => navigate('/practice')}>
                            Practise
                        </Button>
                    </PlanStep>
                )}

                {!limits && (mockDue || (finished && answered === 0)) && (
                    <PlanStep
                        title={mockDue ? 'Take a mock this week' : 'Nothing is due today'}
                        detail={
                            !mockDue
                                ? 'A timed test is a good use of the day.'
                                : sinceMock === null
                                    ? 'You have not finished a timed test yet.'
                                    : `Your last one was ${sinceMock} days ago.`
                        }
                    >
                        <Button variant={finished ? 'accent' : 'onNavy'} onClick={() => navigate('/tests')}>
                            Choose a mock
                        </Button>
                    </PlanStep>
                )}
            </div>
        </section>
    );
}

function reviseDetail(revision: RevisionSummary, count: number): string {
    const names = revision.topics.filter((topic) => topic.due > 0 && topic.id).map((topic) => topic.name);
    const more = names.length - 2;
    const topics = more > 0 ? `${names[0]}, ${names[1]} and ${plural(more, 'more topic')}. ` : names.length ? `${names.join(' and ')}. ` : '';
    return `${topics}About ${plural(revisionMinutes(revision, count), 'minute')}.`;
}

function PlanStep({
    title,
    detail,
    done,
    children,
}: {
    title: string;
    detail?: string;
    done?: boolean;
    children?: ReactNode;
}) {
    return (
        <div className="flex flex-col gap-3 py-4 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex gap-3">
                <span
                    className={cn(
                        'mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full',
                        done ? 'bg-white text-navy' : 'border-2 border-white/40',
                    )}
                >
                    {done && <Check className="h-3.5 w-3.5" strokeWidth={3} aria-label="Done" />}
                </span>
                <div>
                    <p className="font-semibold">{title}</p>
                    {detail && <p className="mt-0.5 text-[13px] text-white/75">{detail}</p>}
                </div>
            </div>
            {children}
        </div>
    );
}

function LateRevision({ revision }: { revision?: RevisionSummary }) {
    if (!revision) return <Skeleton className="h-52" />;
    const late = revision.topics.filter((topic) => topic.overdue > 0).slice(0, 3);

    return (
        <Card className="p-5">
            <CardLink to="/review" title={late.length ? 'Past their revision date' : 'Smart Revision'}>
                All revision
            </CardLink>
            {late.length ? (
                <div className="divide-y divide-line-soft">
                    {late.map((topic) => (
                        <LateTopic key={topic.id ?? 'none'} topic={topic} />
                    ))}
                </div>
            ) : (
                <p className="mt-2 text-[13px] text-ink-muted">
                    {revision.due > 0 ? `${plural(revision.due, 'question')} due today, none late.` : 'Nothing is due right now.'}
                </p>
            )}
        </Card>
    );
}

function LateTopic({ topic }: { topic: RevisionTopic }) {
    const days = daysBetween(format(parseISO(topic.oldestDueAt), 'yyyy-MM-dd'), format(new Date(), 'yyyy-MM-dd'));
    return (
        <div className="py-3.5 last:pb-0">
            <div className="flex items-start justify-between gap-3">
                <p className="text-sm">
                    <span className="font-semibold">{topic.name}</span>{' '}
                    <span className="text-ink-muted">{plural(topic.overdue, 'question')}</span>
                </p>
                <Badge tone="warn" className="shrink-0">
                    {plural(days, 'day')} late
                </Badge>
            </div>
            {topic.oldestReviewedAt && <RevisionTrack practisedAt={topic.oldestReviewedAt} dueAt={topic.oldestDueAt} />}
            {topic.lastReviewedAt && (
                <p className="text-[13px] text-ink-muted">Last practised {format(parseISO(topic.lastReviewedAt), 'd MMM')}</p>
            )}
        </div>
    );
}

const DAY_MARK: Record<DayStatus, { className: string; label: string }> = {
    met: { className: 'bg-brand', label: 'target reached' },
    some: { className: 'bg-brand/30', label: 'some practice' },
    none: { className: 'bg-line', label: 'no practice' },
    ahead: { className: 'border border-line', label: 'still to come' },
};

function Week({ data, today }: { data: Dashboard; today: string }) {
    const { days, goalDays, accuracy, lastAccuracy } = weekSummary(data.heatmap, today, data.user.dailyGoal);

    return (
        <Card className="p-5">
            <h2 className="text-[15px] font-semibold text-navy">This week</h2>
            <ul className="mt-3 flex justify-between">
                {days.map(({ day, status }) => (
                    <li
                        key={day}
                        className={cn(
                            'flex flex-col items-center gap-1.5 text-[12px]',
                            day === today ? 'font-semibold text-navy' : 'text-ink-muted',
                        )}
                    >
                        <span className={cn('h-6 w-6 rounded-full', DAY_MARK[status].className)} />
                        {format(parseISO(day), 'EEE')}
                        <span className="sr-only">{DAY_MARK[status].label}</span>
                    </li>
                ))}
            </ul>
            <p className="mt-4 text-[13px] text-ink-muted">
                {goalDays > 0
                    ? `You reached your daily target on ${plural(goalDays, 'day')}.`
                    : `Your daily target is ${plural(data.user.dailyGoal, 'question')}.`}
                {accuracy !== null && ` ${accuracyText(accuracy, lastAccuracy)}`}
            </p>
        </Card>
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
        <Card className="p-5">
            <CardLink to="/progress" title="Accuracy by subject">
                My Progress
            </CardLink>
            <dl className="mt-3 space-y-3">
                {subjects.map((row) => (
                    <div key={row.labelId} className="flex items-center gap-3 text-sm">
                        <dt className="w-32 shrink-0 truncate">{row.label}</dt>
                        <Progress value={row.accuracy} className="flex-1" />
                        <dd className="num w-10 text-right text-ink-muted">{pct(row.accuracy)}</dd>
                    </div>
                ))}
            </dl>
        </Card>
    );
}

function CardLink({ to, title, children }: { to: string; title: string; children: string }) {
    return (
        <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-[15px] font-semibold text-navy">{title}</h2>
            <Link
                to={to}
                className="shrink-0 text-[13px] font-semibold text-brand underline-offset-4 hover:text-brand-strong hover:underline"
            >
                {children}
            </Link>
        </div>
    );
}

function greeting(): string {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
}

function DashboardSkeleton() {
    return (
        <div className="space-y-8">
            <Skeleton className="h-10 w-64" />
            <Skeleton className="h-60" />
            <Skeleton className="h-52" />
        </div>
    );
}
