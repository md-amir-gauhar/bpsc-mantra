import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    examMinutes, fitSubjects, GS_DEFAULTS, gsFullSchema, gsSettingsSchema, gsTestSchema, optionOrder, pickTypes, PYQ_MIXES, QUESTION_TYPES,
    readKey, shortOf, showKey, showOptions, splitByShare, spread, type TypeCounts,
} from './index.ts';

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

/* ------------------------------------------------------ Full-length test */

const types = (direct_pyq: number, pyq_based: number, fresh: number): TypeCounts => ({ direct_pyq, pyq_based, fresh });

test('subjects get their share by weight, and nobody gets more than there is', () => {
    assert.deepEqual(spread(150, { a: 20, b: 10 }), { a: 100, b: 50 });
    assert.deepEqual(spread(150, { a: 20, b: 10, c: 10 }, { a: 30, b: 100, c: 100 }), { a: 30, b: 60, c: 60 });
    assert.deepEqual(spread(10, { a: 1, b: 1 }, { a: 2, b: 3 }), { a: 2, b: 3 }, 'all there is, when that is too little');
});

test('a subject with no weight comes in only when nothing else is left', () => {
    assert.deepEqual(spread(10, { a: 5, b: 0 }), { a: 10, b: 0 });
    assert.deepEqual(spread(10, { a: 5, b: 0 }, { a: 6, b: 9 }), { a: 6, b: 4 });
    assert.deepEqual(spread(10, { a: 0, b: 0 }), { a: 5, b: 5 });
});

test('types are picked to match both the subjects and the mix', () => {
    const stock = { a: types(0, 5, 5), b: types(5, 5, 0) };
    const { picks, missing } = pickTypes({ a: 5, b: 5 }, types(4, 3, 3), stock);
    assert.equal(missing, 0);
    assert.deepEqual([sum(picks.a!), sum(picks.b!)], [5, 5]);
    assert.deepEqual(QUESTION_TYPES.map((type) => picks.a![type] + picks.b![type]), [4, 3, 3]);
    assert.equal(pickTypes({ a: 9, b: 1 }, types(4, 3, 3), stock).missing, 3, 'only b has direct PYQs');
});

test('types are found whenever they can be, and the one-tap fix always fits', () => {
    let state = 7;
    const random = (below: number) => (state = (state * 48271) % 2147483647) % below;
    const subsets = [1, 2, 3, 4, 5, 6, 7].map((bits) => QUESTION_TYPES.filter((_, i) => bits & (1 << i)));
    let fitting = 0;
    for (let round = 0; round < 2000; round++) {
        const ids = ['a', 'b', 'c', 'd'].slice(0, 1 + random(4));
        const stock = Object.fromEntries(ids.map((id) => [id, types(random(12), random(12), random(12))]));
        const counts = Object.fromEntries(ids.map((id) => [id, random(16)]));
        const size = sum(counts);
        if (!size) continue;
        const mix = splitByShare(size, types(1 + random(9), random(9), random(9)));
        const { picks, missing } = pickTypes(counts, mix, stock);

        // Every group of types must be reachable from the subjects that have them (Hall's condition).
        const possible = subsets.every((some) =>
            some.reduce((all, type) => all + mix[type], 0) <=
            ids.reduce((all, id) => all + Math.min(counts[id]!, some.reduce((n, type) => n + stock[id]![type], 0)), 0));
        assert.equal(missing === 0, possible);
        for (const id of ids) for (const type of QUESTION_TYPES) assert.ok(picks[id]![type] >= 0 && picks[id]![type] <= stock[id]![type]);
        if (possible) {
            fitting += 1;
            for (const id of ids) assert.equal(sum(picks[id]!), counts[id]);
            for (const type of QUESTION_TYPES) assert.equal(ids.reduce((all, id) => all + picks[id]![type], 0), mix[type]);
        }

        const total = types(0, 0, 0);
        for (const id of ids) for (const type of QUESTION_TYPES) total[type] += stock[id]![type];
        if (shortOf(total, size, mix).length) continue;
        const fitted = fitSubjects(size, mix, Object.fromEntries(ids.map((id) => [id, random(5)])), stock);
        assert.equal(sum(fitted), size);
        assert.equal(pickTypes(fitted, mix, stock).missing, 0);
    }
    assert.ok(fitting > 200, 'the test covers papers that fit');
});

test('without a mix, the fix only respects how many each subject has', () => {
    const stock = { a: types(1, 1, 1), b: types(9, 9, 9) };
    assert.deepEqual(fitSubjects(10, null, { a: 10, b: 10 }, stock), { a: 3, b: 7 });
});

test('a full-length test asks for whole numbers that add up', () => {
    const a = '00000000-0000-4000-8000-00000000000a';
    const spec = { subjects: { [a]: 8 }, mix: types(4, 2, 2), currentAffairs: { count: 2, monthIds: [a] } };
    assert.ok(gsFullSchema.safeParse(spec).success);
    assert.ok(gsFullSchema.safeParse({ subjects: { [a]: 8 } }).success);
    assert.ok(!gsFullSchema.safeParse({ ...spec, mix: types(4, 2, 4) }).success, 'current affairs are not part of the mix');
    assert.ok(!gsFullSchema.safeParse({ ...spec, currentAffairs: { count: 2, monthIds: [] } }).success);
    assert.ok(!gsFullSchema.safeParse({ subjects: { [a]: -1 } }).success);
});

test('the settings start as the exam pattern, and set the pace of shorter tests', () => {
    assert.deepEqual(gsSettingsSchema.parse(GS_DEFAULTS), GS_DEFAULTS);
    assert.equal(GS_DEFAULTS.questions, 150);
    assert.equal(GS_DEFAULTS.durationMinutes, 120);
    assert.equal(examMinutes(20), 16);
    assert.equal(examMinutes(20, { questions: 100, durationMinutes: 50 }), 10);
    assert.ok(!gsSettingsSchema.safeParse({ ...GS_DEFAULTS, questions: 301 }).success);
    assert.ok(!gsSettingsSchema.safeParse({ ...GS_DEFAULTS, negativeMarks: -1 }).success);
});
