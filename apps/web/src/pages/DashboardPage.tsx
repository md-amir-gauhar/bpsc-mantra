import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Library, Upload } from 'lucide-react';
import { MONTH_NAMES } from '@mantra/shared';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { api } from '@/lib/api';
import { useQuickTest } from '@/lib/useQuickTest';
import { useMe } from '@/lib/useMe';
import { relativeDay } from '@/components/Heatmap';
import { Badge, Button, Card, EmptyState, Skeleton } from '@/components/ui';

const NEW_SET_SIZE = 20;

export function DashboardPage() {
    const navigate = useNavigate();
    const quickTest = useQuickTest();
    const isAdmin = useMe().data?.user.isAdmin;

    const { data, isLoading, error } = useQuery({ queryKey: ['dashboard'], queryFn: api.stats.dashboard });

    if (isLoading) return <DashboardSkeleton />;
    if (!data) return <EmptyState title="Could not load your plan" description={error?.message} />;

    const daysToExam = data.user.examDate
        ? differenceInCalendarDays(parseISO(data.user.examDate), new Date())
        : null;
    const context = [
        daysToExam !== null && daysToExam >= 0 && `${plural(daysToExam, 'day')} to your exam`,
        data.user.streak > 0 && `${data.user.streak}-day streak`,
    ].filter(Boolean);

    const { dueNow, newCards, leeches } = data.review;
    const newCount = Math.min(newCards, NEW_SET_SIZE);
    const answered = data.today.questionsAnswered;
    const goal = Math.max(data.user.dailyGoal, 1);
    const dueMagazines = data.magazines.filter((magazine) => magazine.due && magazine.questionCount > 0).slice(0, 6);

    return (
        <div className="space-y-8">
            <header>
                <h1 className="text-[26px] font-bold tracking-tight text-navy">
                    {greeting()}, {data.user.displayName?.split(' ')[0] ?? 'aspirant'}
                </h1>
                {context.length > 0 && <p className="mt-1 text-ink-muted">{context.join(', ')}</p>}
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
                    <section className="rounded-2xl bg-navy px-5 py-6 text-white sm:px-7" aria-label="Today's plan">
                        <div className="flex items-baseline justify-between gap-4">
                            <h2 className="text-lg font-semibold">Today's plan</h2>
                            <p className="num text-[13px] text-white/75">
                                {answered >= goal ? `Goal met, ${answered} answered` : `${answered} of ${goal} answered`}
                            </p>
                        </div>
                        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/15">
                            <div
                                className="h-full rounded-full bg-white"
                                style={{ width: `${Math.min(100, (answered / goal) * 100)}%` }}
                            />
                        </div>

                        <div className="mt-3 divide-y divide-white/15">
                            {dueNow > 0 && (
                                <PlanStep
                                    title={`Revise ${plural(dueNow, 'due question')}`}
                                    detail="These come first. New questions follow once they are done."
                                >
                                    <Button variant="accent" onClick={() => navigate('/review')}>
                                        Start revision
                                    </Button>
                                </PlanStep>
                            )}
                            {newCount > 0 && (
                                <PlanStep
                                    title={`Practise ${plural(newCount, 'new question')}`}
                                    detail={`${newCards} you have not tried yet`}
                                >
                                    <Button
                                        variant={dueNow > 0 ? 'onNavy' : 'accent'}
                                        disabled={quickTest.isPending}
                                        onClick={() =>
                                            quickTest.mutate({
                                                title: 'New questions',
                                                filter: { status: 'unattempted', limit: newCount },
                                            })
                                        }
                                    >
                                        Practise
                                    </Button>
                                </PlanStep>
                            )}
                            {dueNow === 0 && newCount === 0 && (
                                <PlanStep title="Nothing is due today" detail="A timed test is a good use of the day.">
                                    <Button variant="accent" onClick={() => navigate('/tests')}>
                                        Choose a test
                                    </Button>
                                </PlanStep>
                            )}
                        </div>
                    </section>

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

                    <section>
                        <h2 className="mb-3 text-[15px] font-semibold text-navy">Short sessions</h2>
                        <Card className="divide-y divide-line-soft">
                            <Drill
                                title="Fix your mistakes"
                                detail="Up to 20 questions you have missed, weakest first"
                                disabled={data.bank.attempted === 0 || quickTest.isPending}
                                onClick={() =>
                                    quickTest.mutate({
                                        title: 'Mistakes drill',
                                        filter: { status: 'wrong', order: 'accuracy', limit: 20 },
                                    })
                                }
                            />
                            {leeches > 0 && (
                                <Drill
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
                            <Drill
                                title="Random 25"
                                detail="25 mixed questions in 25 minutes"
                                disabled={quickTest.isPending}
                                onClick={() =>
                                    quickTest.mutate({
                                        title: 'Random 25',
                                        filter: { status: 'all', order: 'random', limit: 25 },
                                        mode: 'exam',
                                        durationMinutes: 25,
                                    })
                                }
                            />
                        </Card>
                    </section>

                    {dueMagazines.length > 0 && (
                        <section>
                            <div className="mb-3 flex items-center justify-between">
                                <h2 className="text-[15px] font-semibold text-navy">Current affairs to revisit</h2>
                                <Link
                                    to="/practice/current-affairs"
                                    className="text-[13px] font-semibold text-brand underline-offset-4 hover:text-brand-strong hover:underline"
                                >
                                    All months
                                </Link>
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                                {dueMagazines.map((magazine) => (
                                    <Card key={magazine.id} className="flex flex-col p-4">
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <p className="truncate text-[14px] font-semibold">{magazine.title}</p>
                                                <p className="mt-0.5 text-[12px] text-ink-faint">
                                                    {MONTH_NAMES[magazine.month - 1]} {magazine.year},{' '}
                                                    {plural(magazine.questionCount, 'question')}
                                                </p>
                                            </div>
                                            <Badge tone="warn">Due</Badge>
                                        </div>
                                        <div className="mt-3 flex justify-end gap-2">
                                            {magazine.wrongCount > 0 && (
                                                <Button
                                                    size="sm"
                                                    variant="secondary"
                                                    disabled={quickTest.isPending}
                                                    onClick={() =>
                                                        quickTest.mutate({
                                                            title: `${magazine.title} · Missed`,
                                                            filter: { magazineIds: [magazine.id], status: 'wrong', limit: 300 },
                                                        })
                                                    }
                                                >
                                                    Missed only
                                                </Button>
                                            )}
                                            <Button
                                                size="sm"
                                                variant="secondary"
                                                disabled={quickTest.isPending}
                                                onClick={() =>
                                                    quickTest.mutate({
                                                        title: `${magazine.title} · Full`,
                                                        filter: { magazineIds: [magazine.id], status: 'all', limit: 300 },
                                                    })
                                                }
                                            >
                                                Full month
                                            </Button>
                                        </div>
                                    </Card>
                                ))}
                            </div>
                        </section>
                    )}
                </>
            )}
        </div>
    );
}

function greeting(): string {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
}

function plural(count: number, noun: string): string {
    return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

function PlanStep({ title, detail, children }: { title: string; detail: string; children: ReactNode }) {
    return (
        <div className="flex flex-col gap-3 py-4 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
            <div>
                <p className="font-semibold">{title}</p>
                <p className="mt-0.5 text-[13px] text-white/75">{detail}</p>
            </div>
            {children}
        </div>
    );
}

function Drill({
    title,
    detail,
    onClick,
    disabled,
}: {
    title: string;
    detail: string;
    onClick: () => void;
    disabled?: boolean;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            className="group flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-raised disabled:pointer-events-none disabled:opacity-45"
        >
            <span>
                <span className="block text-sm font-semibold">{title}</span>
                <span className="block text-[13px] text-ink-muted">{detail}</span>
            </span>
            <ArrowRight className="h-4 w-4 shrink-0 text-ink-faint group-hover:text-brand" />
        </button>
    );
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
