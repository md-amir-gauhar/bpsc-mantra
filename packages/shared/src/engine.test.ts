import assert from 'node:assert/strict';
import { test } from 'node:test';
import { autoMapColumns, parseRows } from './csv.ts';
import { formatDay, startOfDay } from './days.ts';
import {
    EASE_DEFAULT,
    newCard,
    newMagazineSrs,
    previewIntervals,
    recallFromOutcome,
    revisionReason,
    schedule,
    scheduleMagazine,
    type Recall,
    type ReviewCard,
    type ScheduleOptions,
} from './srs.ts';
import { scoreAttempt } from './scoring.ts';

const noFuzz = { fuzz: false, now: new Date('2026-01-01T00:00:00Z') } as const;

/** Answers a card the same way each time it falls due. */
function repeat(recalls: Recall[], options: ScheduleOptions = {}) {
    let card = newCard(noFuzz.now);
    return recalls.map((recall) => {
        card = schedule(card, recall, { ...options, fuzz: false, now: card.dueAt }).card;
        return card;
    });
}

const days = (cards: ReviewCard[]) => cards.map((card) => card.intervalDays);

test('recall comes from the rating, and from speed only when there is no rating', () => {
    assert.equal(recallFromOutcome({ isCorrect: false, timeSpentMs: 1000, confidence: 'sure' }), 'wrong');
    assert.equal(recallFromOutcome({ isCorrect: true, timeSpentMs: 90_000, confidence: 'sure' }), 'sure');
    assert.equal(recallFromOutcome({ isCorrect: true, timeSpentMs: 1000, confidence: 'guessed' }), 'guessed');
    assert.equal(recallFromOutcome({ isCorrect: true, timeSpentMs: 1000, medianTimeMs: 20_000 }), 'sure');
    assert.equal(recallFromOutcome({ isCorrect: true, timeSpentMs: 60_000, medianTimeMs: 20_000 }), 'unsure');
});

test('sure answers climb the ladder and then hold at the top', () => {
    const cards = repeat(Array(9).fill('sure'));
    assert.deepEqual(days(cards), [1, 3, 7, 14, 30, 60, 120, 240, 240]);
    assert.equal(cards.at(-1)!.state, 'review');
});

test('unsure answers always move at least a day further out', () => {
    assert.deepEqual(days(repeat(Array(7).fill('unsure'))), [1, 2, 3, 4, 5, 6, 7]);
});

test('sure never shortens the gap', () => {
    const long: ReviewCard = { ...newCard(noFuzz.now), rung: 0, ease: 1.3, intervalDays: 8, reps: 6 };
    assert.ok(schedule(long, 'sure', noFuzz).card.intervalDays > 8);
    // Left over from the old speed bonus, beyond the last step.
    const old: ReviewCard = { ...newCard(noFuzz.now), rung: 7, ease: 2.8, intervalDays: 349, reps: 6 };
    assert.equal(schedule(old, 'sure', noFuzz).card.intervalDays, 349);
});

test('a guess comes back tomorrow without counting as a miss', () => {
    const cards = repeat(['sure', 'sure', 'sure', 'sure', 'guessed', 'sure']);
    assert.deepEqual(days(cards), [1, 3, 7, 14, 1, 3]);
    assert.equal(cards[4]!.lapses, 0);
    assert.equal(cards[4]!.state, 'learning');
});

test('a wrong answer resets the interval and costs ease, which sure answers win back', () => {
    const cards = repeat(['sure', 'sure', 'sure', 'sure', 'wrong', 'sure', 'sure', 'sure']);
    const missed = cards[4]!;
    assert.equal(missed.intervalDays, 1);
    assert.equal(missed.lapses, 1);
    assert.equal(missed.state, 'learning');
    assert.ok(missed.ease < EASE_DEFAULT);
    assert.equal(cards.at(-1)!.ease, EASE_DEFAULT);
});

test('repeated lapses flag a leech', () => {
    const card = repeat(Array(4).fill('wrong')).at(-1)!;
    assert.equal(card.state, 'leech');
    assert.equal(card.ease, 1.7);
});

test('the rating buttons preview what the scheduler will do', () => {
    const card = repeat(['sure', 'sure']).at(-1)!;
    assert.deepEqual(previewIntervals(card, { now: card.dueAt }), { guessed: 1, unsure: 4, sure: 7 });
});

test('questions fall due at the start of the learner\'s own day', () => {
    // 9 pm on 1 January in Kolkata, and 11 pm on 31 December in New York.
    const kolkata = schedule(newCard(), 'sure', { fuzz: false, now: new Date('2026-01-01T15:30:00Z'), timeZone: 'Asia/Kolkata' });
    assert.equal(kolkata.card.dueAt.toISOString(), '2026-01-01T18:30:00.000Z');
    const newYork = schedule(newCard(), 'sure', { fuzz: false, now: new Date('2026-01-01T04:00:00Z'), timeZone: 'America/New_York' });
    assert.equal(newYork.card.dueAt.toISOString(), '2026-01-01T05:00:00.000Z');
});

test('the start of a day follows daylight saving', () => {
    assert.equal(startOfDay('2026-03-08', 'America/New_York').toISOString(), '2026-03-08T05:00:00.000Z');
    assert.equal(startOfDay('2026-03-09', 'America/New_York').toISOString(), '2026-03-09T04:00:00.000Z');
});

test('intervals never overshoot the exam date', () => {
    const now = new Date('2026-01-01T15:30:00Z');
    const options = { fuzz: false, now, examDate: '2026-01-10', timeZone: 'Asia/Kolkata' };
    let card = newCard(now);
    for (let i = 0; i < 6; i++) {
        card = schedule(card, 'sure', options).card;
        assert.ok(formatDay(card.dueAt, 'Asia/Kolkata') < '2026-01-10', `due ${card.dueAt.toISOString()} must precede the exam`);
    }
    assert.equal(card.intervalDays, 8);
    // With the exam tomorrow there is no earlier day left to use.
    assert.equal(schedule(newCard(now), 'sure', { ...options, examDate: '2026-01-02' }).card.intervalDays, 1);
});

test('the reason a question is queued uses only what was recorded', () => {
    const today = '2026-01-10';
    assert.equal(
        revisionReason({ last: { isCorrect: true, confidence: 'sure' }, lastDay: '2026-01-03', dueDay: '2026-01-10', today, lapses: 0 }),
        'You got this right 7 days ago. It is due today.',
    );
    assert.equal(
        revisionReason({ last: { isCorrect: true, confidence: 'guessed' }, lastDay: '2026-01-08', dueDay: '2026-01-09', today, lapses: 0 }),
        'You guessed this right 2 days ago. It was due yesterday.',
    );
    assert.equal(
        revisionReason({ last: { isCorrect: false, confidence: null }, lastDay: '2026-01-05', dueDay: '2026-01-06', today, lapses: 4 }),
        'You missed this 5 days ago. It was due 4 days ago. You have missed it 4 times in all.',
    );
    assert.equal(revisionReason({ last: null, lastDay: null, dueDay: today, today, lapses: 0 }), 'It is due today.');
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
