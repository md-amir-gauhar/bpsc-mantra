import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { m } from 'framer-motion';
import { Check, History, NotebookPen, X } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type { Pyq, QuestionOption } from '@/lib/types';
import { cn, langOf } from '@/lib/utils';
import { Marked } from '@/components/Marker';
import { Reveal } from '@/components/Motion';
import { Button, Progress, Textarea } from '@/components/ui';

const SHORT_SET = 25;

/** The one question screen. Practice, revision and mocks fill in the header, the footer and what follows the options. */
export function QuestionScreen({
    onClose,
    closeLabel,
    questionId,
    position,
    progress,
    progressFrom,
    parts,
    exam,
    header,
    verdict,
    footer,
    aside,
    children,
}: {
    onClose: () => void;
    closeLabel: string;
    questionId: string;
    /** Its place in the set, so the next one arrives from the side the learner is moving to. */
    position: number;
    /** From 0 to 1. */
    progress: number;
    /** Where the bar was on the last question, when this screen is new for each one. */
    progressFrom?: number;
    /** How many questions the set has. A short one gets a piece of the bar for each. */
    parts?: number;
    /** A mock needs its top row for the clock, so the bar goes under it. Nothing in it moves by itself. */
    exam?: boolean;
    header: ReactNode;
    /** Colours the bottom of the screen and says it in words. `note` is what happens to this question next. */
    verdict?: { right: boolean; text: string; note?: ReactNode };
    /** Stays at the bottom of the screen. Its buttons are `paper` and `shade` while there is a verdict. */
    footer?: ReactNode;
    /** Beside the question on a wide screen. */
    aside?: ReactNode;
    children: ReactNode;
}) {
    const before = useRef(position);
    const from = position < before.current ? -24 : 24;
    useEffect(() => {
        before.current = position;
    }, [position]);
    const bar = (
        <Progress
            value={progress}
            from={progressFrom}
            parts={!exam && parts && parts <= SHORT_SET ? parts : undefined}
            label="Questions done in this set"
            className={exam ? 'h-1 rounded-none' : undefined}
        />
    );

    return (
        <div className={cn('flex min-h-dvh flex-col', exam && 'still')}>
            <header className={cn('sticky top-0 z-30 bg-canvas', exam && 'border-b')}>
                <div className={cn('mx-auto flex h-14 items-center gap-2 px-1', !exam && 'max-w-[752px] md:px-4')}>
                    <Button
                        variant="ghost"
                        size="icon"
                        className={cn('shrink-0 text-ink', !exam && 'md:-ml-3')}
                        onClick={onClose}
                        aria-label={closeLabel}
                    >
                        <X className="size-6" />
                    </Button>
                    {!exam && bar}
                    {header}
                </div>
                {exam && bar}
            </header>
            <div className="flex flex-1">
                <div className="flex min-w-0 flex-1 flex-col">
                    <main className="mx-auto w-full max-w-[752px] flex-1 overflow-x-clip px-4 pb-6 pt-2 lg:pt-6">
                        {/* After Transition Panel by Motion Primitives (MIT, https://motion-primitives.com). */}
                        <m.div key={questionId} initial={exam ? false : { opacity: 0, x: from }} animate={{ opacity: 1, x: 0 }}>
                            {children}
                        </m.div>
                    </main>
                    {footer && (
                        <div
                            className={cn(
                                'sticky bottom-0 z-20 pb-[env(safe-area-inset-bottom)]',
                                !verdict && 'border-t bg-canvas',
                                verdict && 'rounded-t-card text-paper',
                                verdict && (verdict.right ? 'bg-good-solid' : 'bg-bad-solid'),
                            )}
                        >
                            <div className="mx-auto max-w-[752px]">
                                <div role="status">
                                    {verdict && (
                                        <m.div
                                            initial={{ opacity: 0, y: 8 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            className="flex items-center justify-between gap-4 px-4 pt-4"
                                        >
                                            <p className="text-xl font-bold">{verdict.text}</p>
                                            {verdict.note && <p className="text-right text-sm font-semibold">{verdict.note}</p>}
                                        </m.div>
                                    )}
                                </div>
                                {footer}
                            </div>
                        </div>
                    )}
                </div>
                {aside && (
                    <aside
                        aria-label="Questions"
                        className="sticky top-[61px] hidden h-[calc(100dvh-61px)] w-[360px] shrink-0 overflow-y-auto border-l p-5 lg:block xl:w-[420px]"
                    >
                        {aside}
                    </aside>
                )}
            </div>
        </div>
    );
}

/** Numbered statements are set lighter than the question they belong to, so a long one stays readable. */
export function Stem({ children, as: Tag = 'h1' }: { children: string; as?: 'h1' | 'h2' | 'div' }) {
    return (
        <Tag lang={langOf(children)} className="text-stem font-semibold [overflow-wrap:anywhere]">
            {children.split('\n').map((line, i) => {
                const [, number, rest] = /^(\d+\.)\s+(.*)$/.exec(line) ?? [];
                return number ? (
                    <span key={i} className="flex gap-2 py-0.5 font-normal">
                        <span className="num shrink-0">{number}</span> <span className="min-w-0">{rest}</span>
                    </span>
                ) : (
                    <span key={i} className="block min-h-2">
                        {line}
                    </span>
                );
            })}
        </Tag>
    );
}

type Mark = 'plain' | 'picked' | 'right' | 'wrong' | 'rest';

/** Full-width answers. The verdict is a word, an icon and a border as well as a colour. */
export function Options({
    options,
    selected,
    correctKey,
    onSelect,
    disabled,
}: {
    options: QuestionOption[];
    selected: string | null;
    /** Given once the answer may be shown. */
    correctKey?: string;
    onSelect?: (key: string) => void;
    disabled?: boolean;
}) {
    return (
        <ul aria-label="Options" className="mt-5 space-y-2.5">
            {options.map((option) => {
                const picked = option.key === selected;
                const right = option.key === correctKey;
                const mark: Mark = right ? 'right' : picked ? (correctKey ? 'wrong' : 'picked') : correctKey ? 'rest' : 'plain';
                return (
                    <li key={option.key}>
                        <button
                            type="button"
                            aria-pressed={picked}
                            disabled={disabled || Boolean(correctKey) || !onSelect}
                            onClick={() => onSelect?.(option.key)}
                            className={cn(
                                'relative isolate flex min-h-15 w-full items-center gap-3.5 overflow-hidden rounded-control border bg-surface py-2.5 pl-3 pr-4 text-left text-lg/snug',
                                mark === 'plain' && 'border-edge enabled:hover:border-ink enabled:hover:bg-raised',
                                mark === 'picked' && 'border-ink bg-raised font-semibold ring-1 ring-ink',
                                mark === 'right' && 'border-good font-semibold ring-1 ring-good',
                                mark === 'wrong' && 'border-bad font-semibold ring-1 ring-bad',
                                mark === 'rest' && 'text-ink-muted',
                            )}
                        >
                            {(mark === 'right' || mark === 'wrong') && (
                                <span className={cn('wipe absolute inset-0 -z-10', mark === 'right' ? 'bg-good-soft' : 'bg-bad-soft')} />
                            )}
                            <span
                                className={cn(
                                    'grid size-8 shrink-0 place-items-center rounded-[10px] text-base/none font-bold',
                                    (mark === 'plain' || mark === 'rest') && 'bg-raised text-ink-muted',
                                    mark === 'picked' && 'bg-action text-on-action',
                                    mark === 'right' && 'bg-good-solid text-paper',
                                    mark === 'wrong' && 'bg-bad-solid text-paper',
                                )}
                            >
                                {mark === 'right' || mark === 'wrong' ? (
                                    <>
                                        <span className="sr-only">{option.key}</span>
                                        {mark === 'right' ? <Check className="size-5" strokeWidth={3} /> : <X className="size-5" strokeWidth={3} />}
                                    </>
                                ) : (
                                    option.key
                                )}
                            </span>
                            <span lang={langOf(option.text)} className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                                {option.text}
                            </span>
                            {mark === 'right' && (
                                <span className="shrink-0 text-sm font-semibold text-good">{picked ? 'Your answer' : 'Right answer'}</span>
                            )}
                            {mark === 'wrong' && <span className="shrink-0 text-sm font-semibold text-bad">Your answer</span>}
                        </button>
                    </li>
                );
            })}
        </ul>
    );
}

/** Why, straight after an answer. What happened is said by `verdict`. `children` say what comes next. */
export function Reason({
    question,
    children,
}: {
    question: { correctKey?: string; options: QuestionOption[]; explanation?: string | null; pyq?: Pyq | null };
    children?: ReactNode;
}) {
    return (
        <Reveal className="mt-6">
            <AskedIn pyq={question.pyq} />
            {question.explanation && <h2 className="text-lg font-bold">Why</h2>}
            <Explanation question={question} />
            {children && <div className="mt-3 [&>button]:-ml-3">{children}</div>}
        </Reveal>
    );
}

/** Says that a question was asked in a real exam. */
export function AskedIn({ pyq }: { pyq?: Pyq | null }) {
    if (!pyq) return null;
    return (
        <p className="num mb-3 flex items-center gap-2 font-semibold text-brand">
            <History className="size-5 shrink-0" />
            <span lang={langOf(pyq.exam)}>
                Asked in {pyq.exam}
                {pyq.year && `, ${pyq.year}`}
            </span>
        </p>
    );
}

/** The reason, with the answer's own words marked in it where they appear. */
export function Explanation({
    question: { correctKey, options, explanation },
}: {
    question: { correctKey?: string; options: QuestionOption[]; explanation?: string | null };
}) {
    if (!explanation) return null;
    return (
        <p lang={langOf(explanation)} className="relative isolate mt-1 max-w-[65ch] whitespace-pre-line text-base/relaxed [overflow-wrap:anywhere]">
            <Marked text={explanation} find={options.find((option) => option.key === correctKey)?.text ?? ''} />
        </p>
    );
}

/** The learner's own note on a question. Pass `note` when it is already known, otherwise it loads when opened. */
export function QuestionNote({ questionId, note: known }: { questionId: string; note?: string | null }) {
    const [note, setNote] = useState(known);
    const [draft, setDraft] = useState<string | null>(null);

    const open = useMutation({
        mutationFn: async () => (note === undefined ? (await api.questions.get(questionId)).question.note : note),
        onSuccess: (saved) => {
            setNote(saved);
            setDraft(saved ?? '');
        },
        onError: () => toast.error('Could not open your note. Check your internet and try again.'),
    });
    const save = useMutation({
        mutationFn: (body: string) => api.questions.saveNote(questionId, body),
        onSuccess: (result) => {
            setNote(result.note);
            setDraft(null);
        },
        onError: () => toast.error('Could not save your note. Check your internet and try again.'),
    });

    if (draft === null) {
        return (
            <>
                {note && (
                    <p lang={langOf(note)} className="w-full whitespace-pre-line leading-relaxed">
                        <b lang="en">Your note: </b>
                        {note}
                    </p>
                )}
                <Button variant="ghost" size="sm" loading={open.isPending} onClick={() => open.mutate()}>
                    <NotebookPen className="h-5 w-5" /> {note ? 'Edit note' : 'Note'}
                </Button>
            </>
        );
    }
    return (
        <div className="w-full">
            <Textarea
                autoFocus
                rows={3}
                maxLength={4000}
                aria-label="Your note"
                placeholder="A fact or trick to remember this by"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
            />
            <div className="mt-2 flex gap-2">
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
