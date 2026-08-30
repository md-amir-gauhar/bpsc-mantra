import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { ArrowLeft, Clock, GraduationCap, Play, Sparkles, Target, Timer } from 'lucide-react';
import { toast } from 'sonner';
import type { AttemptMode } from '@mantra/shared';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Badge, Button, Card, CardBody, Skeleton } from '@/components/ui';

const MODES: { value: AttemptMode; title: string; body: string; icon: typeof Play }[] = [
    {
        value: 'exam',
        title: 'Exam mode',
        body: 'Timed, no answers shown until you submit. Palette, marking, auto-submit.',
        icon: Timer,
    },
    {
        value: 'practice',
        title: 'Practice mode',
        body: 'Instant feedback and explanations after every question. No clock.',
        icon: GraduationCap,
    },
];

export function TestDetailPage() {
    const { id = '' } = useParams();
    const navigate = useNavigate();
    const [mode, setMode] = useState<AttemptMode>('exam');

    const { data, isLoading } = useQuery({ queryKey: ['test', id], queryFn: () => api.tests.get(id) });

    const start = useMutation({
        mutationFn: () => api.attempts.start({ testId: id, mode }),
        onSuccess: ({ attempt }) => navigate(`/attempt/${attempt.id}`),
        onError: (error) => toast.error(error instanceof Error ? error.message : 'Could not start'),
    });

    if (isLoading) return <Skeleton className="h-96" />;
    if (!data) return null;

    const { test } = data;
    const usable =
        test.kind === 'smart'
            ? Math.min(test.availableQuestions, test.filter?.limit ?? 25)
            : test.questionCount;

    return (
        <div className="mx-auto max-w-3xl space-y-6">
            <Button variant="ghost" size="sm" onClick={() => navigate('/tests')}>
                <ArrowLeft className="h-4 w-4" /> All tests
            </Button>

            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
                <Card className="overflow-hidden">
                    <div className="bg-gradient-to-br from-brand-600/15 to-transparent px-6 py-7">
                        <Badge tone={test.kind === 'smart' ? 'brand' : 'neutral'}>
                            {test.kind === 'smart' ? (
                                <>
                                    <Sparkles className="h-3 w-3" /> Smart test
                                </>
                            ) : (
                                'Fixed paper'
                            )}
                        </Badge>
                        <h1 className="mt-3 text-[28px] font-bold leading-tight tracking-tight">{test.title}</h1>
                        {test.description && <p className="mt-2 text-sm text-ink-muted">{test.description}</p>}

                        <div className="mt-5 flex flex-wrap gap-x-6 gap-y-3">
                            <Stat label="Questions" value={usable} />
                            <Stat
                                label="Duration"
                                value={test.config.durationMinutes ? `${test.config.durationMinutes} min` : 'Untimed'}
                            />
                            <Stat label="Marks each" value={test.config.marksPerCorrect} />
                            <Stat
                                label="Negative"
                                value={test.config.negativeMarks ? `−${test.config.negativeMarks}` : 'None'}
                            />
                            {test.bestPercentage !== null && (
                                <Stat label="Best" value={`${Math.round(test.bestPercentage)}%`} tone="text-good" />
                            )}
                            <Stat label="Attempts" value={test.attemptCount} />
                        </div>
                    </div>
                </Card>
            </motion.div>

            {test.kind === 'smart' && (
                <Card className="flex items-center gap-3 border-aqua/25 bg-aqua/[0.05] p-4">
                    <Target className="h-4 w-4 shrink-0 text-aqua" />
                    <p className="text-[13px] text-ink-muted">
                        This test rebuilds itself each attempt.{' '}
                        <span className="font-medium text-ink">{test.availableQuestions}</span> questions currently
                        match its filter, and {usable} will be drawn.
                    </p>
                </Card>
            )}

            <div>
                <h2 className="mb-3 text-[13px] font-semibold uppercase tracking-wide text-ink-faint">
                    How do you want to practise?
                </h2>
                <div className="grid gap-3 sm:grid-cols-2">
                    {MODES.map(({ value, title, body, icon: Icon }) => (
                        <button
                            key={value}
                            type="button"
                            onClick={() => setMode(value)}
                            className={cn(
                                'rounded-card border p-4 text-left transition-all',
                                mode === value
                                    ? 'border-brand-500/50 bg-brand-500/8'
                                    : 'border-line-soft hover:border-line hover:bg-white/2',
                            )}
                        >
                            <div className="flex items-center gap-2.5">
                                <span
                                    className={cn(
                                        'grid h-8 w-8 place-items-center rounded-lg',
                                        mode === value ? 'bg-brand-500/20 text-brand-300' : 'bg-white/5 text-ink-muted',
                                    )}
                                >
                                    <Icon className="h-4 w-4" />
                                </span>
                                <span className="text-[14px] font-semibold">{title}</span>
                            </div>
                            <p className="mt-2 text-[12px] leading-relaxed text-ink-faint">{body}</p>
                        </button>
                    ))}
                </div>
            </div>

            <Card>
                <CardBody className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-2 text-[13px] text-ink-muted">
                        <Clock className="h-4 w-4" />
                        {mode === 'exam' && test.config.durationMinutes
                            ? `You'll have ${test.config.durationMinutes} minutes. The paper auto-submits when time runs out.`
                            : 'Take as long as you need — every answer still updates your review schedule.'}
                    </div>
                    <Button size="lg" loading={start.isPending} disabled={usable === 0} onClick={() => start.mutate()}>
                        <Play className="h-4 w-4" /> Start {mode === 'exam' ? 'exam' : 'practice'}
                    </Button>
                </CardBody>
            </Card>
        </div>
    );
}

function Stat({ label, value, tone }: { label: string; value: string | number; tone?: string }) {
    return (
        <div>
            <p className={cn('num text-[20px] font-bold leading-none', tone)}>{value}</p>
            <p className="mt-1 text-[11px] uppercase tracking-wide text-ink-faint">{label}</p>
        </div>
    );
}
