import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { planLength, rupees } from '@mantra/shared';
import { api } from '@/lib/api';
import type { Me, PaidPlan } from '@/lib/types';
import { PaymentRow } from '@/components/BuyPlans';
import { Badge, Button, EmptyState, Input, Label, LoadError, Modal, PageTitle, Section, Select, Skeleton } from '@/components/ui';
import { Pager, SearchBox, useAdminAction, useListParams } from './shared';

export function AdminPlans({ me }: { me: Me }) {
    const { data, error, refetch } = useQuery({ queryKey: ['admin', 'plans'], queryFn: api.admin.plans });
    const [editing, setEditing] = useState<PaidPlan | 'new' | null>(null);
    const sell = useAdminAction(
        ({ id, onSale }: PaidPlan) => api.admin.updatePlan(id, { onSale: !onSale }),
        ({ name, onSale }) => (onSale ? `${name} is no longer on sale` : `${name} is on sale`),
    );

    return (
        <>
            <PageTitle
                note={`Every plan opens all of Pro. Changes apply to later purchases only.${me.earlyAccess ? ' Learners do not see plans while everything is free for everyone.' : ''}`}
                action={<Button onClick={() => setEditing('new')}>Add plan</Button>}
            >
                Plans
            </PageTitle>

            {error ? (
                <LoadError title="Could not load plans" error={error} onRetry={() => void refetch()} />
            ) : !data ? (
                <Skeleton className="h-32" />
            ) : !data.plans.length ? (
                <EmptyState title="No plans yet" description="Add one with a name, a price and a length." />
            ) : (
                <ul className="border-b border-line">
                    {data.plans.map((plan) => (
                        <li key={plan.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t border-line py-2.5">
                            <div className="min-w-0">
                                <p className="flex flex-wrap items-center gap-1.5 font-semibold leading-snug">
                                    <span className="[overflow-wrap:anywhere]">{plan.name}</span>
                                    <Badge tone={plan.onSale ? 'good' : 'neutral'}>{plan.onSale ? 'On sale' : 'Not on sale'}</Badge>
                                </p>
                                <p className="num text-sm text-ink-muted">
                                    {rupees(plan.pricePaise)} for {planLength(plan.months)}
                                </p>
                            </div>
                            <div className="-ml-3 flex">
                                <Button variant="ghost" size="sm" aria-label={`Edit ${plan.name}`} onClick={() => setEditing(plan)}>
                                    Edit
                                </Button>
                                <Button variant="ghost" size="sm" disabled={sell.isPending} onClick={() => sell.mutate(plan)}>
                                    {plan.onSale ? 'Stop selling' : 'Sell again'}
                                </Button>
                            </div>
                        </li>
                    ))}
                </ul>
            )}

            <AdminPayments />
            {editing && <PlanEditor plan={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
        </>
    );
}

function PlanEditor({ plan, onClose }: { plan: PaidPlan | null; onClose: () => void }) {
    const [name, setName] = useState(plan?.name ?? '');
    const [price, setPrice] = useState(plan ? String(plan.pricePaise / 100) : '');
    const [months, setMonths] = useState(plan ? String(plan.months) : '');
    const save = useAdminAction(
        () => {
            const body = { name: name.trim(), pricePaise: Number(price) * 100, months: Number(months) };
            return plan ? api.admin.updatePlan(plan.id, body) : api.admin.addPlan(body);
        },
        () => (plan ? 'Plan saved' : 'Plan added and on sale'),
        onClose,
    );

    return (
        <Modal
            open
            onClose={onClose}
            title={plan ? 'Edit plan' : 'Add plan'}
            description={plan ? 'Earlier purchases stay as they were sold.' : 'It goes on sale as soon as you add it.'}
        >
            <form
                className="space-y-4"
                onSubmit={(event) => {
                    event.preventDefault();
                    save.mutate(undefined);
                }}
            >
                <div>
                    <Label htmlFor="plan-name">Name</Label>
                    <Input id="plan-name" required maxLength={60} placeholder="3 months" value={name} onChange={(event) => setName(event.target.value)} />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                        <Label htmlFor="plan-price">Price in rupees</Label>
                        <Input
                            id="plan-price"
                            type="number"
                            inputMode="numeric"
                            required
                            min={1}
                            max={100000}
                            step={1}
                            value={price}
                            onChange={(event) => setPrice(event.target.value)}
                        />
                    </div>
                    <div>
                        <Label htmlFor="plan-months">Length in months</Label>
                        <Input
                            id="plan-months"
                            type="number"
                            inputMode="numeric"
                            required
                            min={1}
                            max={36}
                            step={1}
                            value={months}
                            onChange={(event) => setMonths(event.target.value)}
                        />
                    </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                    <Button type="button" variant="ghost" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button type="submit" loading={save.isPending} disabled={!name.trim()}>
                        {plan ? 'Save changes' : 'Add plan'}
                    </Button>
                </div>
            </form>
        </Modal>
    );
}

function AdminPayments() {
    const { get, set, page } = useListParams();
    const show = get('show') || 'all';
    const search = get('search');
    const { data, error, refetch } = useQuery({
        queryKey: ['admin', 'payments', { show, search, page }],
        queryFn: () => api.admin.payments({ show, search, page }),
        placeholderData: keepPreviousData,
    });

    return (
        <Section title="Payments" className="space-y-3">
            <p className="max-w-[60ch] text-sm text-ink-muted">
                To refund someone, use Razorpay's website. A full refund ends the time that payment added.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
                <SearchBox label="Search payments" placeholder="Email or Razorpay ID" value={search} onSearch={(value) => set({ search: value })} />
                <Select aria-label="Show" className="sm:w-48" value={show} onChange={(event) => set({ show: event.target.value })}>
                    <option value="all">All payments</option>
                    <option value="paid">Paid</option>
                    <option value="pending">Being confirmed</option>
                    <option value="failed">Failed</option>
                    <option value="refunded">Refunded</option>
                    <option value="created">Not finished</option>
                </Select>
            </div>
            {error ? (
                <LoadError title="Could not load payments" error={error} onRetry={() => void refetch()} />
            ) : !data ? (
                <Skeleton className="h-32" />
            ) : !data.payments.length ? (
                <EmptyState title="No payments here" description="Payments appear as soon as a learner presses Pay." />
            ) : (
                <ul className="border-b border-line">
                    {data.payments.map((payment) => (
                        <PaymentRow
                            key={payment.id}
                            payment={payment}
                            about={
                                <div className="min-w-0 [overflow-wrap:anywhere]">
                                    <p className="font-semibold leading-snug">{payment.email}</p>
                                    {payment.razorpayPaymentId && <p className="text-sm text-ink-muted">{payment.razorpayPaymentId}</p>}
                                </div>
                            }
                        />
                    ))}
                </ul>
            )}
            {data && <Pager page={page} pageSize={data.pageSize} total={data.total} onPage={(next) => set({ page: String(next) })} />}
        </Section>
    );
}
