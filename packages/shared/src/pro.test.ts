import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addMonths, isProOn, lastProDay, planLength, rupees } from './pro.ts';

const paid = (paidAt: string, months: number) => ({ paidAt: new Date(paidAt), months });

test('months end on the same date, or on the last day of a shorter month', () => {
    assert.equal(addMonths('2026-12-31', 3), '2027-03-31');
    assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
    assert.equal(addMonths('2028-01-31', 1), '2028-02-29');
    assert.equal(addMonths('2027-01-12', 12), '2028-01-12');
});

test('buying again early adds to the end, whatever order the payments are read in', () => {
    const first = paid('2027-01-12T06:00:00Z', 3);
    const second = paid('2027-02-01T06:00:00Z', 1);
    assert.equal(lastProDay([]), null);
    assert.equal(lastProDay([first]), '2027-04-12');
    assert.equal(lastProDay([first, second]), '2027-05-12');
    assert.equal(lastProDay([second, first]), '2027-05-12');
    assert.equal(lastProDay([second]), '2027-03-01', 'without the first, the second runs from its own day');
    assert.equal(lastProDay([first, paid('2027-06-10T06:00:00Z', 1)]), '2027-07-10', 'a gap is not filled');
});

test('days are counted in India', () => {
    assert.equal(lastProDay([paid('2027-02-28T23:00:00Z', 1)]), '2027-04-01');
    assert.equal(isProOn('2027-04-12', new Date('2027-04-12T18:29:00Z')), true);
    assert.equal(isProOn('2027-04-12', new Date('2027-04-12T18:30:00Z')), false);
    assert.equal(isProOn(null), false);
});

test('prices and lengths read naturally', () => {
    assert.equal(rupees(29900), '₹299');
    assert.equal(rupees(129900), '₹1,299');
    assert.equal(rupees(29950), '₹299.50');
    assert.deepEqual([1, 3, 12, 18, 24].map(planLength), ['1 month', '3 months', '1 year', '18 months', '2 years']);
});
