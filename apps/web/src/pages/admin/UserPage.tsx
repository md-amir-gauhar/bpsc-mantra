import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { planLength, PLAN_PRODUCTS, PRODUCT_NAMES } from '@mantra/shared';
import { api } from '@/lib/api';
import type { AdminUser, Me } from '@/lib/types';
import { relativeDay } from '@/components/Heatmap';
import { TableSkeleton } from '@/components/Skeletons';
import { BackLink, Badge, Button, Input, Label, LoadError, Modal, Section, Select } from '@/components/ui';
import { OrderList } from './Orders';
import { AdminPage, shortDate, SureButtons, useAdminAction, useAsk } from './shared';
import { paidTime, UserBadges } from './Users';

export function AdminUserPage({ me }: { me: Me }) {
    const { id } = useParams() as { id: string };
    const { data, error, refetch } = useQuery({ queryKey: ['admin', 'user', id], queryFn: () => api.admin.user(id) });
    const user = data?.user;

    return (
        <AdminPage
            back={<BackLink to="/admin/users">All users</BackLink>}
            title={user ? user.displayName || user.email : 'User'}
            note={user?.displayName ? user.email : undefined}
        >
            {error ? (
                <LoadError title="Could not load this user" error={error} onRetry={() => void refetch()} />
            ) : !data ? (
                <TableSkeleton rows={4} />
            ) : (
                <div className="grid-page">
                    <div className="space-y-8 lg:col-span-7">
                        <Plan user={data.user} me={me} />
                        <section>
                            <h2 className="mb-3 text-xl font-bold">Orders</h2>
                            {data.payments.length ? <OrderList ofOne orders={data.payments} /> : <p className="text-ink-muted">None yet.</p>}
                        </section>
                    </div>
                    <div className="lg:col-span-5">
                        <Account user={data.user} isMe={data.user.id === me.id} />
                    </div>
                </div>
            )}
        </AdminPage>
    );
}

function Plan({ user, me }: { user: AdminUser; me: Me }) {
    const [giving, setGiving] = useState(false);
    const paid = paidTime(user);
    const change = useAdminAction(
        (plan: 'free' | 'pro') => api.admin.updateUser(user.id, { plan }),
        (plan) => (plan === 'pro' ? 'They have full access' : paid.length ? `They keep ${paid.join(', ')}` : 'They are on the free plan'),
    );
    return (
        <Section title="Plan">
            {paid.map((time) => (
                <p key={time} className="text-lg font-semibold">
                    {time}
                </p>
            ))}
            {user.plan === 'pro' && <p className="text-lg font-semibold">Full access, with no end</p>}
            {user.plan === 'free' && !paid.length && <p className="text-lg font-semibold">Free plan</p>}
            {me.earlyAccess && <p className="text-ink-muted">Everything is free for everyone now, so a plan makes no difference yet.</p>}
            <div className="mt-4 flex flex-wrap gap-2 max-sm:[&>*]:w-full">
                <Button variant="secondary" onClick={() => setGiving(true)}>
                    Give a plan free
                </Button>
                <Button variant="secondary" loading={change.isPending} onClick={() => change.mutate(user.plan === 'pro' ? 'free' : 'pro')}>
                    {user.plan === 'pro' ? 'Remove full access' : 'Give full access'}
                </Button>
            </div>
            {giving && <GivePlan user={user} onClose={() => setGiving(false)} />}
        </Section>
    );
}

function GivePlan({ user, onClose }: { user: AdminUser; onClose: () => void }) {
    const { data, error, refetch } = useQuery({ queryKey: ['admin', 'plans'], queryFn: api.admin.plans });
    const [planId, setPlanId] = useState('');
    const give = useAdminAction(
        () => api.admin.givePlan(user.id, planId),
        () => `${data?.plans.find((plan) => plan.id === planId)?.name ?? 'The plan'} was given`,
        onClose,
    );
    return (
        <Modal
            open
            onClose={onClose}
            title="Give a plan free"
            description="It starts today, or after the time they already have. You can take it back from their orders."
        >
            {error ? (
                <LoadError inside title="Could not load plans" error={error} onRetry={() => void refetch()} />
            ) : (
                <form
                    className="space-y-4"
                    onSubmit={(event) => {
                        event.preventDefault();
                        give.mutate(undefined);
                    }}
                >
                    <div>
                        <Label htmlFor="give-plan">Plan</Label>
                        <Select id="give-plan" required disabled={!data} value={planId} onChange={(event) => setPlanId(event.target.value)}>
                            <option value="">Choose a plan</option>
                            {PLAN_PRODUCTS.map((product) => (
                                <optgroup key={product} label={PRODUCT_NAMES[product]}>
                                    {data?.plans
                                        .filter((plan) => plan.product === product)
                                        .map((plan) => (
                                            <option key={plan.id} value={plan.id}>
                                                {PRODUCT_NAMES[product]}, {planLength(plan.months)}
                                            </option>
                                        ))}
                                </optgroup>
                            ))}
                        </Select>
                    </div>
                    <div className="flex justify-end gap-2 pt-2">
                        <Button type="button" variant="ghost" onClick={onClose}>
                            Cancel
                        </Button>
                        <Button type="submit" loading={give.isPending}>
                            Give this plan
                        </Button>
                    </div>
                </form>
            )}
        </Modal>
    );
}

function Account({ user, isMe }: { user: AdminUser; isMe: boolean }) {
    const name = user.displayName || user.email;
    const [deleting, setDeleting] = useState(false);
    const change = useAdminAction(
        ({ change }: { change: { isAdmin?: boolean; blocked?: boolean }; done: string }) => api.admin.updateUser(user.id, change),
        ({ done }) => done,
    );
    const { ask, dialog } = useAsk();
    const setAdmin = () => {
        if (user.isAdmin) change.mutate({ change: { isAdmin: false }, done: `${name} is no longer an admin` });
        else
            ask({
                title: 'Make this user an admin?',
                description: `${user.email} can then see every order, and manage every user and question, as you can.`,
                action: 'Make admin',
                run: () => change.mutate({ change: { isAdmin: true }, done: `${name} is an admin` }),
            });
    };
    const setBlocked = () => {
        if (user.blockedAt) change.mutate({ change: { blocked: false }, done: `${name} can use the app again` });
        else
            ask({
                title: 'Block this user?',
                description: `${user.email} cannot use the app until you unblock them. Their progress is kept.`,
                action: 'Block',
                run: () => change.mutate({ change: { blocked: true }, done: `${name} is blocked` }),
            });
    };

    return (
        <Section title="Account">
            <p className="mb-2 flex flex-wrap gap-1.5 empty:hidden">
                <UserBadges user={user} isMe={isMe} />
            </p>
            <p className="text-ink-muted">
                Joined {shortDate(user.createdAt)}. Last seen {relativeDay(user.lastSeenAt)}. Their answers and scores stay private to them.
            </p>
            {isMe ? (
                <p className="mt-4">This is you. Another admin has to change or delete your account.</p>
            ) : (
                <div className="mt-4 flex flex-col gap-2">
                    <Button variant="secondary" disabled={change.isPending} onClick={setAdmin}>
                        {user.isAdmin ? 'Remove admin access' : 'Make admin'}
                    </Button>
                    <Button variant="secondary" disabled={change.isPending} onClick={setBlocked}>
                        {user.blockedAt ? 'Unblock' : 'Block'}
                    </Button>
                    <Button variant="ghost" className="text-bad" disabled={user.isAdmin} onClick={() => setDeleting(true)}>
                        Delete account
                    </Button>
                    {user.isAdmin && <p className="text-sm text-ink-muted">Remove their admin access before deleting the account.</p>}
                </div>
            )}
            {dialog}
            {deleting && <DeleteAccount user={user} onClose={() => setDeleting(false)} />}
        </Section>
    );
}

/** Nothing else here is this final, so it asks for the email too. */
function DeleteAccount({ user, onClose }: { user: AdminUser; onClose: () => void }) {
    const [typed, setTyped] = useState('');
    const navigate = useNavigate();
    const paid = paidTime(user);
    const remove = useAdminAction(
        () => api.admin.deleteUser(user.id),
        () => 'The account was deleted',
        () => navigate('/admin/users', { replace: true }),
    );
    const matches = typed.trim().toLowerCase() === user.email.toLowerCase();
    return (
        <Modal open onClose={onClose} title="Delete this account?" description="This cannot be undone.">
            <div className="space-y-4">
                <ul className="list-disc space-y-1.5 pl-5">
                    <li>Their answers, progress, bookmarks and sign-in are deleted for good.</li>
                    {paid.length > 0 && <li className="font-semibold text-bad">They lose the plan they still have: {paid.join(', ')}.</li>}
                    <li>Payments they made stay under Orders, without their name or email.</li>
                    <li>They can sign in again later, as someone new.</li>
                </ul>
                <div>
                    <Label htmlFor="delete-email" className="[overflow-wrap:anywhere]">
                        Type {user.email} to go on
                    </Label>
                    <Input id="delete-email" type="email" autoComplete="off" value={typed} onChange={(event) => setTyped(event.target.value)} />
                </div>
                <SureButtons action="Delete for good" disabled={!matches} busy={remove.isPending} onYes={() => remove.mutate(undefined)} onNo={onClose} />
            </div>
        </Modal>
    );
}
