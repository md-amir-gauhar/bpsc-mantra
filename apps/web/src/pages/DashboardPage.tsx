import { useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, Check, ChevronRight, Eraser, Flame, Shuffle, Target, type LucideIcon } from 'lucide-react';
import { dailyPlan, daysBetween, EXAMS, formatDay, practiceLeft } from '@mantra/shared';
import { api } from '@/lib/api';
import type { Dashboard, MagazineSummary, RevisionSummary } from '@/lib/types';
import { useQuickTest } from '@/lib/useQuickTest';
import { useLimits, useMe } from '@/lib/useMe';
import { cn, langOf, plural, revisionMinutes } from '@/lib/utils';
import { DrillRow } from '@/components/DrillRow';
import { relativeDay } from '@/components/Heatmap';
import { MonthActions } from '@/components/Month';
import { FlapNumber, RollingNumber } from '@/components/Numbers';
import { Button, Card, EmptyState, linkClass, LoadError, Page, Progress, RowText, Section, Skeleton } from '@/components/ui';

const MAX_SET = 50;
const MOCK_EVERY_DAYS = 7;

export function DashboardPage() {
    const navigate = useNavigate();
    const isAdmin = useMe().data?.user.isAdmin;

    const { data, isLoading, error, refetch } = useQuery({ queryKey: ['dashboard'], queryFn: api.stats.dashboard });
    const revision = useQuery({ queryKey: ['review-summary'], queryFn: api.reviews.summary, staleTime: 0 });

    if (isLoading) return <HomeSkeleton />;
    if (!data) {
        return (
            <Page>
                <LoadError title="Could not load your plan" error={error} onRetry={() => void refetch()} />
            </Page>
        );
    }
    if (!data.user.targetExam && data.bank.attempted === 0) return <Navigate to="/welcome" replace />;

    const today = formatDay(new Date(), data.user.timezone);
    const facts = <Facts user={data.user} today={today} />;

    if (data.bank.totalQuestions === 0) {
        return (
            <Page tabs={facts}>
                <EmptyState
                    title="No questions here yet"
                    description={
                        isAdmin ? 'Upload a CSV of questions to start.' : 'Your plan appears here as soon as questions are added.'
                    }
                    action={isAdmin && <Button onClick={() => navigate('/import')}>Upload a CSV</Button>}
                />
            </Page>
        );
    }

    return (
        <Page tabs={facts}>
            <div className="grid items-start gap-x-6 gap-y-7 lg:grid-cols-[1.35fr_1fr]">
                <TodaysPlan data={data} revision={revision.data} today={today} />
                <div className="space-y-7">
                    <ShortSessions leeches={data.review.leeches} tried={data.bank.attempted > 0} />
                    <CurrentAffairs months={data.magazines} />
                </div>
            </div>
        </Page>
    );
}

/* ----------------------------------------------- One slim row on the blue */

const COUNTDOWN_SEEN = 'bpsc.countdown-seen';

function Facts({ user, today }: { user: Dashboard['user']; today: string }) {
    const daysLeft = user.examDate ? daysBetween(today, user.examDate) : null;
    const exam = user.targetExam ? EXAMS[user.targetExam].short : 'your exam';
    // The board turns over once a day, the first time Home is opened.
    const [turned] = useState(() => localStorage.getItem(COUNTDOWN_SEEN) === today);
    useEffect(() => localStorage.setItem(COUNTDOWN_SEEN, today), [today]);

    return (
        <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-4">
            {daysLeft !== null && daysLeft > 0 ? (
                <Fact to="/profile">
                    <FlapNumber value={daysLeft} from={turned ? daysLeft : daysLeft + 1} /> {daysLeft === 1 ? 'day' : 'days'} to {exam}
                </Fact>
            ) : (
                <Fact to={user.targetExam ? '/profile' : '/welcome'} icon={CalendarDays}>
                    {daysLeft === 0 ? `${exam} is today` : daysLeft !== null ? 'Set your next exam date' : user.targetExam ? 'Set your exam date' : 'Choose your exam'}
                </Fact>
            )}
            <Fact to="/progress" icon={Flame}>
                {user.streak > 0 ? (
                    <span>
                        <b className="num">{user.streak}</b>-day streak
                    </span>
                ) : (
                    'No streak yet'
                )}
            </Fact>
        </div>
    );
}

function Fact({ to, icon: Icon, children }: { to: string; icon?: LucideIcon; children: ReactNode }) {
    return (
        <Link to={to} className="flex min-h-12 items-center gap-2 outline-on-band">
            {Icon && <Icon className="size-5" strokeWidth={1.75} />}
            {children}
        </Link>
    );
}

/* -------------------------------------------------------- Today's plan */

interface Step {
    title: string;
    detail?: string;
    time?: string;
    action: string;
    run: () => void;
}

/** One thing to do now with the only button, then the rest of today. */
function TodaysPlan({ data, revision, today }: { data: Dashboard; revision?: RevisionSummary; today: string }) {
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
    if (resumable) {
        const { id, testTitle, questionCount, startedAt } = resumable;
        steps.push({
            title: openMock ? 'Finish your mock' : 'Finish what you started',
            detail: `${testTitle}, ${plural(questionCount, 'question')}, started ${relativeDay(startedAt)}.${openMock ? ' A timed paper keeps its clock running while you are away.' : ''}`,
            action: 'Resume',
            run: () => navigate(`/attempt/${id}`),
        });
    }
    if (revise > 0) {
        steps.push({
            title: `Revise ${plural(revise, 'question')}`,
            detail: revision && topicNames(revision),
            time: revision && `${revisionMinutes(revision, revise)} min`,
            action: 'Start revision',
            run: () => navigate('/review/session'),
        });
    }
    if (fresh > 0) {
        steps.push({
            title: `Practise ${plural(fresh, 'new question')}`,
            detail: fresh > MAX_SET ? `In sets of ${MAX_SET}` : 'Not tried before',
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
            title: "Take this week's mock",
            detail: sinceMock === null ? 'You have not finished a timed test yet' : `Your last one was ${sinceMock} days ago`,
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
    const lines = done.length + steps.length;

    return (
        <Card className="p-4 lg:p-6">
            <div className="flex items-baseline justify-between gap-3">
                <h1 className="text-xl font-semibold">
                    {now ? "Today's plan" : answered > 0 ? "Today's plan is done" : 'Nothing is due today'}
                </h1>
                {total > 0 && (
                    <p className="flex shrink-0 gap-1 text-sm text-ink-muted">
                        <RollingNumber value={answered} /> of {total}
                    </p>
                )}
            </div>
            {total > 0 && <Progress value={answered / total} label="Questions answered today" className="mt-2" />}

            {lines > 0 && (
                <ol className="mt-3">
                    {done.map((title, i) => (
                        <PlanStep key={title} status="done" title={title} last={i === lines - 1} />
                    ))}
                    {now && <PlanStep {...now} status="now" last={!later.length} />}
                    {later.map((step, i) => (
                        <PlanStep key={step.title} {...step} status="later" disabled={quickTest.isPending} last={i === later.length - 1} />
                    ))}
                </ol>
            )}

            {now ? (
                <Button className="mt-3 w-full" loading={quickTest.isPending} onClick={now.run}>
                    {now.action}
                </Button>
            ) : (
                <>
                    <p className="mt-2 text-ink-muted">
                        {left === 0
                            ? 'More free practice opens at midnight. With Pro your plan is sized to your own target.'
                            : answered > 0
                              ? 'Come back tomorrow, or keep going.'
                              : 'Go over questions you have tried before, or take a timed test.'}
                    </p>
                    <Button
                        variant={answered > 0 && left > 0 ? 'secondary' : 'primary'}
                        className="mt-4 w-full"
                        onClick={() => navigate(left === 0 ? '/plans' : '/practice')}
                    >
                        {left === 0 ? 'See Pro' : answered > 0 ? 'Practise more' : 'Practise'}
                    </Button>
                </>
            )}
        </Card>
    );
}

/** One stop on the line that runs through the day. Only a later one can be tapped: the button does the first. */
export function PlanStep({
    status,
    title,
    detail,
    time,
    last,
    disabled,
    run,
}: Partial<Step> & { status: 'done' | 'now' | 'later'; title: string; last: boolean; disabled?: boolean }) {
    const content = (
        <>
            <span className="min-w-0 flex-1 py-3">
                <span className={cn('block', status === 'now' ? 'text-lg/snug font-semibold' : status === 'done' && 'text-ink-muted')}>
                    {status === 'done' && <span className="sr-only">Done: </span>}
                    {title}
                </span>
                {detail && (
                    <span lang={langOf(detail)} className="block text-sm text-ink-muted [overflow-wrap:anywhere]">
                        {detail}
                    </span>
                )}
            </span>
            {time && <span className={cn('num shrink-0 text-sm text-ink-muted', status === 'now' && 'pt-4')}>{time}</span>}
        </>
    );
    return (
        <li className="relative flex gap-3">
            {!last && <span className="absolute -bottom-4 left-[11px] top-10 w-0.5 bg-line" />}
            <span
                className={cn(
                    'relative mt-3 grid size-6 shrink-0 place-items-center rounded-full border-2',
                    status === 'done' && 'border-good bg-good text-surface',
                    status === 'now' && 'border-brand',
                    status === 'later' && 'border-edge',
                )}
            >
                {status === 'done' && <Check className="size-4" strokeWidth={3} />}
                {status === 'now' && <span className="size-2.5 rounded-full bg-brand" />}
            </span>
            {run && status === 'later' ? (
                <button type="button" disabled={disabled} onClick={run} className="flex min-w-0 flex-1 items-center gap-2 text-left hover:text-brand">
                    {content}
                    <ChevronRight className="size-5 shrink-0 text-ink-muted" />
                </button>
            ) : (
                content
            )}
        </li>
    );
}

function topicNames(revision: RevisionSummary): string | undefined {
    const names = revision.topics.filter((topic) => topic.due > 0 && topic.id).map((topic) => topic.name);
    if (names.length > 2) return `${names[0]}, ${names[1]} and ${names.length - 2} more`;
    return names.join(' and ') || undefined;
}

/* ------------------------------------------------------- Beside the plan */

function ShortSessions({ leeches, tried }: { leeches: number; tried: boolean }) {
    const quickTest = useQuickTest();
    const limits = useLimits();
    return (
        <Section rows onBand="lg" title="Short on time?">
            <DrillRow
                icon={Eraser}
                title="Fix your mistakes"
                detail={tried ? 'Up to 20 you got wrong, weakest first' : 'Opens after your first questions'}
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
                    icon={Target}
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
                    icon={Shuffle}
                    title="Random 25"
                    detail="Mixed questions, with a clock"
                    end="25 min"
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

/** The month that is due again, or else the newest one. */
function CurrentAffairs({ months }: { months: MagazineSummary[] }) {
    const usable = months.filter((month) => month.questionCount > 0 || month.fileCount > 0);
    const due = usable.find((month) => month.due && month.nextDueAt);
    const month = due ?? [...usable].sort((a, b) => b.year - a.year || b.month - a.month)[0];
    if (!month) return null;
    return (
        <Section
            title="Current affairs"
            action={
                <Link to="/practice/current-affairs" className={linkClass}>
                    All months
                </Link>
            }
        >
            <RowText
                title={<span lang={langOf(month.title)}>{month.title}</span>}
                note={[month.questionCount > 0 && plural(month.questionCount, 'question'), due && 'due to go over again'].filter(Boolean).join(', ')}
            />
            <MonthActions month={month} className="mt-3" />
        </Section>
    );
}

function HomeSkeleton() {
    return (
        <Page tabs={<div className="h-12" />}>
            <div className="grid gap-x-6 gap-y-7 lg:grid-cols-[1.35fr_1fr]">
                <Skeleton className="h-80" />
                <Skeleton className="h-56" />
            </div>
        </Page>
    );
}
