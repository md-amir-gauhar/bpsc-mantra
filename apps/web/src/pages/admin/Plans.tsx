import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { isOfferOn, PLAN_PRODUCTS, planLength, priceNow, PRODUCT_NAMES, rupees } from '@mantra/shared';
import { api } from '@/lib/api';
import type { Me, PaidPlan } from '@/lib/types';
import { dayName } from '@/lib/utils';
import { PaymentRow } from '@/components/BuyPlans';
import { TableSkeleton } from '@/components/Skeletons';
import { Badge, Button, EmptyState, Input, Label, LoadError, Modal, Section, Select } from '@/components/ui';
import { AdminPage, Filters, Pager, SearchBox, useAdminAction, useListParams } from './shared';

export function AdminPlans({ me }: { me: Me }) {
    const { data, error, refetch } = useQuery({ queryKey: ['admin', 'plans'], queryFn: api.admin.plans });
    const [editing, setEditing] = useState<PaidPlan | null>(null);
    const sell = useAdminAction(
        ({ id, onSale }: PaidPlan) => api.admin.updatePlan(id, { onSale: !onSale }),
        ({ name, onSale }) => (onSale ? `${name} is no longer on sale` : `${name} is on sale`),
    );

    return (
        <AdminPage
            title="Plans"
            note={`New prices apply to later purchases only.${me.earlyAccess ? ' Learners do not see prices while everything is free for everyone.' : ''}`}
        >
            {error ? (
                <LoadError title="Could not load plans" error={error} onRetry={() => void refetch()} />
            ) : !data ? (
                <TableSkeleton rows={9} />
            ) : (
                <div className="grid items-start gap-6 lg:grid-cols-3">
                    {PLAN_PRODUCTS.map((product) => (
                        <Section key={product} rows title={PRODUCT_NAMES[product]}>
                            <ul className="divide-y">
                                {data.plans
                                    .filter((plan) => plan.product === product)
                                    .map((plan) => (
                                        <PlanRow key={plan.id} plan={plan} busy={sell.isPending} onEdit={() => setEditing(plan)} onSell={() => sell.mutate(plan)} />
                                    ))}
                            </ul>
                        </Section>
                    ))}
                </div>
            )}

            <AdminPayments />
            {editing && <PriceEditor plan={editing} onClose={() => setEditing(null)} />}
        </AdminPage>
    );
}

function PlanRow({ plan, busy, onEdit, onSell }: { plan: PaidPlan; busy: boolean; onEdit: () => void; onSell: () => void }) {
    return (
        <li className="px-4 pt-3 pb-1">
            <div className="flex items-baseline justify-between gap-4">
                <p className="font-semibold">{planLength(plan.months)}</p>
                <p className="num text-lg font-bold">{rupees(priceNow(plan))}</p>
            </div>
            {plan.offerPaise !== null && <p className="num text-sm text-ink-muted">{offerNote(plan)}</p>}
            <div className="-mx-3.5 flex items-center justify-between">
                <div className="flex">
                    <Button variant="ghost" size="sm" aria-label={`Change the price of ${plan.name}`} onClick={onEdit}>
                        Change price
                    </Button>
                    <Button variant="ghost" size="sm" aria-label={`${plan.onSale ? 'Stop selling' : 'Sell'} ${plan.name}`} disabled={busy} onClick={onSell}>
                        {plan.onSale ? 'Stop selling' : 'Sell again'}
                    </Button>
                </div>
                {!plan.onSale && <Badge className="mr-3.5">Not on sale</Badge>}
            </div>
        </li>
    );
}

function offerNote(plan: PaidPlan): string {
    const full = rupees(plan.pricePaise);
    if (!isOfferOn(plan)) return `The ${rupees(plan.offerPaise!)} offer ended on ${dayName(plan.offerUntil!)}.`;
    return plan.offerUntil ? `Offer until the end of ${dayName(plan.offerUntil)}, then ${full}.` : `Offer with no end date. The full price is ${full}.`;
}

function PriceEditor({ plan, onClose }: { plan: PaidPlan; onClose: () => void }) {
    const [price, setPrice] = useState(String(plan.pricePaise / 100));
    const [offer, setOffer] = useState(plan.offerPaise === null ? '' : String(plan.offerPaise / 100));
    const [until, setUntil] = useState(plan.offerUntil ?? '');
    const offerTooHigh = offer !== '' && Number(offer) >= Number(price);
    const save = useAdminAction(
        () =>
            api.admin.updatePlan(plan.id, {
                pricePaise: Number(price) * 100,
                offerPaise: offer === '' ? null : Number(offer) * 100,
                offerUntil: offer === '' || until === '' ? null : until,
            }),
        () => `${plan.name} saved`,
        onClose,
    );
    const rupeeInput = { type: 'number', inputMode: 'numeric', min: 1, max: 100000, step: 1 } as const;

    return (
        <Modal open onClose={onClose} title={plan.name} description="Earlier purchases stay as they were sold.">
            <form
                className="space-y-4"
                onSubmit={(event) => {
                    event.preventDefault();
                    save.mutate(undefined);
                }}
            >
                <div>
                    <Label htmlFor="plan-price">Price in rupees</Label>
                    <Input id="plan-price" required {...rupeeInput} value={price} onChange={(event) => setPrice(event.target.value)} />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                        <Label htmlFor="plan-offer">Offer price, if any</Label>
                        <Input id="plan-offer" {...rupeeInput} value={offer} onChange={(event) => setOffer(event.target.value)} />
                    </div>
                    <div>
                        <Label htmlFor="plan-until">Last day of the offer</Label>
                        <Input id="plan-until" type="date" disabled={offer === ''} value={offer === '' ? '' : until} onChange={(event) => setUntil(event.target.value)} />
                    </div>
                </div>
                <p role={offerTooHigh ? 'alert' : undefined} className={offerTooHigh ? 'text-bad' : 'text-sm text-ink-muted'}>
                    {offerTooHigh
                        ? 'The offer price must be lower than the price.'
                        : 'The price goes up by itself the day after the offer ends. Without a last day, the offer runs until you remove it here.'}
                </p>
                <div className="flex justify-end gap-2 pt-2">
                    <Button type="button" variant="ghost" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button type="submit" loading={save.isPending} disabled={offerTooHigh}>
                        Save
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
        <section className="space-y-3">
            <div>
                <h2 className="text-xl font-bold">Payments</h2>
                <p className="max-w-[60ch] text-sm text-ink-muted">
                    To refund someone, use Razorpay's website. A full refund ends the time that payment added.
                </p>
            </div>
            <Filters>
                <SearchBox label="Search payments" placeholder="Email or Razorpay ID" value={search} onSearch={(value) => set({ search: value })} />
                <Select aria-label="Show" className="lg:w-48" value={show} onChange={(event) => set({ show: event.target.value })}>
                    <option value="all">All payments</option>
                    <option value="paid">Paid</option>
                    <option value="pending">Being confirmed</option>
                    <option value="failed">Failed</option>
                    <option value="refunded">Refunded</option>
                    <option value="created">Not finished</option>
                </Select>
            </Filters>
            {error ? (
                <LoadError compact title="Could not load payments" error={error} onRetry={() => void refetch()} />
            ) : !data ? (
                <TableSkeleton rows={3} />
            ) : !data.payments.length ? (
                <EmptyState
                    compact
                    title={search || show !== 'all' ? 'No payments match' : 'No payments yet'}
                    description={
                        search || show !== 'all'
                            ? 'Try another email, Razorpay ID or status.'
                            : 'Each one is listed here from the moment a learner presses Pay.'
                    }
                />
            ) : (
                <ul className="divide-y rounded-card border bg-surface">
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
        </section>
    );
}
