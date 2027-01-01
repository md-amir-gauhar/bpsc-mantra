import { Link } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { isPaidOn, PRODUCT_NAMES } from '@mantra/shared';
import { api } from '@/lib/api';
import type { AdminUser, Me } from '@/lib/types';
import { cn, dayName, plural } from '@/lib/utils';
import { relativeDay } from '@/components/Heatmap';
import { TableSkeleton } from '@/components/Skeletons';
import { Badge, EmptyState, LoadError, rowClass, Select } from '@/components/ui';
import { AdminPage, Filters, Pager, SearchBox, shortDate, useListParams } from './shared';

export function AdminUsers({ me }: { me: Me }) {
    const { get, set, page } = useListParams();
    const show = get('show') || 'all';
    const search = get('search');

    const { data, error, refetch } = useQuery({
        queryKey: ['admin', 'users', { show, search, page }],
        queryFn: () => api.admin.users({ show, search, page }),
        placeholderData: keepPreviousData,
    });

    return (
        <AdminPage
            title="Users"
            note={`${data ? `${plural(data.total, 'user')}. ` : ''}Their answers and scores stay private to them.${me.earlyAccess ? ' Plans make no difference while everything is free for everyone.' : ''}`}
        >
            <Filters>
                <SearchBox label="Search users" placeholder="Name or email" value={search} onSearch={(value) => set({ search: value })} />
                <Select
                    aria-label="Show"
                    className="lg:w-48"
                    value={show}
                    onChange={(event) => set({ show: event.target.value })}
                >
                    <option value="all">Everyone</option>
                    <option value="admin">Admins</option>
                    <option value="paid">With a plan</option>
                    <option value="blocked">Blocked</option>
                </Select>
            </Filters>

            {error ? (
                <LoadError title="Could not load users" error={error} onRetry={() => void refetch()} />
            ) : !data ? (
                <TableSkeleton rows={6} />
            ) : !data.users.length ? (
                <EmptyState scene="people" title="No users match" description="Check the spelling of the name or email, or show everyone." />
            ) : (
                <ul className="divide-y overflow-hidden rounded-card border bg-surface">
                    {data.users.map((user) => (
                        <UserRow key={user.id} user={user} isMe={user.id === me.id} />
                    ))}
                </ul>
            )}
            {data && <Pager page={page} pageSize={data.pageSize} total={data.total} onPage={(next) => set({ page: String(next) })} />}
        </AdminPage>
    );
}

/** What this learner bought and when it ends, such as "Current Affairs until 1 April". */
export function paidTime({ currentAffairsUntil: ca, generalStudiesUntil: gs }: AdminUser): string[] {
    if (ca === gs) return isPaidOn(ca) ? [`${PRODUCT_NAMES.both} until ${dayName(ca!)}`] : [];
    return [
        ...(isPaidOn(ca) ? [`${PRODUCT_NAMES.current_affairs} until ${dayName(ca!)}`] : []),
        ...(isPaidOn(gs) ? [`${PRODUCT_NAMES.general_studies} until ${dayName(gs!)}`] : []),
    ];
}

export function UserBadges({ user, isMe }: { user: AdminUser; isMe: boolean }) {
    return (
        <>
            {isMe && <Badge>You</Badge>}
            {user.isAdmin && <Badge tone="brand">Admin</Badge>}
            {user.blockedAt && <Badge tone="bad">Blocked</Badge>}
        </>
    );
}

function UserRow({ user, isMe }: { user: AdminUser; isMe: boolean }) {
    const plans = [...(user.plan === 'pro' ? ['Full access'] : []), ...paidTime(user)];
    return (
        <li>
            <Link to={`/admin/users/${user.id}`} className={cn(rowClass, 'py-3')}>
                <span className="grid min-w-0 flex-1 gap-x-6 gap-y-1 lg:grid-cols-[5fr_4fr_3fr] lg:items-center">
                    <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-1.5 font-semibold leading-snug">
                            <span className="[overflow-wrap:anywhere]">{user.displayName || user.email}</span>
                            <UserBadges user={user} isMe={isMe} />
                        </span>
                        {user.displayName && <span className="block break-all text-sm text-ink-muted">{user.email}</span>}
                    </span>
                    <span className="flex flex-wrap gap-1.5 empty:hidden lg:empty:block">
                        {plans.map((plan) => (
                            <Badge key={plan} tone="good" className="shrink">
                                {plan}
                            </Badge>
                        ))}
                    </span>
                    <span className="text-sm text-ink-muted">
                        Joined {shortDate(user.createdAt)}. <span className="lg:block">Last seen {relativeDay(user.lastSeenAt)}.</span>
                    </span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-ink-muted" />
            </Link>
        </li>
    );
}
