import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import type { RazorpayPayment } from '../src/lib/razorpay.ts';

export const sign = (secret: string, text: string) => createHmac('sha256', secret).update(text).digest('hex');

/** A local stand-in for Razorpay's API. It never charges anyone; tests decide what each payment did. */
export async function startRazorpayStandIn(port: number, keyId: string, keySecret: string) {
    const orders = new Map<string, { amount: number; currency: string; receipt: string; payments: RazorpayPayment[] }>();
    let count = 1000;
    const standIn = {
        orders,
        /** Set to make every request fail. */
        down: false,
        pay(orderId: string, change: Partial<RazorpayPayment> = {}): RazorpayPayment {
            const order = orders.get(orderId)!;
            const payment: RazorpayPayment = {
                id: `pay_${(count += 1)}`,
                order_id: orderId,
                amount: order.amount,
                currency: order.currency,
                status: 'captured',
                captured: true,
                amount_refunded: 0,
                error_description: null,
                ...change,
            };
            order.payments.push(payment);
            return payment;
        },
        close: () => server.close(),
    };
    const server = createServer(async (request, response) => {
        const answer = (status: number, body: unknown) =>
            response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
        if (standIn.down) return answer(500, { error: { description: 'Down' } });
        if (request.headers.authorization !== `Basic ${btoa(`${keyId}:${keySecret}`)}`) {
            return answer(401, { error: { description: 'Authentication failed' } });
        }
        const chunks: Buffer[] = [];
        for await (const chunk of request) chunks.push(chunk as Buffer);
        if (request.method === 'POST' && request.url === '/orders') {
            const { amount, currency, receipt } = JSON.parse(Buffer.concat(chunks).toString());
            const id = `order_${(count += 1)}`;
            orders.set(id, { amount, currency, receipt, payments: [] });
            return answer(200, { id, entity: 'order', amount, currency, receipt, status: 'created' });
        }
        const order = orders.get(/^\/orders\/(\w+)\/payments$/.exec(request.url ?? '')?.[1] ?? '');
        if (!order) return answer(400, { error: { description: 'The id provided does not exist' } });
        return answer(200, { entity: 'collection', count: order.payments.length, items: order.payments });
    });
    await new Promise<void>((ready) => server.listen(port, ready));
    return standIn;
}
