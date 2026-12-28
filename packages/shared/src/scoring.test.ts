import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CCE_PATTERN, NOT_ATTEMPTED } from './constants.ts';
import { examMinutes, scoreAttempt } from './scoring.ts';

const right = { selectedKey: 'A', correctKey: 'A' } as const;
const wrong = { selectedKey: 'B', correctKey: 'A' } as const;
const blank = { selectedKey: null, correctKey: 'A' } as const;
const declined = { selectedKey: NOT_ATTEMPTED, correctKey: 'A' } as const;

test('CCE marking: a wrong answer and a blank each cost a third, "Not attempted" costs nothing', () => {
    const score = scoreAttempt([right, right, wrong, blank, declined], CCE_PATTERN);
    assert.deepEqual(
        [score.score, score.maxScore, score.correct, score.wrong, score.skipped, score.blank],
        [1.33, 5, 2, 1, 2, 1],
    );
    assert.equal(score.accuracy, 2 / 3);
});

test('three wrong answers cancel one right answer exactly', () => {
    assert.equal(scoreAttempt([right, wrong, wrong, wrong], CCE_PATTERN).score, 0);
});

test('a score can fall below zero, a percentage cannot', () => {
    const score = scoreAttempt([wrong, wrong, blank], CCE_PATTERN);
    assert.deepEqual([score.score, score.percentage], [-1, 0]);
});

test('attempts saved before blanks had a cost keep their score', () => {
    assert.equal(scoreAttempt([right, blank], { marksPerCorrect: 1, negativeMarks: 0.25 }).score, 1);
});

test('shorter papers run at exam pace', () => {
    assert.deepEqual([examMinutes(150), examMinutes(50), examMinutes(1)], [120, 40, 1]);
});
