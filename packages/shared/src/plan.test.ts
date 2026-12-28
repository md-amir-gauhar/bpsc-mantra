import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dailyPlan, weekSummary } from './plan.ts';

const base = { goal: 30, answered: 0, reviewed: 0, due: 0, reviewCap: 200, unseen: 100 };

test('new questions fill what revision leaves of the daily target', () => {
    assert.deepEqual(dailyPlan({ ...base, due: 12 }), { revise: 12, fresh: 18, total: 30 });
    assert.deepEqual(dailyPlan(base), { revise: 0, fresh: 30, total: 30 });
});

test('the total holds still as the plan is worked through', () => {
    assert.deepEqual(dailyPlan({ ...base, answered: 12, reviewed: 12 }), { revise: 0, fresh: 18, total: 30 });
    assert.deepEqual(dailyPlan({ ...base, answered: 30, reviewed: 12 }), { revise: 0, fresh: 0, total: 30 });
});

test('a backlog larger than the target leaves no room for new questions', () => {
    assert.deepEqual(dailyPlan({ ...base, due: 45 }), { revise: 45, fresh: 0, total: 45 });
});

test('revision stops at the daily limit', () => {
    assert.deepEqual(dailyPlan({ ...base, due: 45, reviewCap: 20 }), { revise: 20, fresh: 10, total: 30 });
    assert.deepEqual(dailyPlan({ ...base, due: 25, reviewCap: 20, answered: 20, reviewed: 20 }), {
        revise: 0,
        fresh: 10,
        total: 30,
    });
});

test('the plan never asks for questions that do not exist', () => {
    assert.deepEqual(dailyPlan({ ...base, due: 5, unseen: 4 }), { revise: 5, fresh: 4, total: 9 });
    assert.deepEqual(dailyPlan({ ...base, unseen: 0 }), { revise: 0, fresh: 0, total: 0 });
});

const day = (date: string, questionsAnswered: number, correctCount: number) => ({ day: date, questionsAnswered, correctCount });

test('the week runs Monday to Sunday and marks days against the target', () => {
    // 2026-12-30 is a Wednesday.
    const { days, goalDays } = weekSummary([day('2026-12-28', 30, 20), day('2026-12-29', 5, 5)], '2026-12-30', 30);
    assert.deepEqual(days.map((d) => d.day).slice(0, 1).concat(days.at(-1)!.day), ['2026-12-28', '2027-01-03']);
    assert.deepEqual(days.map((d) => d.status), ['met', 'some', 'none', 'ahead', 'ahead', 'ahead', 'ahead']);
    assert.equal(goalDays, 1);
    assert.equal(weekSummary([], '2027-01-03', 30).days[0]!.day, '2026-12-28', 'Sunday belongs to the week before it');
});

test('accuracy is only stated, and only compared, with enough answers', () => {
    const last = day('2026-12-22', 40, 20);
    const thisWeek = day('2026-12-28', 20, 15);
    assert.deepEqual(accuracyOf([last, thisWeek]), [0.75, 0.5]);
    assert.deepEqual(accuracyOf([thisWeek]), [0.75, null]);
    assert.deepEqual(accuracyOf([day('2026-12-22', 19, 10), thisWeek]), [0.75, null]);
    assert.deepEqual(accuracyOf([last, day('2026-12-28', 19, 19)]), [null, null]);
});

function accuracyOf(activity: Parameters<typeof weekSummary>[0]) {
    const { accuracy, lastAccuracy } = weekSummary(activity, '2026-12-30', 30);
    return [accuracy, lastAccuracy];
}
