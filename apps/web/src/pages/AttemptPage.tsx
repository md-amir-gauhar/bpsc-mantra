import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronLeft, Clock, Eraser, Flag, LayoutGrid, Smartphone, TriangleAlert } from 'lucide-react';
import { NOT_ATTEMPTED } from '@mantra/shared';
import { useAuth } from '@/auth/AuthProvider';
import { api, ApiError } from '@/lib/api';
import {
    forgetAttempt,
    keepAnswers,
    keepPaper,
    keptAnswers,
    keptPaper,
    toPayload,
    type Answers,
    type AnswerState,
    type Paper,
} from '@/lib/attemptStore';
import { useOnline } from '@/lib/pwa';
import type { SavedAnswer } from '@/lib/types';
import { bringIntoSight, cn, formatClock, formatMarks, langOf, plural } from '@/lib/utils';
import { PlainPage } from '@/components/AppShell';
import { BookmarkButton } from '@/components/BookmarkButton';
import { RollingNumber } from '@/components/Numbers';
import { Options, QuestionNote, QuestionScreen, Reason, Stem } from '@/components/Question';
import { countAnswers, Counts, QuestionList } from '@/components/QuestionList';
import { QuestionSkeleton } from '@/components/Skeletons';
import { Button, LoadError, Modal } from '@/components/ui';

const EMPTY: AnswerState = { selectedKey: null, timeSpentMs: 0, markedForReview: false, guessed: false };

/** Longer than this on one question means the learner walked away. The API refuses times over three hours. */
const MAX_VISIT_MS = 10 * 60_000;
/** Shorter than this and the question only flashed past. */
const MIN_VISIT_MS = 250;
const SEND_AFTER_MS = 2000;
const RETRY_MS = 10_000;

/** The server took it already, from another tab or a request whose reply was lost. */
const alreadySubmitted = (error: unknown) => error instanceof ApiError && error.status === 409;

export function AttemptPage() {
    const { id = '' } = useParams();
    const navigate = useNavigate();
    const owner = useAuth().user?.email ?? '';

    const { data, isPending, error, refetch } = useQuery({
        queryKey: ['attempt', id],
        queryFn: async (): Promise<Paper & { saved: SavedAnswer[] | null }> => {
            try {
                const { attempt, questions, answers } = await api.attempts.get(id);
                return { attempt, questions, saved: answers };
            } catch (failure) {
                const kept = failure instanceof ApiError && failure.status < 500 ? null : keptPaper(owner, id);
                if (kept) return { ...kept, saved: null };
                throw failure;
            }
        },
        staleTime: Infinity,
        // Coming back must show the answers saved since, not the ones from the first visit.
        gcTime: 0,
        retry: false,
    });

    if (data?.attempt.state === 'submitted') return <Navigate to={`/attempt/${id}/result`} replace />;
    if (isPending) return <QuestionSkeleton />;
    if (data?.questions.length) return <Player key={id} paper={data} saved={data.saved} owner={owner} />;

    return (
        <PlainPage title="Your set">
            <LoadError
                title="Could not open this set"
                error={error}
                onRetry={() => void refetch()}
                more={
                    <Button variant="secondary" onClick={() => navigate('/')}>
                        Go to Home
                    </Button>
                }
            />
        </PlainPage>
    );
}

type Dialog = 'list' | 'finish' | 'leave';
type Saving = 'saved' | 'saving' | 'phone' | 'failed';

/** Answers the server has, with any it does not have yet on top. */
function restore(saved: SavedAnswer[] | null, kept: ReturnType<typeof keptAnswers>): { answers: Answers; unsent: Set<string> } {
    if (!saved) return { answers: kept?.answers ?? {}, unsent: new Set(kept?.unsent) };
    const answers: Answers = Object.fromEntries(
        saved.map(({ questionId, selectedKey, timeSpentMs, markedForReview, guessed }) => [
            questionId,
            { selectedKey, timeSpentMs, markedForReview, guessed },
        ]),
    );
    for (const questionId of kept?.unsent ?? []) answers[questionId] = kept!.answers[questionId] ?? EMPTY;
    return { answers, unsent: new Set(kept?.unsent) };
}

function Player({ paper, saved, owner }: { paper: Paper; saved: SavedAnswer[] | null; owner: string }) {
    const { attempt, questions } = paper;
    const { id, config } = attempt;
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const online = useOnline();

    const [first] = useState(() => restore(saved, keptAnswers(owner, id)));
    const [answers, setAnswers] = useState(first.answers);
    const [index, setIndex] = useState(() => Math.max(0, questions.findIndex((q) => !first.answers[q.id]?.selectedKey)));
    const [dialog, setDialog] = useState<Dialog | null>(null);
    const [saving, setSaving] = useState<Saving>(first.unsent.size ? 'saving' : 'saved');

    const current = questions[index]!;
    const answer = answers[current.id] ?? EMPTY;
    const timed = attempt.mode === 'exam';
    /** What a blank costs. When it costs something, the paper offers E, "Not attempted". */
    const blankMarks = timed ? (config.blankMarks ?? 0) : 0;
    const skipLetter = current.options.some((option) => option.key === 'E') ? '–' : 'E';
    const startedAt = new Date(attempt.startedAt).getTime();
    const deadline = config.durationMinutes ? startedAt + config.durationMinutes * 60_000 : null;
    const [timeUp, setTimeUp] = useState(() => deadline !== null && Date.now() >= deadline);
    const onTimeUp = useCallback(() => setTimeUp(true), []);
    /** In practice the answer is shown at once, so it can no longer change. */
    const shown = !timed && answer.selectedKey !== null;

    /* ---- Saving: on the phone at once, on the server when it can be reached ---- */

    const latest = useRef(answers);
    latest.current = answers;
    const unsent = useRef(first.unsent);
    const sending = useRef(false);

    useEffect(() => void keepPaper(owner, id, { attempt, questions }), [owner, id, attempt, questions]);

    const send = useCallback(async () => {
        // One at a time, so an older answer can never arrive after a newer one.
        if (sending.current || !unsent.current.size) return;
        sending.current = true;
        const batch = latest.current;
        const ids = [...unsent.current];
        try {
            await api.attempts.sync(id, toPayload(batch, ids));
            for (const questionId of ids) if (latest.current[questionId] === batch[questionId]) unsent.current.delete(questionId);
            keepAnswers(owner, id, latest.current, unsent.current);
            setSaving(unsent.current.size ? 'saving' : 'saved');
        } catch (error) {
            if (alreadySubmitted(error)) void queryClient.invalidateQueries({ queryKey: ['attempt', id] });
            else setSaving(keepAnswers(owner, id, latest.current, unsent.current) ? 'phone' : 'failed');
        } finally {
            sending.current = false;
        }
    }, [id, owner, queryClient]);

    useEffect(() => {
        if (!unsent.current.size) return;
        keepAnswers(owner, id, answers, unsent.current);
        setSaving((now) => (now === 'saved' ? 'saving' : now));
        const timer = setTimeout(() => void send(), SEND_AFTER_MS);
        return () => clearTimeout(timer);
    }, [answers, owner, id, send]);

    // Answers left over from a lost connection, or given while an earlier batch was on its way.
    useEffect(() => {
        if (saving === 'saved') return;
        if (online && saving !== 'saving') void send();
        const timer = setInterval(() => void send(), RETRY_MS);
        return () => clearInterval(timer);
    }, [saving, online, send]);

    const change = useCallback((questionId: string, patch: Partial<AnswerState>, addMs = 0) => {
        unsent.current.add(questionId);
        setAnswers((state) => {
            const before = state[questionId] ?? EMPTY;
            return { ...state, [questionId]: { ...before, ...patch, timeSpentMs: before.timeSpentMs + addMs } };
        });
    }, []);

    /* ---- Answering ---- */

    const enteredAt = useRef(Date.now());
    /** Time on the open question since it was last counted. Reading the explanation is not time spent answering. */
    const visitMs = () => {
        if (shown) return 0;
        const elapsed = Math.min(Date.now(), deadline ?? Infinity) - enteredAt.current;
        return elapsed < MIN_VISIT_MS ? 0 : Math.min(elapsed, MAX_VISIT_MS);
    };

    const goTo = (next: number) => {
        setDialog(null);
        if (next < 0 || next >= questions.length || next === index) return;
        const elapsed = visitMs();
        if (elapsed) change(current.id, {}, elapsed);
        enteredAt.current = Date.now();
        setIndex(next);
        window.scrollTo(0, 0);
    };
    const pick = useRef(goTo);
    pick.current = goTo;
    const onPick = useCallback((next: number) => pick.current(next), []);

    const result = useRef<HTMLDivElement>(null);
    /** Null clears it. */
    const select = (key: string | null) => {
        if (shown || timeUp || key === answer.selectedKey) return;
        change(current.id, { selectedKey: key }, visitMs());
        enteredAt.current = Date.now();
        if (!timed) requestAnimationFrame(() => bringIntoSight(result.current));
    };

    const toggleMark = () => {
        if (!timeUp) change(current.id, { markedForReview: !answer.markedForReview });
    };

    /* ---- Finishing ---- */

    const submit = useMutation({
        mutationFn: async () => {
            const openMs = visitMs();
            const payload = questions.map(({ id: questionId }) => {
                const given = answers[questionId] ?? EMPTY;
                const ms = given.timeSpentMs + (questionId === current.id ? openMs : 0);
                return { questionId, ...given, timeSpentMs: Math.round(ms) };
            });
            // Practice can be finished another day, so its time is time on questions, not the clock.
            const durationMs = timed
                ? Math.min(Date.now(), deadline ?? Infinity) - startedAt
                : payload.reduce((total, given) => total + given.timeSpentMs, 0);
            await api.attempts.submit(id, { answers: payload, durationMs }).catch((error: unknown) => {
                if (!alreadySubmitted(error)) throw error;
            });
        },
        onSuccess: () => {
            unsent.current.clear();
            forgetAttempt(owner, id);
            void queryClient.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] !== 'attempt' });
            navigate(`/attempt/${id}/result`, { replace: true });
        },
    });
    const { mutate: submitNow, isPending: submitting, isError: notSubmitted } = submit;

    // The paper goes in the moment the clock runs out, or as soon after as there is a connection.
    useEffect(() => {
        if (!timeUp || submitting) return;
        if (!notSubmitted) return submitNow();
        const timer = setTimeout(submitNow, online ? RETRY_MS / 2 : RETRY_MS);
        return () => clearTimeout(timer);
    }, [timeUp, submitting, notSubmitted, online, submitNow]);

    const leave = () => {
        void send().finally(() => queryClient.invalidateQueries({ queryKey: ['dashboard'] }));
        navigate('/');
    };

    /* ---- Keyboard ---- */

    const onKey = useRef<(event: KeyboardEvent) => void>(undefined);
    onKey.current = (event) => {
        if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
        if (event.metaKey || event.ctrlKey || event.altKey || timeUp) return;
        const key = event.key.toLowerCase();
        if (key === 'g') return setDialog((open) => (open ? null : 'list'));
        if (dialog) return;
        const keys = [...current.options.map((option) => option.key), ...(blankMarks > 0 ? [NOT_ATTEMPTED] : [])];
        if (/^[1-6]$/.test(key)) {
            const chosen = keys[Number(key) - 1];
            if (chosen) select(chosen);
        } else if (/^[a-f]$/.test(key)) {
            const own = current.options.find((option) => option.key.toLowerCase() === key);
            if (own) select(own.key);
            else if (key === 'e' && blankMarks > 0) select(NOT_ATTEMPTED);
        } else if (key === 'arrowright' || key === 'n') goTo(index + 1);
        else if (key === 'arrowleft' || key === 'p') goTo(index - 1);
        else if (key === 'm' && timed) toggleMark();
        else if (key === 'backspace' && timed) select(null);
    };
    useEffect(() => {
        const listen = (event: KeyboardEvent) => onKey.current?.(event);
        window.addEventListener('keydown', listen);
        return () => window.removeEventListener('keydown', listen);
    }, []);

    const { answered, skipped, blank } = countAnswers(questions, answers);
    const last = index === questions.length - 1;

    const list = (
        <QuestionList
            questions={questions}
            answers={answers}
            index={index}
            timed={timed}
            blankMarks={blankMarks}
            onPick={onPick}
        />
    );
    const right = answer.selectedKey === current.correctKey;
    const previous = (
        <Button variant={shown ? 'shade' : 'secondary'} size="icon" className="h-14 shrink-0" disabled={index === 0} onClick={() => goTo(index - 1)} aria-label="Previous question">
            <ChevronLeft className="size-6" />
        </Button>
    );
    const next = (
        <Button
            variant={shown ? 'paper' : timed || last ? 'primary' : 'secondary'}
            className={timed ? 'min-w-[84px] shrink-0' : 'flex-1'}
            onClick={() => (last ? setDialog('finish') : goTo(index + 1))}
        >
            {last ? (timed ? 'Submit' : 'Finish') : timed ? 'Next' : shown ? 'Next question' : 'Skip'}
        </Button>
    );

    return (
        <>
            <QuestionScreen
                onClose={() => setDialog(timed ? 'leave' : 'finish')}
                closeLabel="Leave"
                questionId={current.id}
                position={index}
                progress={(answered + skipped) / questions.length}
                parts={questions.length}
                verdict={
                    shown
                        ? {
                              right,
                              text: right ? 'Right' : `Wrong. It is ${current.correctKey}`,
                              note: right ? undefined : 'Comes back tomorrow',
                          }
                        : undefined
                }
                exam={timed}
                header={
                    timed ? (
                        <>
                            {deadline !== null && <Countdown deadline={deadline} onTimeUp={onTimeUp} />}
                            <p lang={langOf(attempt.testTitle)} className="hidden min-w-0 flex-1 truncate text-ink-muted sm:block">
                                {attempt.testTitle}
                            </p>
                            <Button
                                variant="ghost"
                                className="num ml-auto shrink-0 px-2 text-ink lg:hidden"
                                aria-label={`Question list, ${answered + skipped} of ${questions.length} done`}
                                onClick={() => setDialog('list')}
                            >
                                <LayoutGrid className="size-5 text-ink-muted" /> {answered + skipped} done
                            </Button>
                            <Button variant="ghost" className="shrink-0 px-2 sm:px-4" onClick={() => setDialog('finish')}>
                                Submit
                            </Button>
                        </>
                    ) : (
                        <Button
                            variant="ghost"
                            className="num shrink-0 px-3 text-ink md:-mr-3"
                            aria-label={`Question ${index + 1} of ${questions.length}. Open the question list`}
                            onClick={() => setDialog('list')}
                        >
                            <span className="flex">
                                <RollingNumber value={index + 1} />/{questions.length}
                            </span>
                            <LayoutGrid className="size-5 text-ink-muted" />
                        </Button>
                    )
                }
                aside={timed && list}
                footer={
                    timed ? (
                        <>
                            <Cost selectedKey={answer.selectedKey} letter={skipLetter} config={config} blankMarks={blankMarks} />
                            <div className="flex items-center gap-2 px-4 py-2.5">
                                {previous}
                                {blankMarks > 0 ? (
                                    <button
                                        type="button"
                                        aria-pressed={answer.selectedKey === NOT_ATTEMPTED}
                                        onClick={() => select(NOT_ATTEMPTED)}
                                        className={cn(
                                            'flex min-h-14 min-w-0 flex-1 items-center gap-2 rounded-control border px-2 text-left leading-tight sm:px-3',
                                            answer.selectedKey === NOT_ATTEMPTED ? 'border-ink bg-raised ring-1 ring-ink' : 'border-edge hover:bg-raised',
                                        )}
                                    >
                                        <span
                                            className={cn(
                                                'grid size-8 shrink-0 place-items-center rounded-[10px] text-base/none font-bold',
                                                answer.selectedKey === NOT_ATTEMPTED ? 'bg-action text-on-action' : 'bg-raised text-ink-muted',
                                            )}
                                        >
                                            {skipLetter}
                                        </span>
                                        <span>
                                            <span className="block font-semibold">Not attempted</span>
                                            <span className="block text-sm">0 marks</span>
                                        </span>
                                    </button>
                                ) : (
                                    <span className="flex-1" />
                                )}
                                {next}
                            </div>
                        </>
                    ) : (
                        <div className="flex gap-2 px-4 py-2.5">
                            {previous}
                            {next}
                        </div>
                    )
                }
            >
                <div className="flex min-h-12 items-center justify-between gap-2">
                    <div className="num flex min-w-0 flex-wrap gap-x-3 text-sm text-ink-muted">
                        {timed && (
                            <p>
                                Question {index + 1} of {questions.length}
                            </p>
                        )}
                        <SaveNote state={saving} started={answered + skipped > 0} />
                    </div>
                    <div className="-mr-3 flex shrink-0">
                        {timed && (
                            <Button
                                variant="ghost"
                                className={cn('px-3', answer.markedForReview ? 'text-review' : 'text-ink-muted')}
                                aria-pressed={answer.markedForReview}
                                onClick={toggleMark}
                            >
                                <Flag className={cn('size-5', answer.markedForReview && 'fill-current')} />
                                {answer.markedForReview ? 'Marked' : 'Mark'}
                            </Button>
                        )}
                        <BookmarkButton iconOnly question={current} />
                    </div>
                </div>
                <Stem>{current.stem}</Stem>
                <Options
                    options={current.options}
                    selected={answer.selectedKey}
                    correctKey={shown ? current.correctKey : undefined}
                    onSelect={select}
                />
                {/* Keeps its place when there is nothing to clear, so nothing moves in a mock. */}
                {timed && (
                    <Button
                        variant="ghost"
                        className={cn('-ml-3 mt-2 px-3 text-ink-muted', answer.selectedKey === null && 'invisible')}
                        onClick={() => select(null)}
                    >
                        <Eraser className="size-5" /> Clear answer
                    </Button>
                )}
                <div ref={result} className="scroll-mb-44">
                    {shown && (
                        <Reason question={current}>
                            <QuestionNote key={current.id} questionId={current.id} />
                        </Reason>
                    )}
                </div>
                <p className="mt-4 hidden text-sm text-ink-muted lg:block">
                    Keys: {current.options.map((option) => option.key).join(' ')}
                    {blankMarks > 0 && skipLetter === 'E' && ' E'} to answer, N next, P previous{timed && ', M mark, Backspace clear'}, G question list
                </p>
            </QuestionScreen>

            <Modal open={dialog === 'list'} onClose={() => setDialog(null)} title="Questions">
                {list}
                {!timed && (
                    <Button variant="secondary" className="mt-5 w-full" onClick={() => setDialog('finish')}>
                        Finish this set
                    </Button>
                )}
            </Modal>

            <Modal
                open={dialog === 'leave'}
                onClose={() => setDialog(null)}
                title="Leave this paper?"
                description={
                    deadline !== null
                        ? 'The clock keeps running. You can come back from Home until the time is up.'
                        : 'Your answers are kept. You can come back from Home.'
                }
            >
                <div className="flex flex-col gap-2 sm:flex-row-reverse">
                    <Button onClick={() => setDialog(null)}>Stay</Button>
                    <Button variant="secondary" onClick={leave}>
                        Leave
                    </Button>
                </div>
            </Modal>

            <Modal
                open={dialog === 'finish' && !timeUp}
                onClose={() => setDialog(null)}
                title={timed ? 'Submit this paper?' : 'Finish this set?'}
                description={finishText(timed, blank, blankMarks)}
            >
                <Counts questions={questions} answers={answers} blankMarks={blankMarks} />
                {notSubmitted && <NotSubmitted error={submit.error} />}
                <div className="mt-5 flex flex-col gap-2 sm:flex-row-reverse">
                    <Button loading={submitting} onClick={() => submitNow()}>
                        {timed ? 'Submit paper' : 'Finish'}
                    </Button>
                    {!timed ? (
                        <Button variant="secondary" onClick={leave}>
                            Finish later
                        </Button>
                    ) : blankMarks > 0 && blank > 0 ? (
                        <Button variant="secondary" onClick={() => goTo(questions.findIndex((q) => !answers[q.id]?.selectedKey))}>
                            Go to blanks
                        </Button>
                    ) : (
                        <Button variant="secondary" onClick={() => setDialog(null)}>
                            Keep going
                        </Button>
                    )}
                </div>
            </Modal>

            <Modal open={timeUp} title="Time is up" description="Your answers are locked and are being submitted.">
                {notSubmitted && <NotSubmitted error={submit.error} waiting />}
                <Button className="mt-4 w-full" loading={submitting} onClick={() => submitNow()}>
                    Submit now
                </Button>
            </Modal>
        </>
    );
}

function finishText(timed: boolean, blank: number, blankMarks: number): string {
    if (blank === 0) return timed ? 'No question is blank.' : 'You answered every question.';
    if (blankMarks > 0) {
        return `${plural(blank, 'question')} blank. ${blank === 1 ? 'It costs' : 'They cost'} ${formatMarks(blank * blankMarks)} ${blank * blankMarks > 1 ? 'marks' : 'mark'} if you submit now. Choose E on a question to lose nothing.`;
    }
    return `${plural(blank, 'question')} not answered. ${blank === 1 ? 'It does' : 'They do'} not count as wrong.`;
}

function NotSubmitted({ error, waiting }: { error: Error | null; waiting?: boolean }) {
    return (
        <p role="alert" className="mt-4 rounded-control bg-bad-soft px-4 py-3 text-bad">
            <b>Not submitted yet.</b>{' '}
            {error instanceof ApiError && error.status < 500
                ? error.message
                : waiting
                  ? 'Your answers are safe on this phone. Keep this page open: they go in as soon as you are connected.'
                  : 'Your answers are safe on this phone. Check your internet and try again.'}
        </p>
    );
}

/** Ticks on its own, so the question is not drawn again every second. */
function Countdown({ deadline, onTimeUp }: { deadline: number; onTimeUp: () => void }) {
    const [left, setLeft] = useState(() => deadline - Date.now());
    useEffect(() => {
        const timer = setInterval(() => setLeft(deadline - Date.now()), 1000);
        return () => clearInterval(timer);
    }, [deadline]);
    const over = left <= 0;
    useEffect(() => {
        if (over) onTimeUp();
    }, [over, onTimeUp]);

    return (
        <p
            role="timer"
            aria-label="Time left"
            className={cn(
                'num flex shrink-0 items-center gap-1.5 rounded-[10px] px-2.5 py-1.5 text-lg/snug font-bold',
                left < 300_000 ? 'bg-bad-solid text-paper' : 'bg-raised',
            )}
        >
            <Clock className="h-[18px] w-[18px]" />
            {formatClock(Math.max(0, left))}
        </p>
    );
}

/** What this question does to the score right now. Blank never looks like E. */
function Cost({
    selectedKey,
    letter,
    config,
    blankMarks,
}: {
    selectedKey: string | null;
    letter: string;
    config: Paper['attempt']['config'];
    blankMarks: number;
}) {
    const wrong = config.negativeMarks ? `−${formatMarks(config.negativeMarks)}` : '0';
    return (
        <p
            role="status"
            className={cn('border-b px-4 py-1.5 text-sm', selectedKey === null && blankMarks > 0 && 'text-bad')}
        >
            {selectedKey === null ? (
                <>
                    <b>{blankMarks > 0 ? 'Blank.' : 'Not answered.'}</b>{' '}
                    {blankMarks > 0 ? `Leaving it blank costs ${formatMarks(blankMarks)} mark.` : 'No marks lost.'}
                </>
            ) : selectedKey === NOT_ATTEMPTED ? (
                <>
                    <b>{letter === 'E' ? 'E chosen.' : 'Not attempted.'}</b> 0 marks for this question.
                </>
            ) : (
                <>
                    <b>{selectedKey} chosen.</b> +{formatMarks(config.marksPerCorrect)} if right, {wrong} if wrong.
                </>
            )}
        </p>
    );
}

function SaveNote({ state, started }: { state: Saving; started: boolean }) {
    if (!started && state === 'saved') return null;
    const look = 'flex items-center gap-1';
    if (state === 'saved') {
        return (
            <p className={cn(look, 'text-ink-muted')}>
                <Check className="h-4 w-4" /> Saved
            </p>
        );
    }
    if (state === 'saving') return <p className={cn(look, 'text-ink-muted')}>Saving</p>;
    return state === 'phone' ? (
        <p className={cn(look, 'text-ink')}>
            <Smartphone className="h-4 w-4" /> Saved on phone
        </p>
    ) : (
        <p className={cn(look, 'text-bad')}>
            <TriangleAlert className="h-4 w-4" /> Not saved, no internet
        </p>
    );
}
