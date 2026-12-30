import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CCE_PATTERN, MONTH_NAMES } from '@mantra/shared';
import { api } from '@/lib/api';
import type { AdminTest, LabelGroupNode, MagazineSummary } from '@/lib/types';
import { plural } from '@/lib/utils';
import { Button, Card, EmptyState, Input, Label, Modal, Select, Skeleton, Switch, Textarea } from '@/components/ui';
import { MagazineFiles } from './MagazineFiles';
import { useAdminAction } from './shared';

type LabelNode = LabelGroupNode['labels'][number];

export function AdminTopics() {
    const labels = useQuery({ queryKey: ['labels'], queryFn: api.labels.tree });
    const tests = useQuery({ queryKey: ['admin', 'tests'], queryFn: api.admin.tests });
    const magazines = useQuery({ queryKey: ['magazines'], queryFn: api.magazines.list });
    const [label, setLabel] = useState<{ label: LabelNode; group: LabelGroupNode } | null>(null);
    const [test, setTest] = useState<AdminTest | null>(null);
    const [magazine, setMagazine] = useState<MagazineSummary | null>(null);

    const removeGroup = useAdminAction((group: LabelGroupNode) => api.admin.removeLabelGroup(group.id), (group) => `${group.name} deleted`);
    const removeTest = useAdminAction(({ id }: AdminTest) => api.tests.remove(id), ({ title }) => `${title} deleted`);
    const removeMagazine = useAdminAction(({ id }: MagazineSummary) => api.magazines.remove(id), ({ title }) => `${title} deleted`);

    const error = labels.error ?? tests.error ?? magazines.error;
    if (error) return <EmptyState title="Could not load this page" description={error.message} />;
    if (!labels.data || !tests.data || !magazines.data) return <Skeleton className="h-96" />;

    const groups = labels.data.groups.filter((group) => group.readOnly);
    const months = magazines.data.magazines.filter(({ shared }) => shared);

    return (
        <>
            <header>
                <h1 className="text-[26px] font-bold tracking-tight text-navy">Topics and tests</h1>
                <p className="mt-1 text-sm text-ink-muted">Select a label to rename, merge or delete it.</p>
            </header>

            {groups.length === 0 && (
                <EmptyState title="No labels yet" description="Subjects and topics appear here once your questions have them." />
            )}
            {groups.map((group) => (
                <Section
                    key={group.id}
                    title={group.name}
                    action={
                        <Button
                            variant="ghost"
                            size="sm"
                            disabled={removeGroup.isPending}
                            onClick={() => {
                                if (confirm(`Delete "${group.name}" and its ${plural(group.labels.length, 'label')}? The questions stay.`)) {
                                    removeGroup.mutate(group);
                                }
                            }}
                        >
                            Delete group
                        </Button>
                    }
                >
                    <div className="flex flex-wrap gap-2 p-4 lg:px-5">
                        {group.labels.map((item) => (
                            <button
                                key={item.id}
                                type="button"
                                onClick={() => setLabel({ label: item, group })}
                                className="inline-flex min-h-9 items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-left text-[13px] transition-colors hover:border-brand hover:text-brand"
                            >
                                {item.name}
                                <span className="num text-[12px] text-ink-muted">{item.questionCount}</span>
                            </button>
                        ))}
                        {!group.labels.length && <p className="text-[13px] text-ink-muted">Nothing in this group.</p>}
                    </div>
                </Section>
            ))}

            <Section title="Tests">
                {tests.data.tests.map((item) => (
                    <Row
                        key={item.id}
                        title={item.title}
                        detail={`${plural(item.questionCount, 'question')}, ${item.config.durationMinutes ? plural(item.config.durationMinutes, 'minute') : 'no time limit'}`}
                        onEdit={() => setTest(item)}
                        busy={removeTest.isPending}
                        onDelete={() => {
                            if (confirm(`Delete "${item.title}"? Its questions and learners' past results stay.`)) removeTest.mutate(item);
                        }}
                    />
                ))}
                {!tests.data.tests.length && <Nothing>Name a test while uploading a CSV to add one.</Nothing>}
            </Section>

            <Section title="Monthly magazines">
                {months.map((item) => (
                    <Row
                        key={item.id}
                        title={item.title}
                        detail={`${MONTH_NAMES[item.month - 1]} ${item.year}, ${plural(item.questionCount, 'question')}`}
                        onEdit={() => setMagazine(item)}
                        busy={removeMagazine.isPending}
                        onDelete={() => {
                            if (confirm(`Delete "${item.title}"${item.fileCount ? ' and its files' : ''}? Its questions stay, but they no longer belong to a month.`)) {
                                removeMagazine.mutate(item);
                            }
                        }}
                    />
                ))}
                {!months.length && (
                    <Nothing>
                        Add a month under{' '}
                        <Link to="/practice/current-affairs" className="font-semibold text-brand hover:underline">
                            Current affairs
                        </Link>
                        , or while uploading a CSV.
                    </Nothing>
                )}
            </Section>

            {label && <LabelEditor key={label.label.id} {...label} onClose={() => setLabel(null)} />}
            {test && <TestEditor key={test.id} test={test} onClose={() => setTest(null)} />}
            {magazine && <MagazineEditor key={magazine.id} magazine={magazine} onClose={() => setMagazine(null)} />}
        </>
    );
}

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
    return (
        <section>
            <div className="mb-2 flex min-h-9 items-center justify-between gap-3">
                <h2 className="text-[15px] font-semibold text-navy">{title}</h2>
                {action}
            </div>
            <Card className="divide-y divide-line-soft">{children}</Card>
        </section>
    );
}

function Nothing({ children }: { children: ReactNode }) {
    return <p className="p-4 text-[13px] text-ink-muted lg:px-5">{children}</p>;
}

function Row({ title, detail, busy, onEdit, onDelete }: {
    title: string;
    detail: string;
    busy: boolean;
    onEdit: () => void;
    onDelete: () => void;
}) {
    return (
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 lg:px-5">
            <div className="min-w-0">
                <p className="break-words text-sm font-semibold">{title}</p>
                <p className="mt-0.5 text-[13px] text-ink-muted">{detail}</p>
            </div>
            <div className="flex gap-2">
                <Button variant="outline" size="sm" aria-label={`Edit ${title}`} onClick={onEdit}>
                    Edit
                </Button>
                <Button variant="danger" size="sm" aria-label={`Delete ${title}`} disabled={busy} onClick={onDelete}>
                    Delete
                </Button>
            </div>
        </div>
    );
}

function LabelEditor({ label, group, onClose }: { label: LabelNode; group: LabelGroupNode; onClose: () => void }) {
    const [name, setName] = useState(label.name);
    const [intoId, setIntoId] = useState('');
    const others = group.labels.filter(({ id }) => id !== label.id);
    const into = others.find(({ id }) => id === intoId);

    const rename = useAdminAction(() => api.admin.renameLabel(label.id, name.trim()), () => 'Label renamed', onClose);
    const merge = useAdminAction(() => api.admin.mergeLabel(label.id, intoId), () => `Merged into ${into?.name}`, onClose);
    const remove = useAdminAction(() => api.admin.removeLabel(label.id), () => `${label.name} deleted`, onClose);
    const busy = rename.isPending || merge.isPending || remove.isPending;

    return (
        <Modal open onClose={onClose} title={label.name} description={`${group.name}, ${plural(label.questionCount, 'question')}`}>
            <div className="space-y-6">
                <form
                    onSubmit={(event) => {
                        event.preventDefault();
                        rename.mutate(undefined);
                    }}
                >
                    <Label htmlFor="label-name">Name</Label>
                    <div className="flex gap-2">
                        <Input id="label-name" maxLength={120} value={name} onChange={(event) => setName(event.target.value)} />
                        <Button type="submit" className="shrink-0" disabled={busy || !name.trim() || name.trim() === label.name}>
                            Rename
                        </Button>
                    </div>
                </form>

                {others.length > 0 && (
                    <div>
                        <Label htmlFor="label-into">Merge into</Label>
                        <div className="flex gap-2">
                            <Select id="label-into" value={intoId} onChange={(event) => setIntoId(event.target.value)}>
                                <option value="">Choose a label</option>
                                {others.map(({ id, name }) => (
                                    <option key={id} value={id}>
                                        {name}
                                    </option>
                                ))}
                            </Select>
                            <Button variant="secondary" className="shrink-0" disabled={busy || !into} onClick={() => merge.mutate(undefined)}>
                                Merge
                            </Button>
                        </div>
                        <p className="mt-1.5 text-[13px] text-ink-muted">
                            {into
                                ? `Every "${label.name}" question moves to "${into.name}", and "${label.name}" is removed.`
                                : 'For the same topic spelled two ways.'}
                        </p>
                    </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft pt-4">
                    <Link to={`/admin/questions?labelId=${label.id}`} className="text-sm font-semibold text-brand hover:underline">
                        See its questions
                    </Link>
                    <Button
                        variant="danger"
                        size="sm"
                        disabled={busy}
                        onClick={() => {
                            if (confirm(`Delete "${label.name}"? Its questions stay, without this label.`)) remove.mutate(undefined);
                        }}
                    >
                        Delete label
                    </Button>
                </div>
            </div>
        </Modal>
    );
}

function TestEditor({ test, onClose }: { test: AdminTest; onClose: () => void }) {
    const [title, setTitle] = useState(test.title);
    const [description, setDescription] = useState(test.description ?? '');
    const [minutes, setMinutes] = useState(test.config.durationMinutes ? String(test.config.durationMinutes) : '');
    const [examMarking, setExamMarking] = useState(test.config.negativeMarks > 0);

    const save = useAdminAction(
        () =>
            api.tests.update(test.id, {
                title: title.trim(),
                description: description.trim() || null,
                config: {
                    durationMinutes: minutes ? Number(minutes) : null,
                    // Left alone unless the switch moved, so other marking schemes survive an edit.
                    ...(examMarking === (test.config.negativeMarks > 0)
                        ? {}
                        : {
                            negativeMarks: examMarking ? CCE_PATTERN.negativeMarks : 0,
                            blankMarks: examMarking ? CCE_PATTERN.blankMarks : 0,
                        }),
                },
            }),
        () => 'Test saved',
        onClose,
    );

    return (
        <EditModal title="Edit test" busy={save.isPending} ready={Boolean(title.trim())} onSave={() => save.mutate(undefined)} onClose={onClose}>
            <div>
                <Label htmlFor="test-title">Name</Label>
                <Input id="test-title" maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} />
            </div>
            <div>
                <Label htmlFor="test-description">Description</Label>
                <Textarea id="test-description" rows={2} maxLength={1000} value={description} onChange={(event) => setDescription(event.target.value)} />
            </div>
            <div>
                <Label htmlFor="test-minutes">Minutes. Leave empty for no time limit.</Label>
                <Input
                    id="test-minutes"
                    type="number"
                    min={1}
                    max={600}
                    step={1}
                    value={minutes}
                    onChange={(event) => setMinutes(event.target.value)}
                />
            </div>
            <Switch checked={examMarking} onChange={setExamMarking} label="Exam marking (−1/3 for a wrong answer or a blank)" />
        </EditModal>
    );
}

function MagazineEditor({ magazine, onClose }: { magazine: MagazineSummary; onClose: () => void }) {
    const [title, setTitle] = useState(magazine.title);
    const [month, setMonth] = useState(magazine.month);
    const [year, setYear] = useState(String(magazine.year));
    const save = useAdminAction(
        () => api.magazines.update(magazine.id, { title: title.trim(), month, year: Number(year) }),
        () => 'Month saved',
        onClose,
    );

    return (
        <EditModal title="Edit month" busy={save.isPending} ready={Boolean(title.trim())} onSave={() => save.mutate(undefined)} onClose={onClose}>
            <div>
                <Label htmlFor="month-title">Title</Label>
                <Input id="month-title" maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
                <div>
                    <Label htmlFor="month-month">Month</Label>
                    <Select id="month-month" value={month} onChange={(event) => setMonth(Number(event.target.value))}>
                        {MONTH_NAMES.map((name, index) => (
                            <option key={name} value={index + 1}>
                                {name}
                            </option>
                        ))}
                    </Select>
                </div>
                <div>
                    <Label htmlFor="month-year">Year</Label>
                    <Input id="month-year" type="number" min={2000} max={2100} required value={year} onChange={(event) => setYear(event.target.value)} />
                </div>
            </div>
            <MagazineFiles magazineId={magazine.id} />
        </EditModal>
    );
}

function EditModal({ title, busy, ready, onSave, onClose, children }: {
    title: string;
    busy: boolean;
    ready: boolean;
    onSave: () => void;
    onClose: () => void;
    children: ReactNode;
}) {
    return (
        <Modal open onClose={onClose} title={title}>
            <form
                className="space-y-4"
                onSubmit={(event) => {
                    event.preventDefault();
                    onSave();
                }}
            >
                {children}
                <div className="flex justify-end gap-2 pt-2">
                    <Button type="button" variant="ghost" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button type="submit" loading={busy} disabled={!ready}>
                        Save changes
                    </Button>
                </div>
            </form>
        </Modal>
    );
}
