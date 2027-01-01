import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { DIFFICULTY_NAMES, MIN_ACCURACY_ANSWERS, QUESTION_TYPE_NAMES, WEAK_TOPIC } from '@mantra/shared';
import { api } from '@/lib/api';
import type { GsPerformance } from '@/lib/types';
import { formatMarks, formatMs, langOf, pct, plural } from '@/lib/utils';
import { relativeDay } from '@/components/Heatmap';
import { PlanOnly } from '@/components/PlanOnly';
import { GsPerformanceSkeleton } from '@/components/Skeletons';
import { TopicProgress } from '@/components/TopicProgress';
import { BackLink, Button, EmptyState, LoadError, Page, Progress, rowClass, RowText, Section, Ticket, WithTicket } from '@/components/ui';

const HOME = '/practice/general-studies';

export function GsPerformancePage() {
    return (
        <Page title="Your performance" back={<BackLink to={HOME}>General Studies</BackLink>}>
            <PlanOnly feature="gs">
                <Performance />
            </PlanOnly>
        </Page>
    );
}

function Performance() {
    const navigate = useNavigate();
    const { data, error, isLoading, refetch } = useQuery({ queryKey: ['gs-performance'], queryFn: api.stats.gs, staleTime: 0 });

    if (isLoading) return <GsPerformanceSkeleton />;
    if (!data) return <LoadError title="Could not load your performance" error={error} onRetry={() => void refetch()} />;
    if (!data.total.tests) {
        return (
            <EmptyState
                scene="chart"
                title="Take your first General Studies test"
                description="After it, this page shows your accuracy and time in each subject, and which ones need work."
                action={<Button onClick={() => navigate(HOME)}>Choose a test</Button>}
            />
        );
    }

    return (
        <WithTicket ticket={<Overall total={data.total} />}>
            <Section title="Subjects and topics">
                <p className="mb-4 text-ink-muted">
                    Weakest first. Only timed tests count here, so practising your mistakes does not change these figures.
                </p>
                <TopicProgress
                    narrow
                    topics={data.topics}
                    onPractise={({ id, kind, subjectId }) =>
                        navigate(`${HOME}?${new URLSearchParams({ subject: subjectId, ...(kind === 'topic' && { part: id }) })}`)
                    }
                />
            </Section>
            <Kinds kinds={data.kinds} />
            <Section rows title="Latest tests">
                {data.tests.map((test) => (
                    <Link key={test.id} to={`/attempt/${test.id}/result`} className={rowClass}>
                        <RowText
                            title={<span lang={langOf(test.testTitle)}>{test.testTitle}</span>}
                            note={relativeDay(test.submittedAt)}
                        />
                        <span className="num shrink-0 text-ink-muted">
                            <b className="text-ink">{formatMarks(test.score)}</b> of {test.maxScore}
                        </span>
                    </Link>
                ))}
            </Section>
        </WithTicket>
    );
}

function Overall({ total: { tests, answers, correct, blank, timeMs } }: { total: GsPerformance['total'] }) {
    const enough = answers >= MIN_ACCURACY_ANSWERS;
    return (
        <Ticket
            title="General Studies"
            note={
                enough
                    ? `From ${plural(tests, 'timed test')}`
                    : `Answer ${plural(MIN_ACCURACY_ANSWERS - answers, 'more question')} in tests to see your accuracy.`
            }
            count={enough ? pct(correct / answers) : answers}
            unit={
                enough ? (
                    <>
                        answers
                        <br />
                        right
                    </>
                ) : answers === 1 ? (
                    'answer'
                ) : (
                    'answers'
                )
            }
            facts={[
                { label: 'Answered', value: `${answers} of ${answers + blank}` },
                { label: 'Right', value: correct },
                { label: 'Time each', value: answers ? formatMs(timeMs / answers) : '–' },
            ]}
        />
    );
}

/** Where the marks go by how hard a question was, and by whether it came from a real exam. */
function Kinds({ kinds }: { kinds: GsPerformance['kinds'] }) {
    if (!kinds.length) return null;
    const groups = [
        { title: 'Difficulty', of: 'difficulty' },
        { title: 'Previous-year questions (PYQ)', of: 'type' },
    ] as const;
    return (
        <Section title="Kinds of question">
            <div className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
                {groups.map(({ title, of }) => (
                    <div key={of}>
                        <h3 className="mb-3 font-semibold">{title}</h3>
                        <ul className="space-y-4">
                            {kinds
                                .filter((kind) => kind.of === of)
                                .map((kind) => {
                                    const enough = kind.answers >= WEAK_TOPIC.minAnswers;
                                    return (
                                        <li key={kind.value}>
                                            <div className="mb-1 flex items-baseline justify-between gap-3">
                                                <span>{kind.of === 'type' ? QUESTION_TYPE_NAMES[kind.value] : DIFFICULTY_NAMES[kind.value]}</span>
                                                <span className="num text-sm text-ink-muted">
                                                    {enough
                                                        ? `${pct(kind.correct / kind.answers)}, ${kind.correct} of ${kind.answers}`
                                                        : `${plural(kind.answers, 'answer')}, ${WEAK_TOPIC.minAnswers} needed`}
                                                </span>
                                            </div>
                                            <Progress value={enough ? kind.correct / kind.answers : 0} />
                                        </li>
                                    );
                                })}
                        </ul>
                    </div>
                ))}
            </div>
        </Section>
    );
}
