import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { MONTH_NAMES } from '@mantra/shared';
import { api, ApiError } from '@/lib/api';
import type { MagazineFile, MagazineSummary } from '@/lib/types';
import { freeTry, useMe } from '@/lib/useMe';
import { useQuickTest } from '@/lib/useQuickTest';
import { cn, langOf, plural } from '@/lib/utils';
import { Button, linkClass, Modal, rowClass, RowText, Section } from '@/components/ui';

/** What can be done with a month of current affairs: read it, practise it, or go over the mistakes. */
export function MonthActions({ month, className }: { month: MagazineSummary; className?: string }) {
    const navigate = useNavigate();
    const quickTest = useQuickTest();
    const user = useMe().data?.user;
    const free = user && freeTry(user, 'magazine');
    const [choosing, setChoosing] = useState<MagazineFile[] | null>(null);

    const read = useMutation({
        mutationFn: () => api.magazines.files(month.id),
        onSuccess: ({ files }) => {
            const ready = files.filter((file) => file.ready);
            if (ready.length === 1) navigate(`/read/${ready[0]!.id}`, { state: { name: ready[0]!.name } });
            else setChoosing(ready);
        },
        onError: (error) =>
            toast.error(error instanceof ApiError ? error.message : 'Could not open it. Check your internet and try again.'),
    });
    const practise = (status: 'all' | 'wrong') =>
        quickTest.mutate({
            title: `${month.title} · ${status === 'wrong' ? 'Missed' : 'Full'}`,
            filter: { magazineIds: [month.id], status, limit: 300 },
        });

    return (
        <div className={cn('flex flex-wrap gap-2 [&>button]:flex-1 [&>button]:whitespace-nowrap', className)}>
            {month.fileCount > 0 && (
                <Button variant="secondary" loading={read.isPending} onClick={() => read.mutate()}>
                    Read
                </Button>
            )}
            {month.questionCount > 0 && (
                <Button variant="secondary" disabled={quickTest.isPending} onClick={() => practise('all')}>
                    Practise all
                </Button>
            )}
            {month.wrongCount > 0 && (
                <Button variant="secondary" disabled={quickTest.isPending} onClick={() => practise('wrong')}>
                    {`Mistakes (${month.wrongCount})`}
                </Button>
            )}
            <Modal open={choosing !== null} onClose={() => setChoosing(null)} title={month.title} description={`Choose what to read.${free === 'free' ? ' One section is free.' : ''}`}>
                <div className="-mx-4 divide-y sm:-mx-6">
                    {choosing?.map((file) => (
                        <Link key={file.id} to={`/read/${file.id}`} state={{ name: file.name }} className={cn(rowClass, 'sm:px-6')}>
                            <RowText
                                title={file.name}
                                note={`${file.type === 'application/pdf' ? 'PDF' : 'Image'}, ${fileSize(file.sizeBytes)}${file.page > 1 ? `, you are on page ${file.page}` : ''}`}
                            />
                            {free === 'used' && (
                                <span className="shrink-0 text-sm text-ink-muted">
                                    {user?.tries.some(({ fileId }) => fileId === file.id) ? 'Your free section' : 'Paid plan'}
                                </span>
                            )}
                        </Link>
                    ))}
                </div>
            </Modal>
        </div>
    );
}

/** On a slow connection the size decides whether to open it now. */
const fileSize = (bytes: number) =>
    bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`;

/** Months whose own schedule says it is time to go through them again. */
export function DueMonths({ months }: { months: MagazineSummary[] }) {
    const due = months.filter((month) => month.due && month.questionCount > 0).slice(0, 6);
    if (!due.length) return null;
    return (
        <Section
            rows
            title="Current affairs to go over again"
            action={
                <Link to="/practice/current-affairs" className={linkClass}>
                    All months
                </Link>
            }
        >
            {due.map((month) => (
                <div key={month.id} className="items-center justify-between gap-4 p-4 lg:flex">
                    <RowText
                        title={<span lang={langOf(month.title)}>{month.title}</span>}
                        note={`${MONTH_NAMES[month.month - 1]} ${month.year}, ${plural(month.questionCount, 'question')}`}
                    />
                    <MonthActions month={month} className="mt-3 lg:mt-0" />
                </div>
            ))}
        </Section>
    );
}
