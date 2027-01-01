import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { rupees, type PaymentStatus } from '@mantra/shared';
import { api } from '@/lib/api';
import type { Me, Payment } from '@/lib/types';
import { useBuyPlan, type BuyResult } from '@/lib/useBuyPlan';
import { cn, dayName } from '@/lib/utils';
import { Reveal } from '@/components/Motion';
import { Badge, Button, buttonClass, Card, Choices, LoadError, Section } from '@/components/ui';

const RESULTS: Record<BuyResult['kind'], { title: string; body: string; block: string; heading?: string }> = {
    confirming: {
        title: 'Checking your payment',
        body: 'This usually takes a few seconds.',
        block: '',
    },
    paid: {
        title: 'Payment received. Your plan has started.',
        body: 'What you bought is open now.',
        block: 'border-good',
        heading: 'text-good',
    },
    pending: {
        title: 'Your payment is still being confirmed',
        body: 'You do not need to pay again, and you can close this page. Your plan starts as soon as Razorpay confirms the payment. If it does not go through, your bank returns the money.',
        block: 'border-review',
        heading: 'text-review',
    },
    cancelled: {
        title: 'Payment not finished',
        body: 'You closed the payment window. If money left your account, do not pay again: your plan starts when Razorpay confirms it.',
        block: '',
    },
    notStarted: {
        title: 'The payment did not start',
        body: 'Nothing new was charged.',
        block: 'border-bad',
        heading: 'text-bad',
    },
    failed: {
        title: 'Payment failed',
        body: 'If money left your account, do not pay again: either your plan starts when Razorpay confirms it, or the money is returned.',
        block: 'border-bad',
        heading: 'text-bad',
    },
    unverified: {
        title: 'We could not confirm this payment',
        body: 'Do not pay again. Contact whoever runs Mantra and mention the time of the payment.',
        block: 'border-bad',
        heading: 'text-bad',
    },
};

/** After these there is nothing to pay for now, so the pay button is out of the way. */
const NO_PAYING = new Set<BuyResult['kind']>(['confirming', 'paid', 'pending', 'unverified']);

const DAY = 86_400_000;

/** Asks again while a payment is on its way. */
function useMyPayments() {
    return useQuery({
        queryKey: ['payments'],
        queryFn: api.payments.list,
        refetchInterval: ({ state }) => (state.data?.payments.some(isWaiting) ? 15_000 : false),
    });
}

const isWaiting = ({ status, createdAt }: Payment) => status === 'pending' && Date.now() - Date.parse(createdAt) < DAY;

/** The plans on sale, and how the last purchase went. */
export function BuyPlans({ user }: { user: Me }) {
    const { data, isError, error, refetch } = useQuery({ queryKey: ['plans'], queryFn: api.plans });
    const plans = data?.plans ?? [];
    const { buy, opening, busy, result, finish } = useBuyPlan(user);
    const [chosen, setChosen] = useState<string | null>(null);
    const plan = plans.find(({ id }) => id === chosen) ?? plans[0];
    // After a reload the page still says that a payment is on its way, and later how it went.
    const payments = useMyPayments().data?.payments ?? [];
    const waiting = payments.find(isWaiting);
    const watched = useRef<string>(undefined);
    useEffect(() => {
        const ended = payments.find(({ id }) => id === watched.current);
        watched.current = waiting?.id;
        if (waiting || !ended) return;
        if (ended.status === 'paid') finish({ kind: 'paid' });
        if (ended.status === 'failed') finish({ kind: 'failed', reason: ended.failureReason ?? 'The payment did not go through.' });
    }, [payments]);
    const kind = result?.kind ?? (waiting ? 'pending' : null);
    const shown = kind && RESULTS[kind];

    return (
        <>
            <div role="status" className="empty:hidden">
                {shown && (
                    <Reveal key={kind} className={cn('rounded-card border bg-surface p-4 lg:p-6', shown.block)}>
                        <p className={cn('text-xl font-bold', shown.heading)}>{shown.title}</p>
                        {result && 'reason' in result && <p className="mt-1">{result.reason}</p>}
                        <p className="mt-1 max-w-[60ch]">{shown.body}</p>
                        {kind === 'paid' && (
                            <Link to="/" className={buttonClass({}, 'mt-4 w-full sm:w-auto')}>
                                Go to Home
                            </Link>
                        )}
                    </Reveal>
                )}
            </div>
            {isError && !data && !user.earlyAccess && user.plan !== 'pro' && (
                <LoadError compact title="Could not load the plans on sale" error={error} onRetry={() => void refetch()} />
            )}
            {plan && user.plan !== 'pro' && !waiting && !(kind && NO_PAYING.has(kind)) && (
                <Card className="p-4 lg:p-6">
                    <h2 className="mb-3 text-xl font-bold">{user.limits || user.isAdmin ? 'Choose a plan' : 'Add a plan or more time'}</h2>
                    <fieldset disabled={busy}>
                        <Choices
                            label="Plan"
                            value={plan.id}
                            onChange={setChosen}
                            options={plans.map(({ id, name, pricePaise, offer }) => ({
                                value: id,
                                title: <span className="[overflow-wrap:anywhere]">{name}</span>,
                                note: offer?.until ? `${rupees(pricePaise)} until the end of ${dayName(offer.until)}, then ${rupees(offer.thenPaise)}` : rupees(pricePaise),
                            }))}
                        />
                    </fieldset>
                    <Button className="num mt-4 w-full sm:w-auto sm:min-w-48" loading={opening !== null} disabled={busy} onClick={() => void buy(plan)}>
                        Pay {rupees(plan.pricePaise)}
                    </Button>
                    <p className="mt-3 max-w-[60ch] text-sm text-ink-muted">
                        You pay once through Razorpay, and it does not renew by itself. Buying
                        early adds the time to the end, and Both adds its full time to each of the two.
                    </p>
                </Card>
            )}
        </>
    );
}

const STATUS: Record<PaymentStatus, { label: string; tone: 'neutral' | 'good' | 'review' | 'bad' }> = {
    created: { label: 'Not finished', tone: 'neutral' },
    pending: { label: 'Being confirmed', tone: 'review' },
    paid: { label: 'Paid', tone: 'good' },
    failed: { label: 'Failed', tone: 'bad' },
    refunded: { label: 'Refunded', tone: 'neutral' },
};

/** `about` is who paid, on the admin page. */
export function PaymentRow({ payment, about }: { payment: Payment; about?: ReactNode }) {
    const { label, tone } = STATUS[payment.status];
    return (
        <li className="flex items-start justify-between gap-4 px-4 py-3">
            <div className={cn('min-w-0 flex-1', about && 'gap-x-6 lg:grid lg:grid-cols-2')}>
                {about}
                <div className="min-w-0">
                    <p className={cn('leading-snug [overflow-wrap:anywhere]', !about && 'font-semibold')}>{payment.planName}</p>
                    <p className="text-sm text-ink-muted [overflow-wrap:anywhere]">
                        {dayName(payment.paidAt ?? payment.createdAt)}
                        {payment.status === 'failed' && payment.failureReason && `. ${payment.failureReason}`}
                        {payment.status === 'paid' && payment.refundedPaise > 0 && `. ${rupees(payment.refundedPaise)} returned.`}
                    </p>
                </div>
            </div>
            <div className={cn('shrink-0 text-right', about && 'lg:w-32')}>
                <p className="num font-semibold leading-snug">{rupees(payment.amountPaise)}</p>
                <Badge tone={tone} className="mt-1">
                    {label}
                </Badge>
            </div>
        </li>
    );
}

export function MyPayments() {
    const { data } = useMyPayments();
    if (!data?.payments.length) return null;
    return (
        <Section rows title="Your payments">
            <ul className="divide-y">
                {data.payments.map((payment) => (
                    <PaymentRow key={payment.id} payment={payment} />
                ))}
            </ul>
        </Section>
    );
}
