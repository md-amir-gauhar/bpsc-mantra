import assert from 'node:assert/strict';
import { test } from 'node:test';
import { practiceLeft, revisionSession } from './limits.ts';

const free = { practicePerDay: 20, revisionPerDay: 20 };

test('revision does not use up practice', () => {
    assert.equal(practiceLeft(free, { questionsAnswered: 25, reviewsDone: 20 }), 15);
    assert.equal(practiceLeft(free, { questionsAnswered: 60, reviewsDone: 5 }), 0);
    assert.equal(practiceLeft(null, { questionsAnswered: 500, reviewsDone: 0 }), Infinity);
});

test('a revision session stops at the free limit but not at the learner\'s own', () => {
    assert.equal(revisionSession(null, { cap: 200, done: 0 }), 50);
    assert.equal(revisionSession(null, { cap: 200, done: 180 }), 20);
    assert.equal(revisionSession(null, { cap: 10, done: 10 }), 50, 'past their own limit they may carry on');
    assert.equal(revisionSession(free, { cap: 200, done: 0 }), 20);
    assert.equal(revisionSession(free, { cap: 200, done: 19 }), 1);
    assert.equal(revisionSession(free, { cap: 200, done: 20 }), 0);
    assert.equal(revisionSession(free, { cap: 10, done: 0 }), 10);
    assert.equal(revisionSession(free, { cap: 10, done: 10 }), 10, 'on past their own limit, up to the free one');
});
