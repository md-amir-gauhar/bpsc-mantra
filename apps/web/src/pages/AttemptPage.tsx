import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import {
    ArrowLeft,
    ArrowRight,
    Check,
    Clock,
    Flag,
    Grid3x3,
    LogOut,
    X,
} from 'lucide-react';
import { toast } from 'sonner';
import { NOT_ATTEMPTED } from '@mantra/shared';
import { api } from '@/lib/api';
import { cn, formatClock, formatMarks, plural } from '@/lib/utils';
import type { PlayableQuestion } from '@/lib/types';
import { BookmarkButton } from '@/components/BookmarkButton';
import { Button, Modal, Progress } from '@/components/ui';

interface AnswerState {
    selectedKey: string | null;
    timeSpentMs: number;
    markedForReview: boolean;
    guessed: boolean;
}

const EMPTY: AnswerState = { selectedKey: null, timeSpentMs: 0, markedForReview: false, guessed: false };

/** Longer than this on one question means the learner walked away. The API refuses times over three hours. */
const MAX_VISIT_MS = 10 * 60_000;

/** Shorter than this and the question only flashed past. */
const MIN_VISIT_MS = 250;

function timeOnQuestion(since: number) {
    const elapsed = Date.now() - since;
    return elapsed < MIN_VISIT_MS ? 0 : Math.min(elapsed, MAX_VISIT_MS);
}

export function AttemptPage() {
    const { id = '' } = useParams();
    const navigate = useNavigate();
    const queryClient = useQueryClient();

    const { data, isLoading, error } = useQuery({
        queryKey: ['attempt', id],
        queryFn: () => api.attempts.get(id),
        staleTime: Infinity,
        retry: false,
    });

    const [index, setIndex] = useState(0);
    const [answers, setAnswers] = useState<Record<string, AnswerState>>({});
    const [paletteOpen, setPaletteOpen] = useState(false);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [revealed, setRevealed] = useState<Record<string, boolean>>({});
    const [now, setNow] = useState(() => Date.now());

    const enteredAt = useRef(Date.now());
    const startedAt = useRef(Date.now());
    const hydrated = useRef(false);

    const attempt = data?.attempt;
    const questions = useMemo(() => data?.questions ?? [], [data]);
    const current = questions[index];
    const practiceMode = attempt?.mode !== 'exam';
    /** What a blank costs. When it costs something, the paper offers "Not attempted". */
    const blankMarks = practiceMode ? 0 : (attempt?.config.blankMarks ?? 0);
    const options = useMemo((): AnswerOption[] => {
        if (!current || !blankMarks) return current?.options ?? [];
        const letter = current.options.some((option) => option.key === 'E') ? '–' : 'E';
        return [...current.options, { key: NOT_ATTEMPTED, text: 'Not attempted', letter }];
    }, [current, blankMarks]);

    // Hydrate saved answers exactly once so autosave never fights the server.
    useEffect(() => {
        if (!data || hydrated.current) return;
        hydrated.current = true;
        startedAt.current = new Date(data.attempt.startedAt).getTime();
        const restored: Record<string, AnswerState> = {};
        for (const answer of data.answers) {
            restored[answer.questionId] = {
                selectedKey: answer.selectedKey,
                timeSpentMs: answer.timeSpentMs,
                markedForReview: answer.markedForReview,
                guessed: answer.guessed,
            };
        }
        setAnswers(restored);
        if (data.attempt.mode !== 'exam') {
            // The answer has been shown, so it stays locked after a break.
            setRevealed(
                Object.fromEntries(
                    data.answers.filter((a) => a.selectedKey).map((a) => [a.questionId, true]),
                ),
            );
        }
        const firstUnanswered = data.questions.findIndex((q) => !restored[q.id]?.selectedKey);
        setIndex(firstUnanswered === -1 ? 0 : firstUnanswered);
    }, [data]);

    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, []);

    const deadline = attempt?.config.durationMinutes
        ? startedAt.current + attempt.config.durationMinutes * 60_000
        : null;
    const remaining = deadline ? deadline - now : null;

    const flushTime = useCallback(
        (questionId: string | undefined) => {
            if (!questionId) return;
            const elapsed = timeOnQuestion(enteredAt.current);
            enteredAt.current = Date.now();
            // Reading the explanation is not time spent answering.
            if (!elapsed || revealed[questionId]) return;
            setAnswers((current) => ({
                ...current,
                [questionId]: {
                    ...(current[questionId] ?? EMPTY),
                    timeSpentMs: (current[questionId]?.timeSpentMs ?? 0) + elapsed,
                },
            }));
        },
        [revealed],
    );

    const goTo = useCallback(
        (next: number) => {
            flushTime(current?.id);
            setIndex(Math.min(Math.max(next, 0), questions.length - 1));
            setPaletteOpen(false);
        },
        [current?.id, flushTime, questions.length],
    );

    const select = useCallback(
        (key: string) => {
            if (!current || revealed[current.id]) return;
            setAnswers((state) => ({
                ...state,
                [current.id]: { ...(state[current.id] ?? EMPTY), selectedKey: key },
            }));
            if (practiceMode) {
                flushTime(current.id);
                setRevealed((state) => ({ ...state, [current.id]: true }));
            }
        },
        [current, practiceMode, revealed, flushTime],
    );

    const toggleMark = useCallback(() => {
        if (!current) return;
        setAnswers((state) => ({
            ...state,
            [current.id]: {
                ...(state[current.id] ?? EMPTY),
                markedForReview: !(state[current.id]?.markedForReview ?? false),
            },
        }));
    }, [current]);

    const sync = useMutation({
        mutationFn: (payload: unknown[]) => api.attempts.sync(id, payload),
    });

    // Debounced autosave — a refresh or dead battery costs at most a few seconds.
    useEffect(() => {
        if (!hydrated.current || attempt?.state !== 'in_progress') return;
        const handle = setTimeout(() => {
            const payload = Object.entries(answers).map(([questionId, answer]) => ({
                questionId,
                selectedKey: answer.selectedKey,
                timeSpentMs: Math.round(answer.timeSpentMs),
                markedForReview: answer.markedForReview,
                guessed: answer.guessed,
            }));
            if (payload.length) sync.mutate(payload);
        }, 3000);
        return () => clearTimeout(handle);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [answers, attempt?.state]);

    /** Every answer, including the time spent on the question still open. */
    const collect = () =>
        questions.map((question) => {
            const answer = answers[question.id] ?? EMPTY;
            const open = question.id === current?.id && !revealed[question.id];
            return {
                questionId: question.id,
                selectedKey: answer.selectedKey,
                timeSpentMs: Math.round(answer.timeSpentMs + (open ? timeOnQuestion(enteredAt.current) : 0)),
                markedForReview: answer.markedForReview,
                guessed: answer.guessed,
            };
        });

    const submit = useMutation({
        mutationFn: () => {
            const payload = collect();
            // Practice can be finished another day, so its time is time on questions, not the clock.
            const durationMs = practiceMode
                ? payload.reduce((sum, answer) => sum + answer.timeSpentMs, 0)
                : Math.min(Date.now(), deadline ?? Infinity) - startedAt.current;
            return api.attempts.submit(id, { answers: payload, durationMs });
        },
        onSuccess: () => {
            void queryClient.invalidateQueries();
            navigate(`/attempt/${id}/result`, { replace: true });
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : 'Could not submit'),
    });

    const finishLater = useMutation({
        mutationFn: () => api.attempts.sync(id, collect().filter((answer) => answer.selectedKey)),
        onSuccess: () => {
            queryClient.removeQueries({ queryKey: ['attempt', id] });
            void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
            navigate('/');
        },
        onError: () => toast.error('Could not save your answers. Check your connection and try again.'),
    });

    // Auto-submit the moment the clock runs out.
    useEffect(() => {
        if (remaining !== null && remaining <= 0 && attempt?.state === 'in_progress' && !submit.isPending) {
            toast.info("Time's up — submitting your paper");
            submit.mutate();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [remaining, attempt?.state]);

    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
            const key = event.key.toLowerCase();

            if (/^[1-6]$/.test(key)) {
                const option = options[Number(key) - 1];
                if (option) select(option.key);
            } else if (/^[a-f]$/.test(key)) {
                const option = options.find((o) => letterOf(o).toLowerCase() === key);
                if (option) select(option.key);
            } else if (key === 'arrowright' || key === 'n') {
                goTo(index + 1);
            } else if (key === 'arrowleft' || key === 'p') {
                goTo(index - 1);
            } else if (key === 'm' && !practiceMode) {
                toggleMark();
            } else if (key === 'g') {
                setPaletteOpen((open) => !open);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [options, index, goTo, select, toggleMark, practiceMode]);

    // Until saved answers are in place, a tap could overwrite one.
    if (isLoading || (data && !hydrated.current)) {
        return (
            <div className="grid min-h-dvh place-items-center">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-brand border-t-transparent" />
            </div>
        );
    }

    if (error || !attempt || !current) {
        return (
            <div className="grid min-h-dvh place-items-center px-6 text-center">
                <div>
                    <p className="text-lg font-semibold">This attempt isn't available</p>
                    <Button className="mt-4" variant="secondary" onClick={() => navigate('/tests')}>
                        Back to tests
                    </Button>
                </div>
            </div>
        );
    }

    if (attempt.state === 'submitted') {
        navigate(`/attempt/${id}/result`, { replace: true });
        return null;
    }

    const chosen = questions.filter((q) => answers[q.id]?.selectedKey).length;
    const declined = questions.filter((q) => answers[q.id]?.selectedKey === NOT_ATTEMPTED).length;
    const answered = chosen - declined;
    const blank = questions.length - chosen;
    const marked = questions.filter((q) => answers[q.id]?.markedForReview).length;
    const answer = answers[current.id] ?? EMPTY;
    const showFeedback = practiceMode && revealed[current.id] && current.correctKey;

    return (
        <div className="flex min-h-dvh flex-col">
            <header className="sticky top-0 z-30 border-b border-line-soft bg-surface">
                <div className="mx-auto flex w-full max-w-5xl items-center gap-3 px-4 py-3">
                    <Button variant="ghost" size="icon" onClick={() => setConfirmOpen(true)} aria-label="Exit">
                        <LogOut className="h-4 w-4" />
                    </Button>

                    <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-semibold">{attempt.testTitle}</p>
                        <p className="num truncate text-[12px] text-ink-faint">
                            {answered}/{questions.length}
                            <span className={cn(remaining !== null && 'hidden sm:inline')}> answered</span>
                            {marked > 0 && <span className="hidden sm:inline"> · {marked} marked</span>}
                        </p>
                    </div>

                    {remaining !== null && (
                        <div
                            className={cn(
                                'num flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[13px] font-semibold tabular-nums',
                                remaining < 60_000
                                    ? 'animate-pulse border-bad/40 bg-bad/10 text-bad'
                                    : remaining < 300_000
                                        ? 'border-accent/30 bg-accent/10 text-warn'
                                        : 'border-line-soft bg-elevated text-ink-muted',
                            )}
                        >
                            <Clock className="h-3.5 w-3.5" />
                            {formatClock(Math.max(0, remaining))}
                        </div>
                    )}

                    <Button variant="secondary" size="sm" aria-label="Question palette" onClick={() => setPaletteOpen(true)}>
                        <Grid3x3 className="h-4 w-4" />
                        <span className="hidden sm:inline">Palette</span>
                    </Button>
                    <Button size="sm" onClick={() => setConfirmOpen(true)}>
                        {practiceMode ? 'Finish' : 'Submit'}
                    </Button>
                </div>
                <Progress value={chosen / questions.length} className="h-[3px] rounded-none" />
            </header>

            <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-8">
                <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                        key={current.id}
                        initial={{ opacity: 0, x: 16 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -16 }}
                        transition={{ duration: 0.18 }}
                        className="flex-1"
                    >
                        <div className="mb-4 flex items-center justify-between">
                            <span className="num shrink-0 text-[13px] font-semibold text-ink-faint">
                                Question {index + 1}
                                <span className="text-ink-faint"> / {questions.length}</span>
                            </span>
                            <div className="flex gap-2">
                                {!practiceMode && (
                                    <button
                                        type="button"
                                        onClick={toggleMark}
                                        className={cn(
                                            'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[12px] transition-colors',
                                            answer.markedForReview
                                                ? 'border-accent/40 bg-accent/10 text-warn'
                                                : 'border-line bg-surface text-ink-muted hover:border-ink-faint/50 hover:bg-raised hover:text-ink',
                                        )}
                                    >
                                        <Flag className="h-3.5 w-3.5" />
                                        {answer.markedForReview ? 'Marked' : 'Mark'}
                                            {!answer.markedForReview && <span className="hidden sm:inline">for review</span>}
                                    </button>
                                )}
                                <BookmarkButton question={current} />
                            </div>
                        </div>

                        <p className="text-[17px] font-medium leading-[1.6]">{current.stem}</p>

                        <div className="mt-6 space-y-2.5">
                            {options.map((option, optionIndex) => (
                                <OptionRow
                                    key={option.key}
                                    option={option}
                                    index={optionIndex}
                                    selected={answer.selectedKey === option.key}
                                    state={
                                        showFeedback
                                            ? option.key === current.correctKey
                                                ? 'correct'
                                                : answer.selectedKey === option.key
                                                    ? 'wrong'
                                                    : 'idle'
                                            : 'idle'
                                    }
                                    onSelect={() => select(option.key)}
                                />
                            ))}
                        </div>

                        {showFeedback && (
                            <motion.div
                                initial={{ opacity: 0, y: 8 }}
                                animate={{ opacity: 1, y: 0 }}
                                className={cn(
                                    'mt-5 rounded-xl border p-4',
                                    answer.selectedKey === current.correctKey
                                        ? 'border-good/25 bg-good/8'
                                        : 'border-bad/25 bg-bad/8',
                                )}
                            >
                                <p className="flex items-center gap-2 text-[13px] font-semibold">
                                    {answer.selectedKey === current.correctKey ? (
                                        <>
                                            <Check className="h-4 w-4 text-good" /> Correct
                                        </>
                                    ) : (
                                        <>
                                            <X className="h-4 w-4 text-bad" /> Answer is {current.correctKey}
                                        </>
                                    )}
                                </p>
                                {current.explanation && (
                                    <p className="mt-2 text-[13px] leading-relaxed text-ink-muted">{current.explanation}</p>
                                )}
                            </motion.div>
                        )}
                    </motion.div>
                </AnimatePresence>

                <div className="mt-8 flex items-center justify-between gap-3 border-t border-line-soft pt-5">
                    <Button variant="secondary" onClick={() => goTo(index - 1)} disabled={index === 0}>
                        <ArrowLeft className="h-4 w-4" /> Previous
                    </Button>

                    <span className="hidden text-[12px] text-ink-faint sm:block">
                        Keys <Kbd>1-4</Kbd> answer · <Kbd>N</Kbd>/<Kbd>P</Kbd> move ·{' '}
                        {!practiceMode && (
                            <>
                                <Kbd>M</Kbd> mark ·{' '}
                            </>
                        )}
                        <Kbd>G</Kbd> palette
                    </span>

                    {index === questions.length - 1 ? (
                        <Button onClick={() => setConfirmOpen(true)}>
                            Finish <Check className="h-4 w-4" />
                        </Button>
                    ) : (
                        <Button onClick={() => goTo(index + 1)}>
                            Next <ArrowRight className="h-4 w-4" />
                        </Button>
                    )}
                </div>
            </main>

            <Modal open={paletteOpen} onClose={() => setPaletteOpen(false)} title="Question palette" size="lg">
                <div className="mb-4 flex flex-wrap gap-3 text-[12px] text-ink-muted">
                    <LegendDot className="bg-good/25 border-good/50" label="Answered" />
                    {!practiceMode && <LegendDot className="rounded-full border-accent bg-accent" label="Marked" />}
                    {blankMarks > 0 && <LegendDot className="bg-ink/20 border-ink-faint" label="Not attempted" />}
                    <LegendDot className="bg-ink/5 border-line" label={blankMarks > 0 ? 'Blank' : 'Not answered'} />
                </div>
                <div className="grid grid-cols-8 gap-2 sm:grid-cols-10">
                    {questions.map((question, questionIndex) => {
                        const state = answers[question.id];
                        return (
                            <button
                                key={question.id}
                                type="button"
                                onClick={() => goTo(questionIndex)}
                                className={cn(
                                    'num relative grid h-10 place-items-center rounded-lg border text-[13px] font-semibold transition-colors hover:border-brand',
                                    questionIndex === index && 'ring-2 ring-brand ring-offset-2 ring-offset-surface',
                                    state?.selectedKey === NOT_ATTEMPTED
                                        ? 'border-ink-faint bg-ink/20 text-ink'
                                        : state?.selectedKey
                                            ? 'border-good/50 bg-good/20 text-good'
                                            : 'border-line bg-ink/5 text-ink-muted',
                                )}
                            >
                                {questionIndex + 1}
                                {state?.markedForReview && (
                                    <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-surface bg-accent">
                                        <span className="sr-only">, marked for review</span>
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>
            </Modal>

            <Modal
                open={confirmOpen}
                onClose={() => setConfirmOpen(false)}
                title={practiceMode ? 'Finish this session?' : 'Submit this paper?'}
                description={
                    blank === 0
                        ? declined > 0
                            ? 'No question is blank.'
                            : 'Every question is answered.'
                        : blankMarks > 0
                            ? `${plural(blank, 'question')} left blank, and each one costs ${formatMarks(blankMarks)} mark. Choose "Not attempted" to skip without losing marks.`
                            : `${plural(blank, 'question')} left unanswered.${practiceMode ? ' They will not count as wrong.' : ''}`
                }
            >
                <div className={cn('grid gap-3 text-center', practiceMode ? 'grid-cols-2' : 'grid-cols-3')}>
                    <MiniStat value={answered} label="Answered" tone="text-good" />
                    {blankMarks > 0 && <MiniStat value={declined} label="Not attempted" tone="text-ink-muted" />}
                    <MiniStat
                        value={blank}
                        label={blankMarks > 0 ? 'Blank' : 'Skipped'}
                        tone={blankMarks > 0 && blank > 0 ? 'text-bad' : 'text-ink-muted'}
                    />
                    {!practiceMode && !blankMarks && <MiniStat value={marked} label="Marked" tone="text-warn" />}
                </div>
                <div className="mt-6 flex justify-end gap-2">
                    {practiceMode ? (
                        <Button variant="secondary" loading={finishLater.isPending} onClick={() => finishLater.mutate()}>
                            Finish later
                        </Button>
                    ) : blankMarks > 0 && blank > 0 ? (
                        <Button
                            variant="secondary"
                            onClick={() => {
                                setConfirmOpen(false);
                                goTo(questions.findIndex((q) => !answers[q.id]?.selectedKey));
                            }}
                        >
                            Go to blanks
                        </Button>
                    ) : (
                        <Button variant="ghost" onClick={() => setConfirmOpen(false)}>
                            Keep going
                        </Button>
                    )}
                    <Button loading={submit.isPending} onClick={() => submit.mutate()}>
                        {practiceMode ? 'Finish' : 'Submit paper'}
                    </Button>
                </div>
            </Modal>
        </div>
    );
}

/** `letter` is set when the printed letter is not the stored key. */
type AnswerOption = { key: string; text: string; letter?: string };
const letterOf = (option: AnswerOption) => option.letter ?? option.key;

function OptionRow({
    option,
    index,
    selected,
    state,
    onSelect,
}: {
    option: AnswerOption;
    index: number;
    selected: boolean;
    state: 'idle' | 'correct' | 'wrong';
    onSelect: () => void;
}) {
    return (
        <button
            type="button"
            onClick={onSelect}
            className={cn(
                'group flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition-all',
                state === 'correct' && 'border-good/45 bg-good/8',
                state === 'wrong' && 'border-bad/45 bg-bad/8',
                state === 'idle' && selected && 'border-brand/60 bg-brand/10',
                state === 'idle' && !selected && 'border-line bg-surface hover:border-brand hover:bg-brand/5',
            )}
        >
            <span
                className={cn(
                    'num grid h-6 w-6 shrink-0 place-items-center rounded-md text-[12px] font-bold transition-colors',
                    state === 'correct' && 'bg-good text-white',
                    state === 'wrong' && 'bg-bad text-white',
                    state === 'idle' && selected && 'bg-brand text-white',
                    state === 'idle' && !selected && 'bg-ink/5 text-ink-muted group-hover:bg-brand/12 group-hover:text-brand-strong',
                )}
            >
                {letterOf(option)}
            </span>
            <span className="min-w-0 flex-1 text-[14px] leading-relaxed">{option.text}</span>
            <span className="mt-0.5 hidden shrink-0 text-[12px] text-ink-faint sm:block">{index + 1}</span>
        </button>
    );
}

function Kbd({ children }: { children: React.ReactNode }) {
    return (
        <kbd className="rounded border border-line-soft bg-elevated px-1 py-0.5 font-mono text-[12px] text-ink-muted">
            {children}
        </kbd>
    );
}

function LegendDot({ className, label }: { className: string; label: string }) {
    return (
        <span className="flex items-center gap-1.5">
            <span className={cn('h-3 w-3 rounded border', className)} />
            {label}
        </span>
    );
}

function MiniStat({ value, label, tone }: { value: number; label: string; tone: string }) {
    return (
        <div className="rounded-xl border border-line-soft bg-elevated/60 py-3">
            <p className={cn('num text-2xl font-bold', tone)}>{value}</p>
            <p className="mt-0.5 text-[12px] text-ink-faint">{label}</p>
        </div>
    );
}
