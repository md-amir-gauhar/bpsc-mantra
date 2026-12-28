import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CalendarCheck, Check, X } from 'lucide-react';
import { toast } from 'sonner';
import { CONFIDENCES } from '@mantra/shared';
import { api, ApiError } from '@/lib/api';
import type { Confidence, RevisionQuestion } from '@/lib/types';
import { cn, plural } from '@/lib/utils';
import { BookmarkButton } from '@/components/BookmarkButton';
import { ProNote } from '@/components/Pro';
import { Button, EmptyState, Progress, Skeleton, Textarea } from '@/components/ui';

const RATING_LABEL: Record<Confidence, string> = { guessed: 'Guessed', unsure: 'Unsure', sure: 'Sure' };

const FREE_DONE = 'More opens at midnight. With Pro you can revise everything that is due.';

export function RevisionSessionPage() {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const [params] = useSearchParams();
    const topic = params.get('topic');
    const scope = topic ? `?topic=${encodeURIComponent(topic)}` : params.has('priority') ? '?priority=1' : '';

    const [round, setRound] = useState(0);
    const [index, setIndex] = useState(0);
    const [tally, setTally] = useState({ correct: 0, wrong: 0, tomorrow: 0 });

    // A session is a fixed list: never refetched under the learner, never reused.
    const { data, error, isLoading } = useQuery({
        queryKey: ['review-queue', scope, round],
        queryFn: () => api.reviews.queue(scope),
        staleTime: Infinity,
        gcTime: 0,
    });
    const queue = data?.questions ?? [];
    const finished = Boolean(data) && index >= queue.length;

    useEffect(
        () => () => {
            for (const key of ['dashboard', 'review-summary', 'forecast', 'retention']) {
                void queryClient.invalidateQueries({ queryKey: [key] });
            }
        },
        [queryClient],
    );

    const close = () => navigate('/review');
    const onDone = useCallback((isCorrect: boolean, intervalDays: number | undefined) => {
        setTally((t) => ({
            correct: t.correct + (isCorrect ? 1 : 0),
            wrong: t.wrong + (isCorrect ? 0 : 1),
            tomorrow: t.tomorrow + (intervalDays === 1 ? 1 : 0),
        }));
        setIndex((i) => i + 1);
        window.scrollTo(0, 0);
    }, []);

    return (
        <div className="flex min-h-dvh flex-col">
            <header className="border-b border-line-soft bg-surface">
                <div className="mx-auto flex max-w-2xl items-center justify-between px-3 py-2.5">
                    <Button variant="ghost" size="sm" onClick={close}>
                        <X className="h-4 w-4" /> Close
                    </Button>
                    <p className="num pr-3 text-[13px] text-ink-muted">
                        {queue.length > 0 && !finished && `${index + 1} of ${queue.length}`}
                    </p>
                </div>
                <Progress value={queue.length ? index / queue.length : 0} className="h-1 rounded-none" />
            </header>

            <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-5 pt-7">
                {isLoading ? (
                    <Skeleton className="h-96" />
                ) : error instanceof ApiError && error.status === 402 ? (
                    <ProNote title="You have done today's free revision" body={FREE_DONE} />
                ) : error ? (
                    <EmptyState
                        title="Could not load your revision"
                        description="Check your connection, then start again from Smart Revision."
                        action={<Button onClick={close}>Back to Smart Revision</Button>}
                    />
                ) : !queue.length ? (
                    <EmptyState
                        icon={<CalendarCheck className="h-5 w-5" />}
                        title="Nothing is due"
                        description="You are up to date here."
                        action={<Button onClick={close}>Back to Smart Revision</Button>}
                    />
                ) : finished ? (
                    <Finished
                        tally={tally}
                        scope={{ topic, priority: params.has('priority') }}
                        onContinue={() => {
                            setIndex(0);
                            setTally({ correct: 0, wrong: 0, tomorrow: 0 });
                            setRound((r) => r + 1);
                        }}
                    />
                ) : (
                    <Question key={queue[index]!.id} question={queue[index]!} onDone={onDone} />
                )}
            </main>
        </div>
    );
}

function Question({
    question,
    onDone,
}: {
    question: RevisionQuestion;
    onDone: (isCorrect: boolean, intervalDays: number | undefined) => void;
}) {
    const [selected, setSelected] = useState<string | null>(null);
    const shownAt = useRef(Date.now());
    const timeSpentMs = useRef(0);
    // Set at once, unlike `isPending`, so a double tap cannot save the answer twice.
    const saving = useRef(false);

    const isRight = selected === question.correctKey;

    const { mutate, isPending, isError, data } = useMutation({
        mutationFn: ({ key, confidence }: { key: string; confidence?: Confidence }) =>
            api.reviews.grade({ questionId: question.id, selectedKey: key, timeSpentMs: timeSpentMs.current, confidence }),
        onSuccess: (result, { confidence }) => {
            // A rating is the last step. After a miss the learner still needs time to read.
            if (confidence) onDone(true, result.recorded?.intervalDays);
        },
        onError: () => {
            saving.current = false;
            toast.error('Could not save that answer. Check your connection and try again.');
        },
    });

    const save = useCallback(
        (key: string, confidence?: Confidence) => {
            if (saving.current) return;
            saving.current = true;
            mutate({ key, confidence });
        },
        [mutate],
    );

    const answer = useCallback(
        (key: string) => {
            if (selected) return;
            timeSpentMs.current = Math.min(Date.now() - shownAt.current, 30 * 60_000);
            setSelected(key);
            if (key !== question.correctKey) save(key);
        },
        [selected, question.correctKey, save],
    );

    const rate = useCallback(
        (confidence: Confidence) => {
            if (selected) save(selected, confidence);
        },
        [selected, save],
    );

    const next = useCallback(() => {
        if (!selected || isPending) return;
        if (isError) save(selected);
        else onDone(false, data?.recorded?.intervalDays);
    }, [selected, isPending, isError, save, onDone, data]);

    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            const target = event.target as HTMLElement;
            // A held key must not answer the question and then rate it too.
            if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || target.closest('textarea, input')) return;
            const key = event.key.toLowerCase();
            if (!selected) {
                const option = question.options.find((o, i) => key === String(i + 1) || key === o.key.toLowerCase());
                if (option) answer(option.key);
            } else if (isRight) {
                const confidence = CONFIDENCES[Number(key) - 1];
                if (confidence) rate(confidence);
            } else if ((key === ' ' || key === 'enter') && !target.closest('button')) {
                event.preventDefault();
                next();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [question, selected, isRight, answer, rate, next]);

    return (
        <>
            <div className="flex-1 pb-8">
                {(question.topic || question.subject) && (
                    <p className="mb-2 text-[13px] text-ink-muted">
                        {[...new Set([question.subject, question.topic])].filter(Boolean).join(', ')}
                    </p>
                )}
                <h1 className="whitespace-pre-line text-[18px] font-semibold leading-[1.55] text-navy">{question.stem}</h1>

                <div className="mt-5 space-y-2.5">
                    {question.options.map((option) => {
                        const correct = selected !== null && option.key === question.correctKey;
                        const wrongPick = option.key === selected && !correct;
                        return (
                            <button
                                key={option.key}
                                type="button"
                                disabled={selected !== null}
                                onClick={() => answer(option.key)}
                                className={cn(
                                    'group flex w-full items-start gap-3 rounded-xl border bg-surface p-3.5 text-left transition-colors',
                                    selected === null && 'border-line hover:border-brand hover:bg-brand/5',
                                    correct && 'border-good/45 bg-good/8',
                                    wrongPick && 'border-bad/45 bg-bad/8',
                                    selected !== null && !correct && !wrongPick && 'border-line-soft',
                                )}
                            >
                                <span
                                    className={cn(
                                        'num grid h-6 w-6 shrink-0 place-items-center rounded-md text-[12px] font-bold',
                                        correct && 'bg-good text-white',
                                        wrongPick && 'bg-bad text-white',
                                        !correct && !wrongPick && 'bg-ink/5 text-ink-muted',
                                        selected === null && 'group-hover:bg-brand/12 group-hover:text-brand-strong',
                                    )}
                                >
                                    {option.key}
                                </span>
                                <span className="min-w-0 flex-1 text-[15px] leading-relaxed">{option.text}</span>
                                {correct && <Check className="mt-0.5 h-5 w-5 shrink-0 text-good" aria-label="Right answer" />}
                                {wrongPick && <X className="mt-0.5 h-5 w-5 shrink-0 text-bad" aria-label="Your answer" />}
                            </button>
                        );
                    })}
                </div>

                <p className="sr-only" role="status">
                    {selected && (isRight ? 'Correct.' : `Not right. The answer is ${question.correctKey}.`)}
                </p>

                {selected && (
                    <div className="mt-5 space-y-4 text-[15px] leading-relaxed">
                        {question.explanation && (
                            <p>
                                <b>Why:</b> {question.explanation}
                            </p>
                        )}
                        <Note question={question} />
                        <p className="border-t border-line-soft pt-4 text-[13px] text-ink-muted">
                            Why you are seeing this: {question.reason}
                        </p>
                    </div>
                )}
            </div>

            {selected && (
                <div className="sticky bottom-0 -mx-5 border-t border-line bg-surface px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 sm:rounded-t-2xl sm:border-x">
                    {isRight ? (
                        <fieldset disabled={isPending}>
                            <legend className="mb-3 font-semibold">How sure were you?</legend>
                            <div className="grid grid-cols-3 gap-2.5">
                                {CONFIDENCES.map((confidence) => (
                                    <button
                                        key={confidence}
                                        type="button"
                                        onClick={() => rate(confidence)}
                                        className="rounded-xl border border-line bg-surface px-2 py-2.5 text-center text-[15px] font-semibold transition-colors hover:border-brand hover:bg-brand/5 disabled:opacity-45"
                                    >
                                        {RATING_LABEL[confidence]}
                                        <span className="num mt-0.5 block text-[12px] font-normal text-ink-muted">
                                            {returnsIn(question.nextDays[confidence])}
                                        </span>
                                    </button>
                                ))}
                            </div>
                        </fieldset>
                    ) : (
                        <div className="flex items-center justify-between gap-4">
                            <p className="text-[13px] text-ink-muted">
                                {isError ? 'This answer is not saved yet.' : 'This one comes back tomorrow.'}
                            </p>
                            <Button onClick={next} loading={isPending} className="shrink-0">
                                {isError ? 'Save again' : 'Next question'} <ArrowRight className="h-4 w-4" />
                            </Button>
                        </div>
                    )}
                </div>
            )}

            {!selected && (
                <p className="hidden pb-8 text-center text-[12px] text-ink-faint lg:block">
                    Press 1 to {question.options.length} to answer, then 1 to 3 to say how sure you were.
                </p>
            )}
        </>
    );
}

/** Longer gaps are spread by a few days so a big set does not all return at once. */
function returnsIn(days: number): string {
    return `${days >= 10 ? 'about' : 'in'} ${plural(days, 'day')}`;
}

function Note({ question }: { question: RevisionQuestion }) {
    const [note, setNote] = useState(question.note);
    const [draft, setDraft] = useState<string | null>(null);

    const save = useMutation({
        mutationFn: (body: string) => api.questions.saveNote(question.id, body),
        onSuccess: (result) => {
            setNote(result.note);
            setDraft(null);
        },
        onError: () => toast.error('Could not save your note.'),
    });

    if (draft !== null) {
        return (
            <div className="space-y-2.5">
                <Textarea
                    autoFocus
                    rows={3}
                    maxLength={4000}
                    aria-label="Your note"
                    placeholder="A fact or trick to remember this by"
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                />
                <div className="flex gap-2">
                    <Button size="sm" loading={save.isPending} onClick={() => save.mutate(draft)}>
                        Save note
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
                        Cancel
                    </Button>
                </div>
            </div>
        );
    }

    return (
        <div>
            {note && (
                <p className="whitespace-pre-line">
                    <b>Your note:</b> {note}
                </p>
            )}
            <div className={cn('flex gap-2', note && 'mt-2')}>
                <Button size="sm" variant="outline" onClick={() => setDraft(note ?? '')}>
                    {note ? 'Edit note' : 'Add a note'}
                </Button>
                <BookmarkButton question={question} />
            </div>
        </div>
    );
}

function Finished({
    tally,
    scope,
    onContinue,
}: {
    tally: { correct: number; wrong: number; tomorrow: number };
    scope: { topic: string | null; priority: boolean };
    onContinue: () => void;
}) {
    const navigate = useNavigate();
    // Its own key, so the count is never one cached before the session.
    const { data } = useQuery({ queryKey: ['review-left'], queryFn: api.reviews.summary, staleTime: 0, gcTime: 0 });

    const total = tally.correct + tally.wrong;
    const due = !data
        ? 0
        : scope.topic
            ? (data.topics.find((topic) => (topic.id ?? 'none') === scope.topic)?.due ?? 0)
            : scope.priority
                ? data.priority
                : data.due;
    const freeDone = due > 0 && data?.nextSession === 0;
    const left = freeDone ? 0 : due;

    return (
        <div className="plate rounded-2xl px-6 py-8">
            <h1 className="text-xl font-bold tracking-tight text-navy">Revision done</h1>
            <p className="mt-1 text-ink-muted">
                You got {tally.correct} of {total} right.
                {tally.tomorrow > 0 && ` ${tally.tomorrow} ${tally.tomorrow === 1 ? 'comes' : 'come'} back tomorrow.`}
            </p>
            <Progress value={total ? tally.correct / total : 0} tone="good" className="mt-5" />
            {freeDone && (
                <p className="mt-5 text-sm text-ink-muted">
                    That is today's free revision. {FREE_DONE}{' '}
                    <Link to="/plans" className="font-semibold text-brand underline-offset-4 hover:text-brand-strong hover:underline">
                        See what Pro includes
                    </Link>
                </p>
            )}
            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
                {left > 0 && (
                    <Button variant="accent" onClick={onContinue}>
                        Continue, {left} more due
                    </Button>
                )}
                <Button variant={left > 0 ? 'secondary' : 'primary'} onClick={() => navigate('/')}>
                    Home
                </Button>
                <Button variant="ghost" onClick={() => navigate('/review')}>
                    Smart Revision
                </Button>
            </div>
        </div>
    );
}
