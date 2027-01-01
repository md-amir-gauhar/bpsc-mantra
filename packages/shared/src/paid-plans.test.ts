import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PlanProduct } from './constants.ts';
import { isPaidOn, lastPaidDay, perDay, perMonth, planDays, planLength, priceNow, rupees, savings } from './paid-plans.ts';

const paid = (paidAt: string, months: number, product: PlanProduct = 'both') => ({ paidAt: new Date(paidAt), months, product });

test('a month is 30 days and a year 365', () => {
    assert.deepEqual([1, 3, 12, 18].map(planDays), [30, 90, 365, 545]);
});

test('buying again early adds to the end, whatever order the payments are read in', () => {
    const first = paid('2027-01-12T06:00:00Z', 3);
    const second = paid('2027-02-01T06:00:00Z', 1);
    const last = (payments: ReturnType<typeof paid>[]) => lastPaidDay(payments, 'general_studies');
    assert.equal(last([]), null);
    assert.equal(last([first]), '2027-04-12');
    assert.equal(last([first, second]), '2027-05-12');
    assert.equal(last([second, first]), '2027-05-12');
    assert.equal(last([second]), '2027-03-03', 'without the first, the second runs from its own day');
    assert.equal(last([first, paid('2027-06-10T06:00:00Z', 1)]), '2027-07-10', 'a gap is not filled');
});

test('each product has its own last day, and Both adds its full time to each', () => {
    const payments = [paid('2027-01-01T06:00:00Z', 3, 'current_affairs'), paid('2027-01-11T06:00:00Z', 12, 'both')];
    assert.equal(lastPaidDay(payments, 'current_affairs'), '2028-03-31');
    assert.equal(lastPaidDay(payments, 'general_studies'), '2028-01-11');
    assert.equal(lastPaidDay([payments[0]!], 'general_studies'), null);
});

test('days are counted in India', () => {
    assert.equal(lastPaidDay([paid('2027-02-28T23:00:00Z', 1)], 'current_affairs'), '2027-03-31');
    assert.equal(isPaidOn('2027-04-12', new Date('2027-04-12T18:29:00Z')), true);
    assert.equal(isPaidOn('2027-04-12', new Date('2027-04-12T18:30:00Z')), false);
    assert.equal(isPaidOn(null), false);
});

test('an offer ends by itself after its last day in India', () => {
    const plan = { pricePaise: 129900, offerPaise: 99900, offerUntil: '2027-01-31' };
    assert.equal(priceNow(plan, new Date('2027-01-31T18:29:00Z')), 99900);
    assert.equal(priceNow(plan, new Date('2027-01-31T18:30:00Z')), 129900);
    assert.equal(priceNow({ ...plan, offerUntil: null }, new Date('2030-01-01T00:00:00Z')), 99900, 'without a date it runs until an admin ends it');
    assert.equal(priceNow({ ...plan, offerPaise: null, offerUntil: null }), 129900);
});

test('prices and lengths read naturally', () => {
    assert.equal(rupees(29900), '₹299');
    assert.equal(rupees(129900), '₹1,299');
    assert.equal(rupees(29950), '₹299.50');
    assert.deepEqual([1, 3, 12, 18, 24].map(planLength), ['1 month', '3 months', '1 year', '18 months', '2 years']);
});

const price = (product: PlanProduct, months: number, inRupees: number) => ({ product, months, pricePaise: inRupees * 100 });
const PRICES = [
    price('current_affairs', 1, 149), price('current_affairs', 3, 299), price('current_affairs', 12, 799),
    price('general_studies', 1, 149), price('general_studies', 3, 299), price('general_studies', 12, 799),
    price('both', 1, 249), price('both', 3, 499), price('both', 12, 999),
];
const sold = (product: PlanProduct, months: number) => PRICES.find((plan) => plan.product === product && plan.months === months)!;

test('savings are worked out from the prices, and rounded down', () => {
    const of = (product: PlanProduct, months: number) => savings(sold(product, months), PRICES);
    assert.deepEqual(of('general_studies', 1), { monthly: 0, separately: 0 });
    assert.deepEqual(of('general_studies', 3), { monthly: 33, separately: 0 });
    assert.deepEqual(of('current_affairs', 12), { monthly: 55, separately: 0 });
    assert.deepEqual(of('both', 1), { monthly: 0, separately: 16 });
    assert.deepEqual(of('both', 3), { monthly: 33, separately: 16 });
    assert.deepEqual(of('both', 12), { monthly: 66, separately: 37 });
});

test('nothing is claimed without a price to compare with, or when the plan costs more', () => {
    const both = sold('both', 12);
    assert.deepEqual(savings(both, [both]), { monthly: 0, separately: 0 });
    assert.deepEqual(savings(both, [both, sold('current_affairs', 12)]), { monthly: 0, separately: 0 });
    const dear = price('both', 1, 400);
    assert.deepEqual(savings(dear, [dear, sold('current_affairs', 1), sold('general_studies', 1)]), { monthly: 0, separately: 0 });
});

test('cost by month is to the rupee, and by day to five paise', () => {
    const costs = (product: PlanProduct, months: number) => [perMonth(sold(product, months)), perDay(sold(product, months))].map(rupees);
    assert.deepEqual(costs('general_studies', 3), ['₹100', '₹3.30']);
    assert.deepEqual(costs('both', 3), ['₹166', '₹5.55']);
    assert.deepEqual(costs('general_studies', 12), ['₹67', '₹2.20']);
    assert.deepEqual(costs('both', 12), ['₹83', '₹2.75']);
});
