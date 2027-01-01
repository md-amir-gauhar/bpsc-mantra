import assert from 'node:assert/strict';
import { test } from 'node:test';
import { practiceLeft, revisionSession } from './limits.ts';

const free = { practicePerDay: 20, revisionPerDay: 20 };

test('revision does not use up practice', () => {
    assert.equal(practiceLeft(free, { questionsAnswered: 25, reviewsDone: 20 }), 15);
    assert.equal(practiceLeft(free, { questionsAnswered: 60, reviewsDone: 5 }), 0);
    assert.equal(practiceLeft(free, { questionsAnswered: 155, reviewsDone: 0, freeTestAnswered: 150 }), 15, 'a free test is extra');
    assert.equal(practiceLeft(null, { questionsAnswered: 500, reviewsDone: 0 }), Infinity);
});

test('a revision session ends at the learner\'s own limit, and they may carry on past it', () => {
    assert.equal(revisionSession({ cap: 200, done: 0 }), 50);
    assert.equal(revisionSession({ cap: 200, done: 180 }), 20);
    assert.equal(revisionSession({ cap: 10, done: 10 }), 50);
});
