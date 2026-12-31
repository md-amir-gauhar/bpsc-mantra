import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { m } from 'framer-motion';
import { CircleCheck, CircleX, NotebookPen, RotateCcw, X, type LucideIcon } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type { QuestionOption } from '@/lib/types';
import { cn, langOf } from '@/lib/utils';
import { Marked } from '@/components/Marker';
import { Reveal } from '@/components/Motion';
import { Button, Card, Progress, Textarea } from '@/components/ui';

/** The one question screen. Practice, revision and mocks fill in the header, the footer and what follows the options. */
export function QuestionScreen({
    onClose,
    closeLabel,
    questionId,
    position,
    progress,
    progressFrom,
    exam,
    header,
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
    /** A mock needs its top row for the clock, so the bar goes under it. */
    exam?: boolean;
    header: ReactNode;
    /** Stays at the bottom of the screen, always the same height for one kind of session. */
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
    const bar = <Progress value={progress} from={progressFrom} label="Questions done in this set" className={exam ? 'h-1 rounded-none' : undefined} />;

    return (
        <div className="flex min-h-dvh flex-col">
            <header className="sticky top-0 z-30 border-b bg-surface">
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
                        <m.div key={questionId} initial={{ opacity: 0, x: from }} animate={{ opacity: 1, x: 0 }}>
                            {children}
                        </m.div>
                    </main>
                    {footer && (
                        <div className="sticky bottom-0 z-20 border-t bg-surface pb-[env(safe-area-inset-bottom)]">
                            <div className="mx-auto max-w-[752px]">{footer}</div>
                        </div>
                    )}
                </div>
                {aside && (
                    <aside
                        aria-label="Questions"
                        className="sticky top-[61px] hidden h-[calc(100dvh-61px)] w-[360px] shrink-0 overflow-y-auto border-l bg-surface p-5 lg:block xl:w-[420px]"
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
        <Tag lang={langOf(children)} className="text-lg font-semibold [overflow-wrap:anywhere]">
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
        <ul aria-label="Options" className="mt-5 space-y-2">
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
                                'relative isolate flex min-h-14 w-full items-center gap-3 overflow-hidden rounded-control border bg-surface px-4 py-2.5 text-left',
                                mark === 'plain' && 'border-edge enabled:hover:border-brand enabled:hover:bg-pick',
                                mark === 'picked' && 'border-brand bg-pick ring-1 ring-brand',
                                mark === 'right' && 'border-good ring-1 ring-good',
                                mark === 'wrong' && 'border-bad ring-1 ring-bad',
                                mark === 'rest' && 'text-ink-muted',
                            )}
                        >
                            {(mark === 'right' || mark === 'wrong') && (
                                <span className={cn('wipe absolute inset-0 -z-10', mark === 'right' ? 'bg-good-soft' : 'bg-bad-soft')} />
                            )}
                            <span className={cn('w-4 shrink-0 font-semibold', mark === 'plain' && 'text-ink-muted', mark === 'picked' && 'text-brand')}>
                                {option.key}
                            </span>
                            <span lang={langOf(option.text)} className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                                {option.text}
                            </span>
                            {mark === 'picked' && <CircleCheck aria-hidden="true" className="size-5 shrink-0 text-brand" />}
                            {mark === 'right' && (
                                <Verdict icon={CircleCheck} className="text-good">
                                    {picked ? 'Your answer' : 'Right answer'}
                                </Verdict>
                            )}
                            {mark === 'wrong' && (
                                <Verdict icon={CircleX} className="text-bad">
                                    Your answer
                                </Verdict>
                            )}
                        </button>
                    </li>
                );
            })}
        </ul>
    );
}

function Verdict({ icon: Icon, className, children }: { icon: LucideIcon; className: string; children: string }) {
    return (
        <span className={cn('flex shrink-0 items-center gap-1.5 text-sm font-semibold', className)}>
            {children} <Icon className="size-5" />
        </span>
    );
}

/** What happened and why, straight after an answer. `children` say what comes next. */
export function Result({
    question,
    selected,
    className,
    children,
}: {
    question: { correctKey?: string; options: QuestionOption[]; explanation?: string | null };
    selected: string;
    className?: string;
    children?: ReactNode;
}) {
    const right = selected === question.correctKey;
    return (
        <Reveal>
            <Card className={cn('mt-4 p-4', className)}>
                <h2 className={cn('flex items-center gap-2 text-lg/snug font-semibold', right ? 'text-good' : 'text-bad')}>
                    {right ? <CircleCheck className="size-6 shrink-0" /> : <CircleX className="size-6 shrink-0" />}
                    {right ? 'Correct' : `Wrong. The answer is ${question.correctKey}`}
                </h2>
                <Explanation question={question} />
                {children && <div className="mt-3 border-t pt-1 [&>button]:-ml-3">{children}</div>}
            </Card>
        </Reveal>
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
        <p lang={langOf(explanation)} className="relative isolate mt-2 whitespace-pre-line text-base/relaxed [overflow-wrap:anywhere]">
            <Marked text={explanation} find={options.find((option) => option.key === correctKey)?.text ?? ''} />
        </p>
    );
}

/** When a question returns, always in the colour of revision. */
export function ComesBack({ children }: { children: ReactNode }) {
    return (
        <p className="flex min-h-12 items-center gap-2 text-sm text-review">
            <RotateCcw className="size-4 shrink-0" /> {children}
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
