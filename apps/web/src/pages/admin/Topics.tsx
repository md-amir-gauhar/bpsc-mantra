import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CCE_PATTERN, MONTH_NAMES } from '@mantra/shared';
import { api } from '@/lib/api';
import type { AdminTest, LabelGroupNode, MagazineSummary } from '@/lib/types';
import { cn, langOf, plural } from '@/lib/utils';
import { LabelsSkeleton } from '@/components/Skeletons';
import {
    Button,
    EmptyState,
    inlineLinkClass,
    Input,
    Label,
    linkClass,
    LoadError,
    Modal,
    rowClass,
    RowText,
    Section,
    Select,
    Switch,
    Textarea,
} from '@/components/ui';
import { MagazineFiles } from './MagazineFiles';
import { AdminPage, SureButtons, useAdminAction, useAsk } from './shared';
import { subjectsIn } from './subjects';

type LabelNode = LabelGroupNode['labels'][number];

const NOTE = 'Select a subject, topic or other label to rename, merge or delete it.';

export function AdminTopics() {
    const labels = useQuery({ queryKey: ['labels'], queryFn: api.labels.tree });
    const tests = useQuery({ queryKey: ['admin', 'tests'], queryFn: api.admin.tests });
    const magazines = useQuery({ queryKey: ['magazines'], queryFn: api.magazines.list });
    const [label, setLabel] = useState<{ label: LabelNode; group: LabelGroupNode } | null>(null);
    const [adding, setAdding] = useState(false);
    const [test, setTest] = useState<AdminTest | null>(null);
    const [magazine, setMagazine] = useState<MagazineSummary | null>(null);

    const { ask, dialog } = useAsk();

    const removeGroup = useAdminAction((group: LabelGroupNode) => api.admin.removeLabelGroup(group.id), (group) => `${group.name} deleted`);
    const removeTest = useAdminAction(({ id }: AdminTest) => api.tests.remove(id), ({ title }) => `${title} deleted`);
    const removeMagazine = useAdminAction(({ id }: MagazineSummary) => api.magazines.remove(id), ({ title }) => `${title} deleted`);

    const error = labels.error ?? tests.error ?? magazines.error;
    if (error) {
        const retry = () => void Promise.all([labels, tests, magazines].filter((query) => query.isError).map((query) => query.refetch()));
        return (
            <AdminPage title="Topics and tests" note={NOTE}>
                <LoadError title="Could not load this page" error={error} onRetry={retry} />
            </AdminPage>
        );
    }
    if (!labels.data || !tests.data || !magazines.data) {
        return (
            <AdminPage title="Topics and tests" note={NOTE}>
                <LabelsSkeleton />
            </AdminPage>
        );
    }

    const groups = labels.data.groups.filter((group) => group.readOnly);
    const subjects = subjectsIn(labels.data.groups);
    const months = magazines.data.magazines.filter(({ shared }) => shared);

    return (
        <AdminPage
            title="Topics and tests"
            note={NOTE}
            action={
                <Button variant="secondary" onClick={() => setAdding(true)}>
                    Add a subject or topic
                </Button>
            }
        >
            {groups.length === 0 && (
                <EmptyState
                    scene="labels"
                    title="No subjects or topics yet"
                    description="They come from your questions. Give a question a subject or topic, or upload a CSV that has them, and they are listed here."
                />
            )}
            {groups.map((group) => (
                <Section
                    rows
                    key={group.id}
                    title={group.name}
                    action={
                        <Button
                            variant="ghost"
                            size="sm"
                            className="-mr-3 text-bad"
                            disabled={removeGroup.isPending}
                            onClick={() =>
                                ask({
                                    title: `Delete ${group.name}?`,
                                    description: `Its ${plural(group.labels.length, 'label')} are deleted too. The questions stay.`,
                                    action: 'Delete group',
                                    run: () => removeGroup.mutate(group),
                                })
                            }
                        >
                            Delete group
                        </Button>
                    }
                >
                    {group.labels.length ? (
                        <ul className="-mb-px grid sm:grid-cols-2 sm:[&>li]:border-r lg:grid-cols-3 sm:[&>li]:-mr-px [&>li]:border-b">
                            {group.labels.map((item) => (
                                <li key={item.id}>
                                    <button
                                        type="button"
                                        onClick={() => setLabel({ label: item, group })}
                                        className={cn(rowClass, 'h-full min-h-12 py-1.5 lg:min-h-10')}
                                    >
                                        <span lang={langOf(item.name)}>
                                            {item.name}
                                            {item.parentId && (
                                                <span className="block text-sm text-ink-muted">
                                                    {subjects.find(({ id }) => id === item.parentId)?.name}
                                                </span>
                                            )}
                                        </span>
                                        <span className="num text-ink-muted">{item.questionCount}</span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <Nothing>Nothing in this group.</Nothing>
                    )}
                </Section>
            ))}

            <Section rows title="Tests">
                {tests.data.tests.map((item) => (
                    <Row
                        key={item.id}
                        title={item.title}
                        detail={`${plural(item.questionCount, 'question')}, ${item.config.durationMinutes ? plural(item.config.durationMinutes, 'minute') : 'no time limit'}`}
                        onEdit={() => setTest(item)}
                        busy={removeTest.isPending}
                        onDelete={() =>
                            ask({
                                title: 'Delete this test?',
                                description: `${item.title}. Its questions and learners' past results stay.`,
                                action: 'Delete test',
                                run: () => removeTest.mutate(item),
                            })
                        }
                    />
                ))}
                {!tests.data.tests.length && <Nothing>Name a test while uploading a CSV to add one.</Nothing>}
            </Section>

            <Section rows title="Current affairs months">
                {months.map((item) => (
                    <Row
                        key={item.id}
                        title={item.title}
                        detail={`${MONTH_NAMES[item.month - 1]} ${item.year}, ${plural(item.questionCount, 'question')}`}
                        onEdit={() => setMagazine(item)}
                        busy={removeMagazine.isPending}
                        onDelete={() =>
                            ask({
                                title: 'Delete this month?',
                                description: `${item.title}${item.fileCount ? ' and its files' : ''}. Its questions stay, but they no longer belong to a month.`,
                                action: 'Delete month',
                                run: () => removeMagazine.mutate(item),
                            })
                        }
                    />
                ))}
                {!months.length && (
                    <Nothing>
                        Add a month under{' '}
                        <Link to="/practice/current-affairs" className={inlineLinkClass}>
                            Current affairs
                        </Link>
                        , or while uploading a CSV.
                    </Nothing>
                )}
            </Section>

            {dialog}
            {adding && <AddLabel subjects={subjects} onClose={() => setAdding(false)} />}
            {label && <LabelEditor key={label.label.id} {...label} subjects={subjects} onClose={() => setLabel(null)} />}
            {test && <TestEditor key={test.id} test={test} onClose={() => setTest(null)} />}
            {magazine && <MagazineEditor key={magazine.id} magazine={magazine} onClose={() => setMagazine(null)} />}
        </AdminPage>
    );
}

function Nothing({ children }: { children: ReactNode }) {
    return <p className="p-4 text-ink-muted">{children}</p>;
}

function Row({ title, detail, busy, onEdit, onDelete }: {
    title: string;
    detail: string;
    busy: boolean;
    onEdit: () => void;
    onDelete: () => void;
}) {
    return (
        <div className="flex flex-wrap items-center justify-between gap-x-6 px-4 py-2">
            <RowText title={<span lang={langOf(title)}>{title}</span>} note={detail} />
            <div className="-ml-3 flex">
                <Button variant="ghost" size="sm" aria-label={`Edit ${title}`} onClick={onEdit}>
                    Edit
                </Button>
                <Button variant="ghost" size="sm" className="text-bad" aria-label={`Delete ${title}`} disabled={busy} onClick={onDelete}>
                    Delete
                </Button>
            </div>
        </div>
    );
}

function AddLabel({ subjects, onClose }: { subjects: LabelNode[]; onClose: () => void }) {
    const [name, setName] = useState('');
    const [subjectId, setSubjectId] = useState('');
    const add = useAdminAction(
        () => api.admin.addLabel({ name: name.trim(), ...(subjectId ? { subjectId } : {}) }),
        () => `${name.trim()} added`,
        onClose,
    );

    return (
        <EditModal
            title="Add a subject or topic"
            action="Add"
            busy={add.isPending}
            ready={Boolean(name.trim())}
            onSave={() => add.mutate(undefined)}
            onClose={onClose}
        >
            <div>
                <Label htmlFor="new-label">Name</Label>
                <Input id="new-label" maxLength={120} value={name} onChange={(event) => setName(event.target.value)} />
            </div>
            <div>
                <Label htmlFor="new-label-subject">Where it goes</Label>
                <Select id="new-label-subject" value={subjectId} onChange={(event) => setSubjectId(event.target.value)}>
                    <option value="">A subject of its own</option>
                    {subjects.map(({ id, name }) => (
                        <option key={id} value={id}>
                            A sub-section of {name}
                        </option>
                    ))}
                </Select>
            </div>
        </EditModal>
    );
}

function LabelEditor({ label, group, subjects, onClose }: {
    label: LabelNode;
    group: LabelGroupNode;
    subjects: LabelNode[];
    onClose: () => void;
}) {
    const [name, setName] = useState(label.name);
    const [intoId, setIntoId] = useState('');
    const [deleting, setDeleting] = useState(false);
    const others = group.labels.filter(({ id }) => id !== label.id);
    const into = others.find(({ id }) => id === intoId);

    const rename = useAdminAction(() => api.admin.updateLabel(label.id, { name: name.trim() }), () => 'Label renamed', onClose);
    const move = useAdminAction((subjectId: string) => api.admin.updateLabel(label.id, { subjectId: subjectId || null }), () => 'Subject changed', onClose);
    const merge = useAdminAction(() => api.admin.mergeLabel(label.id, intoId), () => `Merged into ${into?.name}`, onClose);
    const remove = useAdminAction(() => api.admin.removeLabel(label.id), () => `${label.name} deleted`, onClose);
    const busy = rename.isPending || move.isPending || merge.isPending || remove.isPending;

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

                {group.name.toLowerCase() === 'topic' && subjects.length > 0 && (
                    <div>
                        <Label htmlFor="label-subject">Sub-section of</Label>
                        <Select id="label-subject" value={label.parentId ?? ''} disabled={busy} onChange={(event) => move.mutate(event.target.value)}>
                            <option value="">No subject</option>
                            {subjects.map(({ id, name }) => (
                                <option key={id} value={id}>
                                    {name}
                                </option>
                            ))}
                        </Select>
                    </div>
                )}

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
                        <p className="mt-1.5 text-sm text-ink-muted">
                            {into
                                ? `Every "${label.name}" question moves to "${into.name}", and "${label.name}" is removed.`
                                : 'For the same topic spelled two ways.'}
                        </p>
                    </div>
                )}

                {deleting ? (
                    <div role="alert" className="space-y-3 border-t border-line pt-4">
                        <p>Delete {label.name}? Its questions stay, without this label.</p>
                        <SureButtons
                            action="Delete label"
                            no="Keep it"
                            busy={remove.isPending}
                            onYes={() => remove.mutate(undefined)}
                            onNo={() => setDeleting(false)}
                        />
                    </div>
                ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-2">
                        <Link to={`/admin/questions?labelId=${label.id}`} className={linkClass}>
                            See its questions
                        </Link>
                        <Button variant="ghost" size="sm" className="-mr-3 text-bad" disabled={busy} onClick={() => setDeleting(true)}>
                            Delete label
                        </Button>
                    </div>
                )}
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

function EditModal({ title, action = 'Save changes', busy, ready, onSave, onClose, children }: {
    title: string;
    action?: string;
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
                        {action}
                    </Button>
                </div>
            </form>
        </Modal>
    );
}
