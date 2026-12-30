import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { NOT_ATTEMPTED } from '@mantra/shared';
import { api } from '@/lib/api';
import { useQuickTest } from '@/lib/useQuickTest';
import type { AttemptRecord, EarlierAttempt, ResultQuestion } from '@/lib/types';
import { cn, formatMarks, formatMs, langOf, pct } from '@/lib/utils';
import { Breakdown, Comparison, MarksLost, marksText, TimeReport, weakestSubjects } from '@/components/MockReport';
import { BookmarkButton } from '@/components/BookmarkButton';
import { DrillRow } from '@/components/DrillRow';
import { relativeDay } from '@/components/Heatmap';
import { Bubble, Explanation, Options, QuestionNote, type Mark } from '@/components/Question';
import { BackLink, Button, inlineLinkClass, LoadError, Section, Skeleton, Tabs } from '@/components/ui';

export function ResultPage() {
    const { id = '' } = useParams();
    const { data, isLoading, error, refetch } = useQuery({
        queryKey: ['attempt-result', id],
        queryFn: () => api.attempts.result(id),
    });

    if (isLoading) {
        return (
            <div className="space-y-6">
                <Skeleton className="h-32 max-w-[640px]" />
                <Skeleton className="h-64" />
            </div>
        );
    }
    if (!data) {
        return (
            <>
                <BackLink to="/">Home</BackLink>
                <LoadError title="Could not load this report" error={error} onRetry={() => void refetch()} />
            </>
        );
    }

    const { attempt, questions, previous } = data;
    const practice = attempt.mode !== 'exam';

    return (
        <div>
            <BackLink to={practice ? '/practice' : '/tests'}>{practice ? 'Practice' : 'Mocks'}</BackLink>
            <Score attempt={attempt} questions={questions} previous={previous} />

            <div className="mt-6 grid items-start gap-x-14 gap-y-5 lg:grid-cols-2">
                {!practice && (
                    <>
                        <div className="space-y-5">
                            <MarksLost attempt={attempt} questions={questions} />
                            <Comparison attempt={attempt} previous={previous} />
                        </div>
                        <Breakdown questions={questions} />
                        <TimeReport attempt={attempt} questions={questions} />
                    </>
                )}
                <ToRevise attempt={attempt} questions={questions} />
            </div>

            <Solutions key={attempt.id} attempt={attempt} questions={questions} />
        </div>
    );
}

function Score({
    attempt,
    questions,
    previous,
}: {
    attempt: AttemptRecord;
    questions: ResultQuestion[];
    previous: EarlierAttempt[];
}) {
    const navigate = useNavigate();
    const quickTest = useQuickTest();
    const practice = attempt.mode !== 'exam';
    const attempted = attempt.correctCount + attempt.wrongCount;
    const last = previous[0];
    const change = last ? attempt.score - last.score : 0;
    const weak = weakestSubjects(questions);
    const again = attempt.testId ? `/tests/${attempt.testId}` : practice ? '/practice' : '/tests';

    return (
        <header>
            <p className="mt-1 text-ink-muted">
                <span lang={langOf(attempt.testTitle)}>{attempt.testTitle}</span>, {relativeDay(attempt.submittedAt)}
            </p>
            <h1 className="num text-[30px] font-semibold leading-[1.15]">
                {attempted === 0 && attempt.score === 0 ? (
                    'You did not answer any questions'
                ) : (
                    <>
                        <span className="text-[44px] leading-none">
                            {practice ? attempt.correctCount : formatMarks(attempt.score)}
                        </span>{' '}
                        <span className="text-[19px] font-normal text-ink-muted">
                            {practice ? `right out of ${attempted} answered` : `out of ${formatMarks(attempt.maxScore)}`}
                        </span>
                    </>
                )}
            </h1>
            {last && (
                <p className="mt-1">
                    {Math.abs(change) < 0.005
                        ? 'The same score as last time.'
                        : `${marksText(Math.abs(change))} ${change > 0 ? 'more' : 'less'} than last time (${formatMarks(last.score)}).`}
                </p>
            )}
            <p className="num mt-1 text-ink-muted">
                {attempted} of {questions.length} answered{attempted > 0 && `, ${pct(attempt.accuracy)} of them right`}.{' '}
                {formatMs(attempt.durationMs)} in all.
            </p>

            <section className="-mx-4 mt-5 bg-raised px-4 py-4 sm:mx-0 sm:rounded lg:px-5">
                <h2 className="text-[17px] font-semibold">Do this next</h2>
                <p className="mt-0.5">
                    {attempt.wrongCount > 0
                        ? `${weak.length ? `Your weakest ${weak.length > 1 ? 'subjects were' : 'subject was'} ${weak.join(' and ')}. ` : ''}Go over up to 20 questions you got wrong, weakest first.`
                        : attempted > 0
                          ? 'You got nothing wrong. Try another set.'
                          : 'Try again when you have time to answer.'}
                </p>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    {attempt.wrongCount > 0 && (
                        <Button
                            loading={quickTest.isPending}
                            onClick={() =>
                                quickTest.mutate({
                                    title: 'Your mistakes',
                                    filter: { status: 'wrong', order: 'accuracy', limit: 20 },
                                })
                            }
                        >
                            Practise your mistakes
                        </Button>
                    )}
                    <Button variant={attempt.wrongCount > 0 ? 'secondary' : 'primary'} onClick={() => navigate(again)}>
                        {attempt.testId ? 'Take this test again' : practice ? 'Choose another set' : 'Choose another mock'}
                    </Button>
                </div>
            </section>
        </header>
    );
}

const TOPICS_SHOWN = 5;

function ToRevise({ attempt, questions }: { attempt: AttemptRecord; questions: ResultQuestion[] }) {
    const quickTest = useQuickTest();
    const [all, setAll] = useState(false);
    const topics = topicsToRevise(questions);
    if (!attempt.wrongCount) return null;

    return (
        <Section title={topics.length ? 'Topics to practise' : 'What comes back'}>
            {(all ? topics : topics.slice(0, TOPICS_SHOWN)).map((topic) => (
                <DrillRow
                    key={topic.name}
                    title={topic.name}
                    detail={`${topic.wrong} of ${topic.answered} wrong`}
                    disabled={quickTest.isPending}
                    onClick={() =>
                        quickTest.mutate({
                            title: topic.name,
                            filter: { labelIds: [topic.labelId], order: 'accuracy', limit: 20 },
                        })
                    }
                />
            ))}
            {!all && topics.length > TOPICS_SHOWN && (
                <Button variant="ghost" size="sm" className="-ml-3" onClick={() => setAll(true)}>
                    Show all {topics.length} topics
                </Button>
            )}
            <p className={cn('text-ink-muted', topics.length > 0 && 'border-t border-line pt-2')}>
                {attempt.wrongCount === 1
                    ? 'The question you got wrong comes back in '
                    : `The ${attempt.wrongCount} questions you got wrong come back in `}
                <Link to="/review" className={inlineLinkClass}>
                    Revise
                </Link>{' '}
                the day after this session.
            </p>
        </Section>
    );
}

type Filter = 'wrong' | 'blank' | 'declined' | 'marked' | 'all';
const PAGE = 20;

function Solutions({ attempt, questions }: { attempt: AttemptRecord; questions: ResultQuestion[] }) {
    const practice = attempt.mode !== 'exam';
    const [filter, setFilter] = useState<Filter>(attempt.wrongCount > 0 ? 'wrong' : 'all');
    const [shown, setShown] = useState(PAGE);

    const numbered = questions.map((question, i) => ({ question, number: i + 1 }));
    const lists: Record<Filter, typeof numbered> = {
        all: numbered,
        wrong: numbered.filter(({ question: q }) => q.isCorrect === false),
        blank: numbered.filter(({ question: q }) => q.selectedKey === null),
        declined: numbered.filter(({ question: q }) => q.selectedKey === NOT_ATTEMPTED),
        marked: numbered.filter(({ question: q }) => q.markedForReview),
    };
    const names: [Filter, string][] = [
        ['wrong', 'Wrong'],
        ['blank', practice ? 'Skipped' : 'Blank'],
        ['declined', 'E'],
        ['marked', 'Marked'],
        ['all', 'All'],
    ];
    const visible = lists[filter];

    return (
        <Section title="Solutions" className="mt-6">
            <Tabs<Filter>
                label="Show"
                value={filter}
                onChange={(next) => {
                    setFilter(next);
                    setShown(PAGE);
                }}
                options={names
                    .filter(([name]) => name === filter || name === 'all' || lists[name].length > 0)
                    .map(([name, label]) => ({ value: name, label: `${label} ${lists[name].length}` }))}
            />
            <ul>
                {visible.slice(0, shown).map(({ question, number }) => (
                    <Solution key={question.id} question={question} number={number} />
                ))}
            </ul>
            {visible.length > shown && (
                <Button variant="secondary" className="mt-4 w-full sm:w-auto" onClick={() => setShown(shown + PAGE)}>
                    Show {Math.min(PAGE, visible.length - shown)} more
                </Button>
            )}
        </Section>
    );
}

function Solution({ question, number }: { question: ResultQuestion; number: number }) {
    const [open, setOpen] = useState(false);
    const { isCorrect, selectedKey } = question;
    const mark: Mark = isCorrect === true ? 'right' : isCorrect === false ? 'wrong' : 'plain';
    let outcome: ReactNode;
    if (isCorrect === true) outcome = `You chose ${selectedKey}. Right.`;
    else if (isCorrect === false) outcome = `You chose ${selectedKey}. The answer is ${question.correctKey}.`;
    else if (selectedKey === NOT_ATTEMPTED) outcome = `You chose E, not attempted. The answer is ${question.correctKey}.`;
    else outcome = `Left blank. The answer is ${question.correctKey}.`;

    return (
        <li className="border-b border-line">
            <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpen(!open)}
                className="flex w-full items-start gap-3 py-3 text-left hover:bg-raised"
            >
                <Bubble
                    mark={mark}
                    className={cn('num', selectedKey === null && 'border-dashed border-warn text-warn', number > 99 && 'text-sm')}
                >
                    {number}
                </Bubble>
                <span className="min-w-0 flex-1">
                    <span
                        lang={langOf(question.stem)}
                        className={cn('block font-semibold leading-normal [overflow-wrap:anywhere]', open ? 'whitespace-pre-line' : 'line-clamp-2')}
                    >
                        {question.stem}
                    </span>
                    <span className="mt-0.5 block text-sm text-ink-muted">{outcome}</span>
                </span>
                <ChevronDown className={cn('mt-1 h-5 w-5 shrink-0 text-brand', open && 'rotate-180')} />
            </button>
            {open && (
                <div className="max-w-[720px] px-4 pb-4 sm:pl-[42px]">
                    <Options options={question.options} selected={selectedKey} correctKey={question.correctKey} />
                    <Explanation>{question.explanation}</Explanation>
                    <div className="mt-2 flex flex-wrap items-center gap-x-2">
                        <span className="num mr-2 text-sm text-ink-muted">You spent {formatMs(question.timeSpentMs)}</span>
                        <BookmarkButton question={question} />
                        <QuestionNote questionId={question.id} />
                    </div>
                </div>
            )}
        </li>
    );
}

/** Topics with at least one wrong answer in this session, most wrong first. */
function topicsToRevise(questions: ResultQuestion[]) {
    const byName = new Map<string, { name: string; labelId: string; wrong: number; answered: number }>();
    for (const question of questions) {
        const name = question.topic ?? question.subject;
        const labelId = question.topicId ?? question.subjectId;
        if (!name || !labelId || question.isCorrect === null) continue;
        const topic = byName.get(name) ?? { name, labelId, wrong: 0, answered: 0 };
        topic.answered += 1;
        if (question.isCorrect === false) topic.wrong += 1;
        byName.set(name, topic);
    }
    return [...byName.values()].filter((topic) => topic.wrong > 0).sort((a, b) => b.wrong - a.wrong);
}
