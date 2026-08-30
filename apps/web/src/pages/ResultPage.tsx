import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { ArrowLeft, CheckCircle2, CircleSlash, Clock, RotateCcw, Target, XCircle } from 'lucide-react';
import { api } from '@/lib/api';
import { useQuickTest } from '@/lib/useQuickTest';
import { cn, formatMs, pct } from '@/lib/utils';
import { Badge, Button, Card, CardBody, Segmented, Skeleton } from '@/components/ui';

type Filter = 'all' | 'wrong' | 'skipped' | 'marked';

export function ResultPage() {
    const { id = '' } = useParams();
    const navigate = useNavigate();
    const quickTest = useQuickTest();
    const [filter, setFilter] = useState<Filter>('all');

    const { data, isLoading } = useQuery({
        queryKey: ['attempt-result', id],
        queryFn: () => api.attempts.result(id),
    });

    const visible = useMemo(() => {
        const questions = data?.questions ?? [];
        if (filter === 'wrong') return questions.filter((q) => q.isCorrect === false);
        if (filter === 'skipped') return questions.filter((q) => q.selectedKey === null);
        if (filter === 'marked') return questions.filter((q) => q.markedForReview);
        return questions;
    }, [data, filter]);

    if (isLoading) return <Skeleton className="h-96" />;
    if (!data) return null;

    const { attempt, questions } = data;
    const wrongIds = questions.filter((q) => q.isCorrect === false).map((q) => q.id);
    const grade =
        attempt.percentage >= 75 ? 'good' : attempt.percentage >= 45 ? 'warn' : ('bad' as const);

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between gap-3">
                <Button variant="ghost" size="sm" onClick={() => navigate('/tests')}>
                    <ArrowLeft className="h-4 w-4" /> Tests
                </Button>
                {attempt.testId && (
                    <Button variant="secondary" size="sm" onClick={() => navigate(`/tests/${attempt.testId}`)}>
                        <RotateCcw className="h-4 w-4" /> Retake
                    </Button>
                )}
            </div>

            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
                <Card className="overflow-hidden">
                    <div
                        className={cn(
                            'px-6 py-7',
                            grade === 'good' && 'bg-gradient-to-br from-good/12 to-transparent',
                            grade === 'warn' && 'bg-gradient-to-br from-warn/12 to-transparent',
                            grade === 'bad' && 'bg-gradient-to-br from-bad/12 to-transparent',
                        )}
                    >
                        <p className="text-[13px] text-ink-muted">{attempt.testTitle}</p>
                        <div className="mt-2 flex flex-wrap items-end gap-x-6 gap-y-3">
                            <div>
                                <p
                                    className={cn(
                                        'num text-[52px] font-extrabold leading-none tracking-tight',
                                        grade === 'good' && 'text-good',
                                        grade === 'warn' && 'text-warn',
                                        grade === 'bad' && 'text-bad',
                                    )}
                                >
                                    {attempt.score}
                                    <span className="text-[24px] font-semibold text-ink-faint">/{attempt.maxScore}</span>
                                </p>
                                <p className="mt-1.5 text-[13px] text-ink-muted">
                                    {Math.round(attempt.percentage)}% score · {pct(attempt.accuracy)} accuracy
                                </p>
                            </div>

                            <div className="flex flex-wrap gap-2">
                                <Badge tone="good">
                                    <CheckCircle2 className="h-3 w-3" /> {attempt.correctCount} correct
                                </Badge>
                                <Badge tone="bad">
                                    <XCircle className="h-3 w-3" /> {attempt.wrongCount} wrong
                                </Badge>
                                <Badge>
                                    <CircleSlash className="h-3 w-3" /> {attempt.skippedCount} skipped
                                </Badge>
                                <Badge tone="aqua">
                                    <Clock className="h-3 w-3" /> {formatMs(attempt.durationMs)}
                                </Badge>
                            </div>
                        </div>
                    </div>
                </Card>
            </motion.div>

            {wrongIds.length > 0 && (
                <Card className="flex flex-wrap items-center justify-between gap-4 border-brand-500/25 bg-brand-500/[0.05] p-4">
                    <div className="flex items-center gap-3">
                        <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-500/15 text-brand-300">
                            <Target className="h-4 w-4" />
                        </div>
                        <div>
                            <p className="text-sm font-semibold">Turn these {wrongIds.length} mistakes into a drill</p>
                            <p className="text-[13px] text-ink-muted">
                                They're already scheduled for review — this just brings them forward.
                            </p>
                        </div>
                    </div>
                    <Button
                        size="sm"
                        loading={quickTest.isPending}
                        onClick={() =>
                            quickTest.mutate({
                                title: `Mistakes · ${attempt.testTitle}`,
                                filter: { status: 'wrong', order: 'accuracy', limit: Math.min(wrongIds.length, 50) },
                            })
                        }
                    >
                        Drill mistakes
                    </Button>
                </Card>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-[15px] font-semibold">Solutions</h2>
                <Segmented<Filter>
                    value={filter}
                    onChange={setFilter}
                    options={[
                        { value: 'all', label: `All ${questions.length}` },
                        { value: 'wrong', label: `Wrong ${attempt.wrongCount}` },
                        { value: 'skipped', label: `Skipped ${attempt.skippedCount}` },
                        { value: 'marked', label: 'Marked' },
                    ]}
                />
            </div>

            <div className="space-y-3">
                {visible.map((question, index) => (
                    <Card key={question.id}>
                        <CardBody className="space-y-4">
                            <div className="flex items-start gap-3">
                                <span
                                    className={cn(
                                        'num mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md text-[11px] font-bold',
                                        question.isCorrect === true && 'bg-good/15 text-good',
                                        question.isCorrect === false && 'bg-bad/15 text-bad',
                                        question.isCorrect === null && 'bg-white/6 text-ink-faint',
                                    )}
                                >
                                    {index + 1}
                                </span>
                                <p className="flex-1 text-[15px] font-medium leading-relaxed">{question.stem}</p>
                                <span className="num shrink-0 text-[11px] text-ink-faint">
                                    {formatMs(question.timeSpentMs)}
                                </span>
                            </div>

                            <div className="grid gap-2 sm:grid-cols-2">
                                {question.options.map((option) => {
                                    const isCorrect = option.key === question.correctKey;
                                    const isPicked = option.key === question.selectedKey;
                                    return (
                                        <div
                                            key={option.key}
                                            className={cn(
                                                'flex items-start gap-2.5 rounded-lg border px-3 py-2 text-[13px]',
                                                isCorrect && 'border-good/40 bg-good/8 text-good',
                                                !isCorrect && isPicked && 'border-bad/40 bg-bad/8 text-bad',
                                                !isCorrect && !isPicked && 'border-line-soft text-ink-muted',
                                            )}
                                        >
                                            <span className="num font-bold">{option.key}</span>
                                            <span className="min-w-0 flex-1 leading-relaxed">{option.text}</span>
                                            {isCorrect && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                                            {!isCorrect && isPicked && <XCircle className="h-4 w-4 shrink-0" />}
                                        </div>
                                    );
                                })}
                            </div>

                            {question.explanation && (
                                <div className="rounded-lg border border-line-soft bg-elevated/50 px-3.5 py-3">
                                    <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-faint">
                                        Explanation
                                    </p>
                                    <p className="mt-1.5 text-[13px] leading-relaxed text-ink-muted">{question.explanation}</p>
                                </div>
                            )}
                        </CardBody>
                    </Card>
                ))}

                {!visible.length && (
                    <p className="py-12 text-center text-[13px] text-ink-faint">Nothing in this filter.</p>
                )}
            </div>

            <p className="pb-4 text-center text-[12px] text-ink-faint">
                Every question here is now on your review schedule.{' '}
                <Link to="/review" className="text-brand-300 hover:text-brand-200">
                    Go to review
                </Link>
            </p>
        </div>
    );
}
