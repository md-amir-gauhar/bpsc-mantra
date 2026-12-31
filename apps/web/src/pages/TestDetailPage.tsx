import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { AttemptMode } from '@mantra/shared';
import { api } from '@/lib/api';
import { useLimits } from '@/lib/useMe';
import { useStartAttempt } from '@/lib/useStartAttempt';
import { formatMarks, langOf, plural } from '@/lib/utils';
import { TestSkeleton } from '@/components/Skeletons';
import { BackLink, Badge, Button, Card, Choices, Ledger, LoadError, Page, Section } from '@/components/ui';

export function TestDetailPage() {
    const { id = '' } = useParams();
    const limits = useLimits();
    const [chosen, setMode] = useState<AttemptMode | null>(null);
    const mode = chosen ?? (limits ? 'practice' : 'exam');

    const { data, isLoading, error, refetch } = useQuery({ queryKey: ['test', id], queryFn: () => api.tests.get(id) });
    const start = useStartAttempt();

    const back = (
        <BackLink onBand to="/tests">
            Mocks
        </BackLink>
    );
    if (isLoading) {
        return (
            <Page back={back} title={<span className="block h-6 w-56 rounded-[5px] bg-on-band/30" />}>
                <TestSkeleton />
            </Page>
        );
    }
    if (!data) {
        return (
            <Page tabs={back}>
                <LoadError title="Could not load this test" error={error} onRetry={() => void refetch()} />
            </Page>
        );
    }

    const { test } = data;
    const { durationMinutes, marksPerCorrect, negativeMarks, blankMarks } = test.config;
    const usable =
        test.kind === 'smart' ? Math.min(test.availableQuestions, test.filter?.limit ?? 25) : test.questionCount;

    return (
        <Page
            back={back}
            title={<span lang={langOf(test.title)}>{test.title}</span>}
            note={test.description && <span className="[overflow-wrap:anywhere]">{test.description}</span>}
            className="grid items-start gap-x-6 gap-y-7 lg:grid-cols-[1.35fr_1fr]"
        >
            <Card className="p-4 lg:p-6">
                <h2 className="mb-3 text-xl font-semibold">How do you want to take it?</h2>
                <Choices<AttemptMode>
                    label="How do you want to take it?"
                    value={mode}
                    onChange={setMode}
                    options={[
                        {
                            value: 'exam',
                            title: (
                                <>
                                    As an exam {limits && <Badge tone="brand">Pro</Badge>}
                                </>
                            ),
                            note: `${durationMinutes ? `${plural(durationMinutes, 'minute')}, and the paper is submitted when time is up. ` : 'No clock. '}Answers are shown at the end.`,
                        },
                        { value: 'practice', title: 'As practice', note: 'No clock. You see the answer after each question.' },
                    ]}
                />
                {mode === 'exam' && Boolean(blankMarks) && (
                    <p className="mt-3 rounded-control bg-bad-soft px-3 py-2.5 text-bad">
                        <b>A blank loses marks. E does not.</b> If you cannot answer a question, choose E.
                    </p>
                )}
                <Button
                    className="mt-4 w-full"
                    loading={start.isPending}
                    disabled={usable === 0}
                    onClick={() => start.mutate({ testId: id, mode })}
                >
                    {mode === 'exam' ? 'Start the exam' : 'Start practice'}
                </Button>
                {usable === 0 && <p className="mt-2 text-ink-muted">No questions match this test right now.</p>}
            </Card>

            <Section onBand="lg" title="About this test">
                <Ledger
                    rows={[
                        { label: 'Questions', value: usable },
                        { label: 'Time', value: durationMinutes ? plural(durationMinutes, 'minute') : 'No limit' },
                        { label: 'Right answer', value: `+${formatMarks(marksPerCorrect)}` },
                        { label: 'Wrong answer', value: negativeMarks ? `−${formatMarks(negativeMarks)}` : '0' },
                        { label: 'Left blank', value: blankMarks ? `−${formatMarks(blankMarks)}` : '0' },
                        { label: 'Times you took it', value: test.attemptCount },
                        ...(test.bestPercentage !== null
                            ? [{ label: 'Your best', value: `${Math.round(test.bestPercentage)}% of the marks` }]
                            : []),
                    ]}
                />
                {test.kind === 'smart' && (
                    <p className="mt-2 text-ink-muted">
                        Each time draws a new set of {usable} from the {plural(test.availableQuestions, 'question')} that match.
                    </p>
                )}
            </Section>
        </Page>
    );
}
