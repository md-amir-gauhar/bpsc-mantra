import { memo, useEffect, useRef, useState } from 'react';
import { Flag } from 'lucide-react';
import { NOT_ATTEMPTED } from '@mantra/shared';
import type { Answers } from '@/lib/attemptStore';
import type { PlayableQuestion } from '@/lib/types';
import { cn, formatMarks } from '@/lib/utils';
import { Ledger, Tabs } from '@/components/ui';

type Show = 'all' | 'blank' | 'marked';

/** Every question as a numbered square: filled when answered, dashed when a blank costs marks. */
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
                                'num relative grid h-12 scroll-my-16 place-content-center rounded-[12px] border text-base/none font-semibold',
                                answered && 'border-brand bg-brand text-on-brand',
                                skipped && 'border-ink-muted bg-raised',
                                !answered && !skipped && 'border-edge',
                                !answered && !skipped && blankMarks > 0 && 'border-2 border-dashed',
                                position === index && 'outline-2 outline-offset-2 outline-ink',
                            )}
                        >
                            {position + 1}
                            {skipped && <span className="text-sm/none">E</span>}
                            {answer?.markedForReview && (
                                <Flag className="absolute -right-1.5 -top-1.5 size-5 rounded-full bg-review-solid p-1 text-paper" />
                            )}
                        </button>
                    );
                })}
            </div>
            {!visible.length && <p className="py-4 text-ink-muted">{show === 'marked' ? 'You have not marked any.' : 'None left.'}</p>}
            {marked > 0 && show !== 'marked' && (
                <p className="mt-4 flex items-center gap-2 text-sm text-ink-muted">
                    <Flag className="size-4 text-review" /> Marked to look at again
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

/** What E and a blank each do to the score. */
export function Counts({ questions, answers, blankMarks }: { questions: PlayableQuestion[]; answers: Answers; blankMarks: number }) {
    const { answered, skipped, blank } = countAnswers(questions, answers);
    return (
        <Ledger
            rows={[
                { label: 'Answered', value: answered },
                ...(blankMarks > 0 ? [{ label: 'E chosen, 0 marks', value: skipped }] : []),
                {
                    label:
                        blankMarks > 0
                            ? `Blank${blank ? `, ${formatMarks(-blank * blankMarks)} if left` : ''}`
                            : 'Not answered',
                    value: blank,
                    tone: blankMarks > 0 && blank > 0 ? 'bad' : undefined,
                },
            ]}
        />
    );
}
