import { memo, useEffect, useRef, useState } from 'react';
import { NOT_ATTEMPTED } from '@mantra/shared';
import type { Answers } from '@/lib/attemptStore';
import type { PlayableQuestion } from '@/lib/types';
import { cn, formatMarks } from '@/lib/utils';
import { Tabs } from '@/components/ui';

type Show = 'all' | 'blank' | 'marked';

/** Every question as a bubble, the way the answer sheet shows them. */
export const QuestionList = memo(function QuestionList({
    questions,
    answers,
    index,
    timed,
    blankMarks,
    onPick,
}: {
    questions: PlayableQuestion[];
    answers: Answers;
    index: number;
    timed: boolean;
    blankMarks: number;
    onPick: (index: number) => void;
}) {
    const [show, setShow] = useState<Show>('all');
    const current = useRef<HTMLButtonElement>(null);
    const marked = questions.filter((q) => answers[q.id]?.markedForReview).length;
    const { blank } = countAnswers(questions, answers);

    useEffect(() => {
        current.current?.scrollIntoView({ block: 'nearest' });
    }, [index]);

    const visible = questions
        .map((question, position) => ({ question, position, answer: answers[question.id] }))
        .filter(({ answer }) =>
            show === 'blank' ? !answer?.selectedKey : show === 'marked' ? answer?.markedForReview : true,
        );

    return (
        <>
            <Counts questions={questions} answers={answers} blankMarks={blankMarks} />
            <Tabs<Show>
                label="Show"
                className="mb-4 mt-3"
                value={show}
                onChange={setShow}
                options={[
                    { value: 'all', label: `All ${questions.length}` },
                    { value: 'blank', label: `${blankMarks > 0 ? 'Blank' : 'Not answered'} ${blank}` },
                    ...(timed ? [{ value: 'marked' as const, label: `Marked ${marked}` }] : []),
                ]}
            />
            <div className="grid grid-cols-[repeat(auto-fill,44px)] justify-between gap-2 p-1 lg:grid-cols-[repeat(auto-fill,38px)]">
                {visible.map(({ question, position, answer }) => {
                    const skipped = answer?.selectedKey === NOT_ATTEMPTED;
                    const answered = Boolean(answer?.selectedKey) && !skipped;
                    return (
                        <button
                            key={question.id}
                            ref={position === index ? current : undefined}
                            type="button"
                            aria-current={position === index || undefined}
                            aria-label={[
                                `Question ${position + 1}`,
                                answered ? 'answered' : skipped ? 'not attempted chosen' : blankMarks > 0 ? 'blank' : 'not answered',
                                answer?.markedForReview && 'marked',
                            ]
                                .filter(Boolean)
                                .join(', ')}
                            onClick={() => onPick(position)}
                            className={cn(
                                'num relative grid h-11 w-11 scroll-my-16 place-content-center rounded-full text-[15px] font-semibold leading-none lg:h-[38px] lg:w-[38px] lg:text-sm lg:leading-none',
                                answered && 'bg-brand text-on-brand',
                                skipped && 'border-2 border-ink-muted bg-raised',
                                !answered && !skipped && (blankMarks > 0 ? 'border-2 border-dashed border-warn text-warn' : 'border-2 border-edge'),
                                position === index && 'outline-3 outline-offset-2 outline-ink',
                            )}
                        >
                            {position + 1}
                            {skipped && <span className="text-sm leading-none">E</span>}
                            {answer?.markedForReview && (
                                <span className="absolute -right-0.5 -top-0.5 h-3.5 w-3.5 rounded-full border-2 border-surface bg-ink" />
                            )}
                        </button>
                    );
                })}
            </div>
            {!visible.length && <p className="py-4 text-ink-muted">{show === 'marked' ? 'You have not marked any.' : 'None left.'}</p>}
            {marked > 0 && show !== 'marked' && (
                <p className="mt-4 flex items-center gap-2 text-sm text-ink-muted">
                    <span className="h-2.5 w-2.5 rounded-full bg-ink" /> Marked to look at again
                </p>
            )}
        </>
    );
});

export function countAnswers(questions: PlayableQuestion[], answers: Answers) {
    const chosen = questions.filter((q) => answers[q.id]?.selectedKey);
    const skipped = chosen.filter((q) => answers[q.id]?.selectedKey === NOT_ATTEMPTED).length;
    return { answered: chosen.length - skipped, skipped, blank: questions.length - chosen.length };
}

/** What E and a blank each do to the score, side by side. */
export function Counts({ questions, answers, blankMarks }: { questions: PlayableQuestion[]; answers: Answers; blankMarks: number }) {
    const { answered, skipped, blank } = countAnswers(questions, answers);
    return (
        <dl className={cn('grid gap-2', blankMarks > 0 ? 'grid-cols-3' : 'grid-cols-2')}>
            <Count className="border-brand" label="Answered" value={answered} />
            {blankMarks > 0 && <Count className="border-ink-muted" label="E chosen" value={skipped} note="0 marks" />}
            <Count
                className={cn(blankMarks > 0 ? 'border-dashed border-warn' : 'border-edge', blankMarks > 0 && blank > 0 && 'text-warn')}
                label={blankMarks > 0 ? 'Blank' : 'Not answered'}
                value={blank}
                note={blankMarks > 0 ? (blank ? `${formatMarks(-blank * blankMarks)} if left` : '0 marks') : undefined}
            />
        </dl>
    );
}

function Count({ label, value, note, className }: { label: string; value: number; note?: string; className: string }) {
    return (
        <div className={cn('flex flex-col border-t-[3px] pt-1.5', className)}>
            <dt className="order-2 font-semibold leading-snug">{label}</dt>
            <dd className="num order-1 text-2xl font-semibold leading-none">{value}</dd>
            {note && <dd className="num order-3 text-sm">{note}</dd>}
        </div>
    );
}
