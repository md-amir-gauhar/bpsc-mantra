import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { MAGAZINE_BOX_DAYS, MONTH_NAMES } from '@mantra/shared';
import { api, ApiError } from '@/lib/api';
import type { MagazineFile, MagazineSummary } from '@/lib/types';
import { useMe } from '@/lib/useMe';
import { useQuickTest } from '@/lib/useQuickTest';
import { langOf, plural } from '@/lib/utils';
import {
    Badge,
    Button,
    EmptyState,
    Input,
    Label,
    LoadError,
    Modal,
    PageTitle,
    rowClass,
    RowText,
    Select,
    Skeleton,
} from '@/components/ui';

export function MagazinesPage() {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const quickTest = useQuickTest();
    const [createOpen, setCreateOpen] = useState(false);
    const [deleting, setDeleting] = useState<MagazineSummary | null>(null);
    const [choosing, setChoosing] = useState<{ title: string; files: MagazineFile[] } | null>(null);
    const isAdmin = useMe().data?.user.isAdmin;

    const { data, isLoading, error, refetch } = useQuery({ queryKey: ['magazines'], queryFn: api.magazines.list });

    const remove = useMutation({
        mutationFn: (id: string) => api.magazines.remove(id),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ['magazines'] });
            void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
            setDeleting(null);
            toast.success('Month deleted');
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : 'Could not delete'),
    });

    const read = useMutation({
        mutationFn: ({ id }: MagazineSummary) => api.magazines.files(id),
        onSuccess: ({ files }, { title }) => {
            const ready = files.filter((file) => file.ready);
            if (ready.length === 1) navigate(`/read/${ready[0]!.id}`);
            else setChoosing({ title, files: ready });
        },
        onError: (error) =>
            toast.error(error instanceof ApiError ? error.message : 'Could not open it. Check your internet and try again.'),
    });

    const practise = (magazine: MagazineSummary, status: 'all' | 'wrong') =>
        quickTest.mutate({
            title: `${magazine.title} · ${status === 'wrong' ? 'Missed' : 'Full'}`,
            filter: { magazineIds: [magazine.id], status, limit: 300 },
        });

    return (
        <div className="space-y-6">
            <PageTitle
                note="Read a month, practise all of it, or go over only your mistakes. Each month comes back on its own dates."
                action={
                    isAdmin && (
                        <div className="flex gap-2">
                            <Button size="sm" variant="secondary" onClick={() => setCreateOpen(true)}>
                                New month
                            </Button>
                            <Button size="sm" variant="secondary" onClick={() => navigate('/import')}>
                                Upload a CSV
                            </Button>
                        </div>
                    )
                }
            >
                Current affairs
            </PageTitle>

            {isLoading ? (
                <div className="space-y-3">
                    {Array.from({ length: 4 }).map((_, i) => (
                        <Skeleton key={i} className="h-28" />
                    ))}
                </div>
            ) : !data ? (
                <LoadError title="Could not load current affairs" error={error} onRetry={() => void refetch()} />
            ) : data.magazines.length ? (
                <ul className="grid gap-x-14 lg:grid-cols-2">
                    {data.magazines.map((magazine) => (
                        <li key={magazine.id} className="border-t border-line pb-2 pt-3">
                            <div className="flex items-start justify-between gap-3">
                                <RowText
                                    title={<span lang={langOf(magazine.title)}>{magazine.title}</span>}
                                    note={monthNote(magazine)}
                                />
                                {magazine.due && magazine.nextDueAt && <Badge tone="warn">Due</Badge>}
                            </div>
                            <div className="-ml-3 mt-1 flex flex-wrap items-center">
                                {magazine.fileCount > 0 && (
                                    <Button size="sm" variant="ghost" disabled={read.isPending} onClick={() => read.mutate(magazine)}>
                                        Read
                                    </Button>
                                )}
                                {magazine.questionCount > 0 && (
                                    <Button
                                        size="sm"
                                        variant="ghost"
                                        disabled={quickTest.isPending}
                                        onClick={() => practise(magazine, 'all')}
                                    >
                                        Practise all
                                    </Button>
                                )}
                                {magazine.wrongCount > 0 && (
                                    <Button
                                        size="sm"
                                        variant="ghost"
                                        disabled={quickTest.isPending}
                                        onClick={() => practise(magazine, 'wrong')}
                                    >
                                        Mistakes ({magazine.wrongCount})
                                    </Button>
                                )}
                                {(!magazine.shared || isAdmin) && (
                                    <Button
                                        size="icon"
                                        variant="ghost"
                                        className="ml-auto text-ink-muted"
                                        aria-label={`Delete ${magazine.title}`}
                                        onClick={() => setDeleting(magazine)}
                                    >
                                        <Trash2 className="h-5 w-5" />
                                    </Button>
                                )}
                            </div>
                        </li>
                    ))}
                </ul>
            ) : (
                <EmptyState
                    title="No months yet"
                    description={isAdmin ? 'Create a month, then upload a CSV into it.' : 'Months appear here as they are added.'}
                    action={isAdmin && <Button onClick={() => setCreateOpen(true)}>New month</Button>}
                />
            )}

            <Modal open={Boolean(choosing)} onClose={() => setChoosing(null)} title={choosing?.title ?? ''} description="Choose what to read.">
                {choosing?.files.map((file) => (
                    <Link key={file.id} to={`/read/${file.id}`} className={rowClass}>
                        <RowText
                            title={<span className="[overflow-wrap:anywhere]">{file.name}</span>}
                            note={`${file.type === 'application/pdf' ? 'PDF' : 'Image'}, ${fileSize(file.sizeBytes)}${file.page > 1 ? `, you are on page ${file.page}` : ''}`}
                        />
                    </Link>
                ))}
            </Modal>

            <Modal
                open={Boolean(deleting)}
                onClose={() => setDeleting(null)}
                title="Delete this month?"
                description={
                    deleting
                        ? `${deleting.title}${deleting.fileCount ? ' and its files' : ''}. Its questions stay in the question bank.`
                        : undefined
                }
            >
                <div className="flex flex-col gap-2 sm:flex-row-reverse">
                    <Button variant="danger" loading={remove.isPending} onClick={() => deleting && remove.mutate(deleting.id)}>
                        Delete month
                    </Button>
                    <Button variant="secondary" onClick={() => setDeleting(null)}>
                        Keep it
                    </Button>
                </div>
            </Modal>

            <CreateMagazineModal open={createOpen} onClose={() => setCreateOpen(false)} />
        </div>
    );
}

/** On a slow connection the size decides whether to open it now. */
const fileSize = (bytes: number) => (bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`);

function monthNote({ month, year, questionCount, box, nextDueAt, due }: MagazineSummary): string {
    const gap = MAGAZINE_BOX_DAYS[Math.min(box, MAGAZINE_BOX_DAYS.length - 1)]!;
    const when = !nextDueAt
        ? 'Not practised yet.'
        : due
          ? `Comes back ${gap === 1 ? 'every day' : `every ${gap} days`}.`
          : `Comes back on ${format(parseISO(nextDueAt), 'd MMM')}, then after about ${plural(gap, 'day')}.`;
    return `${MONTH_NAMES[month - 1]} ${year}, ${plural(questionCount, 'question')}. ${when}`;
}

function CreateMagazineModal({ open, onClose }: { open: boolean; onClose: () => void }) {
    const queryClient = useQueryClient();
    const now = new Date();
    const [title, setTitle] = useState('');
    const [month, setMonth] = useState(now.getMonth() + 1);
    const [year, setYear] = useState(now.getFullYear());

    const create = useMutation({
        mutationFn: () =>
            api.magazines.create({
                title: title.trim() || `${MONTH_NAMES[month - 1]} ${year}`,
                month,
                year,
            }),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ['magazines'] });
            void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
            setTitle('');
            onClose();
            toast.success('Month created');
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : 'Could not create month'),
    });

    return (
        <Modal
            open={open}
            onClose={onClose}
            title="New month"
            description="Add its questions by CSV, and files to read under Admin, Topics and tests."
        >
            <div className="space-y-4">
                <div>
                    <Label htmlFor="month-title">Title</Label>
                    <Input
                        id="month-title"
                        value={title}
                        onChange={(event) => setTitle(event.target.value)}
                        placeholder={`${MONTH_NAMES[month - 1]} Current Affairs`}
                    />
                </div>
                <div className="grid grid-cols-2 gap-3">
                    <div>
                        <Label htmlFor="month-month">Month</Label>
                        <Select id="month-month" value={String(month)} onChange={(event) => setMonth(Number(event.target.value))}>
                            {MONTH_NAMES.map((name, index) => (
                                <option key={name} value={index + 1}>
                                    {name}
                                </option>
                            ))}
                        </Select>
                    </div>
                    <div>
                        <Label htmlFor="month-year">Year</Label>
                        <Input
                            id="month-year"
                            type="number"
                            min={2000}
                            max={2100}
                            value={year}
                            onChange={(event) => setYear(Number(event.target.value))}
                        />
                    </div>
                </div>
                <Button className="w-full" loading={create.isPending} onClick={() => create.mutate()}>
                    Create month
                </Button>
            </div>
        </Modal>
    );
}
