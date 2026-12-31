import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { isProOn } from '@mantra/shared';
import { api } from '@/lib/api';
import type { AdminUser, Me } from '@/lib/types';
import { dayName, plural } from '@/lib/utils';
import { relativeDay } from '@/components/Heatmap';
import { TableSkeleton } from '@/components/Skeletons';
import { Badge, Button, EmptyState, LoadError, Select } from '@/components/ui';
import { AdminPage, Filters, Pager, SearchBox, shortDate, useAdminAction, useAsk, useListParams } from './shared';

type Change = { isAdmin?: boolean; plan?: 'free' | 'pro'; blocked?: boolean };

export function AdminUsers({ me }: { me: Me }) {
    const { get, set, page } = useListParams();
    const show = get('show') || 'all';
    const search = get('search');

    const { data, error, refetch } = useQuery({
        queryKey: ['admin', 'users', { show, search, page }],
        queryFn: () => api.admin.users({ show, search, page }),
        placeholderData: keepPreviousData,
    });

    const change = useAdminAction(
        ({ user, change }: { user: AdminUser; change: Change; done: string }) => api.admin.updateUser(user.id, change),
        ({ done }) => done,
    );

    const { ask, dialog } = useAsk();

    return (
        <AdminPage
            title="Users"
            note={`${data ? `${plural(data.total, 'user')}. ` : ''}Their answers and scores stay private to them.${me.earlyAccess ? ' Pro makes no difference while everything is free for everyone.' : ''}`}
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
                    <option value="pro">Pro members</option>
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
                <ul className="divide-y rounded-card border bg-surface">
                    {data.users.map((user) => (
                        <UserRow
                            key={user.id}
                            user={user}
                            isMe={user.id === me.id}
                            busy={change.isPending}
                            ask={ask}
                            onChange={(update, done) => change.mutate({ user, change: update, done })}
                        />
                    ))}
                </ul>
            )}
            {data && <Pager page={page} pageSize={data.pageSize} total={data.total} onPage={(next) => set({ page: String(next) })} />}
            {dialog}
        </AdminPage>
    );
}

function UserRow({
    user,
    isMe,
    busy,
    ask,
    onChange,
}: {
    user: AdminUser;
    isMe: boolean;
    busy: boolean;
    ask: ReturnType<typeof useAsk>['ask'];
    onChange: (change: Change, done: string) => void;
}) {
    const name = user.displayName || user.email;
    const paidUntil = isProOn(user.proUntil) ? dayName(user.proUntil!) : null;
    return (
        <li className="grid gap-x-6 gap-y-1 px-4 py-3 lg:grid-cols-[minmax(0,1fr)_17rem_19rem] lg:items-center">
            <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-1.5 font-semibold leading-snug">
                    <span className="break-words">{name}</span>
                    {isMe && <Badge>You</Badge>}
                    {user.isAdmin && <Badge tone="brand">Admin</Badge>}
                    {user.plan === 'pro' && <Badge tone="good">Pro</Badge>}
                    {paidUntil && <Badge tone="good">Pro until {paidUntil}</Badge>}
                    {user.blockedAt && <Badge tone="bad">Blocked</Badge>}
                </p>
                <p className="break-all text-sm text-ink-muted">{user.email}</p>
            </div>
            <p className="text-sm text-ink-muted">
                Joined {shortDate(user.createdAt)}. <span className="lg:block">Last seen {relativeDay(user.lastSeenAt)}.</span>
            </p>
            <div className="-ml-3 flex flex-wrap lg:justify-end">
                {user.plan === 'pro' ? (
                    <Button
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                            onChange(
                                { plan: 'free' },
                                paidUntil ? `${name} keeps Pro until ${paidUntil}, which they paid for` : `${name} is on the free plan`,
                            )
                        }
                    >
                        Remove Pro
                    </Button>
                ) : (
                    <Button variant="ghost" size="sm" disabled={busy} onClick={() => onChange({ plan: 'pro' }, `${name} has Pro`)}>
                        Give Pro
                    </Button>
                )}
                {!isMe && (
                    <>
                        <Button
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            onClick={() => {
                                if (user.isAdmin) onChange({ isAdmin: false }, `${name} is no longer an admin`);
                                else
                                    ask({
                                        title: 'Make this user an admin?',
                                        description: `${user.email} can then manage every user and question, as you can.`,
                                        action: 'Make admin',
                                        run: () => onChange({ isAdmin: true }, `${name} is an admin`),
                                    });
                            }}
                        >
                            {user.isAdmin ? 'Remove admin' : 'Make admin'}
                        </Button>
                        <Button
                            variant="ghost"
                            size="sm"
                            className={user.blockedAt ? undefined : 'text-bad'}
                            disabled={busy}
                            onClick={() => {
                                if (user.blockedAt) onChange({ blocked: false }, `${name} can use the app again`);
                                else
                                    ask({
                                        title: 'Block this user?',
                                        description: `${user.email} cannot use the app until you unblock them. Their progress is kept.`,
                                        action: 'Block',
                                        run: () => onChange({ blocked: true }, `${name} is blocked`),
                                    });
                            }}
                        >
                            {user.blockedAt ? 'Unblock' : 'Block'}
                        </Button>
                    </>
                )}
            </div>
        </li>
    );
}
