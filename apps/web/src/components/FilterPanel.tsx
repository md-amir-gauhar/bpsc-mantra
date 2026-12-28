import { useQuery } from '@tanstack/react-query';
import { Check, Filter as FilterIcon } from 'lucide-react';
import { QUESTION_STATUSES, type QuestionStatus, type SmartFilter } from '@mantra/shared';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Input, Label, Select } from '@/components/ui';

const STATUS_LABELS: Record<QuestionStatus, string> = {
    all: 'Everything',
    unattempted: 'Never attempted',
    wrong: 'Got wrong before',
    correct: 'Always correct',
    bookmarked: 'Bookmarked',
    due: 'Due for review',
    leech: 'Stubborn',
};

const ORDER_LABELS: Record<SmartFilter['order'], string> = {
    random: 'Shuffle',
    due: 'Most overdue first',
    accuracy: 'Weakest first',
    newest: 'Newest first',
    oldest: 'Oldest first',
};

export function FilterPanel({
    value,
    onChange,
    showLimit = true,
}: {
    value: Partial<SmartFilter>;
    onChange: (next: Partial<SmartFilter>) => void;
    showLimit?: boolean;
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
            <div>
                <Label>Search</Label>
                <Input
                    value={value.search ?? ''}
                    onChange={(event) => onChange({ ...value, search: event.target.value })}
                    placeholder="Find a question…"
                />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
                <div>
                    <Label>Status</Label>
                    <Select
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
                    <Label>Order</Label>
                    <Select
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
                    <Label>Month</Label>
                    <Select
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
                    <Label>Question count: {value.limit ?? 25}</Label>
                    <input
                        type="range"
                        min={5}
                        max={200}
                        step={5}
                        value={value.limit ?? 25}
                        onChange={(event) => onChange({ ...value, limit: Number(event.target.value) })}
                        className="w-full accent-brand"
                    />
                </div>
            )}

            {data?.groups.length ? (
                <div className="space-y-4">
                    <div className="flex items-center justify-between">
                        <Label className="mb-0">Labels</Label>
                        {selected.size > 0 && (
                            <button
                                type="button"
                                onClick={() => onChange({ ...value, labelIds: [] })}
                                className="text-[12px] font-medium text-brand underline-offset-4 hover:text-brand-strong hover:underline"
                            >
                                Clear {selected.size}
                            </button>
                        )}
                    </div>

                    {data.groups
                        .filter((group) => group.labels.length)
                        .map((group) => (
                            <div key={group.id}>
                                <p className="mb-2 flex items-center gap-1.5 text-[12px] font-medium text-ink-faint">
                                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: group.color }} />
                                    {group.name}
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                    {group.labels.map((label) => {
                                        const active = selected.has(label.id);
                                        return (
                                            <button
                                                key={label.id}
                                                type="button"
                                                onClick={() => toggleLabel(label.id)}
                                                className={cn(
                                                    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] transition-colors',
                                                    active
                                                        ? 'border-brand/45 bg-brand/12 text-brand-strong'
                                                        : 'border-line text-ink-muted hover:border-ink-faint/50 hover:bg-raised hover:text-ink',
                                                )}
                                            >
                                                {active && <Check className="h-3 w-3" />}
                                                {label.name}
                                                <span className="num text-[12px] text-ink-faint">{label.questionCount}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        ))}

                    {selected.size > 1 && (
                        <label className="flex items-center gap-2 text-[12px] text-ink-muted">
                            <input
                                type="checkbox"
                                className="accent-brand"
                                checked={value.labelMode === 'all'}
                                onChange={(event) =>
                                    onChange({ ...value, labelMode: event.target.checked ? 'all' : 'any' })
                                }
                            />
                            Question must have <span className="font-medium text-ink">all</span> selected labels
                        </label>
                    )}
                </div>
            ) : (
                <p className="flex items-center gap-2 rounded-xl border border-dashed border-line px-3 py-3 text-[12px] text-ink-faint">
                    <FilterIcon className="h-3.5 w-3.5" />
                    No subjects or topics have been added yet.
                </p>
            )}
        </div>
    );
}
