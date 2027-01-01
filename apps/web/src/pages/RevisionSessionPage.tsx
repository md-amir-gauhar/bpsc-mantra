import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CONFIDENCES } from '@mantra/shared';
import { api, ApiError } from '@/lib/api';
import type { Confidence, RevisionQuestion } from '@/lib/types';
import { bringIntoSight, langOf, plural } from '@/lib/utils';
import { BookmarkButton } from '@/components/BookmarkButton';
import { Reveal } from '@/components/Motion';
import { PlainPage } from '@/components/AppShell';
import { PlanNote } from '@/components/PlanOnly';
import { RollingNumber } from '@/components/Numbers';
import { Options, QuestionNote, QuestionScreen, Reason, Stem } from '@/components/Question';
import { QuestionSkeleton } from '@/components/Skeletons';
import { Button, EmptyState, inlineLinkClass, LoadError, Ticket } from '@/components/ui';

const RATING_LABEL: Record<Confidence, string> = { guessed: 'Guessed', unsure: 'Unsure', sure: 'Sure' };

const FREE_DONE = 'More opens at midnight. With a plan for these questions you can revise everything that is due.';

export function RevisionSessionPage() {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const [params] = useSearchParams();
    const topic = params.get('topic');
    const subject = params.get('subject');
    const scope = `?${params}`;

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

    const back = subject ? `/review?subject=${subject}` : '/review';
    const close = () => navigate(back);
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

    if (isLoading) return <QuestionSkeleton />;
    if (error || !queue.length) {
        return (
            <PlainPage title="Revision">
                {error instanceof ApiError && error.status === 402 ? (
                    <>
                        <PlanNote title="You have done today's free revision" body={FREE_DONE} />
                        <BackButton onClick={close} />
                    </>
                ) : error ? (
                    <LoadError
                        title="Could not load your revision"
                        error={error}
                        onRetry={() => void refetch()}
                        more={<BackButton onClick={close} />}
                    />
                ) : (
                    <EmptyState
                        scene="caught-up"
                        title="You are up to date"
                        description="Nothing is due here now. The next questions come back on their own day."
                        action={<Button onClick={close}>Back to Revision</Button>}
                    />
                )}
            </PlainPage>
        );
    }

    return (
        <main className="mx-auto w-full max-w-[752px] px-4 py-6 lg:py-12">
            <Finished
                tally={tally}
                scope={{ subject, topic, priority: params.has('priority') }}
                back={back}
                onContinue={() => {
                    setIndex(0);
                    setTally({ correct: 0, wrong: 0, tomorrow: 0 });
                    setRound((r) => r + 1);
                }}
            />
        </main>
    );
}

function BackButton({ onClick }: { onClick: () => void }) {
    return (
        <Button variant="ghost" onClick={onClick}>
            Back to Revision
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

    // On a small phone the result opens below the fold.
    const result = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (selected) bringIntoSight(result.current);
    }, [selected]);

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
            parts={total}
            verdict={
                selected
                    ? {
                          right: isRight,
                          text: isRight ? 'Right' : `Wrong. It is ${question.correctKey}`,
                          note: isRight ? undefined : 'Comes back tomorrow',
                      }
                    : undefined
            }
            header={
                <p className="num flex shrink-0 px-3 font-semibold md:pr-0" aria-label={`Question ${position} of ${total}`}>
                    <RollingNumber value={position} />/{total}
                </p>
            }
            footer={
                <div className="flex min-h-20 items-center px-4 py-3">
                    {!selected ? (
                        <p className="text-ink-muted">Choose the answer you remember.</p>
                    ) : isRight ? (
                        <Reveal className="w-full">
                            <fieldset disabled={isPending}>
                                <legend className="mb-1.5 font-semibold">How sure were you?</legend>
                                <div className="grid grid-cols-3 gap-2">
                                    {CONFIDENCES.map((confidence) => (
                                        <button
                                            key={confidence}
                                            type="button"
                                            onClick={() => rate(confidence)}
                                            className="min-h-15 rounded-control bg-paper px-1 leading-tight text-on-paper outline-paper disabled:opacity-45"
                                        >
                                            <span className="block font-semibold">{RATING_LABEL[confidence]}</span>
                                            <span className="num block text-sm">
                                                {returnsIn(question.nextDays[confidence])}
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            </fieldset>
                        </Reveal>
                    ) : (
                        <Reveal className="w-full">
                            {isError && (
                                <p role="alert" className="mb-2 text-sm">
                                    <b>Not saved yet.</b> Check your internet.
                                </p>
                            )}
                            <Button variant="paper" onClick={next} loading={isPending} className="w-full">
                                {isError ? 'Save again' : 'Next question'}
                            </Button>
                        </Reveal>
                    )}
                </div>
            }
        >
            <div className="flex min-h-12 items-center justify-between gap-2">
                <p lang={langOf(question.topic ?? question.subject ?? '')} className="min-w-0 text-sm text-ink-muted">
                    {[...new Set([question.subject, question.topic])].filter(Boolean).join(', ')}
                </p>
                <div className="-mr-3">
                    <BookmarkButton iconOnly question={question} />
                </div>
            </div>
            <Stem>{question.stem}</Stem>
            <Options
                options={question.options}
                selected={selected}
                correctKey={selected ? question.correctKey : undefined}
                onSelect={answer}
            />
            <div ref={result} className="scroll-mb-52">
                {selected && (
                    <Reason question={question}>
                        <p className="mb-1 text-sm text-ink-muted">Why you are seeing this: {question.reason}</p>
                        <QuestionNote questionId={question.id} note={question.note} />
                    </Reason>
                )}
            </div>
            <p className="mt-4 hidden text-sm text-ink-muted lg:block">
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
    back,
    onContinue,
}: {
    tally: { correct: number; wrong: number; tomorrow: number };
    scope: { subject: string | null; topic: string | null; priority: boolean };
    back: string;
    onContinue: () => void;
}) {
    const navigate = useNavigate();
    // Its own key, so the count is never one cached before the session.
    const { data } = useQuery({ queryKey: ['review-left'], queryFn: () => api.reviews.summary(scope.subject), staleTime: 0, gcTime: 0 });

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
            <Ticket
                as="h1"
                tone="review"
                title="Revision done"
                count={tally.correct}
                unit={
                    <>
                        of {total}
                        <br />
                        right
                    </>
                }
                facts={[
                    { label: 'Missed', value: tally.wrong },
                    { label: 'Back tomorrow', value: tally.tomorrow },
                    ...(left > 0 ? [{ label: 'Still due', value: left }] : []),
                ]}
            />
            {freeDone && (
                <p className="mt-4 text-ink-muted">
                    That is today's free revision. {FREE_DONE}{' '}
                    <Link to="/plans" className={inlineLinkClass}>
                        See the plans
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
                <Button variant="ghost" onClick={() => navigate(back)}>
                    Back to Revision
                </Button>
            </div>
        </>
    );
}
