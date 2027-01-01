import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import type { Me, PlanOnSale } from '@/lib/types';

const CHECKOUT_SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js';
const CHECK_EVERY_MS = 3_000;
const CHECKS = 10;

/** The parts we use of https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/ */
interface RazorpayWindow {
    open(): void;
    on(event: 'payment.failed', then: (response: { error: { description?: string } }) => void): void;
}
declare global {
    interface Window {
        Razorpay?: new (options: {
            key: string;
            order_id: string;
            amount: number;
            currency: string;
            name: string;
            description: string;
            prefill: { name: string; email: string };
            theme: { color: string };
            handler: (response: { razorpay_payment_id: string; razorpay_signature: string }) => void;
            modal: { ondismiss: () => void };
        }) => RazorpayWindow;
    }
}

export type BuyResult =
    | { kind: 'confirming' | 'pending' | 'paid' | 'cancelled' }
    /** `reason` says what went wrong, from Razorpay or our API. */
    | { kind: 'notStarted' | 'failed' | 'unverified'; reason: string };

/** Whether anything can be bought. While everything is free there are prices, but nothing is sold. Undefined until that is known. */
export function usePlansOnSale(): boolean | undefined {
    const { data } = useQuery({ queryKey: ['plans'], queryFn: api.plans });
    return data && !data.earlyAccess && data.plans.length > 0;
}

async function loadCheckout() {
    if (window.Razorpay) return window.Razorpay;
    await new Promise<void>((done, failed) => {
        const script = document.createElement('script');
        script.src = CHECKOUT_SCRIPT;
        script.onload = () => done();
        script.onerror = () => {
            script.remove();
            failed(new Error('Could not open the payment window. Check your internet and try again.'));
        };
        document.head.append(script);
    });
    if (!window.Razorpay) throw new Error('Could not open the payment window. Try again.');
    return window.Razorpay;
}

/** Buys a plan in Razorpay's window. The browser only reports back; the API decides whether it was paid. */
export function useBuyPlan(user: Me) {
    const queryClient = useQueryClient();
    const [opening, setOpening] = useState<string | null>(null);
    const [result, setResult] = useState<BuyResult | null>(null);
    const left = useRef(false);
    useEffect(() => {
        left.current = false;
        return () => {
            left.current = true;
        };
    }, []);

    const finish = (end: BuyResult) => {
        setOpening(null);
        setResult(end);
        void queryClient.invalidateQueries();
    };

    async function confirm(id: string, body: { paymentId: string; signature: string }) {
        setResult({ kind: 'confirming' });
        // The first check goes out even if they have left this page: it is how we hear that they paid.
        for (let check = 0; check < CHECKS && !(check && left.current); check += 1) {
            if (check) await new Promise((next) => setTimeout(next, CHECK_EVERY_MS));
            try {
                const { status } = await api.payments.confirm(id, body);
                if (status === 'paid') return finish({ kind: 'paid' });
            } catch (error) {
                // A dropped connection says nothing about the payment, so ask again.
                if (error instanceof ApiError && error.status < 500) return finish({ kind: 'unverified', reason: error.message });
            }
        }
        finish({ kind: 'pending' });
    }

    async function buy(plan: PlanOnSale) {
        setOpening(plan.id);
        setResult(null);
        try {
            const [{ payment, orderId, keyId }, Razorpay] = await Promise.all([api.payments.start(plan.id, plan.pricePaise), loadCheckout()]);
            if (left.current) return;
            let handedOver = false;
            let failure: string | null = null;
            const checkout = new Razorpay({
                key: keyId,
                order_id: orderId,
                amount: payment.amountPaise,
                currency: 'INR',
                name: 'Mantra',
                description: payment.planName,
                prefill: { name: user.displayName ?? '', email: user.email },
                theme: { color: '#1a46cf' },
                handler: ({ razorpay_payment_id, razorpay_signature }) => {
                    handedOver = true;
                    void confirm(payment.id, { paymentId: razorpay_payment_id, signature: razorpay_signature });
                },
                modal: {
                    ondismiss: () => {
                        if (!handedOver) finish(failure ? { kind: 'failed', reason: failure } : { kind: 'cancelled' });
                    },
                },
            });
            // The window stays open for another try, so this is shown only if they give up.
            checkout.on('payment.failed', ({ error }) => {
                failure = error.description || 'The payment did not go through.';
            });
            checkout.open();
        } catch (error) {
            // The browser's own words for a dropped connection mean nothing to a learner.
            const reason = error instanceof Error && !(error instanceof TypeError) ? error.message : 'Check your internet and try again.';
            finish({ kind: 'notStarted', reason });
        }
    }

    return { buy, opening, result, finish, busy: opening !== null };
}
