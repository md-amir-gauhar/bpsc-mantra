import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CONFIDENCES } from '@mantra/shared';
import { api, ApiError } from '@/lib/api';
import type { Confidence, RevisionQuestion } from '@/lib/types';
import { plural } from '@/lib/utils';
import { BookmarkButton } from '@/components/BookmarkButton';
import { Reveal } from '@/components/Motion';
import { ProNote } from '@/components/Pro';
import { Explanation, Options, QuestionNote, QuestionScreen, Stem } from '@/components/Question';
import { Button, EmptyState, LoadError, PageTitle, Progress, Skeleton } from '@/components/ui';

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
    const { data, error, isLoading, refetch } = useQuery({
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

    const active = !finished ? queue[index] : undefined;
    if (active) {
        return (
            <Question
                key={active.id}
                question={active}
                position={index + 1}
                total={queue.length}
                onClose={close}
                onDone={onDone}
            />
        );
    }

    return (
        <main className="mx-auto w-full max-w-[720px] px-4 py-6 lg:py-12">
            {isLoading ? (
                <div className="space-y-3">
                    <Skeleton className="h-6 w-40" />
                    <Skeleton className="h-24" />
                    <Skeleton className="h-60" />
                </div>
            ) : error instanceof ApiError && error.status === 402 ? (
                <>
                    <ProNote title="You have done today's free revision" body={FREE_DONE} />
                    <BackButton onClick={close} />
                </>
            ) : error ? (
                <>
                    <LoadError title="Could not load your revision" error={error} onRetry={() => void refetch()} />
                    <BackButton onClick={close} />
                </>
            ) : !queue.length ? (
                <EmptyState
                    title="Nothing is due"
                    description="You are up to date here."
                    action={<Button onClick={close}>Back to Revise</Button>}
                />
            ) : (
                <Finished
                    tally={tally}
                    scope={{ topic, priority: params.has('priority') }}
                    onContinue={() => {
                        setIndex(0);
                        setTally({ correct: 0, wrong: 0, tomorrow: 0 });
                        setRound((r) => r + 1);
                    }}
                />
            )}
        </main>
    );
}

function BackButton({ onClick }: { onClick: () => void }) {
    return (
        <Button variant="ghost" className="mt-3" onClick={onClick}>
            Back to Revise
        </Button>
    );
}

function Question({
    question,
    position,
    total,
    onClose,
    onDone,
}: {
    question: RevisionQuestion;
    position: number;
    total: number;
    onClose: () => void;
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
            toast.error('Could not save that answer. Check your internet and try again.');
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
        <QuestionScreen
            onClose={onClose}
            closeLabel="Close"
            questionId={question.id}
            position={position}
            progress={(position - 1) / total}
            progressFrom={Math.max(0, position - 2) / total}
            header={
                <>
                    <p className="min-w-0 flex-1 truncate font-semibold">Revise</p>
                    <p className="num pr-1 text-ink-muted">
                        {position} of {total}
                    </p>
                </>
            }
            footer={
                <div className="flex min-h-[92px] items-center px-4 py-2.5">
                    {!selected ? (
                        <p className="text-ink-muted">Choose the answer you remember.</p>
                    ) : isRight ? (
                        <Reveal className="w-full">
                            <fieldset disabled={isPending}>
                                <legend className="mb-1.5 font-semibold">Right. How sure were you?</legend>
                                <div className="grid grid-cols-3 gap-2">
                                    {CONFIDENCES.map((confidence) => (
                                        <button
                                            key={confidence}
                                            type="button"
                                            onClick={() => rate(confidence)}
                                            className="min-h-14 rounded border border-edge px-1 leading-tight hover:bg-raised disabled:opacity-45"
                                        >
                                            <span className="block font-semibold">{RATING_LABEL[confidence]}</span>
                                            <span className="num block text-sm text-ink-muted">
                                                {returnsIn(question.nextDays[confidence])}
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            </fieldset>
                        </Reveal>
                    ) : (
                        <Reveal className="flex w-full items-center justify-between gap-3">
                            <p className="text-[15px] leading-snug">
                                {isError ? (
                                    <>
                                        <b className="text-warn">Not saved yet.</b> Check your internet.
                                    </>
                                ) : (
                                    <>
                                        <b className="text-bad">Wrong.</b> This returns tomorrow.
                                    </>
                                )}
                            </p>
                            <Button onClick={next} loading={isPending} className="shrink-0">
                                {isError ? 'Save again' : 'Next'}
                            </Button>
                        </Reveal>
                    )}
                </div>
            }
        >
            <div className="mb-3 flex min-h-11 items-center justify-between gap-2">
                <p className="min-w-0 text-sm text-ink-muted">
                    {[...new Set([question.subject, question.topic])].filter(Boolean).join(', ')}
                </p>
                <div className="-mr-2">
                    <BookmarkButton question={question} />
                </div>
            </div>
            <Stem>{question.stem}</Stem>
            <Options
                options={question.options}
                selected={selected}
                correctKey={selected ? question.correctKey : undefined}
                onSelect={answer}
            />
            <p className="sr-only" role="status">
                {selected && (isRight ? 'Right.' : `Wrong. The answer is ${question.correctKey}.`)}
            </p>
            {selected && (
                <Reveal>
                    <Explanation>{question.explanation}</Explanation>
                    <p className="mt-4 text-sm text-ink-muted">Why you are seeing this: {question.reason}</p>
                    <div className="-ml-3 mt-2 [&>div]:ml-3 [&>p]:mb-1 [&>p]:ml-3">
                        <QuestionNote questionId={question.id} note={question.note} />
                    </div>
                </Reveal>
            )}
            <p className="mt-6 hidden text-sm text-ink-muted lg:block">
                Keys: 1 to {question.options.length} to answer, then 1 to 3 to say how sure you were.
            </p>
        </QuestionScreen>
    );
}

/** Longer gaps are spread by a few days so a big set does not all return at once. */
function returnsIn(days: number): string {
    return `${days >= 10 ? 'about' : 'in'} ${plural(days, 'day')}`;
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
        <>
            <PageTitle>Revision done</PageTitle>
            <p className="mt-2 text-[17px]">
                You got {tally.correct} of {total} right.
                {tally.tomorrow > 0 && ` ${tally.tomorrow} ${tally.tomorrow === 1 ? 'comes' : 'come'} back tomorrow.`}
            </p>
            <Progress from={0} value={total ? tally.correct / total : 0} className="mt-4" />
            {freeDone && (
                <p className="mt-5 text-ink-muted">
                    That is today's free revision. {FREE_DONE}{' '}
                    <Link to="/plans" className="font-semibold text-brand underline-offset-4 hover:text-brand-strong hover:underline">
                        See what Pro includes
                    </Link>
                </p>
            )}
            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
                {left > 0 && (
                    <Button onClick={onContinue}>
                        Continue, {left} more due
                    </Button>
                )}
                <Button variant={left > 0 ? 'secondary' : 'primary'} onClick={() => navigate('/')}>
                    Home
                </Button>
                <Button variant="ghost" onClick={() => navigate('/review')}>
                    Back to Revise
                </Button>
            </div>
        </>
    );
}
