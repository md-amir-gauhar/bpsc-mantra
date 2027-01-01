import type { ReactNode } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, BookOpen, Check, ChevronRight, Eraser, Shuffle, Target } from 'lucide-react';
import { dailyPlan, daysBetween, formatDay, practiceLeft } from '@mantra/shared';
import { api } from '@/lib/api';
import { EXAM_CARDS } from '@/lib/exam';
import type { Dashboard, MagazineSummary, RevisionSummary } from '@/lib/types';
import { useQuickTest } from '@/lib/useQuickTest';
import { useLimits, useMe } from '@/lib/useMe';
import { cn, dayName, langOf, plural, revisionMinutes } from '@/lib/utils';
import { DrillRow } from '@/components/DrillRow';
import { relativeDay } from '@/components/Heatmap';
import { MonthActions } from '@/components/Month';
import { RollingNumber } from '@/components/Numbers';
import { HomeSkeleton } from '@/components/Skeletons';
import { Button, buttonClass, EmptyState, linkClass, LoadError, Page, Progress, RowText, Section, Ticket } from '@/components/ui';

const MAX_SET = 50;
const MOCK_EVERY_DAYS = 7;

export function DashboardPage() {
    const navigate = useNavigate();
    const isAdmin = useMe().data?.user.isAdmin;

    const { data, isLoading, error, refetch } = useQuery({ queryKey: ['dashboard'], queryFn: api.stats.dashboard });
    const revision = useQuery({ queryKey: ['review-summary'], queryFn: () => api.reviews.summary(), staleTime: 0 });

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
    const exam = <ExamTicket user={data.user} today={today} />;

    if (data.bank.totalQuestions === 0) {
        return (
            <Page className="space-y-6">
                {exam}
                <EmptyState
                    title="Your plan starts with the first questions"
                    description={
                        isAdmin
                            ? 'There are none in the question bank yet. Upload a CSV and every learner gets a plan for the day.'
                            : 'None have been added yet. When they are, this page tells you each day what to revise and what is new.'
                    }
                    action={isAdmin && <Button onClick={() => navigate('/import')}>Upload a CSV</Button>}
                />
            </Page>
        );
    }

    return (
        <Page className="grid-page">
            <div className="lg:col-span-5 lg:col-start-8">{exam}</div>
            <div className="lg:col-span-7 lg:col-start-1 lg:row-span-2 lg:row-start-1">
                <TodaysPlan data={data} revision={revision.data} today={today} />
            </div>
            <div className="stagger space-y-8 lg:col-span-5 lg:col-start-8">
                <ShortSessions leeches={data.review.leeches} tried={data.bank.attempted > 0} />
                <GeneralStudies />
                <CurrentAffairs months={data.magazines} />
            </div>
        </Page>
    );
}

/* ---------------------------------------------------------- The exam */

function ExamTicket({ user, today }: { user: Dashboard['user']; today: string }) {
    const { targetExam, examDate, dailyGoal } = user;
    if (!targetExam) {
        return (
            <Ticket tone="ink" title="Which exam is it?" note="Choose it, and this card counts the days for you.">
                <Link to="/welcome" className={buttonClass({ variant: 'paper' }, 'mt-5 w-full')}>
                    Choose your exam
                </Link>
            </Ticket>
        );
    }
    const { code, name, paper } = EXAM_CARDS[targetExam];
    const left = examDate ? daysBetween(today, examDate) : null;
    const counting = left !== null && left > 0;
    return (
        <Ticket
            title={code}
            note={name}
            count={counting ? left : undefined}
            unit={
                counting && (
                    <>
                        {left === 1 ? 'day' : 'days'}
                        <br />
                        to go
                    </>
                )
            }
            facts={[
                ...(counting ? [{ label: 'Exam day', value: dayName(examDate!) }] : []),
                ...(paper
                    ? [
                          { label: 'Questions', value: paper.questions },
                          { label: 'Time', value: paper.time },
                      ]
                    : [{ label: 'Your target', value: `${dailyGoal} a day` }]),
            ]}
        >
            {left === 0 && <p className="mt-6 text-2xl font-bold">Your exam is today.</p>}
            {(left === null || left < 0) && (
                <Link to="/profile" className={buttonClass({ variant: 'paper' }, 'mt-5 w-full')}>
                    {left === null ? 'Set your exam date' : 'Set your next exam date'}
                </Link>
            )}
        </Ticket>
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

    return (
        <section>
            <div className="flex items-baseline justify-between gap-3">
                <h1 className="text-2xl font-bold">
                    {now ? 'Today' : answered > 0 ? 'Done for today' : 'Nothing is due today'}
                </h1>
                {total > 0 && (
                    <p className="flex shrink-0 gap-1 text-ink-muted">
                        <RollingNumber value={answered} /> of {total} answered
                    </p>
                )}
            </div>

            {total > 0 && <Progress value={answered / total} className="mt-3" />}

            {done.length + steps.length > 0 && (
                <ol className="stagger mt-3">
                    {done.map((title) => (
                        <PlanStep key={title} status="done" title={title} />
                    ))}
                    {now && (
                        <PlanStep {...now} status="now">
                            <Button className="mt-4 w-full" loading={quickTest.isPending} onClick={now.run}>
                                {now.action} <ArrowRight className="size-5" strokeWidth={2.25} />
                            </Button>
                        </PlanStep>
                    )}
                    {later.map((step) => (
                        <PlanStep key={step.title} {...step} status="later" disabled={quickTest.isPending} />
                    ))}
                </ol>
            )}

            {!now && (
                <>
                    <p className="mt-2 text-ink-muted">
                        {left === 0
                            ? 'More free practice opens at midnight. With a paid plan, your day is sized to your own target.'
                            : answered > 0
                              ? 'Come back tomorrow, or keep going.'
                              : 'Go over questions you have tried before, or take a timed test.'}
                    </p>
                    <Button
                        variant={answered > 0 && left > 0 ? 'secondary' : 'primary'}
                        className="mt-4 w-full"
                        onClick={() => navigate(left === 0 ? '/plans' : '/practice')}
                    >
                        {left === 0 ? 'See plans' : answered > 0 ? 'Practise more' : 'Practise'}
                    </Button>
                </>
            )}
        </section>
    );
}

/** One line of the day. The one to do now stands out and has the page's only button, as its `children`. */
export function PlanStep({
    status,
    title,
    detail,
    time,
    disabled,
    run,
    children,
}: Partial<Step> & { status: 'done' | 'now' | 'later'; title: string; disabled?: boolean; children?: ReactNode }) {
    if (status === 'now') {
        return (
            <li className="arrive my-2 rounded-card bg-pick p-4 lg:p-6">
                <div className="flex items-baseline justify-between gap-4">
                    <p className="text-xl font-bold">{title}</p>
                    {time && <span className="num shrink-0 font-semibold">{time}</span>}
                </div>
                {detail && (
                    <p lang={langOf(detail)} className="mt-1 text-ink-muted [overflow-wrap:anywhere]">
                        {detail}
                    </p>
                )}
                {children}
            </li>
        );
    }

    const content = (
        <>
            <span
                className={cn(
                    'grid size-7 shrink-0 place-items-center rounded-[9px] border-2',
                    status === 'done' ? 'tick border-brand bg-brand text-on-brand' : 'border-edge',
                )}
            >
                {status === 'done' && <Check className="size-4" strokeWidth={3.5} />}
            </span>
            <span className="min-w-0 flex-1">
                <span className={cn('block text-lg/snug font-semibold', status === 'done' && 'text-ink-muted')}>
                    {status === 'done' && <span className="sr-only">Done: </span>}
                    {title}
                </span>
                {detail && (
                    <span lang={langOf(detail)} className="block text-sm text-ink-muted [overflow-wrap:anywhere]">
                        {detail}
                    </span>
                )}
            </span>
            {time && <span className="num shrink-0 font-semibold">{time}</span>}
        </>
    );
    const line = 'lean flex w-full items-center gap-3.5 py-3.5 text-left';
    return (
        <li className="arrive border-b last:border-0">
            {run && status === 'later' ? (
                <button type="button" disabled={disabled} onClick={run} className={cn(line, 'hover:text-brand')}>
                    {content}
                    <ChevronRight className="size-5 shrink-0 text-ink-muted" />
                </button>
            ) : (
                <div className={line}>{content}</div>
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

/** Only once there is something to test. */
function GeneralStudies() {
    const navigate = useNavigate();
    const { data } = useQuery({ queryKey: ['gs'], queryFn: api.gs });
    if (!data?.subjects.length) return null;
    const names = data.subjects.map(({ name }) => name);
    return (
        <Section rows title="General Studies">
            <DrillRow
                icon={BookOpen}
                title="Take a subject test"
                detail={names.length > 2 ? `${names[0]}, ${names[1]} and ${names.length - 2} more` : names.join(' and ')}
                onClick={() => navigate('/practice/general-studies')}
            />
        </Section>
    );
}

function ShortSessions({ leeches, tried }: { leeches: number; tried: boolean }) {
    const quickTest = useQuickTest();
    const limits = useLimits();
    return (
        <Section rows title="Short on time?">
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
