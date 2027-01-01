import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { CCE_PATTERN, examMinutes, type SmartFilter } from '@mantra/shared';
import { api } from '@/lib/api';
import type { PracticeLabel, TestSummary } from '@/lib/types';
import { useQuickTest } from '@/lib/useQuickTest';
import { formatMarks, langOf, pct, plural } from '@/lib/utils';
import { DrillRow } from '@/components/DrillRow';
import { PlanOnly } from '@/components/PlanOnly';
import { MockRules, type Mock } from '@/components/MockRules';
import { relativeDay } from '@/components/Heatmap';
import { freeTry, useLimits, useMe } from '@/lib/useMe';
import { FilterPanel } from '@/components/FilterPanel';
import { ListSkeleton, MocksSkeleton } from '@/components/Skeletons';
import { Button, EmptyState, Input, Label, LoadError, Modal, Page, rowClass, RowText, Section, Switch, Ticket, WithTicket } from '@/components/ui';

export function TestsPage() {
    const navigate = useNavigate();
    const [builderOpen, setBuilderOpen] = useState(false);
    const me = useMe();
    const isAdmin = me.data?.user.isAdmin;
    const limits = useLimits();
    const tests = useQuery({ queryKey: ['tests'], queryFn: api.tests.list });
    const mocks = useQuery({ queryKey: ['mocks'], queryFn: api.attempts.mocks, staleTime: 0 });
    // One message when nothing at all could be loaded, instead of one for each part.
    const nothing = !tests.data && !mocks.data && tests.isError && mocks.isError;

    return (
        <Page
                title="Mocks"
                note="Timed papers with real marking."
                action={
                    <div className="flex gap-2">
                        {!limits && (
                            <Button size="sm" variant="secondary" onClick={() => setBuilderOpen(true)}>
                                Build your own
                            </Button>
                        )}
                        {isAdmin && (
                            <Button size="sm" variant="secondary" onClick={() => navigate('/import')}>
                                Upload a paper
                            </Button>
                        )}
                    </div>
                }
        >

            {nothing ? (
                <LoadError
                    title="Could not load mocks"
                    error={tests.error}
                    onRetry={() => void Promise.all([me.refetch(), tests.refetch(), mocks.refetch()])}
                />
            ) : (
                <div className="stagger space-y-8">
                    <PlanOnly feature="mocks">
                        <Mocks />
                    </PlanOnly>
                    {limits && (['subject_test', 'full_test'] as const).some((kind) => freeTry(me.data!.user, kind) === 'free') && (
                        <Section rows title="Free to try">
                            <DrillRow
                                title="General Studies"
                                detail="Take a timed test without a plan"
                                onClick={() => navigate('/practice/general-studies')}
                            />
                        </Section>
                    )}
                    <div className="grid items-start gap-x-6 gap-y-8 lg:grid-cols-2 stagger [&>*:only-child]:col-span-full">
                        <Results />
                        <SavedTests />
                    </div>
                </div>
            )}

            <SmartTestBuilder open={builderOpen} onClose={() => setBuilderOpen(false)} />
        </Page>
    );
}

function SavedTests() {
    const queryClient = useQueryClient();
    const isAdmin = useMe().data?.user.isAdmin;
    const [deleting, setDeleting] = useState<TestSummary | null>(null);
    const { data, isLoading, error, refetch } = useQuery({ queryKey: ['tests'], queryFn: api.tests.list });

    const remove = useMutation({
        mutationFn: (id: string) => api.tests.remove(id),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ['tests'] });
            setDeleting(null);
            toast.success('Test deleted');
        },
        onError: () => toast.error('Could not delete it. Check your internet and try again.'),
    });

    if (isLoading) return <ListSkeleton />;
    if (!data) return <LoadError compact title="Could not load saved tests" error={error} onRetry={() => void refetch()} />;
    if (!data.tests.length) return null;

    return (
        <Section rows title="Saved papers and your own tests">
                {data.tests.map((test) => (
                    <div key={test.id} className="flex items-center">
                        <Link to={`/tests/${test.id}`} className={rowClass}>
                            <RowText title={<span lang={langOf(test.title)}>{test.title}</span>} note={testNote(test)} />
                            <ChevronRight className="size-5 shrink-0 text-ink-muted" />
                        </Link>
                        {(!test.shared || isAdmin) && (
                            <Button
                                variant="ghost"
                                size="icon"
                                className="shrink-0 text-ink-muted"
                                aria-label={`Delete ${test.title}`}
                                onClick={() => setDeleting(test)}
                            >
                                <Trash2 className="h-5 w-5" />
                            </Button>
                        )}
                    </div>
                ))}
            <Modal
                open={Boolean(deleting)}
                onClose={() => setDeleting(null)}
                title="Delete this test?"
                description={deleting ? `${deleting.title}. Its questions stay in the question bank.` : undefined}
            >
                <div className="flex flex-col gap-2 sm:flex-row-reverse">
                    <Button variant="danger" loading={remove.isPending} onClick={() => deleting && remove.mutate(deleting.id)}>
                        Delete test
                    </Button>
                    <Button variant="secondary" onClick={() => setDeleting(null)}>
                        Keep it
                    </Button>
                </div>
            </Modal>
        </Section>
    );
}

function testNote(test: TestSummary): string {
    return [
        plural(test.questionCount, 'question'),
        test.config.durationMinutes ? plural(test.config.durationMinutes, 'minute') : 'no clock',
        test.kind === 'smart' && 'a new set each time',
        test.bestPercentage !== null && `your best ${Math.round(test.bestPercentage)}%`,
        test.lastAttemptedAt ? `last taken ${relativeDay(test.lastAttemptedAt)}` : 'not taken yet',
    ]
        .filter(Boolean)
        .join(', ');
}

const SUBJECT_MOCK_SIZE = 50;
/** Fewer questions than this do not make a paper. */
const MIN_PAPER = 10;

/** Papers built from the question bank. */
function Mocks() {
    const quickTest = useQuickTest();
    const [mock, setMock] = useState<Mock | null>(null);
    const practice = useQuery({ queryKey: ['practice', 'mocks'], queryFn: () => api.practice({ mocks: '1' }), staleTime: 0 });

    if (practice.isLoading) return <MocksSkeleton />;
    if (!practice.data) {
        return <LoadError title="Could not load mocks" error={practice.error} onRetry={() => void practice.refetch()} />;
    }

    const { total, subjects, papers } = practice.data;
    const paper = (title: string, labelIds: string[], questions: number): Mock => ({
        title,
        labelIds,
        questions,
        minutes: examMinutes(questions),
    });
    const usable = (labels: PracticeLabel[]) => labels.filter((label) => label.total >= MIN_PAPER);

    return (
        <>
            <WithTicket
                ticket={
                    <Ticket
                        title="Full mock"
                        note="The BPSC CCE prelims pattern"
                        count={CCE_PATTERN.questions}
                        unit={
                            <>
                                questions
                                <br />
                                {CCE_PATTERN.durationMinutes / 60} hours
                            </>
                        }
                        facts={[
                            { label: 'Right', value: `+${formatMarks(CCE_PATTERN.marksPerCorrect)}` },
                            { label: 'Wrong', value: `−${formatMarks(CCE_PATTERN.negativeMarks)}` },
                            { label: 'Left blank', value: `−${formatMarks(CCE_PATTERN.blankMarks)}` },
                        ]}
                    >
                        {total >= CCE_PATTERN.questions ? (
                            <Button
                                variant="paper"
                                className="mt-6 w-full"
                                onClick={() => setMock(paper('Full-length mock', [], CCE_PATTERN.questions))}
                            >
                                Take a full mock
                            </Button>
                        ) : (
                            <p className="mt-5">
                                This opens once the question bank has {CCE_PATTERN.questions} questions. It has {total} now.
                            </p>
                        )}
                        {total >= CCE_PATTERN.questions && subjects.length > 0 && subjects.length < 3 && (
                            <p className="mt-3 text-sm">
                                The question bank covers {subjects.map((subject) => subject.name).join(' and ')} so far. The real
                                paper covers more subjects.
                            </p>
                        )}
                    </Ticket>
                }
            >
                <PaperList
                    title="Previous-year papers"
                    papers={usable(papers).map((label) => paper(label.name, [label.id], Math.min(label.total, CCE_PATTERN.questions)))}
                    onPick={setMock}
                />
                <PaperList
                    title="By subject"
                    papers={usable(subjects).map((label) =>
                        paper(`${label.name} mock`, [label.id], Math.min(label.total, SUBJECT_MOCK_SIZE)),
                    )}
                    onPick={setMock}
                />
            </WithTicket>

            <MockRules
                mock={mock}
                starting={quickTest.isPending}
                onClose={() => setMock(null)}
                onStart={({ title, labelIds, questions, minutes }) =>
                    quickTest.mutate({
                        title,
                        mode: 'exam',
                        filter: { labelIds, limit: questions },
                        config: {
                            durationMinutes: minutes,
                            marksPerCorrect: CCE_PATTERN.marksPerCorrect,
                            negativeMarks: CCE_PATTERN.negativeMarks,
                            blankMarks: CCE_PATTERN.blankMarks,
                            shuffleOptions: true,
                        },
                    })
                }
            />
        </>
    );
}

const RESULTS_SHOWN = 5;

/** Past mocks stay open on either plan. */
function Results() {
    const [all, setAll] = useState(false);
    const limits = useLimits();
    const { data, isError, error, refetch } = useQuery({ queryKey: ['mocks'], queryFn: api.attempts.mocks, staleTime: 0 });
    if (isError && !data) return <LoadError compact title="Could not load your results" error={error} onRetry={() => void refetch()} />;
    const submitted = data?.attempts.filter((attempt) => attempt.state === 'submitted') ?? [];
    if (!data) return <ListSkeleton />;
    // On Free the page already says what mocks are.
    if (!submitted.length && limits) return null;
    if (!submitted.length) {
        return (
            <Section title="Your results">
                <EmptyState
                    inside
                    compact
                    title="No mocks taken yet"
                    description="After your first one, your score, your time on each question and the marks you lost are kept here."
                />
            </Section>
        );
    }

    return (
        <Section rows title="Your results">
            {(all ? submitted : submitted.slice(0, RESULTS_SHOWN)).map((attempt) => (
                <Link key={attempt.id} to={`/attempt/${attempt.id}/result`} className={rowClass}>
                    <RowText
                        title={<span lang={langOf(attempt.testTitle)}>{attempt.testTitle}</span>}
                        note={`${relativeDay(attempt.submittedAt)}, ${
                            attempt.correctCount + attempt.wrongCount ? `${pct(attempt.accuracy)} right` : 'nothing answered'
                        }`}
                    />
                    <span className="num shrink-0">
                        <b>{formatMarks(attempt.score)}</b>
                        <span className="text-ink-muted"> of {formatMarks(attempt.maxScore)}</span>
                    </span>
                </Link>
            ))}
            {!all && submitted.length > RESULTS_SHOWN && (
                <Button variant="ghost" className="w-full rounded-none" onClick={() => setAll(true)}>
                    Show all {submitted.length}
                </Button>
            )}
        </Section>
    );
}

function PaperList({ title, papers, onPick }: { title: string; papers: Mock[]; onPick: (mock: Mock) => void }) {
    if (!papers.length) return null;
    return (
        <Section rows title={title}>
            {papers.map((mock) => (
                <DrillRow
                    key={mock.labelIds[0]}
                    title={mock.title}
                    detail={`${plural(mock.questions, 'question')}, ${plural(mock.minutes, 'minute')}`}
                    onClick={() => onPick(mock)}
                />
            ))}
        </Section>
    );
}

function SmartTestBuilder({ open, onClose }: { open: boolean; onClose: () => void }) {
    const navigate = useNavigate();
    const queryClient = useQueryClient();

    const [title, setTitle] = useState('');
    const [filter, setFilter] = useState<Partial<SmartFilter>>({ limit: 25, order: 'random', status: 'all' });
    const [timed, setTimed] = useState(true);
    const [negative, setNegative] = useState(true);

    const preview = useQuery({
        queryKey: ['question-count', filter],
        queryFn: () => api.questions.count(filter),
        enabled: open,
    });

    const create = useMutation({
        mutationFn: () =>
            api.tests.create({
                title: title.trim() || 'My test',
                kind: 'smart',
                filter,
                config: {
                    durationMinutes: timed ? examMinutes(willUse) : null,
                    negativeMarks: negative ? CCE_PATTERN.negativeMarks : 0,
                    blankMarks: negative ? CCE_PATTERN.blankMarks : 0,
                    shuffleQuestions: true,
                },
            }),
        onSuccess: ({ test }) => {
            void queryClient.invalidateQueries({ queryKey: ['tests'] });
            onClose();
            navigate(`/tests/${test.id}`);
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : 'Could not create test'),
    });

    const available = preview.data?.total ?? 0;
    const willUse = Math.min(available, filter.limit ?? 25);

    return (
        <Modal
            open={open}
            onClose={onClose}
            title="Build your own test"
            description="Choose what to include. Each time you take it, you get a new set."
        >
            <div className="space-y-5">
                <div>
                    <Label htmlFor="test-name">Name</Label>
                    <Input
                        id="test-name"
                        value={title}
                        onChange={(event) => setTitle(event.target.value)}
                        placeholder="Polity weak areas"
                    />
                </div>

                <FilterPanel value={filter} onChange={setFilter} />

                <div className="divide-y border-y">
                    <Switch checked={timed} onChange={setTimed} label="Timed at exam pace" />
                    <Switch checked={negative} onChange={setNegative} label="Exam marking: −1/3 for a wrong answer or a blank" />
                </div>

                {preview.isError ? (
                    <p role="alert" className="text-bad">
                        Could not count the questions. Check your internet.
                    </p>
                ) : (
                    <p role="status" className="num">
                        {preview.isPending
                            ? 'Counting…'
                            : available === 0
                              ? 'No questions match. Choose fewer filters.'
                              : `${plural(available, 'question')} match${available === 1 ? 'es' : ''}. Your test will have ${willUse}.`}
                    </p>
                )}
                <Button className="w-full" loading={create.isPending} disabled={available === 0} onClick={() => create.mutate()}>
                    Create the test
                </Button>
            </div>
        </Modal>
    );
}
