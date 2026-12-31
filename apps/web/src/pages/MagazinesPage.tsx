import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { MAGAZINE_BOX_DAYS, MONTH_NAMES } from '@mantra/shared';
import { api } from '@/lib/api';
import type { MagazineSummary } from '@/lib/types';
import { useMe } from '@/lib/useMe';
import { langOf, plural } from '@/lib/utils';
import { MonthActions } from '@/components/Month';
import { PracticeTabs } from '@/components/PracticeTabs';
import { MonthsSkeleton } from '@/components/Skeletons';
import {
    Badge,
    Button,
    EmptyState,
    Input,
    Label,
    LoadError,
    Modal,
    Page,
    RowText,
    Select,
} from '@/components/ui';

export function MagazinesPage() {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const [createOpen, setCreateOpen] = useState(false);
    const [deleting, setDeleting] = useState<MagazineSummary | null>(null);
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

    return (
        <Page
            title="Practice"
            tabs={<PracticeTabs />}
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
            {isLoading ? (
                <MonthsSkeleton />
            ) : !data ? (
                <LoadError title="Could not load current affairs" error={error} onRetry={() => void refetch()} />
            ) : data.magazines.length ? (
                <ul className="grid gap-4 lg:grid-cols-2">
                    {data.magazines.map((magazine) => (
                        <li key={magazine.id} className="flex flex-col rounded-card border bg-surface p-4">
                            <div className="flex items-start justify-between gap-3">
                                <RowText
                                    title={<span lang={langOf(magazine.title)}>{magazine.title}</span>}
                                    note={monthNote(magazine)}
                                />
                                {magazine.due && magazine.nextDueAt && <Badge tone="review">Due</Badge>}
                                {(!magazine.shared || isAdmin) && (
                                    <Button
                                        size="icon"
                                        variant="ghost"
                                        className="-mr-3 -mt-3 shrink-0 text-ink-muted"
                                        aria-label={`Delete ${magazine.title}`}
                                        onClick={() => setDeleting(magazine)}
                                    >
                                        <Trash2 className="size-5" />
                                    </Button>
                                )}
                            </div>
                            <MonthActions month={magazine} className="mt-auto pt-3" />
                        </li>
                    ))}
                </ul>
            ) : (
                <EmptyState
                    scene="month"
                    title="No months here yet"
                    description={
                        isAdmin
                            ? 'Create a month, then add its questions and the PDF to read.'
                            : 'Each month of current affairs gets a card here, to read, practise and come back to.'
                    }
                    action={isAdmin && <Button onClick={() => setCreateOpen(true)}>New month</Button>}
                />
            )}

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
        </Page>
    );
}

function monthNote({ month, year, questionCount, wrongCount, box, nextDueAt, due }: MagazineSummary): string {
    const gap = MAGAZINE_BOX_DAYS[Math.min(box, MAGAZINE_BOX_DAYS.length - 1)]!;
    const when = !nextDueAt
        ? wrongCount > 0
            ? 'Started, not finished.'
            : 'Not practised yet.'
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
