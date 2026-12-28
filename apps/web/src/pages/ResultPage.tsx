import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, XCircle } from 'lucide-react';
import { NOT_ATTEMPTED } from '@mantra/shared';
import { api } from '@/lib/api';
import { useQuickTest } from '@/lib/useQuickTest';
import type { ResultQuestion } from '@/lib/types';
import { cn, formatMarks, formatMs, pct } from '@/lib/utils';
import { Breakdown, Comparison, MarksLost, TimeReport } from '@/components/MockReport';
import { BookmarkButton } from '@/components/BookmarkButton';
import { Button, Card, CardBody, Segmented, Skeleton } from '@/components/ui';

type Filter = 'all' | 'wrong' | 'skipped' | 'marked';

export function ResultPage() {
    const { id = '' } = useParams();
    const navigate = useNavigate();
    const quickTest = useQuickTest();
    const [filter, setFilter] = useState<Filter>('all');

    const { data, isLoading } = useQuery({
        queryKey: ['attempt-result', id],
        queryFn: () => api.attempts.result(id),
    });

    const visible = useMemo(() => {
        const questions = data?.questions ?? [];
        if (filter === 'wrong') return questions.filter((q) => q.isCorrect === false);
        if (filter === 'skipped') return questions.filter((q) => q.isCorrect === null);
        if (filter === 'marked') return questions.filter((q) => q.markedForReview);
        return questions;
    }, [data, filter]);

    if (isLoading) return <Skeleton className="h-96" />;
    if (!data) return null;

    const { attempt, questions, previous } = data;
    const practice = attempt.mode !== 'exam';
    const attempted = attempt.correctCount + attempt.wrongCount;
    const topics = topicsToRevise(questions);

    return (
        <div className="space-y-6">
            <Button variant="ghost" size="sm" onClick={() => navigate(practice ? '/practice' : '/tests')}>
                <ArrowLeft className="h-4 w-4" /> {practice ? 'Practice' : 'Mock Tests'}
            </Button>

            <Card className="px-5 py-6 sm:px-7">
                <p className="text-[13px] text-ink-muted">{attempt.testTitle}</p>
                <h1 className="mt-1 text-[26px] font-bold tracking-tight text-navy">
                    {attempted === 0 && attempt.score === 0
                        ? 'You did not answer any questions'
                        : practice
                            ? `You got ${attempt.correctCount} of ${attempted} right`
                            : `You scored ${formatMarks(attempt.score)} out of ${formatMarks(attempt.maxScore)}`}
                </h1>
                <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-5">
                    <Stat label="Attempted" value={`${attempted} of ${questions.length}`} />
                    <Stat label="Correct" value={attempt.correctCount} />
                    <Stat label="Incorrect" value={attempt.wrongCount} />
                    <Stat label="Accuracy" value={attempted ? pct(attempt.accuracy) : 'None yet'} />
                    <Stat label="Time" value={formatMs(attempt.durationMs)} />
                </dl>
                <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
                    {attempt.wrongCount > 0 && (
                        <Button
                            variant="accent"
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
                    {attempt.testId ? (
                        <Button variant="secondary" onClick={() => navigate(`/tests/${attempt.testId}`)}>
                            Retake
                        </Button>
                    ) : (
                        <Button
                            variant={attempt.wrongCount > 0 ? 'secondary' : 'accent'}
                            onClick={() => navigate(practice ? '/practice' : '/tests')}
                        >
                            {practice ? 'Choose another set' : 'Back to Mock Tests'}
                        </Button>
                    )}
                    <Button variant="ghost" onClick={() => navigate('/')}>
                        Home
                    </Button>
                </div>
            </Card>

            {!practice && (
                <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
                    <MarksLost attempt={attempt} questions={questions} />
                    <Comparison attempt={attempt} previous={previous} />
                    <Breakdown questions={questions} />
                    <TimeReport attempt={attempt} questions={questions} />
                </div>
            )}

            {attempt.wrongCount > 0 && (
                <Card className="p-5">
                    <h2 className="text-[15px] font-semibold text-navy">
                        {topics.length ? 'Topics to revise' : 'What comes back'}
                    </h2>
                    <p className="mt-0.5 text-[13px] text-ink-muted">
                        {attempt.wrongCount === 1 ? 'The question' : `The ${attempt.wrongCount} questions`} you got wrong{' '}
                        {attempt.wrongCount === 1 ? 'returns' : 'return'} in{' '}
                        <Link to="/review" className="font-semibold text-brand underline-offset-4 hover:text-brand-strong hover:underline">
                            Smart Revision
                        </Link>{' '}
                        the day after this session.
                    </p>
                    {topics.length > 0 && (
                        <ul className="mt-3 divide-y divide-line-soft text-sm">
                            {topics.map((topic) => (
                                <li key={topic.name} className="flex items-center justify-between gap-4 py-2.5 last:pb-0">
                                    <span>
                                        <span className="block font-medium">{topic.name}</span>
                                        <span className="num block text-[13px] text-ink-muted">
                                            {topic.wrong} of {topic.answered} wrong
                                        </span>
                                    </span>
                                    <Button
                                        size="sm"
                                        variant="secondary"
                                        disabled={quickTest.isPending}
                                        onClick={() =>
                                            quickTest.mutate({
                                                title: topic.name,
                                                filter: { labelIds: [topic.labelId], order: 'accuracy', limit: 20 },
                                            })
                                        }
                                    >
                                        Practise
                                    </Button>
                                </li>
                            ))}
                        </ul>
                    )}
                </Card>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-[15px] font-semibold">Solutions</h2>
                <Segmented<Filter>
                    value={filter}
                    onChange={setFilter}
                    options={[
                        { value: 'all', label: `All ${questions.length}` },
                        { value: 'wrong', label: `Wrong ${attempt.wrongCount}` },
                        { value: 'skipped', label: `Skipped ${attempt.skippedCount}` },
                        ...(practice ? [] : [{ value: 'marked' as const, label: 'Marked' }]),
                    ]}
                />
            </div>

            <div className="space-y-3">
                {visible.map((question, index) => (
                    <Card key={question.id}>
                        <CardBody className="space-y-4">
                            <div className="flex items-start gap-3">
                                <span
                                    className={cn(
                                        'num mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md text-[12px] font-bold',
                                        question.isCorrect === true && 'bg-good/15 text-good',
                                        question.isCorrect === false && 'bg-bad/15 text-bad',
                                        question.isCorrect === null && 'bg-ink/5 text-ink-faint',
                                    )}
                                >
                                    {index + 1}
                                </span>
                                <p className="flex-1 text-[15px] font-medium leading-relaxed">{question.stem}</p>
                                <span className="num shrink-0 text-[12px] text-ink-faint">
                                    {formatMs(question.timeSpentMs)}
                                </span>
                                <BookmarkButton question={question} />
                            </div>

                            <div className="grid gap-2 sm:grid-cols-2">
                                {question.options.map((option) => {
                                    const isCorrect = option.key === question.correctKey;
                                    const isPicked = option.key === question.selectedKey;
                                    return (
                                        <div
                                            key={option.key}
                                            className={cn(
                                                'flex items-start gap-2.5 rounded-lg border px-3 py-2 text-[13px]',
                                                isCorrect && 'border-good/40 bg-good/8 text-good',
                                                !isCorrect && isPicked && 'border-bad/40 bg-bad/8 text-bad',
                                                !isCorrect && !isPicked && 'border-line-soft text-ink-muted',
                                            )}
                                        >
                                            <span className="num font-bold">{option.key}</span>
                                            <span className="min-w-0 flex-1 leading-relaxed">{option.text}</span>
                                            {isCorrect && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                                            {!isCorrect && isPicked && <XCircle className="h-4 w-4 shrink-0" />}
                                        </div>
                                    );
                                })}
                            </div>

                            {question.isCorrect === null && (
                                <p className="text-[13px] text-ink-muted">
                                    {question.selectedKey === NOT_ATTEMPTED ? 'You chose "Not attempted".' : 'You left this blank.'}
                                </p>
                            )}

                            {question.explanation && (
                                <div className="rounded-lg border border-line-soft bg-elevated/50 px-3.5 py-3">
                                    <p className="text-[12px] font-semibold text-ink-faint">
                                        Explanation
                                    </p>
                                    <p className="mt-1.5 text-[13px] leading-relaxed text-ink-muted">{question.explanation}</p>
                                </div>
                            )}
                        </CardBody>
                    </Card>
                ))}

                {!visible.length && (
                    <p className="py-12 text-center text-[13px] text-ink-faint">Nothing in this filter.</p>
                )}
            </div>

            <p className="pb-4 text-center text-[12px] text-ink-faint">
                The questions you answered are on your revision schedule.{' '}
                <Link to="/review" className="text-brand underline-offset-4 hover:text-brand-strong hover:underline">
                    Go to Smart Revision
                </Link>
            </p>
        </div>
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

function Stat({ label, value }: { label: string; value: string | number }) {
    return (
        <div>
            <dt className="text-[13px] text-ink-muted">{label}</dt>
            <dd className="num mt-0.5 text-lg font-semibold text-navy">{value}</dd>
        </div>
    );
}
