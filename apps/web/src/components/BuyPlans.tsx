import { useEffect, useRef, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { rupees, type PaymentStatus } from '@mantra/shared';
import { api } from '@/lib/api';
import type { Me, Payment } from '@/lib/types';
import { useBuyPlan, usePlansOnSale, type BuyResult } from '@/lib/useBuyPlan';
import { cn, dayName } from '@/lib/utils';
import { Reveal } from '@/components/Motion';
import { PlanPicker } from '@/components/PlanPicker';
import { Badge, Button, buttonClass, inlineLinkClass, LoadError, Section } from '@/components/ui';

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
        body: 'Do not pay again. Write to us with the time of the payment.',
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
    // The button they pressed may be far below the answer.
    const answer = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (result) answer.current?.scrollIntoView({ block: 'center' });
    }, [result]);
    const closed = user.earlyAccess || user.plan === 'pro';

    return (
        <>
            <div ref={answer} role="status" className="empty:hidden">
                {shown && (
                    <Reveal key={kind} className={cn('rounded-card border bg-surface p-4 lg:p-6', shown.block)}>
                        <p className={cn('text-xl font-bold', shown.heading)}>{shown.title}</p>
                        {result && 'reason' in result && <p className="mt-1">{result.reason}</p>}
                        <p className="mt-1 max-w-[60ch]">{shown.body}</p>
                        {kind === 'unverified' && (
                            <Link to="/contact" className={buttonClass({ variant: 'secondary' }, 'mt-4')}>
                                Contact
                            </Link>
                        )}
                        {kind === 'paid' && (
                            <Link to="/" className={buttonClass({}, 'mt-4 w-full sm:w-auto')}>
                                Go to Home
                            </Link>
                        )}
                    </Reveal>
                )}
            </div>
            {user.earlyAccess && <PlansToSee />}
            {!closed && !data && (isError ? <PlansFailed error={error} onRetry={() => void refetch()} /> : <PlanPicker loading />)}
            {plans.length > 0 && !closed && !waiting && !(kind && NO_PAYING.has(kind)) && (
                <div className="space-y-5">
                    <PayOnce />
                    <PlanPicker
                        plans={plans}
                        action={(plan) => (
                            <Button
                                variant={plan.product === 'both' ? 'paper' : 'secondary'}
                                className="num w-full"
                                loading={opening === plan.id}
                                disabled={busy}
                                onClick={() => void buy(plan)}
                            >
                                Pay {rupees(plan.pricePaise)}
                                <span className="sr-only"> for {plan.name}</span>
                            </Button>
                        )}
                    />
                </div>
            )}
        </>
    );
}

/** The same plans for someone who has not signed in, and for everyone while nothing is sold yet. */
export function PlansToSee() {
    const { data, error, refetch } = useQuery({ queryKey: ['plans'], queryFn: api.plans });
    const { search } = useLocation();
    const onSale = usePlansOnSale();
    return (
        <div className="space-y-5">
            {!data && error && <PlansFailed error={error} onRetry={() => void refetch()} />}
            <PlanPicker
                plans={data?.plans}
                loading={!data && !error}
                action={
                    onSale
                        ? (plan) => (
                              <Link
                                  to="/login"
                                  state={{ next: `/plans${search}` }}
                                  className={buttonClass({ variant: plan.product === 'both' ? 'paper' : 'secondary' }, 'w-full')}
                              >
                                  Sign in to buy<span className="sr-only"> {plan.name}</span>
                              </Link>
                          )
                        : undefined
                }
            />
            {onSale && <PayOnce />}
            {data?.earlyAccess && data.plans.length > 0 && (
                <p className="text-sm text-ink-muted">These prices are for when plans go on sale. You will pay once, and a plan does not renew by itself. <NoRefunds /></p>
            )}
        </div>
    );
}

const PlansFailed = ({ error, onRetry }: { error: unknown; onRetry: () => void }) => (
    <LoadError compact title="Could not load the prices" error={error} onRetry={onRetry} />
);

/** Above the pay buttons, so that it is read before paying. */
const PayOnce = () => (
    <p className="max-w-[72ch] text-sm text-ink-muted">
        You pay once. It does not renew by itself, and the price shown is all you pay. <NoRefunds /> By paying you accept the{' '}
        <Link to="/terms" className={inlineLinkClass}>terms</Link>.
    </p>
);

const NoRefunds = () => (
    <>
        Plans are not refunded if you change your mind: see <Link to="/refunds" className={inlineLinkClass}>refunds</Link>.
    </>
);

const STATUS: Record<PaymentStatus, { label: string; tone: 'neutral' | 'good' | 'review' | 'bad' }> = {
    created: { label: 'Not finished', tone: 'neutral' },
    pending: { label: 'Being confirmed', tone: 'review' },
    paid: { label: 'Paid', tone: 'good' },
    failed: { label: 'Failed', tone: 'bad' },
    refunded: { label: 'Refunded', tone: 'neutral' },
};

/** `given` is for a plan that an admin gave free: it ends, where a bought one is refunded. */
export function paymentStatus({ status, given }: Pick<Payment, 'status'> & { given?: boolean }) {
    if (!given) return STATUS[status];
    return status === 'paid' ? ({ label: 'Given free', tone: 'good' } as const) : ({ label: 'Taken back', tone: 'neutral' } as const);
}

function PaymentRow({ payment }: { payment: Payment }) {
    const { label, tone } = paymentStatus(payment);
    return (
        <li className="flex items-start justify-between gap-4 px-4 py-3">
            <div className="min-w-0 flex-1">
                <p className="font-semibold leading-snug [overflow-wrap:anywhere]">{payment.planName}</p>
                <p className="text-sm text-ink-muted [overflow-wrap:anywhere]">
                    {dayName(payment.paidAt ?? payment.createdAt)}
                    {payment.status === 'failed' && payment.failureReason && `. ${payment.failureReason}`}
                    {payment.status === 'paid' && payment.refundedPaise > 0 && `. ${rupees(payment.refundedPaise)} returned.`}
                </p>
            </div>
            <div className="shrink-0 text-right">
                <p className="num font-semibold leading-snug">{payment.given ? 'Free' : rupees(payment.amountPaise)}</p>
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
