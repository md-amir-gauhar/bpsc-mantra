import { createHmac, timingSafeEqual } from 'node:crypto';
import { HTTPException } from 'hono/http-exception';
import { env } from '../env.ts';

/** The parts of Razorpay's payment that we use. Amounts are in paise. */
export interface RazorpayPayment {
    id: string;
    order_id: string | null;
    amount: number;
    currency: string;
    status: 'created' | 'authorized' | 'captured' | 'refunded' | 'failed';
    /** The money was collected. Stays true after a refund. */
    captured: boolean;
    /** Everything returned so far. */
    amount_refunded: number;
    error_description: string | null;
}

export const CURRENCY = 'INR';

const notSetUp = () => new HTTPException(503, { message: 'Payments are not set up' });

export function razorpayKeys() {
    const { RAZORPAY_KEY_ID: id, RAZORPAY_KEY_SECRET: secret } = env;
    if (!id || !secret) throw notSetUp();
    return { id, secret };
}

async function razorpay<T>(path: string, body?: object): Promise<T> {
    const { id, secret } = razorpayKeys();
    const response = await fetch(`${env.RAZORPAY_API_URL}${path}`, {
        method: body ? 'POST' : 'GET',
        headers: {
            authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`,
            ...(body && { 'content-type': 'application/json' }),
        },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Razorpay answered ${response.status} to ${path}: ${await response.text()}`);
    return (await response.json()) as T;
}

/** `receipt` is our payment id, to find it again in Razorpay. Returns Razorpay's order id. */
export async function createOrder({ amountPaise, receipt }: { amountPaise: number; receipt: string }): Promise<string> {
    const order = await razorpay<{ id: string }>('/orders', { amount: amountPaise, currency: CURRENCY, receipt });
    return order.id;
}

/** Every attempt to pay this order. */
export async function orderPayments(orderId: string): Promise<RazorpayPayment[]> {
    return (await razorpay<{ items: RazorpayPayment[] }>(`/orders/${orderId}/payments`)).items;
}

function signatureOk(secret: string, signed: string | Buffer, signature: string): boolean {
    const expected = Buffer.from(createHmac('sha256', secret).update(signed).digest('hex'));
    const given = Buffer.from(signature);
    return given.length === expected.length && timingSafeEqual(given, expected);
}

/** `orderId` must be the one we stored, not one the browser sent. */
export function checkoutSignatureOk(orderId: string, paymentId: string, signature: string): boolean {
    return signatureOk(razorpayKeys().secret, `${orderId}|${paymentId}`, signature);
}

/** `raw` must be the body exactly as it arrived. */
export function webhookSignatureOk(raw: Buffer, signature: string): boolean {
    if (!env.RAZORPAY_WEBHOOK_SECRET) throw notSetUp();
    return signatureOk(env.RAZORPAY_WEBHOOK_SECRET, raw, signature);
}
