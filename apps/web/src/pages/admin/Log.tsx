import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { TableSkeleton } from '@/components/Skeletons';
import { EmptyState, LoadError } from '@/components/ui';
import { AdminPage, dateTime, Pager, useListParams } from './shared';

export function AdminLog() {
    const { page, set } = useListParams();
    const { data, error, refetch } = useQuery({
        queryKey: ['admin', 'log', page],
        queryFn: () => api.admin.log(page),
        placeholderData: keepPreviousData,
    });
    return (
        <AdminPage title="Log" note="Everything admins changed, the newest first. It cannot be edited here.">
            {error ? (
                <LoadError title="Could not load the log" error={error} onRetry={() => void refetch()} />
            ) : !data ? (
                <TableSkeleton rows={8} />
            ) : !data.entries.length ? (
                <EmptyState scene="caught-up" title="Nothing changed yet" description="Each change an admin makes is written down here, with who made it and when." />
            ) : (
                <ul className="divide-y rounded-card border bg-surface">
                    {data.entries.map(({ id, did, about, by, createdAt }) => (
                        <li key={id} className="grid gap-x-6 px-4 py-3 [overflow-wrap:anywhere] lg:grid-cols-[6fr_4fr_2fr] lg:items-baseline">
                            <p>
                                <span className="font-semibold">{did}</span>
                                {about && <span className="block text-sm text-ink-muted">{about}</span>}
                            </p>
                            <p className="text-sm text-ink-muted">By {by}</p>
                            <p className="num text-sm text-ink-muted lg:text-right">{dateTime(createdAt)}</p>
                        </li>
                    ))}
                </ul>
            )}
            {data && <Pager page={page} pageSize={data.pageSize} total={data.total} onPage={(next) => set({ page: String(next) })} />}
        </AdminPage>
    );
}
