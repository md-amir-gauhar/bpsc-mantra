import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, BrainCircuit, Check, PartyPopper, Sparkles, X, Zap } from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { ReviewQueueQuestion } from '@/lib/types';
import { Badge, Button, Card, CardBody, EmptyState, Progress, Skeleton } from '@/components/ui';

interface Feedback {
    isCorrect: boolean;
    correctKey: string;
    intervalLabel: string;
}

const STATE_TONE = {
    new: { tone: 'aqua', label: 'New' },
    learning: { tone: 'warn', label: 'Learning' },
    review: { tone: 'good', label: 'Review' },
    leech: { tone: 'bad', label: 'Leech' },
} as const;

export function ReviewPage() {
    const navigate = useNavigate();
    const queryClient = useQueryClient();

    const { data, isLoading, refetch } = useQuery({
        queryKey: ['review-queue'],
        queryFn: () => api.reviews.queue(),
        staleTime: 0,
    });

    const [index, setIndex] = useState(0);
    const [selected, setSelected] = useState<string | null>(null);
    const [feedback, setFeedback] = useState<Feedback | null>(null);
    const [tally, setTally] = useState({ correct: 0, wrong: 0 });
    const shownAt = useRef(Date.now());

    const queue = data?.questions ?? [];
    const current: ReviewQueueQuestion | undefined = queue[index];

    useEffect(() => {
        shownAt.current = Date.now();
    }, [index]);

    const grade = useMutation({
        mutationFn: (key: string) =>
            api.reviews.grade({
                questionId: current!.id,
                selectedKey: key,
                timeSpentMs: Date.now() - shownAt.current,
            }),
        onSuccess: (result) => {
            setFeedback({
                isCorrect: result.isCorrect,
                correctKey: result.correctKey,
                intervalLabel: result.recorded?.intervalLabel ?? '',
            });
            setTally((current) => ({
                correct: current.correct + (result.isCorrect ? 1 : 0),
                wrong: current.wrong + (result.isCorrect ? 0 : 1),
            }));
        },
    });

    const answer = useCallback(
        (key: string) => {
            if (feedback || grade.isPending) return;
            setSelected(key);
            grade.mutate(key);
        },
        [feedback, grade],
    );

    const next = useCallback(() => {
        setSelected(null);
        setFeedback(null);
        setIndex((current) => current + 1);
        void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    }, [queryClient]);

    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.target instanceof HTMLInputElement) return;
            const key = event.key.toLowerCase();
            if (feedback && (key === ' ' || key === 'enter' || key === 'n')) {
                event.preventDefault();
                next();
                return;
            }
            if (/^[1-6]$/.test(key)) {
                const option = current?.options[Number(key) - 1];
                if (option) answer(option.key);
            } else if (/^[a-f]$/.test(key)) {
                const option = current?.options.find((o) => o.key.toLowerCase() === key);
                if (option) answer(option.key);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [current, feedback, answer, next]);

    if (isLoading) return <Skeleton className="h-[420px]" />;

    if (!queue.length) {
        return (
            <EmptyState
                icon={<PartyPopper className="h-5 w-5" />}
                title="Nothing due right now"
                description="Your schedule is clear. Add more questions or run a random drill to stay sharp."
                action={
                    <div className="flex gap-2">
                        <Button variant="secondary" onClick={() => navigate('/import')}>
                            Import more
                        </Button>
                        <Button onClick={() => navigate('/tests')}>Browse tests</Button>
                    </div>
                }
            />
        );
    }

    if (index >= queue.length) {
        const total = tally.correct + tally.wrong;
        return (
            <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }}>
                <Card className="mx-auto max-w-md overflow-hidden text-center">
                    <div className="bg-gradient-to-br from-brand-600/20 to-transparent px-6 py-9">
                        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand-500/15 text-brand-300">
                            <Sparkles className="h-6 w-6" />
                        </div>
                        <h2 className="mt-4 text-xl font-bold tracking-tight">Session complete</h2>
                        <p className="mt-1.5 text-[13px] text-ink-muted">
                            {tally.correct} of {total} recalled correctly
                        </p>
                    </div>
                    <CardBody className="space-y-3">
                        <Progress value={total ? tally.correct / total : 0} tone="good" />
                        <div className="flex gap-2">
                            <Button
                                variant="secondary"
                                className="flex-1"
                                onClick={() => {
                                    setIndex(0);
                                    setTally({ correct: 0, wrong: 0 });
                                    void refetch();
                                }}
                            >
                                Load more
                            </Button>
                            <Button className="flex-1" onClick={() => navigate('/')}>
                                Dashboard
                            </Button>
                        </div>
                    </CardBody>
                </Card>
            </motion.div>
        );
    }

    if (!current) return null;

    const stateMeta = STATE_TONE[current.reviewState];

    return (
        <div className="mx-auto max-w-2xl space-y-5">
            <header className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                    <div className="grid h-9 w-9 place-items-center rounded-xl bg-brand-500/12 text-brand-300">
                        <BrainCircuit className="h-4 w-4" />
                    </div>
                    <div>
                        <p className="text-[15px] font-semibold">Review session</p>
                        <p className="num text-[12px] text-ink-faint">
                            {index + 1} of {queue.length}
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <Badge tone="good">{tally.correct}</Badge>
                    <Badge tone="bad">{tally.wrong}</Badge>
                </div>
            </header>

            <Progress value={index / queue.length} />

            <AnimatePresence mode="wait">
                <motion.div
                    key={current.id}
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -16 }}
                    transition={{ duration: 0.18 }}
                >
                    <Card>
                        <CardBody className="space-y-5">
                            <div className="flex items-center gap-2">
                                <Badge tone={stateMeta.tone}>{stateMeta.label}</Badge>
                                {current.intervalDays > 0 && (
                                    <span className="text-[12px] text-ink-faint">
                                        last interval {current.intervalDays}d
                                    </span>
                                )}
                            </div>

                            <p className="text-[17px] font-medium leading-[1.6]">{current.stem}</p>

                            <div className="space-y-2.5">
                                {current.options.map((option, optionIndex) => {
                                    const isCorrect = feedback && option.key === feedback.correctKey;
                                    const isWrongPick = feedback && option.key === selected && !feedback.isCorrect;
                                    return (
                                        <button
                                            key={option.key}
                                            type="button"
                                            disabled={Boolean(feedback)}
                                            onClick={() => answer(option.key)}
                                            className={cn(
                                                'group flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition-all',
                                                isCorrect && 'border-good/45 bg-good/8',
                                                isWrongPick && 'border-bad/45 bg-bad/8',
                                                !feedback && selected === option.key && 'border-brand-500/60 bg-brand-500/10',
                                                !feedback &&
                                                selected !== option.key &&
                                                'border-line-soft hover:border-brand-500/35 hover:bg-white/3',
                                                feedback && !isCorrect && !isWrongPick && 'border-line-soft opacity-55',
                                            )}
                                        >
                                            <span
                                                className={cn(
                                                    'num grid h-6 w-6 shrink-0 place-items-center rounded-md text-[12px] font-bold',
                                                    isCorrect && 'bg-good text-canvas',
                                                    isWrongPick && 'bg-bad text-canvas',
                                                    !feedback && 'bg-white/6 text-ink-muted group-hover:bg-white/10',
                                                    feedback && !isCorrect && !isWrongPick && 'bg-white/6 text-ink-muted',
                                                )}
                                            >
                                                {option.key}
                                            </span>
                                            <span className="min-w-0 flex-1 text-[14px] leading-relaxed">{option.text}</span>
                                            <span className="mt-0.5 hidden text-[10px] text-ink-faint sm:block">
                                                {optionIndex + 1}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>

                            <AnimatePresence>
                                {feedback && (
                                    <motion.div
                                        initial={{ opacity: 0, height: 0 }}
                                        animate={{ opacity: 1, height: 'auto' }}
                                        className="space-y-3 overflow-hidden"
                                    >
                                        <div
                                            className={cn(
                                                'flex items-center gap-2 rounded-xl border px-4 py-3 text-[13px] font-medium',
                                                feedback.isCorrect
                                                    ? 'border-good/25 bg-good/8 text-good'
                                                    : 'border-bad/25 bg-bad/8 text-bad',
                                            )}
                                        >
                                            {feedback.isCorrect ? <Check className="h-4 w-4" /> : <X className="h-4 w-4" />}
                                            {feedback.isCorrect ? 'Correct' : `Answer is ${feedback.correctKey}`}
                                            {feedback.intervalLabel && (
                                                <span className="ml-auto flex items-center gap-1 text-[12px] font-normal opacity-80">
                                                    <Zap className="h-3 w-3" /> next in {feedback.intervalLabel}
                                                </span>
                                            )}
                                        </div>

                                        {current.explanation && (
                                            <div className="rounded-xl border border-line-soft bg-elevated/50 px-4 py-3">
                                                <p className="text-[13px] leading-relaxed text-ink-muted">{current.explanation}</p>
                                            </div>
                                        )}

                                        <Button className="w-full" onClick={next}>
                                            Next question <ArrowRight className="h-4 w-4" />
                                        </Button>
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </CardBody>
                    </Card>
                </motion.div>
            </AnimatePresence>

            <p className="text-center text-[11px] text-ink-faint">
                Press 1-4 to answer, Space for the next question.
            </p>
        </div>
    );
}
