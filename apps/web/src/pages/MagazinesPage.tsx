import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, BookOpen, Plus, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { MAGAZINE_BOX_DAYS, MONTH_NAMES } from '@mantra/shared';
import { api } from '@/lib/api';
import { useQuickTest } from '@/lib/useQuickTest';
import { relativeDay } from '@/components/Heatmap';
import {
    Badge,
    Button,
    Card,
    EmptyState,
    Input,
    Label,
    Modal,
    Select,
    Skeleton,
} from '@/components/ui';
import type { MagazineFile, MagazineSummary } from '@/lib/types';
import { useMe } from '@/lib/useMe';

export function MagazinesPage() {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const quickTest = useQuickTest();
    const [createOpen, setCreateOpen] = useState(false);
    const [choosing, setChoosing] = useState<{ title: string; files: MagazineFile[] } | null>(null);
    const isAdmin = useMe().data?.user.isAdmin;

    const { data, isLoading } = useQuery({ queryKey: ['magazines'], queryFn: api.magazines.list });

    const remove = useMutation({
        mutationFn: (id: string) => api.magazines.remove(id),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ['magazines'] });
            void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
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
        onError: (error) => toast.error(error.message),
    });

    const startDrill = (magazine: MagazineSummary, status: 'all' | 'wrong') => {
        if (status === 'wrong' && magazine.wrongCount === 0) {
            toast.error('No missed questions in this month yet');
            return;
        }
        if (magazine.questionCount === 0) {
            toast.error('Import questions into this month first');
            return;
        }
        quickTest.mutate({
            title: `${magazine.title} · ${status === 'wrong' ? 'Missed' : 'Full'}`,
            filter: {
                magazineIds: [magazine.id],
                status,
                limit: 300,
            },
        });
    };

    return (
        <div className="space-y-6">
            <header className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-[26px] font-bold tracking-tight text-navy">Current affairs by month</h1>
                    <p className="mt-1 text-sm text-ink-muted">
                        Practise a whole month, or only the questions you missed. Each month comes back on its own schedule.
                    </p>
                </div>
                {isAdmin && <div className="flex gap-2">
                    <Button variant="outline" onClick={() => navigate('/import')}>
                        <Upload className="h-4 w-4" /> Import
                    </Button>
                    <Button onClick={() => setCreateOpen(true)}>
                        <Plus className="h-4 w-4" /> New month
                    </Button>
                </div>}
            </header>

            {isLoading ? (
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {Array.from({ length: 6 }).map((_, i) => (
                        <Skeleton key={i} className="h-[188px]" />
                    ))}
                </div>
            ) : data?.magazines.length ? (
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {data.magazines.map((magazine) => (
                        <Card key={magazine.id} className="flex h-full flex-col p-4">
                            <div className="flex items-start justify-between gap-2">
                                <Badge tone={magazine.due ? 'warn' : 'neutral'}>
                                    {magazine.due ? 'Due' : 'On schedule'}
                                </Badge>
                                {(!magazine.shared || isAdmin) && <button
                                    type="button"
                                    onClick={() => {
                                        if (
                                            confirm(
                                                `Delete "${magazine.title}"${magazine.fileCount ? ' and its files' : ''}? Questions stay in the library, unlinked from this month.`,
                                            )
                                        ) {
                                            remove.mutate(magazine.id);
                                        }
                                    }}
                                    className="-mr-1.5 -mt-1.5 grid h-9 w-9 place-items-center rounded-lg text-ink-faint transition-colors hover:bg-bad/10 hover:text-bad"
                                    aria-label="Delete magazine"
                                >
                                    <Trash2 className="h-3.5 w-3.5" />
                                </button>}
                            </div>

                            <div className="mt-3 flex-1">
                                <p className="line-clamp-2 text-[15px] font-semibold leading-snug">{magazine.title}</p>
                                <p className="mt-1 text-[12px] text-ink-faint">
                                    {MONTH_NAMES[magazine.month - 1]} {magazine.year}
                                </p>
                            </div>

                            <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] text-ink-faint">
                                <span className="num">{magazine.questionCount} questions</span>
                                {magazine.wrongCount > 0 && (
                                    <span className="num flex items-center gap-1 text-warn">
                                        <AlertTriangle className="h-3 w-3" /> {magazine.wrongCount} missed
                                    </span>
                                )}
                                <span className="num">
                                    every {MAGAZINE_BOX_DAYS[Math.min(magazine.box, MAGAZINE_BOX_DAYS.length - 1)]} days
                                </span>
                            </div>

                            <div className="mt-3 flex items-center justify-between gap-2 border-t border-line-soft pt-3">
                                <span className="text-[12px] text-ink-faint">
                                    {magazine.due
                                        ? 'Due now'
                                        : magazine.nextDueAt
                                            ? `Next ${relativeDay(magazine.nextDueAt)}`
                                            : 'Never reviewed'}
                                </span>
                                <div className="flex gap-1.5">
                                    {magazine.fileCount > 0 && (
                                        <Button size="sm" disabled={read.isPending} onClick={() => read.mutate(magazine)}>
                                            Read
                                        </Button>
                                    )}
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        disabled={magazine.wrongCount === 0 || quickTest.isPending}
                                        onClick={() => startDrill(magazine, 'wrong')}
                                    >
                                        Missed
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant="secondary"
                                        disabled={magazine.questionCount === 0 || quickTest.isPending}
                                        onClick={() => startDrill(magazine, 'all')}
                                    >
                                        Full
                                    </Button>
                                </div>
                            </div>
                        </Card>
                    ))}
                </div>
            ) : (
                <EmptyState
                    icon={<BookOpen className="h-5 w-5" />}
                    title="No months yet"
                    description={isAdmin ? 'Create a month folder, then import a CSV into it.' : 'Months appear here as they are added.'}
                    action={
                        isAdmin && <div className="flex gap-2">
                            <Button variant="secondary" onClick={() => navigate('/import')}>
                                Import CSV
                            </Button>
                            <Button onClick={() => setCreateOpen(true)}>New month</Button>
                        </div>
                    }
                />
            )}

            <Modal open={Boolean(choosing)} onClose={() => setChoosing(null)} title={choosing?.title ?? ''}>
                <ul className="divide-y divide-line-soft">
                    {choosing?.files.map((file) => (
                        <li key={file.id}>
                            <Link to={`/read/${file.id}`} className="flex items-center gap-3 py-3 text-sm font-medium hover:text-brand">
                                <span className="min-w-0 flex-1 truncate">{file.name}</span>
                                {file.page > 1 && <span className="num text-[12px] text-ink-faint">Page {file.page}</span>}
                            </Link>
                        </li>
                    ))}
                </ul>
            </Modal>

            <CreateMagazineModal open={createOpen} onClose={() => setCreateOpen(false)} />
        </div>
    );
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
            description="A month folder. Add questions by CSV, and files to read under Admin → Topics and tests."
        >
            <div className="space-y-4">
                <div>
                    <Label>Title</Label>
                    <Input
                        value={title}
                        onChange={(event) => setTitle(event.target.value)}
                        placeholder={`${MONTH_NAMES[month - 1]} Current Affairs`}
                    />
                </div>
                <div className="grid grid-cols-2 gap-3">
                    <div>
                        <Label>Month</Label>
                        <Select value={String(month)} onChange={(event) => setMonth(Number(event.target.value))}>
                            {MONTH_NAMES.map((name, index) => (
                                <option key={name} value={index + 1}>
                                    {name}
                                </option>
                            ))}
                        </Select>
                    </div>
                    <div>
                        <Label>Year</Label>
                        <Input
                            type="number"
                            min={2000}
                            max={2100}
                            value={year}
                            onChange={(event) => setYear(Number(event.target.value))}
                        />
                    </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                    <Button variant="ghost" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button loading={create.isPending} onClick={() => create.mutate()}>
                        Create
                    </Button>
                </div>
            </div>
        </Modal>
    );
}
