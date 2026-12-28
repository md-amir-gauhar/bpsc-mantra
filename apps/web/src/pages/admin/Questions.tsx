import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { api } from '@/lib/api';
import type { AdminQuestion } from '@/lib/types';
import { cn, plural } from '@/lib/utils';
import { Badge, Button, Card, EmptyState, Select, Skeleton } from '@/components/ui';
import { QuestionEditor } from './QuestionEditor';
import { Pager, SearchBox, useAdminAction, useListParams } from './shared';

type Action = 'hide' | 'show' | 'delete';
const DONE: Record<Action, string> = { hide: 'hidden', show: 'shown to learners', delete: 'deleted' };

export function AdminQuestions() {
    const { get, set, page } = useListParams();
    const filter = { show: get('show') || 'all', search: get('search'), labelId: get('labelId'), importId: get('importId') };
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [editing, setEditing] = useState<AdminQuestion | 'new' | null>(null);

    const { data, error } = useQuery({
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
    const act = (questions: AdminQuestion[], action: Action) => {
        if (action === 'delete') {
            const answered = questions.filter((question) => question.learners > 0).length;
            const history = answered
                ? ` Learners have answered ${answered === questions.length ? (answered === 1 ? 'it' : 'all of them') : `${answered} of them`}, and those answers are deleted too. Hide instead to keep them.`
                : '';
            if (!confirm(`Delete ${plural(questions.length, 'question')} for good?${history} This cannot be undone.`)) return;
        }
        change.mutate({ ids: questions.map((question) => question.id), action });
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
            <header className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-[26px] font-bold tracking-tight text-navy">Questions</h1>
                    <p className="mt-1 text-sm text-ink-muted">
                        {data ? `${plural(data.total, 'question')}${filtered ? ' match' : ' shared with every learner'}` : 'Loading'}
                    </p>
                </div>
                <Button onClick={() => setEditing('new')}>
                    <Plus className="h-4 w-4" /> Add a question
                </Button>
            </header>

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
                <p className="text-[13px] text-ink-muted">
                    Only questions from one upload.{' '}
                    <button type="button" className="font-semibold text-brand hover:underline" onClick={() => set({ importId: '' })}>
                        Show all
                    </button>
                </p>
            )}

            {error ? (
                <EmptyState title="Could not load questions" description={error.message} />
            ) : !data ? (
                <Skeleton className="h-96" />
            ) : !rows.length ? (
                <EmptyState
                    title={filtered ? 'No questions match' : 'No questions yet'}
                    description={filtered ? 'Try other words or filters.' : 'Add one here, or upload a CSV under Uploads.'}
                />
            ) : (
                <Card>
                    <div className="sticky top-0 z-10 flex min-h-14 flex-wrap items-center gap-2 rounded-t-card border-b border-line-soft bg-surface px-4 py-2 lg:px-5">
                        <label className="mr-auto flex items-center gap-3 py-1 text-[13px] text-ink-muted">
                            <input
                                type="checkbox"
                                className="h-4 w-4 accent-brand"
                                checked={chosen.length === rows.length}
                                onChange={() => setSelected(new Set(chosen.length === rows.length ? [] : rows.map((row) => row.id)))}
                            />
                            {chosen.length ? `${chosen.length} selected` : 'Select all on this page'}
                        </label>
                        {chosen.length > 0 && (
                            <>
                                <Button variant="outline" size="sm" disabled={change.isPending} onClick={() => act(chosen, 'hide')}>
                                    Hide
                                </Button>
                                <Button variant="outline" size="sm" disabled={change.isPending} onClick={() => act(chosen, 'show')}>
                                    Show
                                </Button>
                                <Button variant="danger" size="sm" disabled={change.isPending} onClick={() => act(chosen, 'delete')}>
                                    Delete
                                </Button>
                            </>
                        )}
                    </div>
                    <ul className="divide-y divide-line-soft">
                        {rows.map((question) => (
                            <li key={question.id} className="flex gap-3 px-4 py-4 lg:px-5">
                                <input
                                    type="checkbox"
                                    aria-label={`Select: ${question.stem.slice(0, 80)}`}
                                    className="mt-1 h-4 w-4 shrink-0 accent-brand"
                                    checked={selected.has(question.id)}
                                    onChange={() => toggle(question.id)}
                                />
                                <div className="min-w-0 flex-1">
                                    <button
                                        type="button"
                                        onClick={() => setEditing(question)}
                                        className={cn(
                                            'line-clamp-3 w-full whitespace-pre-line break-words text-left text-sm leading-relaxed hover:text-brand',
                                            question.hiddenAt && 'text-ink-muted',
                                        )}
                                    >
                                        {question.stem}
                                    </button>
                                    <p className="mt-1 text-[13px] text-ink-muted">
                                        <span className="font-semibold text-good">{question.correctKey}</span>{' '}
                                        {question.options.find((option) => option.key === question.correctKey)?.text}
                                    </p>
                                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                        {question.hiddenAt && <Badge tone="warn">Hidden</Badge>}
                                        {question.labels.map((label) => (
                                            <span key={label.id} className="rounded-full bg-raised px-2 py-0.5 text-[12px] text-ink-muted">
                                                {label.name}
                                            </span>
                                        ))}
                                        {!question.explanation && <Badge>No explanation</Badge>}
                                        {question.learners > 0 && (
                                            <span className="text-[12px] text-ink-muted">Answered by {plural(question.learners, 'learner')}</span>
                                        )}
                                    </div>
                                </div>
                                <Button variant="outline" size="sm" className="shrink-0" onClick={() => setEditing(question)}>
                                    Edit
                                </Button>
                            </li>
                        ))}
                    </ul>
                </Card>
            )}
            {data && <Pager page={page} pageSize={data.pageSize} total={data.total} onPage={(next) => set({ page: String(next) })} />}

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
