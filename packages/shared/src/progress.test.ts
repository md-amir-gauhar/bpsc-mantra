import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accuracyByWeek, activityTotals, catchUpDays, compareAccuracy } from './progress.ts';

const day = (date: string, questionsAnswered: number, correctCount: number) => ({ day: date, questionsAnswered, correctCount });
const today = '2026-12-30'; // A Wednesday.

test('a change is only called one when it is larger than chance', () => {
    assert.equal(compareAccuracy({ answers: 100, correct: 76 }, { answers: 100, correct: 58 }), 'up');
    assert.equal(compareAccuracy({ answers: 100, correct: 58 }, { answers: 100, correct: 76 }), 'down');
    assert.equal(compareAccuracy({ answers: 20, correct: 12 }, { answers: 20, correct: 11 }), 'same');
    assert.equal(compareAccuracy({ answers: 20, correct: 20 }, { answers: 20, correct: 20 }), 'same');
    assert.equal(compareAccuracy({ answers: 19, correct: 19 }, { answers: 100, correct: 0 }), null);
    assert.equal(compareAccuracy({ answers: 100, correct: 0 }, { answers: 19, correct: 19 }), null);
});

test('totals cover exactly the days asked for', () => {
    const rows = [day('2026-12-02', 9, 9), day('2026-12-03', 30, 15), day(today, 10, 5)];
    assert.deepEqual(activityTotals(rows, '2026-12-03', 28, 30), { answers: 40, correct: 20, activeDays: 2, goalDays: 1 });
    assert.deepEqual(activityTotals([], today, 28, 30), { answers: 0, correct: 0, activeDays: 0, goalDays: 0 });
});

test('weeks start at the first practice and leave thin weeks without a number', () => {
    const rows = [day('2026-12-08', 40, 20), day('2026-12-22', 19, 19), day('2026-12-28', 20, 15)];
    assert.deepEqual(
        accuracyByWeek(rows, today, 12).map((w) => [w.start, w.answers, w.accuracy]),
        [['2026-12-07', 40, 0.5], ['2026-12-14', 0, null], ['2026-12-21', 19, null], ['2026-12-28', 20, 0.75]],
    );
    assert.equal(accuracyByWeek([day('2026-10-12', 40, 20), ...rows], today, 12).length, 12);
    assert.deepEqual(accuracyByWeek([], today, 12), []);
});

test('catching up counts the revision that keeps arriving', () => {
    const forecast = [{ day: '2026-12-30', count: 90 }, { day: '2026-12-31', count: 20 }];
    assert.equal(catchUpDays(forecast, today, 100, 0), 1);
    assert.equal(catchUpDays(forecast, today, 50, 0), 3); // 40 left, 10 left, clear
    assert.equal(catchUpDays(forecast, today, 100, 100), 3, 'nothing more today: 110 tomorrow, then 10');
    assert.equal(catchUpDays([{ day: today, count: 4000 }], today, 50, 0), null);
});
