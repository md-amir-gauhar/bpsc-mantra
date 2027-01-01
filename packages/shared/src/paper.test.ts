import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gsTestSchema, optionOrder, PYQ_MIXES, readKey, shortOf, showKey, showOptions, splitByShare } from './index.ts';

const sum = (counts: Record<string, number>) => Object.values(counts).reduce((total, count) => total + count, 0);
const ABCD = ['A', 'B', 'C', 'D'];

test('every mix splits every size exactly', () => {
    for (const { share } of Object.values(PYQ_MIXES)) {
        assert.equal(sum(share), 100);
        for (let size = 1; size <= 150; size++) assert.equal(sum(splitByShare(size, share)), size);
    }
});

test('leftover questions go to the largest remainders', () => {
    assert.deepEqual(splitByShare(10, { a: 1, b: 1, c: 1 }), { a: 4, b: 3, c: 3 });
    assert.deepEqual(splitByShare(7, { a: 50, b: 30, c: 20 }), { a: 4, b: 2, c: 1 });
    assert.deepEqual(splitByShare(5, { a: 100, b: 0, c: 0 }), { a: 5, b: 0, c: 0 });
});

test('each preset has more PYQs than the one before, and "PYQ only" has nothing else', () => {
    const direct = [PYQ_MIXES.low, PYQ_MIXES.balanced, PYQ_MIXES.high, PYQ_MIXES.only].map(({ share }) => share.direct_pyq);
    assert.deepEqual(direct, [...direct].sort((a, b) => a - b));
    assert.deepEqual(PYQ_MIXES.only.share, { direct_pyq: 100, pyq_based: 0, fresh: 0 });
});

test('says what is missing from a test, by type when there is a mix', () => {
    const available = { direct_pyq: 3, pyq_based: 10, fresh: 0 };
    assert.deepEqual(shortOf(available, 13, null), []);
    assert.deepEqual(shortOf(available, 20, null), [{ type: null, wanted: 20, available: 13 }]);
    assert.deepEqual(shortOf(available, 10, { direct_pyq: 4, pyq_based: 4, fresh: 2 }), [
        { type: 'direct_pyq', wanted: 4, available: 3 },
        { type: 'fresh', wanted: 2, available: 0 },
    ]);
});

test('a mix must add up to the size of the test', () => {
    const subjectId = '00000000-0000-4000-8000-000000000001';
    const mix = { direct_pyq: 4, pyq_based: 4, fresh: 2 };
    assert.ok(gsTestSchema.safeParse({ subjectId, size: 10, mix }).success);
    assert.ok(gsTestSchema.safeParse({ subjectId, size: 10 }).success);
    assert.ok(!gsTestSchema.safeParse({ subjectId, size: 11, mix }).success);
    assert.ok(!gsTestSchema.safeParse({ subjectId, size: 0 }).success);
});

test('the right answer moves with its option', () => {
    const options = ABCD.map((key) => ({ key, text: `Text ${key}` }));
    for (let seed = 1; seed <= 200; seed++) {
        const order = optionOrder(ABCD, seed);
        const shown = showOptions(order, options);
        assert.deepEqual(shown.map(({ key }) => key), ABCD, 'the letters stay in order');
        for (const { key, text } of options) {
            const letter = showKey(order, key);
            assert.equal(shown.find((option) => option.key === letter)?.text, text);
            assert.equal(readKey(order, letter), key);
        }
    }
});

test('the right answer lands on every letter about as often', () => {
    const times: Record<string, number> = { A: 0, B: 0, C: 0, D: 0 };
    for (let seed = 1; seed <= 4000; seed++) times[showKey(optionOrder(ABCD, seed), 'A')]! += 1;
    for (const [letter, count] of Object.entries(times)) assert.ok(count > 850 && count < 1150, `${letter}: ${count}`);
});

test('without a saved order, or for "Not attempted", nothing changes', () => {
    const options = ABCD.map((key) => ({ key, text: key }));
    assert.deepEqual(showOptions(undefined, options), options);
    assert.equal(showKey(undefined, 'B'), 'B');
    assert.equal(readKey('CADB', '-'), '-');
    assert.equal(showKey('CADB', '-'), '-');
});

test('a question edited after the test started keeps the letters the learner saw', () => {
    // Shown as C, A, D, B. Option D is then removed and its place stays empty.
    const left = ['A', 'B', 'C'].map((key) => ({ key, text: key }));
    assert.deepEqual(showOptions('CADB', left), [{ key: 'A', text: 'C' }, { key: 'B', text: 'A' }, { key: 'D', text: 'B' }]);
    const more = [...ABCD, 'E'].map((key) => ({ key, text: key }));
    assert.deepEqual(showOptions('CADB', more).at(-1), { key: 'E', text: 'E' });
});
