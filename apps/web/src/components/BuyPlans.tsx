import { useEffect, useRef, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { planLength, rupees, type PaymentStatus } from '@mantra/shared';
import { api } from '@/lib/api';
import type { Me, Payment } from '@/lib/types';
import { useBuyPlan, usePlansOnSale, type BuyResult } from '@/lib/useBuyPlan';
import { Badge, Button, Card } from '@/components/ui';
import { dayName } from '@/lib/utils';

const RESULTS: Record<BuyResult['kind'], { title: string; body: string; tone: string }> = {
    confirming: {
        title: 'Checking your payment',
        body: 'This usually takes a few seconds.',
        tone: 'border-brand/30 bg-brand/5',
    },
    paid: {
        title: 'Payment received. You have Pro.',
        body: 'Mocks, analysis and unlimited practice are open now.',
        tone: 'border-good/30 bg-good/5',
    },
    pending: {
        title: 'Your payment is still being confirmed',
        body: 'You do not need to pay again, and you can close this page. Pro starts as soon as Razorpay confirms the payment. If it does not go through, your bank returns the money.',
        tone: 'border-accent/40 bg-accent/10',
    },
    cancelled: {
        title: 'Payment not finished',
        body: 'You closed the payment window. If money left your account, do not pay again: Pro starts when Razorpay confirms it.',
        tone: 'border-line bg-surface',
    },
    notStarted: {
        title: 'The payment did not start',
        body: 'Nothing new was charged.',
        tone: 'border-bad/30 bg-bad/5',
    },
    failed: {
        title: 'Payment failed',
        body: 'You can try again. If money left your account, do not pay again: either Pro starts when Razorpay confirms it, or the money is returned.',
        tone: 'border-bad/30 bg-bad/5',
    },
    unverified: {
        title: 'We could not confirm this payment',
        body: 'Do not pay again. Contact whoever runs BPSC Mantra and mention the time of the payment.',
        tone: 'border-bad/30 bg-bad/5',
    },
};

const DAY = 86_400_000;

/** Asks again while a payment is on its way. */
function useMyPayments() {
    const { data } = useQuery({
        queryKey: ['payments'],
        queryFn: api.payments.list,
        refetchInterval: ({ state }) => (state.data?.payments.some(isWaiting) ? 15_000 : false),
    });
    return data?.payments ?? [];
}

const isWaiting = ({ status, createdAt }: Payment) => status === 'pending' && Date.now() - Date.parse(createdAt) < DAY;

/** The plans on sale, how the last purchase went, and earlier payments. */
export function BuyPlans({ user }: { user: Me }) {
    const plans = usePlansOnSale();
    const { buy, opening, busy, result, finish } = useBuyPlan(user);
    // After a reload the page still says that a payment is on its way, and later how it went.
    const payments = useMyPayments();
    const waiting = payments.find(isWaiting);
    const watched = useRef<string>(undefined);
    useEffect(() => {
        const ended = payments.find(({ id }) => id === watched.current);
        watched.current = waiting?.id;
        if (waiting || !ended) return;
        if (ended.status === 'paid') finish({ kind: 'paid' });
        if (ended.status === 'failed') finish({ kind: 'failed', reason: ended.failureReason ?? 'The payment did not go through.' });
    }, [payments]);
    const shown = result ? RESULTS[result.kind] : waiting ? RESULTS.pending : null;

    return (
        <>
            <div role="status">
                {shown && (
                    <div className={`rounded-card border p-4 sm:p-5 ${shown.tone}`}>
                        <p className="font-semibold text-navy">{shown.title}</p>
                        {result && 'reason' in result && <p className="mt-1 text-sm">{result.reason}</p>}
                        <p className="mt-1 text-sm text-ink-muted">{shown.body}</p>
                    </div>
                )}
            </div>
            {plans.length > 0 && user.plan !== 'pro' && (
                <section>
                    <h2 className="text-[15px] font-semibold text-navy">{user.limits || user.isAdmin ? 'Get Pro' : 'Add more time'}</h2>
                    <Card className="mt-2 divide-y divide-line-soft">
                        {plans.map((plan) => (
                            <div key={plan.id} className="flex items-center justify-between gap-4 p-4 sm:px-5">
                                <div className="min-w-0">
                                    <p className="break-words font-semibold">{plan.name}</p>
                                    <p className="mt-0.5 text-sm text-ink-muted">
                                        <span className="num">{rupees(plan.pricePaise)}</span> for {planLength(plan.months)}
                                    </p>
                                </div>
                                <Button
                                    className="shrink-0"
                                    aria-label={`Buy ${plan.name}`}
                                    loading={opening === plan.id}
                                    disabled={busy}
                                    onClick={() => void buy(plan)}
                                >
                                    Buy
                                </Button>
                            </div>
                        ))}
                    </Card>
                    <p className="mt-2 text-[13px] text-ink-muted">
                        Each plan opens everything in Pro. You pay once through Razorpay, and it does not renew by itself.
                        Buying early adds the time to the end.
                    </p>
                </section>
            )}
        </>
    );
}

const STATUS: Record<PaymentStatus, { label: string; tone: 'neutral' | 'good' | 'warn' | 'bad' }> = {
    created: { label: 'Not finished', tone: 'neutral' },
    pending: { label: 'Being confirmed', tone: 'warn' },
    paid: { label: 'Paid', tone: 'good' },
    failed: { label: 'Failed', tone: 'bad' },
    refunded: { label: 'Refunded', tone: 'neutral' },
};

/** `about` is who paid, on the admin page. */
export function PaymentRow({ payment, about }: { payment: Payment; about?: ReactNode }) {
    const { label, tone } = STATUS[payment.status];
    return (
        <div className="flex items-start justify-between gap-4 p-4 sm:px-5">
            <div className="min-w-0">
                {about}
                <p className="break-words text-sm font-semibold">{payment.planName}</p>
                <p className="mt-0.5 text-[13px] text-ink-muted">
                    {dayName(payment.paidAt ?? payment.createdAt)}
                    {payment.status === 'failed' && payment.failureReason && `. ${payment.failureReason}`}
                    {payment.status === 'paid' && payment.refundedPaise > 0 && `. ${rupees(payment.refundedPaise)} returned.`}
                </p>
            </div>
            <div className="shrink-0 text-right">
                <p className="num text-sm font-semibold">{rupees(payment.amountPaise)}</p>
                <Badge tone={tone} className="mt-1">
                    {label}
                </Badge>
            </div>
        </div>
    );
}

export function MyPayments() {
    const payments = useMyPayments();
    if (!payments.length) return null;
    return (
        <section>
            <h2 className="text-[15px] font-semibold text-navy">Your payments</h2>
            <Card className="mt-2 divide-y divide-line-soft">
                {payments.map((payment) => (
                    <PaymentRow key={payment.id} payment={payment} />
                ))}
            </Card>
        </section>
    );
}
