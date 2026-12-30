import { useState, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { NotebookPen, X } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type { QuestionOption } from '@/lib/types';
import { cn, langOf } from '@/lib/utils';
import { Button, Progress, Textarea } from '@/components/ui';

/** The one question screen. Practice, revision and mocks fill in the header, the footer and what follows the options. */
export function QuestionScreen({
    onClose,
    closeLabel,
    progress,
    header,
    footer,
    aside,
    children,
}: {
    onClose: () => void;
    closeLabel: string;
    /** From 0 to 1. */
    progress: number;
    header: ReactNode;
    /** Stays at the bottom of the screen, always the same height for one kind of session. */
    footer?: ReactNode;
    /** Beside the question on a wide screen. */
    aside?: ReactNode;
    children: ReactNode;
}) {
    return (
        <div className="flex min-h-dvh flex-col">
            <header className="sticky top-0 z-30 bg-surface">
                <div className="mx-auto flex h-14 items-center gap-1 pl-1 pr-3 sm:gap-2 sm:px-4">
                    <Button variant="ghost" size="icon" className="shrink-0 text-ink" onClick={onClose} aria-label={closeLabel}>
                        <X className="h-5 w-5" />
                    </Button>
                    {header}
                </div>
                <Progress value={progress} />
            </header>
            <div className="flex flex-1">
                <div className="flex min-w-0 flex-1 flex-col">
                    <main className="mx-auto w-full max-w-[720px] flex-1 px-4 pb-6 pt-4 lg:pt-8">{children}</main>
                    {footer && (
                        <div className="sticky bottom-0 z-20 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]">
                            <div className="mx-auto max-w-[720px]">{footer}</div>
                        </div>
                    )}
                </div>
                {aside && (
                    <aside className="sticky top-15 hidden h-[calc(100dvh-3.75rem)] w-[340px] shrink-0 overflow-y-auto border-l border-line p-5 lg:block xl:w-[460px]">
                        {aside}
                    </aside>
                )}
            </div>
        </div>
    );
}

export function Stem({ children }: { children: string }) {
    const hindi = langOf(children);
    return (
        <h1
            lang={hindi}
            className={cn(
                'whitespace-pre-line font-semibold [overflow-wrap:anywhere]',
                hindi ? 'text-[20px] leading-[1.6]' : 'text-[19px] leading-normal',
            )}
        >
            {children}
        </h1>
    );
}

export type Mark = 'plain' | 'picked' | 'right' | 'wrong';

/** A circle with a letter, filled the way an answer sheet is. */
export function Bubble({ mark, className, children }: { mark: Mark; className?: string; children: ReactNode }) {
    return (
        <span
            className={cn(
                'grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full border-2 text-[15px] font-semibold',
                mark === 'plain' && 'border-edge',
                mark === 'picked' && 'border-brand bg-brand text-on-brand',
                mark === 'right' && 'border-good bg-good text-canvas',
                mark === 'wrong' && 'border-bad bg-bad text-canvas',
                className,
            )}
        >
            {children}
        </span>
    );
}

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
        <ul aria-label="Options" className="-mx-4 mt-5 border-t border-line">
            {options.map((option) => {
                const picked = option.key === selected;
                const right = option.key === correctKey;
                const mark: Mark = right ? 'right' : picked ? (correctKey ? 'wrong' : 'picked') : 'plain';
                return (
                    <li key={option.key}>
                        <button
                            type="button"
                            aria-pressed={picked}
                            disabled={disabled || Boolean(correctKey) || !onSelect}
                            onClick={() => onSelect?.(option.key)}
                            className={cn(
                                'flex min-h-14 w-full items-center gap-3 border-b border-line px-4 py-2.5 text-left',
                                mark === 'plain' && 'enabled:hover:bg-raised',
                                mark === 'picked' && 'bg-pick',
                                mark === 'right' && 'bg-good-soft',
                                mark === 'wrong' && 'bg-bad-soft',
                            )}
                        >
                            <Bubble mark={mark}>{option.key}</Bubble>
                            <span lang={langOf(option.text)} className="min-w-0 flex-1 leading-normal [overflow-wrap:anywhere]">
                                {option.text}
                            </span>
                            {correctKey && (right || picked) && (
                                <span className={cn('shrink-0 text-sm font-semibold', right ? 'text-good' : 'text-bad')}>
                                    {right ? (picked ? 'You are right' : 'Right answer') : 'Your answer'}
                                </span>
                            )}
                        </button>
                    </li>
                );
            })}
        </ul>
    );
}

export function Explanation({ children }: { children: string | null | undefined }) {
    if (!children) return null;
    return (
        <p lang={langOf(children)} className="mt-4 whitespace-pre-line leading-relaxed [overflow-wrap:anywhere]">
            <b lang="en">Why: </b>
            {children}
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
