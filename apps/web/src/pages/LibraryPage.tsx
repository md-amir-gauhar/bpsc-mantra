import { useEffect, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { SlidersHorizontal, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { SmartFilter } from '@mantra/shared';
import { api } from '@/lib/api';
import { useMe } from '@/lib/useMe';
import { useQuickTest } from '@/lib/useQuickTest';
import { langOf, pct, plural } from '@/lib/utils';
import { BookmarkButton } from '@/components/BookmarkButton';
import { ExpandableQuestion } from '@/components/ExpandableQuestion';
import { FilterPanel } from '@/components/FilterPanel';
import { PracticeTabs } from '@/components/PracticeTabs';
import { PlanOnly } from '@/components/PlanOnly';
import { Explanation, Options, QuestionNote } from '@/components/Question';
import { QuestionsSkeleton } from '@/components/Skeletons';
import { Button, Card, EmptyState, Input, LoadError, Modal, Page } from '@/components/ui';

type QuestionRow = Awaited<ReturnType<typeof api.questions.search>>['questions'][number];

const START: Partial<SmartFilter> = { limit: 50, order: 'newest', status: 'all' };
/** Long enough that a search is sent for a word, not for each letter. */
const TYPING_MS = 400;

export function LibraryPage() {
    return (
        <Page title="Practice" tabs={<PracticeTabs />}>
            <PlanOnly feature="bank">
                <Questions />
            </PlanOnly>
        </Page>
    );
}

function Questions() {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const quickTest = useQuickTest();
    const isAdmin = useMe().data?.user.isAdmin;

    const [filter, setFilter] = useState(START);
    const [search, setSearch] = useState('');
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [deleting, setDeleting] = useState<QuestionRow | null>(null);

    useEffect(() => {
        const timer = setTimeout(() => setFilter((now) => ({ ...now, search: search.trim() || undefined })), TYPING_MS);
        return () => clearTimeout(timer);
    }, [search]);

    const { data, isLoading, isFetching, error, refetch } = useQuery({
        queryKey: ['questions', filter],
        queryFn: () => api.questions.search(filter),
        placeholderData: keepPreviousData,
    });

    const remove = useMutation({
        mutationFn: (id: string) => api.questions.remove(id),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ['questions'] });
            setDeleting(null);
            toast.success('Question deleted');
        },
        onError: () => toast.error('Could not delete it. Check your internet and try again.'),
    });

    const chosen =
        Number(filter.status !== 'all') + (filter.magazineIds?.length ?? 0) + (filter.labelIds?.length ?? 0);
    const clear = () => {
        setSearch('');
        setFilter(START);
    };
    const setSize = Math.min(data?.total ?? 0, 50);

    return (
        <>
            <div className="grid-page">
                <div className="lg:col-span-7 xl:col-span-8">
                    <Card className="p-4">
                        <div className="flex gap-2">
                            <Input
                                type="search"
                                aria-label="Search the questions"
                                placeholder="Search, in Hindi or English"
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                            />
                            <Button
                                variant="secondary"
                                className="shrink-0 lg:hidden"
                                aria-label={chosen > 0 ? `Filter, ${chosen} chosen` : undefined}
                                onClick={() => setFiltersOpen(true)}
                            >
                                <SlidersHorizontal className="size-5" /> <span className="max-sm:sr-only">Filter</span>
                                {chosen > 0 && <span className="num rounded-full bg-brand px-2 text-sm text-on-brand">{chosen}</span>}
                            </Button>
                        </div>
                        {data && data.questions.length > 0 && (
                            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                                <p role="status" className="num text-ink-muted">
                                    {isFetching ? 'Searching…' : `${plural(data.total, 'question')} found`}
                                </p>
                                <Button
                                    className="max-sm:w-full"
                                    loading={quickTest.isPending}
                                    onClick={() => quickTest.mutate({ title: 'Custom set', filter: { ...filter, limit: setSize } })}
                                >
                                    {data.total > setSize ? `Practise ${setSize} of these` : `Practise ${setSize === 1 ? 'it' : `these ${setSize}`}`}
                                </Button>
                            </div>
                        )}
                    </Card>

                    {isLoading ? (
                        <QuestionsSkeleton />
                    ) : !data ? (
                        <div className="mt-4">
                            <LoadError title="Could not search the questions" error={error} onRetry={() => void refetch()} />
                        </div>
                    ) : data.questions.length === 0 ? (
                        <div className="mt-4">
                            <EmptyState
                                scene="search"
                                title={search ? <>Nothing found for “{search}”</> : 'No questions match these filters'}
                                description={
                                    search
                                        ? `Try one word, or the same word in ${langOf(search) === 'hi' ? 'English' : 'Hindi'}.${chosen > 0 ? ' Your filters are also hiding some questions.' : ''}`
                                        : 'Remove a filter or two to see more.'
                                }
                                action={
                                    <>
                                        <Button variant="secondary" onClick={clear}>
                                            Clear search and filters
                                        </Button>
                                        {isAdmin && (
                                            <Button variant="secondary" onClick={() => navigate('/import')}>
                                                Upload a CSV
                                            </Button>
                                        )}
                                    </>
                                }
                            />
                        </div>
                    ) : (
                        <>
                            <ul className="mt-4 divide-y overflow-hidden rounded-card border bg-surface">
                                {data.questions.map((question) => (
                                    <ExpandableQuestion key={question.id} stem={question.stem} note={questionNote(question)}>
                                        <Options options={question.options} selected={null} correctKey={question.correctKey} />
                                        <Explanation question={question} />
                                        {question.sourceRef && (
                                            <p className="mt-2 text-sm text-ink-muted">Source: {question.sourceRef}</p>
                                        )}
                                        <div className="mt-2 flex flex-wrap items-center gap-x-2 [&>button:first-child]:-ml-3">
                                            <BookmarkButton question={question} />
                                            <QuestionNote questionId={question.id} />
                                            {(!question.shared || isAdmin) && (
                                                <Button variant="ghost" size="sm" className="text-bad" onClick={() => setDeleting(question)}>
                                                    <Trash2 className="h-5 w-5" /> Delete
                                                </Button>
                                            )}
                                        </div>
                                    </ExpandableQuestion>
                                ))}
                            </ul>
                            {data.total > data.questions.length && (
                                <p className="num py-4 text-ink-muted">
                                    Showing the first {data.questions.length} of {data.total}. Search or filter to see the rest.
                                </p>
                            )}
                        </>
                    )}
                </div>

                <aside
                    aria-label="Filters"
                    className="sticky top-6 hidden max-h-[calc(100dvh-3rem)] overflow-y-auto rounded-card border bg-surface p-4 lg:col-span-5 lg:block xl:col-span-4"
                >
                    <FilterPanel value={filter} onChange={setFilter} showLimit={false} showSearch={false} />
                </aside>
            </div>

            <Modal open={filtersOpen} onClose={() => setFiltersOpen(false)} title="Filter">
                <FilterPanel value={filter} onChange={setFilter} showLimit={false} showSearch={false} />
                <div className="sticky -bottom-5 -mx-4 mt-5 flex gap-2 border-t border-line bg-surface px-4 pb-5 pt-3">
                    <Button className="flex-1" onClick={() => setFiltersOpen(false)}>
                        {isFetching || !data ? 'Show questions' : `Show ${plural(data.total, 'question')}`}
                    </Button>
                    {chosen > 0 && (
                        <Button variant="secondary" onClick={() => setFilter({ ...START, search: filter.search })}>
                            Clear
                        </Button>
                    )}
                </div>
            </Modal>

            <Modal
                open={Boolean(deleting)}
                onClose={() => setDeleting(null)}
                title="Delete this question?"
                description="Its revision history goes too. This cannot be undone."
            >
                <p className="line-clamp-3">{deleting?.stem}</p>
                <div className="mt-5 flex flex-col gap-2 sm:flex-row-reverse">
                    <Button variant="danger" loading={remove.isPending} onClick={() => deleting && remove.mutate(deleting.id)}>
                        Delete question
                    </Button>
                    <Button variant="secondary" onClick={() => setDeleting(null)}>
                        Keep it
                    </Button>
                </div>
            </Modal>
        </>
    );
}

function questionNote(question: QuestionRow): string {
    const { timesAnswered, timesCorrect, reviewState, labels } = question;
    return [
        ...labels.map((label) => label.name),
        timesAnswered > 0 ? `${pct(timesCorrect / timesAnswered)} right in ${plural(timesAnswered, 'answer')}` : 'not tried yet',
        reviewState === 'leech' && 'stubborn',
    ]
        .filter(Boolean)
        .join(', ');
}
