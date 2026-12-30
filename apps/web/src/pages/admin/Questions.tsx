import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { AdminQuestion } from '@/lib/types';
import { cn, langOf, plural } from '@/lib/utils';
import { Badge, Button, EmptyState, inlineLinkClass, LoadError, PageTitle, Select, Skeleton } from '@/components/ui';
import { QuestionEditor } from './QuestionEditor';
import { Pager, SearchBox, useAdminAction, useAsk, useListParams } from './shared';

type Action = 'hide' | 'show' | 'delete';
const DONE: Record<Action, string> = { hide: 'hidden', show: 'shown to learners', delete: 'deleted' };

export function AdminQuestions() {
    const { get, set, page } = useListParams();
    const filter = { show: get('show') || 'all', search: get('search'), labelId: get('labelId'), importId: get('importId') };
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [editing, setEditing] = useState<AdminQuestion | 'new' | null>(null);

    const { data, error, refetch } = useQuery({
        queryKey: ['admin', 'questions', { ...filter, page }],
        queryFn: () => api.admin.questions({ ...filter, page }),
        placeholderData: keepPreviousData,
    });
    const labels = useQuery({ queryKey: ['labels'], queryFn: api.labels.tree });
    const rows = data?.questions ?? [];

    // Never act on questions that are no longer on screen.
    useEffect(() => setSelected(new Set()), [data]);
    // Deleting everything on the last page leaves it empty.
    useEffect(() => {
        if (page > 1 && data && !data.questions.length) set({});
    });

    const change = useAdminAction(
        ({ ids, action }: { ids: string[]; action: Action }) => api.admin.changeQuestions(ids, action),
        ({ ids, action }) => `${plural(ids.length, 'question')} ${DONE[action]}`,
    );
    const { ask, dialog } = useAsk();
    const act = (questions: AdminQuestion[], action: Action) => {
        const run = () => change.mutate({ ids: questions.map((question) => question.id), action });
        if (action !== 'delete') return run();
        const answered = questions.filter((question) => question.learners > 0).length;
        const history = answered
            ? `Learners have answered ${answered === questions.length ? (answered === 1 ? 'it' : 'all of them') : `${answered} of them`}, and those answers are deleted too. Hide instead to keep them. `
            : '';
        ask({
            title: `Delete ${plural(questions.length, 'question')} for good?`,
            description: `${history}This cannot be undone.`,
            action: `Delete ${plural(questions.length, 'question')}`,
            run,
        });
    };

    const chosen = rows.filter((row) => selected.has(row.id));
    const toggle = (id: string) =>
        setSelected((current) => {
            const next = new Set(current);
            if (!next.delete(id)) next.add(id);
            return next;
        });
    const filtered = filter.show !== 'all' || Boolean(filter.search || filter.labelId || filter.importId);

    return (
        <>
            <PageTitle
                note={data ? `${plural(data.total, 'question')}${filtered ? ' match' : ' shared with every learner'}` : 'Loading'}
                action={<Button onClick={() => setEditing('new')}>Add a question</Button>}
            >
                Questions
            </PageTitle>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_12rem_14rem]">
                <div className="sm:col-span-2 lg:col-span-1">
                    <SearchBox label="Search questions" placeholder="Words in the question" value={filter.search} onSearch={(search) => set({ search })} />
                </div>
                <Select aria-label="Show" value={filter.show} onChange={(event) => set({ show: event.target.value })}>
                    <option value="all">All questions</option>
                    <option value="live">Learners can see</option>
                    <option value="hidden">Hidden</option>
                    <option value="no-topic">No topic</option>
                    <option value="no-explanation">No explanation</option>
                </Select>
                <Select aria-label="Label" value={filter.labelId} onChange={(event) => set({ labelId: event.target.value })}>
                    <option value="">Any label</option>
                    {labels.data?.groups.filter((group) => group.readOnly).map((group) => (
                        <optgroup key={group.id} label={group.name}>
                            {group.labels.map((label) => (
                                <option key={label.id} value={label.id}>
                                    {label.name}
                                </option>
                            ))}
                        </optgroup>
                    ))}
                </Select>
            </div>
            {filter.importId && (
                <p className="text-ink-muted">
                    Only questions from one upload.{' '}
                    <button type="button" className={inlineLinkClass} onClick={() => set({ importId: '' })}>
                        Show all
                    </button>
                </p>
            )}

            {error ? (
                <LoadError title="Could not load questions" error={error} onRetry={() => void refetch()} />
            ) : !data ? (
                <Skeleton className="h-96" />
            ) : !rows.length ? (
                <EmptyState
                    title={filtered ? 'No questions match' : 'No questions yet'}
                    description={filtered ? 'Try other words or filters.' : 'Add one here, or upload a CSV under Uploads.'}
                />
            ) : (
                <div>
                    <div className="sticky top-0 z-10 flex min-h-12 flex-wrap items-center gap-1 border-b-2 border-ink bg-surface">
                        <label className="mr-auto flex min-h-11 items-center gap-3 font-semibold">
                            <input
                                type="checkbox"
                                className="h-5 w-5 accent-brand"
                                checked={chosen.length === rows.length}
                                onChange={() => setSelected(new Set(chosen.length === rows.length ? [] : rows.map((row) => row.id)))}
                            />
                            {chosen.length ? `${chosen.length} selected` : 'Select this page'}
                        </label>
                        {chosen.length > 0 && (
                            <>
                                <Button variant="ghost" size="sm" disabled={change.isPending} onClick={() => act(chosen, 'hide')}>
                                    Hide
                                </Button>
                                <Button variant="ghost" size="sm" disabled={change.isPending} onClick={() => act(chosen, 'show')}>
                                    Show
                                </Button>
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    className="text-bad"
                                    disabled={change.isPending}
                                    onClick={() => act(chosen, 'delete')}
                                >
                                    Delete
                                </Button>
                            </>
                        )}
                    </div>
                    <ul>
                        {rows.map((question) => {
                            const answer = question.options.find((option) => option.key === question.correctKey)?.text;
                            return (
                                <li key={question.id} className="flex items-start border-b border-line py-1.5">
                                    <label className="-ml-3 grid h-11 w-11 shrink-0 cursor-pointer place-items-center lg:h-8">
                                        <input
                                            type="checkbox"
                                            aria-label={`Select: ${question.stem.slice(0, 80)}`}
                                            className="h-5 w-5 accent-brand"
                                            checked={selected.has(question.id)}
                                            onChange={() => toggle(question.id)}
                                        />
                                    </label>
                                    <div className="min-w-0 flex-1 gap-x-6 py-1 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem]">
                                        <div>
                                            <p
                                                lang={langOf(question.stem)}
                                                className={cn(
                                                    'line-clamp-2 whitespace-pre-line break-words leading-snug',
                                                    question.hiddenAt && 'text-ink-muted',
                                                )}
                                            >
                                                {question.stem}
                                            </p>
                                            <p className="mt-0.5 text-sm text-ink-muted" lang={answer && langOf(answer)}>
                                                <b className="text-good">{question.correctKey}</b> {answer}
                                            </p>
                                        </div>
                                        <div className="mt-1 flex flex-wrap content-start items-center gap-x-2 gap-y-1 text-sm text-ink-muted lg:mt-0">
                                            {question.hiddenAt && <Badge tone="warn">Hidden</Badge>}
                                            {!question.explanation && <Badge>No explanation</Badge>}
                                            <span>{question.labels.map(({ name }) => name).join(', ')}</span>
                                            {question.learners > 0 && <span>Answered by {plural(question.learners, 'learner')}</span>}
                                        </div>
                                    </div>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        className="-mr-2 shrink-0"
                                        aria-label={`Edit: ${question.stem.slice(0, 80)}`}
                                        onClick={() => setEditing(question)}
                                    >
                                        Edit
                                    </Button>
                                </li>
                            );
                        })}
                    </ul>
                </div>
            )}
            {data && <Pager page={page} pageSize={data.pageSize} total={data.total} onPage={(next) => set({ page: String(next) })} />}

            {dialog}
            {editing && (
                <QuestionEditor
                    key={editing === 'new' ? 'new' : editing.id}
                    question={editing === 'new' ? null : editing}
                    groups={labels.data?.groups.filter((group) => group.readOnly) ?? []}
                    onClose={() => setEditing(null)}
                />
            )}
        </>
    );
}
