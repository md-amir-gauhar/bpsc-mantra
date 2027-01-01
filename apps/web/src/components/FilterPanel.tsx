import { useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { QUESTION_STATUSES, type QuestionStatus, type SmartFilter } from '@mantra/shared';
import { api } from '@/lib/api';
import type { LabelGroupNode } from '@/lib/types';
import { cn, langOf } from '@/lib/utils';
import { Button, Input, Label, Select } from '@/components/ui';

const STATUS_LABELS: Record<QuestionStatus, string> = {
    all: 'All questions',
    unattempted: 'Not tried yet',
    wrong: 'Got wrong before',
    correct: 'Always right',
    bookmarked: 'Bookmarked',
    due: 'Due for revision',
    leech: 'Stubborn (wrong 4 times or more)',
};

const ORDER_LABELS: Record<SmartFilter['order'], string> = {
    random: 'Mixed',
    due: 'Most overdue first',
    accuracy: 'Weakest first',
    newest: 'Newest first',
    oldest: 'Oldest first',
};

export function FilterPanel({
    value,
    onChange,
    showLimit = true,
    showSearch = true,
}: {
    value: Partial<SmartFilter>;
    onChange: (next: Partial<SmartFilter>) => void;
    showLimit?: boolean;
    showSearch?: boolean;
}) {
    const { data } = useQuery({ queryKey: ['labels'], queryFn: api.labels.tree, staleTime: 120_000 });
    const magazines = useQuery({ queryKey: ['magazines'], queryFn: api.magazines.list, staleTime: 120_000 });
    const selected = new Set(value.labelIds ?? []);

    const toggleLabel = (id: string) => {
        const next = new Set(selected);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        onChange({ ...value, labelIds: [...next] });
    };

    return (
        <div className="space-y-5">
            {showSearch && (
                <div>
                    <Label htmlFor="filter-search">Words in the question</Label>
                    <Input
                        id="filter-search"
                        type="search"
                        value={value.search ?? ''}
                        onChange={(event) => onChange({ ...value, search: event.target.value })}
                        placeholder="Panchayat, पंचायत"
                    />
                </div>
            )}

            <div className={cn('grid gap-4', showSearch && 'sm:grid-cols-2')}>
                <div>
                    <Label htmlFor="filter-status">Which questions</Label>
                    <Select
                        id="filter-status"
                        value={value.status ?? 'all'}
                        onChange={(event) => onChange({ ...value, status: event.target.value as QuestionStatus })}
                    >
                        {QUESTION_STATUSES.map((status) => (
                            <option key={status} value={status}>
                                {STATUS_LABELS[status]}
                            </option>
                        ))}
                    </Select>
                </div>

                <div>
                    <Label htmlFor="filter-order">Order</Label>
                    <Select
                        id="filter-order"
                        value={value.order ?? 'random'}
                        onChange={(event) => onChange({ ...value, order: event.target.value as SmartFilter['order'] })}
                    >
                        {(Object.keys(ORDER_LABELS) as SmartFilter['order'][]).map((order) => (
                            <option key={order} value={order}>
                                {ORDER_LABELS[order]}
                            </option>
                        ))}
                    </Select>
                </div>
            </div>

            {magazines.data?.magazines.length ? (
                <div>
                    <Label htmlFor="filter-month">Current affairs month</Label>
                    <Select
                        id="filter-month"
                        value={value.magazineIds?.[0] ?? ''}
                        onChange={(event) =>
                            onChange({
                                ...value,
                                magazineIds: event.target.value ? [event.target.value] : [],
                            })
                        }
                    >
                        <option value="">Any month</option>
                        {magazines.data.magazines.map((magazine) => (
                            <option key={magazine.id} value={magazine.id}>
                                {magazine.title}
                            </option>
                        ))}
                    </Select>
                </div>
            ) : null}

            {showLimit && (
                <div>
                    <Label htmlFor="filter-limit">How many: <span className="num">{value.limit ?? 25}</span></Label>
                    <input
                        id="filter-limit"
                        type="range"
                        min={5}
                        max={200}
                        step={5}
                        value={value.limit ?? 25}
                        onChange={(event) => onChange({ ...value, limit: Number(event.target.value) })}
                        className="h-12 w-full accent-brand"
                    />
                </div>
            )}

            {data?.groups.length ? (
                <div>
                    <div className="flex min-h-12 items-center justify-between">
                        <p className="font-semibold">Subjects and topics</p>
                        {selected.size > 0 && (
                            <Button variant="ghost" size="sm" onClick={() => onChange({ ...value, labelIds: [] })}>
                                Clear {selected.size}
                            </Button>
                        )}
                    </div>
                    {data.groups
                        // Subjects the admin has listed but not filled yet would find nothing.
                        .map((group) => ({ ...group, labels: group.labels.filter(({ id, questionCount }) => questionCount > 0 || selected.has(id)) }))
                        .filter((group) => group.labels.length)
                        .map((group) => (
                            <LabelGroup key={group.id} group={group} selected={selected} onToggle={toggleLabel} />
                        ))}
                    {selected.size > 1 && (
                        <label className="flex min-h-12 items-center gap-3 border-t border-line">
                            <input
                                type="checkbox"
                                className="h-5 w-5 accent-brand"
                                checked={value.labelMode === 'all'}
                                onChange={(event) =>
                                    onChange({ ...value, labelMode: event.target.checked ? 'all' : 'any' })
                                }
                            />
                            Only questions with all {selected.size}
                        </label>
                    )}
                </div>
            ) : data ? (
                <p className="text-ink-muted">No subjects or topics have been added yet.</p>
            ) : null}
        </div>
    );
}

/** Opens to a list of tick boxes, so a long group does not push everything else away. */
function LabelGroup({
    group,
    selected,
    onToggle,
}: {
    group: LabelGroupNode;
    selected: Set<string>;
    onToggle: (id: string) => void;
}) {
    const count = group.labels.filter((label) => selected.has(label.id)).length;
    return (
        <details className="group border-t border-line">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
                <span>
                    {group.name}
                    {count > 0 && <b className="num text-brand"> {count} chosen</b>}
                </span>
                <ChevronDown className="size-5 text-ink-muted transition-transform group-open:rotate-180" />
            </summary>
            <div className="max-h-72 overflow-y-auto pb-2">
                {group.labels.map((label) => (
                    <label key={label.id} className="flex min-h-12 cursor-pointer items-center gap-3 px-1 hover:bg-raised">
                        <input
                            type="checkbox"
                            className="h-5 w-5 shrink-0 accent-brand"
                            checked={selected.has(label.id)}
                            onChange={() => onToggle(label.id)}
                        />
                        <span lang={langOf(label.name)} className="flex-1">
                            {label.name}
                        </span>
                        <span className="num text-sm text-ink-muted">{label.questionCount}</span>
                    </label>
                ))}
            </div>
        </details>
    );
}
