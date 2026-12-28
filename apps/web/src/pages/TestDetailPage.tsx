import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Clock, GraduationCap, Play, Sparkles, Target, Timer } from 'lucide-react';
import type { AttemptMode } from '@mantra/shared';
import { api } from '@/lib/api';
import { useLimits } from '@/lib/useMe';
import { useStartAttempt } from '@/lib/useStartAttempt';
import { cn, formatMarks } from '@/lib/utils';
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
    const limits = useLimits();
    const [chosen, setMode] = useState<AttemptMode | null>(null);
    const mode = chosen ?? (limits ? 'practice' : 'exam');

    const { data, isLoading } = useQuery({ queryKey: ['test', id], queryFn: () => api.tests.get(id) });

    const start = useStartAttempt();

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

            <Card className="overflow-hidden">
                <div className="px-6 py-7">
                    <Badge tone={test.kind === 'smart' ? 'brand' : 'neutral'}>
                        {test.kind === 'smart' ? (
                            <>
                                <Sparkles className="h-3 w-3" /> Custom test
                            </>
                        ) : (
                            'Fixed paper'
                        )}
                    </Badge>
                    <h1 className="mt-3 text-[28px] font-bold leading-tight tracking-tight text-navy">{test.title}</h1>
                    {test.description && <p className="mt-2 text-sm text-ink-muted [overflow-wrap:anywhere]">{test.description}</p>}

                    <div className="mt-5 flex flex-wrap gap-x-6 gap-y-3">
                        <Stat label="Questions" value={usable} />
                        <Stat
                            label="Duration"
                            value={test.config.durationMinutes ? `${test.config.durationMinutes} min` : 'Untimed'}
                        />
                        <Stat label="Marks each" value={test.config.marksPerCorrect} />
                        <Stat
                            label="Wrong answer"
                            value={test.config.negativeMarks ? `−${formatMarks(test.config.negativeMarks)}` : 'No loss'}
                        />
                        <Stat
                            label="Left blank"
                            value={test.config.blankMarks ? `−${formatMarks(test.config.blankMarks)}` : 'No loss'}
                        />
                        {test.bestPercentage !== null && (
                            <Stat label="Best" value={`${Math.round(test.bestPercentage)}%`} tone="text-good" />
                        )}
                        <Stat label="Attempts" value={test.attemptCount} />
                    </div>
                </div>
            </Card>

            {test.kind === 'smart' && (
                <Card className="flex items-center gap-3 border-brand/25 bg-brand/5 p-4">
                    <Target className="h-4 w-4 shrink-0 text-brand" />
                    <p className="text-[13px] text-ink-muted">
                        Each attempt draws a fresh set.{' '}
                        <span className="font-medium text-ink">{test.availableQuestions}</span> questions currently
                        match its filter, and {usable} will be drawn.
                    </p>
                </Card>
            )}

            <div>
                <h2 className="mb-3 text-[13px] font-semibold text-ink-faint">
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
                                    ? 'border-brand bg-brand/8'
                                    : 'border-line bg-surface hover:border-brand hover:bg-brand/5',
                            )}
                        >
                            <div className="flex items-center gap-2.5">
                                <span
                                    className={cn(
                                        'grid h-8 w-8 place-items-center rounded-lg',
                                        mode === value ? 'bg-brand/20 text-brand' : 'bg-ink/5 text-ink-muted',
                                    )}
                                >
                                    <Icon className="h-4 w-4" />
                                </span>
                                <span className="text-[14px] font-semibold">{title}</span>
                                {limits && value === 'exam' && <Badge tone="brand">Pro</Badge>}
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
                            ? `You'll have ${test.config.durationMinutes} minutes. The paper is submitted when time is up.${test.config.blankMarks ? ' To skip a question without losing marks, choose "Not attempted".' : ''}`
                            : 'Take as long as you need — every answer still updates your revision schedule.'}
                    </div>
                    <Button size="lg" loading={start.isPending} disabled={usable === 0} onClick={() => start.mutate({ testId: id, mode })}>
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
            <p className="mt-1 text-[12px] text-ink-faint">{label}</p>
        </div>
    );
}
