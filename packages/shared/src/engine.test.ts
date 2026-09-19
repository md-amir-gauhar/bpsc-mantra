import assert from 'node:assert/strict';
import { test } from 'node:test';
import { autoMapColumns, parseRows } from './csv.ts';
import { gradeFromOutcome, newCard, newMagazineSrs, schedule, scheduleMagazine } from './srs.ts';
import { scoreAttempt } from './scoring.ts';

const noFuzz = { fuzz: false, now: new Date('2026-01-01T00:00:00Z') } as const;

test('grades derive from correctness and speed', () => {
    assert.equal(gradeFromOutcome({ isCorrect: false, timeSpentMs: 1000 }), 'again');
    assert.equal(gradeFromOutcome({ isCorrect: true, timeSpentMs: 5_000, medianTimeMs: 20_000 }), 'easy');
    assert.equal(gradeFromOutcome({ isCorrect: true, timeSpentMs: 20_000, medianTimeMs: 20_000 }), 'good');
    assert.equal(gradeFromOutcome({ isCorrect: true, timeSpentMs: 60_000, medianTimeMs: 20_000 }), 'hard');
    assert.equal(gradeFromOutcome({ isCorrect: true, timeSpentMs: 1_000, guessed: true }), 'hard');
});

test('a new card climbs the ladder on repeated success', () => {
    let card = newCard(noFuzz.now);
    const intervals: number[] = [];
    for (let i = 0; i < 5; i++) {
        card = schedule(card, 'good', { ...noFuzz, now: card.dueAt }).card;
        intervals.push(card.intervalDays);
    }
    assert.deepEqual(intervals, [1, 3, 7, 14, 30]);
    assert.equal(card.state, 'review');
});

test('a wrong answer resets the interval and costs ease', () => {
    let card = newCard(noFuzz.now);
    for (let i = 0; i < 4; i++) card = schedule(card, 'good', { ...noFuzz, now: card.dueAt }).card;
    const before = card.ease;

    card = schedule(card, 'again', { ...noFuzz, now: card.dueAt }).card;
    assert.equal(card.intervalDays, 1);
    assert.equal(card.lapses, 1);
    assert.equal(card.state, 'learning');
    assert.ok(card.ease < before);
});

test('repeated lapses flag a leech', () => {
    let card = newCard(noFuzz.now);
    for (let i = 0; i < 4; i++) card = schedule(card, 'again', { ...noFuzz, now: card.dueAt }).card;
    assert.equal(card.state, 'leech');
    assert.equal(card.ease, 1.7);
});

test('intervals never overshoot the exam date', () => {
    const now = new Date('2026-01-01T00:00:00Z');
    const examDate = new Date('2026-01-10T00:00:00Z');
    let card = newCard(now);
    for (let i = 0; i < 6; i++) {
        card = schedule(card, 'easy', { fuzz: false, now, examDate }).card;
        assert.ok(card.dueAt < examDate, `due ${card.dueAt.toISOString()} must precede the exam`);
    }
});

test('the BPSC CSV header shape maps automatically', () => {
    const headers = [
        'Q.No.',
        'Page',
        'Question',
        'Option A',
        'Option B',
        'Option C',
        'Option D',
        'Correct Option',
        'Correct Answer',
    ];
    const { mapping, unmapped } = autoMapColumns(headers);

    assert.equal(mapping.stem, 'Question');
    assert.equal(mapping.optionA, 'Option A');
    assert.equal(mapping.optionD, 'Option D');
    assert.equal(mapping.correctKey, 'Correct Option');
    assert.equal(mapping.correctAnswerText, 'Correct Answer');
    assert.equal(mapping.sourceRef, 'Page');
    assert.deepEqual(unmapped, []);
});

test('rows parse, dedupe, and flag key/text mismatches', () => {
    const mapping = {
        stem: 'Question',
        optionA: 'Option A',
        optionB: 'Option B',
        correctKey: 'Correct Option',
        correctAnswerText: 'Correct Answer',
    } as const;

    const summary = parseRows(
        [
            { Question: 'Telangana Formation Day?', 'Option A': '1 June', 'Option B': '2 June', 'Correct Option': 'B', 'Correct Answer': '2 June' },
            { Question: 'Telangana Formation Day?', 'Option A': '1 June', 'Option B': '2 June', 'Correct Option': 'B', 'Correct Answer': '2 June' },
            { Question: 'Missing key', 'Option A': 'x', 'Option B': 'y', 'Correct Option': '', 'Correct Answer': '' },
            { Question: 'Mismatch', 'Option A': 'x', 'Option B': 'y', 'Correct Option': 'A', 'Correct Answer': 'y' },
        ],
        { mapping },
    );

    assert.equal(summary.valid.length, 2);
    assert.equal(summary.duplicateCount, 1);
    assert.equal(summary.errorCount, 1);
    assert.ok(summary.warningCount >= 1);
});

test('the correct answer text alone can resolve the key', () => {
    const summary = parseRows(
        [{ Q: 'Capital?', A: 'Patna', B: 'Ranchi', Ans: 'Ranchi' }],
        { mapping: { stem: 'Q', optionA: 'A', optionB: 'B', correctKey: 'Ans' } },
    );
    assert.equal(summary.valid[0]?.correctKey, 'B');
});

test('negative marking is applied to wrong answers only', () => {
    const result = scoreAttempt(
        [
            { selectedKey: 'A', correctKey: 'A' },
            { selectedKey: 'B', correctKey: 'A' },
            { selectedKey: null, correctKey: 'A' },
        ],
        { marksPerCorrect: 2, negativeMarks: 0.5 },
    );
    assert.equal(result.score, 1.5);
    assert.equal(result.maxScore, 6);
    assert.equal(result.skipped, 1);
    assert.equal(result.accuracy, 0.5);
});

test('a magazine month climbs 1 → 3 → 7 → 14 → 30 on clean attempts', () => {
    let card = newMagazineSrs(noFuzz.now);
    const intervals: number[] = [];
    for (let i = 0; i < 5; i++) {
        card = scheduleMagazine(card, true, card.nextDueAt);
        intervals.push(Math.round((card.nextDueAt.getTime() - (card.lastReviewedAt?.getTime() ?? 0)) / 86_400_000));
    }
    assert.deepEqual(intervals, [1, 3, 7, 14, 30]);
    assert.equal(card.box, 4);
});

test('a magazine miss resets the month to the 1-day box', () => {
    let card = newMagazineSrs(noFuzz.now);
    for (let i = 0; i < 4; i++) card = scheduleMagazine(card, true, card.nextDueAt);
    assert.equal(card.box, 3);

    card = scheduleMagazine(card, false, card.nextDueAt);
    assert.equal(card.box, 0);
    assert.equal(
        Math.round((card.nextDueAt.getTime() - (card.lastReviewedAt?.getTime() ?? 0)) / 86_400_000),
        1,
    );
});
