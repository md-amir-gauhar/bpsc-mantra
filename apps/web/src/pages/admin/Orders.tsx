import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronRight, Download } from 'lucide-react';
import Papa from 'papaparse';
import { PLAN_PRODUCTS, planDay, PRODUCT_NAMES, rupees, type PaymentStatus } from '@mantra/shared';
import { api } from '@/lib/api';
import type { AdminPayment } from '@/lib/types';
import { cn, dayName, plural } from '@/lib/utils';
import { paymentStatus } from '@/components/BuyPlans';
import { TableSkeleton } from '@/components/Skeletons';
import { Badge, Button, buttonClass, EmptyState, Input, LoadError, Modal, rowClass, Select } from '@/components/ui';
import { AdminPage, dateTime, Filters, Pager, SearchBox, SureButtons, useAdminAction, useListParams } from './shared';

export function AdminOrders() {
    const { get, set, page } = useListParams();
    const filters = { search: get('search'), show: get('show'), product: get('product'), from: get('from'), to: get('to') };
    const filtered = Object.values(filters).some(Boolean);
    const { data, error, refetch } = useQuery({
        queryKey: ['admin', 'payments', { ...filters, page }],
        queryFn: () => api.admin.payments({ ...filters, page }),
        placeholderData: keepPreviousData,
    });
    const save = useAdminAction(
        async () => saveOrders((await api.admin.exportPayments(filters)).payments),
        () => 'The file is in your downloads',
    );

    return (
        <AdminPage
            title="Orders"
            note="Every order since a learner first pressed Pay. Refunds are made on Razorpay's website, and show here by themselves."
            action={
                <Button variant="secondary" loading={save.isPending} disabled={!data?.total} onClick={() => save.mutate(undefined)}>
                    <Download className="size-5" /> Save as CSV
                </Button>
            }
        >
            <Filters>
                <SearchBox label="Search orders" placeholder="Name, email or Razorpay ID" value={filters.search} onSearch={(search) => set({ search })} />
                <div className="grid grid-cols-2 gap-3 lg:flex">
                    <Select aria-label="Status" className="lg:w-44" value={filters.show} onChange={(event) => set({ show: event.target.value })}>
                        <option value="">Any status</option>
                        <option value="paid">Paid</option>
                        <option value="pending">Being confirmed</option>
                        <option value="failed">Failed</option>
                        <option value="refunded">Refunded</option>
                        <option value="created">Not finished</option>
                        <option value="given">Given free</option>
                    </Select>
                    <Select aria-label="Plan" className="lg:w-44" value={filters.product} onChange={(event) => set({ product: event.target.value })}>
                        <option value="">Any plan</option>
                        {PLAN_PRODUCTS.map((product) => (
                            <option key={product} value={product}>
                                {PRODUCT_NAMES[product]}
                            </option>
                        ))}
                    </Select>
                    <Day label="From" value={filters.from} max={filters.to} onChange={(from) => set({ from })} />
                    <Day label="To" value={filters.to} min={filters.from} onChange={(to) => set({ to })} />
                </div>
            </Filters>

            {error ? (
                <LoadError title="Could not load orders" error={error} onRetry={() => void refetch()} />
            ) : !data ? (
                <TableSkeleton rows={6} />
            ) : !data.total ? (
                <EmptyState
                    scene="receipt"
                    title={filtered ? 'No orders match' : 'No orders yet'}
                    description={
                        filtered ? 'Try another name, status, plan or date.' : 'Each one is listed here from the moment a learner presses Pay.'
                    }
                    action={
                        filtered && (
                            <Button variant="secondary" onClick={() => set({ search: '', show: '', product: '', from: '', to: '' })}>
                                Show all orders
                            </Button>
                        )
                    }
                />
            ) : (
                <div className="space-y-3">
                    <p className="num">
                        <b>{plural(data.total, 'order')}.</b> {plural(data.sums.paid, 'sale')}, {rupees(data.sums.collectedPaise)} received
                        {data.sums.refundedPaise > 0 && `, after ${rupees(data.sums.refundedPaise)} was returned`}.
                    </p>
                    <OrderList orders={data.payments} />
                </div>
            )}
            {data && <Pager page={page} pageSize={data.pageSize} total={data.total} onPage={(next) => set({ page: String(next) })} />}
        </AdminPage>
    );
}

function Day({ label, ...props }: { label: string; value: string; min?: string; max?: string; onChange: (day: string) => void }) {
    return (
        <label className="flex flex-col gap-1 text-sm text-ink-muted lg:flex-row lg:items-center lg:gap-2">
            {label}
            <Input type="date" className="px-3 lg:w-40" {...props} onChange={(event) => props.onChange(event.target.value)} />
        </label>
    );
}

/** Such as 2027-01-31 16:05:00, which a spreadsheet can sort. */
const inIndia = (iso: string) => new Date(iso).toLocaleString('sv-SE', { timeZone: 'Asia/Kolkata' });

/** Opens in Excel and Google Sheets. Names come from learners, so none of them may run as a formula. */
function saveOrders(orders: AdminPayment[]) {
    const csv = Papa.unparse(
        orders.map((order) => ({
            Started: inIndia(order.createdAt),
            Paid: order.paidAt ? inIndia(order.paidAt) : '',
            Name: order.displayName ?? '',
            Email: order.deleted ? '' : order.email,
            Plan: order.planName,
            Status: label(order),
            'Amount in rupees': order.amountPaise / 100,
            'Returned in rupees': order.refundedPaise / 100,
            'Razorpay order': order.razorpayOrderId ?? '',
            'Razorpay payment': order.razorpayPaymentId ?? '',
        })),
        { escapeFormulae: true },
    );
    // The mark at the start makes Excel read names in Hindi.
    const link = Object.assign(document.createElement('a'), {
        href: URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv' })),
        download: `orders-${planDay()}.csv`,
    });
    link.click();
    URL.revokeObjectURL(link.href);
}

const label = (order: AdminPayment) => paymentStatus(order).label;

/** Each row opens the whole order. `ofOne` leaves out who it is, on that user's own page. */
export function OrderList({ orders, ofOne }: { orders: AdminPayment[]; ofOne?: boolean }) {
    const [openId, setOpenId] = useState<string | null>(null);
    const open = orders.find((order) => order.id === openId);
    return (
        <>
            <ul className="divide-y overflow-hidden rounded-card border bg-surface">
                {orders.map((order) => {
                    const { label, tone } = paymentStatus(order);
                    const plan = `${dayName(order.paidAt ?? order.createdAt)}${order.status === 'failed' && order.failureReason ? `. ${order.failureReason}` : ''}`;
                    return (
                        <li key={order.id}>
                            <button type="button" className={cn(rowClass, 'py-3')} onClick={() => setOpenId(order.id)}>
                                <span className={cn('min-w-0 flex-1', !ofOne && 'gap-x-6 lg:grid lg:grid-cols-2')}>
                                    {!ofOne && <Cell wideNote title={order.displayName || order.email} note={order.displayName && !order.deleted ? order.email : undefined} />}
                                    <Cell light={!ofOne} title={order.planName} note={plan} />
                                </span>
                                <span className="shrink-0 text-right lg:w-40">
                                    <span className="num block font-semibold leading-snug">{order.given ? 'Free' : rupees(order.amountPaise)}</span>
                                    <Badge tone={tone} className="mt-1">
                                        {label}
                                    </Badge>
                                </span>
                                <ChevronRight className="size-5 shrink-0 text-ink-muted" />
                            </button>
                        </li>
                    );
                })}
            </ul>
            {open && <Order order={open} ofOne={ofOne} onClose={() => setOpenId(null)} />}
        </>
    );
}

/** `wideNote` leaves the note out on a phone, where an email would break over three lines. The open order has it. */
function Cell({ title, note, light, wideNote }: { title: string; note?: string; light?: boolean; wideNote?: boolean }) {
    return (
        <span className="block min-w-0 [overflow-wrap:anywhere]">
            <span className={cn('block leading-snug', !light && 'font-semibold')}>{title}</span>
            {note && <span className={cn('block text-sm text-ink-muted', wideNote && 'max-lg:hidden')}>{note}</span>}
        </span>
    );
}

const MEANING: Record<PaymentStatus, string> = {
    created: 'The learner pressed Pay and did not finish.',
    pending: 'The learner paid, and Razorpay has not confirmed the money yet. The plan opens when it does.',
    paid: 'The money was collected, and the plan opened.',
    failed: 'The payment did not go through, so the plan did not open.',
    refunded: 'All the money was returned, and the plan has ended.',
};

function Order({ order, ofOne, onClose }: { order: AdminPayment; ofOne?: boolean; onClose: () => void }) {
    const [taking, setTaking] = useState(false);
    const check = useAdminAction(
        () => api.admin.checkPayment(order.id),
        (_, { status }) => (status === order.status ? 'Razorpay says the same. Nothing changed.' : `Updated: ${paymentStatus({ status }).label}`),
    );
    const takeBack = useAdminAction(() => api.admin.takeBackPlan(order.id), () => `${order.planName} was taken back`, onClose);
    const rows: [string, ReactNode][] = [
        ...(ofOne ? [] : [['Learner', order.displayName || order.email] as [string, ReactNode]]),
        ...(ofOne || order.deleted || !order.displayName ? [] : [['Email', order.email] as [string, ReactNode]]),
        ['Price', order.given ? 'Free' : rupees(order.amountPaise)],
        ...(order.refundedPaise > 0 ? [['Returned', rupees(order.refundedPaise)] as [string, ReactNode]] : []),
        ['Started', dateTime(order.createdAt)],
        ...(order.paidAt && !order.given ? [['Paid', dateTime(order.paidAt)] as [string, ReactNode]] : []),
        ...(order.razorpayOrderId ? [['Razorpay order', order.razorpayOrderId] as [string, ReactNode]] : []),
        ...(order.razorpayPaymentId ? [['Razorpay payment', order.razorpayPaymentId] as [string, ReactNode]] : []),
    ];
    const meaning = order.given
        ? order.status === 'paid'
            ? 'An admin gave this plan free.'
            : 'An admin gave this plan free, and took it back.'
        : MEANING[order.status];

    return (
        <Modal open onClose={onClose} title={order.planName} description={taking ? undefined : meaning}>
            {taking ? (
                <div className="space-y-4">
                    <p>The time this plan added ends now. Plans the learner paid for stay, and so do their answers and progress.</p>
                    <SureButtons action="Take back" busy={takeBack.isPending} onYes={() => takeBack.mutate(undefined)} onNo={() => setTaking(false)} />
                </div>
            ) : (
                <div className="space-y-5">
                    {order.status === 'failed' && order.failureReason && <p className="text-bad">{order.failureReason}</p>}
                    <dl className="num divide-y border-y">
                        {rows.map(([name, value]) => (
                            <div key={name} className="flex items-baseline justify-between gap-6 py-2.5">
                                <dt className="shrink-0 text-ink-muted">{name}</dt>
                                <dd className="text-right font-semibold [overflow-wrap:anywhere]">{value}</dd>
                            </div>
                        ))}
                    </dl>
                    <div className="flex flex-col gap-2 sm:flex-row">
                        {!order.given && (
                            <Button variant="secondary" loading={check.isPending} onClick={() => check.mutate(undefined)}>
                                Check with Razorpay
                            </Button>
                        )}
                        {order.given && order.status === 'paid' && !order.deleted && (
                            <Button variant="secondary" onClick={() => setTaking(true)}>
                                Take back
                            </Button>
                        )}
                        {!ofOne && !order.deleted && (
                            <Link to={`/admin/users/${order.ownerId}`} className={buttonClass({ variant: 'secondary' })}>
                                See this user
                            </Link>
                        )}
                    </div>
                </div>
            )}
        </Modal>
    );
}
