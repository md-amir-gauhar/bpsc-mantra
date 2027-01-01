import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { isPaidOn, PRODUCT_NAMES } from '@mantra/shared';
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

/** What this learner bought and when it ends, such as "Current Affairs until 1 April". */
function paidTime({ currentAffairsUntil: ca, generalStudiesUntil: gs }: AdminUser): string[] {
    if (ca === gs) return isPaidOn(ca) ? [`${PRODUCT_NAMES.both} until ${dayName(ca!)}`] : [];
    return [
        ...(isPaidOn(ca) ? [`${PRODUCT_NAMES.current_affairs} until ${dayName(ca!)}`] : []),
        ...(isPaidOn(gs) ? [`${PRODUCT_NAMES.general_studies} until ${dayName(gs!)}`] : []),
    ];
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
    const paid = paidTime(user);
    return (
        <li className="grid gap-x-6 gap-y-1 px-4 py-3 lg:grid-cols-[5fr_3fr_4fr] lg:items-center">
            <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-1.5 font-semibold leading-snug">
                    <span className="break-words">{name}</span>
                    {isMe && <Badge>You</Badge>}
                    {user.isAdmin && <Badge tone="brand">Admin</Badge>}
                    {user.plan === 'pro' && <Badge tone="good">Full access</Badge>}
                    {paid.map((time) => (
                        <Badge key={time} tone="good">
                            {time}
                        </Badge>
                    ))}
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
                                paid.length ? `${name} keeps what they paid for: ${paid.join(', ')}` : `${name} is on the free plan`,
                            )
                        }
                    >
                        Remove full access
                    </Button>
                ) : (
                    <Button variant="ghost" size="sm" disabled={busy} onClick={() => onChange({ plan: 'pro' }, `${name} has full access`)}>
                        Give full access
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
