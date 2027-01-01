import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CircleCheck, CircleDashed, CircleX } from 'lucide-react';
import { NOT_ATTEMPTED } from '@mantra/shared';
import { api } from '@/lib/api';
import { freeTry, useMe } from '@/lib/useMe';
import { useQuickTest } from '@/lib/useQuickTest';
import type { AttemptRecord, EarlierAttempt, ResultQuestion } from '@/lib/types';
import { cn, formatMarks, formatMs, langOf, pct } from '@/lib/utils';
import { Breakdown, Comparison, MarksLost, marksText, TimeReport, weakest } from '@/components/MockReport';
import { BookmarkButton } from '@/components/BookmarkButton';
import { DrillRow } from '@/components/DrillRow';
import { ExpandableQuestion } from '@/components/ExpandableQuestion';
import { relativeDay } from '@/components/Heatmap';
import { PlanNote } from '@/components/PlanOnly';
import { AskedIn, Explanation, Options, QuestionNote } from '@/components/Question';
import { ReportSkeleton } from '@/components/Skeletons';
import { BackLink, Button, Card, inlineLinkClass, LoadError, Page, Section, Tabs, Ticket } from '@/components/ui';

export function ResultPage() {
    const { id = '' } = useParams();
    const user = useMe().data?.user;
    const { data, isLoading, error, refetch } = useQuery({
        queryKey: ['attempt-result', id],
        queryFn: () => api.attempts.result(id),
    });

    if (isLoading) {
        return (
            <Page tabs={<div className="h-12" />}>
                <ReportSkeleton />
            </Page>
        );
    }
    if (!data) {
        return (
            <Page
                back={
                    <BackLink to="/">
                        Home
                    </BackLink>
                }
            >
                <LoadError title="Could not load this report" error={error} onRetry={() => void refetch()} />
            </Page>
        );
    }

    const { attempt, questions, previous } = data;
    const practice = attempt.mode !== 'exam';
    // Taken as one of the free tries, by a learner who still lacks the plan for it.
    const free = user?.tries.some(({ kind, attemptId }) => attemptId === attempt.id && freeTry(user, kind) === 'used') ?? false;

    return (
        <Page
            back={
                free ? (
                    <BackLink to="/practice/general-studies">General Studies</BackLink>
                ) : (
                    <BackLink to={practice ? '/practice' : '/tests'}>{practice ? 'Practice' : 'Mocks'}</BackLink>
                )
            }
        >
            <Score attempt={attempt} questions={questions} previous={previous} free={free} />
            {free && <AfterFreeTest attempt={attempt} questions={questions} />}

            {/* In the order a learner asks: which subjects, how long, better than before, then the marks. */}
            {!practice && (
                <div className="stagger mt-8 gap-x-6 lg:columns-2 [&>*]:break-inside-avoid [&>*]:pb-8">
                    <Breakdown questions={questions} />
                    <TimeReport attempt={attempt} questions={questions} />
                    <Comparison attempt={attempt} previous={previous} />
                    <MarksLost attempt={attempt} questions={questions} />
                </div>
            )}
            <ToRevise attempt={attempt} questions={questions} />
            <Solutions key={attempt.id} attempt={attempt} questions={questions} />
        </Page>
    );
}

/** The score first, what it means beside it, and one thing to do about it. */
function Score({
    attempt,
    questions,
    previous,
    free,
}: {
    attempt: AttemptRecord;
    questions: ResultQuestion[];
    previous: EarlierAttempt[];
    free: boolean;
}) {
    const navigate = useNavigate();
    const quickTest = useQuickTest();
    const practice = attempt.mode !== 'exam';
    const attempted = attempt.correctCount + attempt.wrongCount;
    const last = previous[0];
    const change = last ? attempt.score - last.score : 0;
    // After a free test the card below names them.
    const weak = free ? [] : weakest(questions).map(({ name }) => name);
    const again = attempt.testId ? `/tests/${attempt.testId}` : practice ? '/practice' : '/tests';
    const nothing = attempted === 0 && attempt.score === 0;

    return (
        <div className="grid-page">
            <Ticket
                className="lg:col-span-5"
                as="h1"
                title={<span lang={langOf(attempt.testTitle)}>{attempt.testTitle}</span>}
                note={nothing ? 'You did not answer any questions' : relativeDay(attempt.submittedAt)}
                count={practice ? attempt.correctCount : formatMarks(attempt.score)}
                unit={
                    <>
                        {practice ? 'right' : 'marks'}
                        <br />
                        of {practice ? attempted : formatMarks(attempt.maxScore)}
                    </>
                }
                facts={[
                    { label: 'Answered', value: `${attempted} of ${questions.length}` },
                    { label: 'Right', value: attempted > 0 ? pct(attempt.accuracy) : '0%' },
                    { label: 'Time', value: formatMs(attempt.durationMs) },
                ]}
            />
            <div className="lg:col-span-7">
                <h2 className="text-xl font-bold">Do this next</h2>
                <p className="mt-1 max-w-[60ch] text-ink-muted">
                    {last &&
                        (Math.abs(change) < 0.005
                            ? 'The same score as last time. '
                            : `${marksText(Math.abs(change))} ${change > 0 ? 'more' : 'less'} than last time (${formatMarks(last.score)}). `)}
                    {attempt.wrongCount > 0
                        ? `${weak.length ? `Your weakest ${weak.length > 1 ? 'subjects were' : 'subject was'} ${weak.join(' and ')}. ` : ''}Go over up to 20 questions you got wrong, weakest first.`
                        : attempted > 0
                          ? `You got nothing wrong.${free ? '' : ' Try another set.'}`
                          : free
                            ? 'The solutions are below.'
                            : 'Try again when you have time to answer.'}
                </p>
                <div className="mt-4 flex flex-col gap-2 lg:max-w-sm">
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
                    {!free && (
                        <Button variant={attempt.wrongCount > 0 ? 'secondary' : 'primary'} onClick={() => navigate(again)}>
                            {attempt.testId ? 'Take this test again' : practice ? 'Choose another set' : 'Choose another mock'}
                        </Button>
                    )}
                </div>
            </div>
        </div>
    );
}

/** Where this learner is weakest, and the plan that covers it. */
function AfterFreeTest({ attempt, questions }: { attempt: AttemptRecord; questions: ResultQuestion[] }) {
    const subjects = weakest(questions);
    // A test on one subject has only its parts to compare.
    const weak = attempt.wrongCount ? (subjects.length ? subjects : weakest(questions, 'topic')) : [];
    const names = weak.map(({ name }) => name).join(' and ');
    return (
        <div className="mt-8">
            <PlanNote
                quiet={attempt.wrongCount > 0}
                title={weak.length ? `Work on ${names} next` : 'That was your free test'}
                body={
                    <>
                        {weak.map(({ name, right, total }) => (
                            <span key={name} className="num block text-ink">
                                <span lang={langOf(name)}>{name}</span>: {right} of {total} right
                            </span>
                        ))}
                        {`The General Studies plan covers ${weak.length > 1 ? 'both' : weak.length ? 'it' : 'every subject'}, with practice that has no daily limit and as many tests as you like.`}
                    </>
                }
            />
        </div>
    );
}

const TOPICS_SHOWN = 5;

function ToRevise({ attempt, questions }: { attempt: AttemptRecord; questions: ResultQuestion[] }) {
    const quickTest = useQuickTest();
    const [all, setAll] = useState(false);
    const topics = topicsToRevise(questions);
    if (!attempt.wrongCount) return null;

    return (
        <Section rows title={topics.length ? 'Topics to practise' : 'What comes back'} className={attempt.mode === 'exam' ? undefined : 'mt-7'}>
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
                <Button variant="ghost" className="w-full rounded-none" onClick={() => setAll(true)}>
                    Show all {topics.length} topics
                </Button>
            )}
            <p className="p-4 text-sm text-review">
                {attempt.wrongCount === 1
                    ? 'The question you got wrong comes back in '
                    : `The ${attempt.wrongCount} questions you got wrong come back in `}
                <Link to="/review" className={inlineLinkClass}>
                    Revision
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
        <section className="mt-7">
            <h2 className="mb-3 text-xl font-bold">Solutions</h2>
            <Card>
                <Tabs<Filter>
                    label="Show"
                    className="rounded-b-none rounded-t-card border-b"
                    value={filter}
                    onChange={(next) => {
                        setFilter(next);
                        setShown(PAGE);
                    }}
                    options={names
                        .filter(([name]) => name === filter || name === 'all' || lists[name].length > 0)
                        .map(([name, label]) => ({ value: name, label: `${label} ${lists[name].length}` }))}
                />
                <ul className="divide-y overflow-hidden rounded-b-card">
                    {visible.slice(0, shown).map(({ question, number }) => (
                        <Solution key={question.id} question={question} number={number} />
                    ))}
                </ul>
            </Card>
            {visible.length > shown && (
                <Button variant="secondary" className="mt-4 w-full" onClick={() => setShown(shown + PAGE)}>
                    Show {Math.min(PAGE, visible.length - shown)} more
                </Button>
            )}
        </section>
    );
}

const RIGHT = { icon: CircleCheck, tone: 'text-good' };
const WRONG = { icon: CircleX, tone: 'text-bad' };
const EMPTY = { icon: CircleDashed, tone: 'text-ink-muted' };

function Solution({ question, number }: { question: ResultQuestion; number: number }) {
    const { isCorrect, selectedKey } = question;
    const { icon: Icon, tone } = isCorrect === true ? RIGHT : isCorrect === false ? WRONG : EMPTY;
    let outcome: ReactNode;
    if (isCorrect === true) outcome = `Correct. You chose ${selectedKey}.`;
    else if (isCorrect === false) outcome = `Wrong. You chose ${selectedKey}, the answer is ${question.correctKey}.`;
    else if (selectedKey === NOT_ATTEMPTED) outcome = `You chose E, not attempted. The answer is ${question.correctKey}.`;
    else outcome = `Left blank. The answer is ${question.correctKey}.`;

    return (
        <ExpandableQuestion
            stem={question.stem}
            note={outcome}
            more="Solution"
            mark={
                <span className="flex w-14 shrink-0 items-center gap-1.5">
                    <Icon aria-hidden="true" className={cn('size-5 shrink-0', tone)} />
                    <b className="num">{number}</b>
                </span>
            }
        >
            <Options options={question.options} selected={selectedKey} correctKey={question.correctKey} />
            <div className="mt-4">
                <AskedIn pyq={question.pyq} />
                <Explanation question={question} />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-2">
                <span className="num mr-2 text-sm text-ink-muted">You spent {formatMs(question.timeSpentMs)}</span>
                <BookmarkButton question={question} />
                <QuestionNote questionId={question.id} />
            </div>
        </ExpandableQuestion>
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
