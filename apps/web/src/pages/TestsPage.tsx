import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    Clock,
    Filter,
    Layers,
    Plus,
    Sparkles,
    Trash2,
    Trophy,
    Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { CCE_PATTERN, examMinutes, type SmartFilter } from '@mantra/shared';
import { api } from '@/lib/api';
import type { PracticeLabel } from '@/lib/types';
import { useQuickTest } from '@/lib/useQuickTest';
import { cn, formatMarks, pct, plural } from '@/lib/utils';
import { DrillRow } from '@/components/DrillRow';
import { ProOnly } from '@/components/Pro';
import { MockRules, type Mock } from '@/components/MockRules';
import { relativeDay } from '@/components/Heatmap';
import { useLimits, useMe } from '@/lib/useMe';
import { FilterPanel } from '@/components/FilterPanel';
import {
    Badge,
    Button,
    Card,
    CardBody,
    EmptyState,
    Input,
    Label,
    Modal,
    Skeleton,
    Switch,
} from '@/components/ui';

export function TestsPage() {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const [builderOpen, setBuilderOpen] = useState(false);
    const isAdmin = useMe().data?.user.isAdmin;
    const limits = useLimits();

    const { data, isLoading } = useQuery({ queryKey: ['tests'], queryFn: api.tests.list });

    const remove = useMutation({
        mutationFn: (id: string) => api.tests.remove(id),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ['tests'] });
            toast.success('Test deleted');
        },
    });

    return (
        <div className="space-y-6">
            <header className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-[26px] font-bold tracking-tight text-navy">Mock Tests</h1>
                    <p className="mt-1 text-ink-muted">Timed papers, marked the way BPSC marks them.</p>
                </div>
                <div className="flex gap-2">
                    {isAdmin && <Button variant="outline" onClick={() => navigate('/import')}>
                        <Upload className="h-4 w-4" /> Import
                    </Button>}
                    {!limits && <Button variant="secondary" onClick={() => setBuilderOpen(true)}>
                        <Plus className="h-4 w-4" /> Custom test
                    </Button>}
                </div>
            </header>

            <ProOnly feature="mocks">
                <Mocks />
            </ProOnly>
            <Results />

            {(isLoading || Boolean(data?.tests.length)) && (
                <h2 className="text-[15px] font-semibold text-navy">Saved papers and custom tests</h2>
            )}
            {isLoading ? (
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {Array.from({ length: 6 }).map((_, i) => (
                        <Skeleton key={i} className="h-[168px]" />
                    ))}
                </div>
            ) : data?.tests.length ? (
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {data.tests.map((test) => (
                        <Card key={test.id} className="flex h-full flex-col p-4">
                            <div className="flex items-start justify-between gap-2">
                                <Badge tone={test.kind === 'smart' ? 'brand' : 'neutral'}>
                                    {test.kind === 'smart' ? (
                                        <>
                                            <Sparkles className="h-3 w-3" /> Custom
                                        </>
                                    ) : (
                                        <>
                                            <Layers className="h-3 w-3" /> Paper
                                        </>
                                    )}
                                </Badge>
                                {(!test.shared || isAdmin) && <button
                                    type="button"
                                    onClick={() => {
                                        if (confirm(`Delete "${test.title}"? Your questions stay in the library.`)) {
                                            remove.mutate(test.id);
                                        }
                                    }}
                                    className="-mr-1.5 -mt-1.5 grid h-9 w-9 place-items-center rounded-lg text-ink-faint transition-colors hover:bg-bad/10 hover:text-bad"
                                    aria-label="Delete test"
                                >
                                    <Trash2 className="h-3.5 w-3.5" />
                                </button>}
                            </div>

                            <Link to={`/tests/${test.id}`} className="mt-3 flex-1">
                                <p className="line-clamp-2 text-[15px] font-semibold leading-snug">{test.title}</p>
                                {test.description && (
                                    <p className="mt-1 line-clamp-2 text-[12px] text-ink-faint">{test.description}</p>
                                )}
                            </Link>

                            <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] text-ink-faint">
                                <span className="num">{test.questionCount} questions</span>
                                {test.config.durationMinutes && (
                                    <span className="num flex items-center gap-1">
                                        <Clock className="h-3 w-3" /> {test.config.durationMinutes}m
                                    </span>
                                )}
                                {test.bestPercentage !== null && (
                                    <span
                                        className={cn(
                                            'num flex items-center gap-1',
                                            test.bestPercentage >= 75 ? 'text-good' : 'text-warn',
                                        )}
                                    >
                                        <Trophy className="h-3 w-3" /> {Math.round(test.bestPercentage)}%
                                    </span>
                                )}
                            </div>

                            <div className="mt-3 flex items-center justify-between border-t border-line-soft pt-3">
                                <span className="text-[12px] text-ink-faint">
                                    {test.lastAttemptedAt ? relativeDay(test.lastAttemptedAt) : 'Never attempted'}
                                </span>
                                <Button size="sm" variant="secondary" onClick={() => navigate(`/tests/${test.id}`)}>
                                    Open
                                </Button>
                            </div>
                        </Card>
                    ))}
                </div>
            ) : null}

            <SmartTestBuilder open={builderOpen} onClose={() => setBuilderOpen(false)} />
        </div>
    );
}

const SUBJECT_MOCK_SIZE = 50;
/** Fewer questions than this do not make a paper. */
const MIN_PAPER = 10;

/** Papers built from the question bank. */
function Mocks() {
    const quickTest = useQuickTest();
    const [mock, setMock] = useState<Mock | null>(null);
    const practice = useQuery({ queryKey: ['practice'], queryFn: api.practice, staleTime: 0 });

    if (practice.isLoading) return <Skeleton className="h-64" />;
    if (!practice.data) return <EmptyState title="Could not load mock tests" description={practice.error?.message} />;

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
            <Card className="p-5 sm:p-6">
                <h2 className="text-lg font-semibold text-navy">Full-length mock</h2>
                <p className="mt-1 text-ink-muted">
                    {CCE_PATTERN.questions} questions in {CCE_PATTERN.durationMinutes / 60} hours, as in the BPSC CCE
                    prelims.
                </p>
                {total >= CCE_PATTERN.questions ? (
                    <>
                        {subjects.length > 0 && subjects.length < 3 && (
                            <p className="mt-2 text-[13px] text-ink-muted">
                                Your question bank covers {subjects.map((subject) => subject.name).join(' and ')} so far. The
                                real paper covers more subjects.
                            </p>
                        )}
                        <Button
                            variant="accent"
                            className="mt-4"
                            onClick={() => setMock(paper('Full-length mock', [], CCE_PATTERN.questions))}
                        >
                            Take a full mock
                        </Button>
                    </>
                ) : (
                    <p className="mt-2 text-[13px] text-ink-muted">
                        This opens once the question bank has {CCE_PATTERN.questions} questions. It has {total} now.
                    </p>
                )}
            </Card>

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
                        },
                    })
                }
            />
        </>
    );
}

/** Past mocks stay open on either plan. */
function Results() {
    const { data } = useQuery({ queryKey: ['mocks'], queryFn: api.attempts.mocks, staleTime: 0 });
    const submitted = data?.attempts.filter((attempt) => attempt.state === 'submitted') ?? [];
    if (!submitted.length) return null;

    return (
        <section>
            <h2 className="mb-3 text-[15px] font-semibold text-navy">Your results</h2>
            <Card className="divide-y divide-line-soft">
                {submitted.slice(0, 5).map((attempt) => (
                    <Link
                        key={attempt.id}
                        to={`/attempt/${attempt.id}/result`}
                        className="group flex items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-raised"
                    >
                        <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold group-hover:text-brand">
                                {attempt.testTitle}
                            </span>
                            <span className="block text-[13px] text-ink-muted">
                                {relativeDay(attempt.submittedAt)},{' '}
                                {attempt.correctCount + attempt.wrongCount
                                    ? `${pct(attempt.accuracy)} accuracy`
                                    : 'nothing answered'}
                            </span>
                        </span>
                        <span className="num shrink-0 text-sm font-semibold text-navy">
                            {formatMarks(attempt.score)} / {formatMarks(attempt.maxScore)}
                        </span>
                    </Link>
                ))}
            </Card>
        </section>
    );
}

function PaperList({ title, papers, onPick }: { title: string; papers: Mock[]; onPick: (mock: Mock) => void }) {
    if (!papers.length) return null;
    return (
        <section>
            <h2 className="mb-3 text-[15px] font-semibold text-navy">{title}</h2>
            <Card className="divide-y divide-line-soft">
                {papers.map((mock) => (
                    <DrillRow
                        key={mock.labelIds[0]}
                        title={mock.title}
                        detail={`${plural(mock.questions, 'question')}, ${plural(mock.minutes, 'minute')}`}
                        onClick={() => onPick(mock)}
                    />
                ))}
            </Card>
        </section>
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
                title: title.trim() || 'Custom test',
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
            title="Build a custom test"
            description="Choose what to include. Every attempt draws a fresh set."
            size="lg"
        >
            <div className="space-y-5">
                <div>
                    <Label>Test name</Label>
                    <Input
                        value={title}
                        onChange={(event) => setTitle(event.target.value)}
                        placeholder="Polity weak areas"
                        autoFocus
                    />
                </div>

                <FilterPanel value={filter} onChange={setFilter} />

                <div className="flex flex-wrap gap-5 border-t border-line-soft pt-4">
                    <Switch checked={timed} onChange={setTimed} label="Timed at exam pace" />
                    <Switch checked={negative} onChange={setNegative} label="Exam marking (−1/3 for a wrong answer or a blank)" />
                </div>

                <div className="flex items-center justify-between rounded-xl border border-line-soft bg-elevated/60 px-4 py-3">
                    <span className="flex items-center gap-2 text-[13px] text-ink-muted">
                        <Filter className="h-3.5 w-3.5" />
                        {preview.isFetching ? 'Counting…' : `${available} questions match`}
                    </span>
                    <span className="num text-[13px] font-semibold">{willUse} will be used</span>
                </div>

                <div className="flex justify-end gap-2">
                    <Button variant="ghost" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button loading={create.isPending} disabled={available === 0} onClick={() => create.mutate()}>
                        Create test
                    </Button>
                </div>
            </div>
        </Modal>
    );
}
