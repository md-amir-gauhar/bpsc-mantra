import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { isProOn } from '@mantra/shared';
import { api } from '@/lib/api';
import type { AdminUser, Me } from '@/lib/types';
import { dayName, plural } from '@/lib/utils';
import { relativeDay } from '@/components/Heatmap';
import { Badge, Button, Card, EmptyState, Select, Skeleton } from '@/components/ui';
import { Pager, SearchBox, shortDate, useAdminAction, useListParams } from './shared';

type Change = { isAdmin?: boolean; plan?: 'free' | 'pro'; blocked?: boolean };

export function AdminUsers({ me }: { me: Me }) {
    const { get, set, page } = useListParams();
    const show = get('show') || 'all';
    const search = get('search');

    const { data, error } = useQuery({
        queryKey: ['admin', 'users', { show, search, page }],
        queryFn: () => api.admin.users({ show, search, page }),
        placeholderData: keepPreviousData,
    });

    const change = useAdminAction(
        ({ user, change }: { user: AdminUser; change: Change; done: string }) => api.admin.updateUser(user.id, change),
        ({ done }) => done,
    );

    return (
        <>
            <header>
                <h1 className="text-[26px] font-bold tracking-tight text-navy">Users</h1>
                <p className="mt-1 text-sm text-ink-muted">
                    {data ? `${plural(data.total, 'user')}. ` : ''}Their answers and scores stay private to them.
                    {me.earlyAccess && ' Pro makes no difference while everything is free for everyone.'}
                </p>
            </header>

            <div className="flex flex-col gap-3 sm:flex-row">
                <SearchBox label="Search users" placeholder="Name or email" value={search} onSearch={(value) => set({ search: value })} />
                <Select
                    aria-label="Show"
                    className="sm:w-48"
                    value={show}
                    onChange={(event) => set({ show: event.target.value })}
                >
                    <option value="all">Everyone</option>
                    <option value="admin">Admins</option>
                    <option value="pro">Pro members</option>
                    <option value="blocked">Blocked</option>
                </Select>
            </div>

            {error ? (
                <EmptyState title="Could not load users" description={error.message} />
            ) : !data ? (
                <Skeleton className="h-64" />
            ) : !data.users.length ? (
                <EmptyState title="No users match" description="Try another name, email or filter." />
            ) : (
                <Card className="divide-y divide-line-soft">
                    {data.users.map((user) => (
                        <UserRow
                            key={user.id}
                            user={user}
                            isMe={user.id === me.id}
                            busy={change.isPending}
                            onChange={(update, done) => change.mutate({ user, change: update, done })}
                        />
                    ))}
                </Card>
            )}
            {data && <Pager page={page} pageSize={data.pageSize} total={data.total} onPage={(next) => set({ page: String(next) })} />}
        </>
    );
}

function UserRow({
    user,
    isMe,
    busy,
    onChange,
}: {
    user: AdminUser;
    isMe: boolean;
    busy: boolean;
    onChange: (change: Change, done: string) => void;
}) {
    const name = user.displayName || user.email;
    const paidUntil = isProOn(user.proUntil) ? dayName(user.proUntil!) : null;
    return (
        <div className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between lg:px-5">
            <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                    <span className="break-words">{name}</span>
                    {isMe && <Badge>You</Badge>}
                    {user.isAdmin && <Badge tone="brand">Admin</Badge>}
                    {user.plan === 'pro' && <Badge tone="good">Pro</Badge>}
                    {paidUntil && <Badge tone="good">Pro until {paidUntil}</Badge>}
                    {user.blockedAt && <Badge tone="bad">Blocked</Badge>}
                </p>
                <p className="mt-0.5 break-all text-[13px] text-ink-muted">{user.email}</p>
                <p className="mt-0.5 text-[13px] text-ink-muted">
                    Joined {shortDate(user.createdAt)}. Last seen {relativeDay(user.lastSeenAt)}.
                </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
                {user.plan === 'pro' ? (
                    <Button variant="outline" size="sm" disabled={busy} onClick={() => onChange({ plan: 'free' }, paidUntil ? `${name} keeps Pro until ${paidUntil}, which they paid for` : `${name} is on the free plan`)}>
                        Remove Pro
                    </Button>
                ) : (
                    <Button variant="outline" size="sm" disabled={busy} onClick={() => onChange({ plan: 'pro' }, `${name} has Pro`)}>
                        Give Pro
                    </Button>
                )}
                {!isMe && (
                    <>
                        <Button
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onClick={() => {
                                if (user.isAdmin) onChange({ isAdmin: false }, `${name} is no longer an admin`);
                                else if (confirm(`Make ${user.email} an admin? They can then manage every user and question, as you can.`)) {
                                    onChange({ isAdmin: true }, `${name} is an admin`);
                                }
                            }}
                        >
                            {user.isAdmin ? 'Remove admin' : 'Make admin'}
                        </Button>
                        <Button
                            variant={user.blockedAt ? 'outline' : 'danger'}
                            size="sm"
                            disabled={busy}
                            onClick={() => {
                                if (user.blockedAt) onChange({ blocked: false }, `${name} can use the app again`);
                                else if (confirm(`Block ${user.email}? They cannot use the app until you unblock them. Their progress is kept.`)) {
                                    onChange({ blocked: true }, `${name} is blocked`);
                                }
                            }}
                        >
                            {user.blockedAt ? 'Unblock' : 'Block'}
                        </Button>
                    </>
                )}
            </div>
        </div>
    );
}
