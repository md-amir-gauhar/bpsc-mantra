/**
 * End-to-end smoke test against a running API. Imports a CSV, builds a smart
 * test, takes it, submits it, and grades a review card.
 *
 *   pnpm --filter @mantra/api exec tsx scripts/smoke.ts <path-to.csv>
 */
import { readFileSync } from 'node:fs';
import { autoMapColumns, parseRows } from '@mantra/shared';

const BASE = process.env.SMOKE_API ?? 'http://localhost:8787';
const TOKEN = `dev:${process.env.SMOKE_EMAIL ?? 'smoke@mantra.test'}`;

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const response = await fetch(`${BASE}${path}`, {
        ...init,
        headers: {
            Authorization: `Bearer ${TOKEN}`,
            ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        },
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(`${init.method ?? 'GET'} ${path} → ${response.status} ${JSON.stringify(payload)}`);
    }
    return payload as T;
}

/** Minimal RFC-4180 reader — enough for the files these CSVs come in. */
function parseCsv(text: string): Record<string, string>[] {
    const rows: string[][] = [];
    let row: string[] = [];
    let field = '';
    let quoted = false;

    for (let i = 0; i < text.length; i++) {
        const char = text[i]!;
        if (quoted) {
            if (char === '"') {
                if (text[i + 1] === '"') {
                    field += '"';
                    i++;
                } else quoted = false;
            } else field += char;
        } else if (char === '"') quoted = true;
        else if (char === ',') {
            row.push(field);
            field = '';
        } else if (char === '\n') {
            row.push(field);
            rows.push(row);
            row = [];
            field = '';
        } else if (char !== '\r') field += char;
    }
    if (field || row.length) {
        row.push(field);
        rows.push(row);
    }

    const [header = [], ...body] = rows;
    return body
        .filter((cells) => cells.some((cell) => cell.trim()))
        .map((cells) => Object.fromEntries(header.map((key, i) => [key.trim(), cells[i] ?? ''])));
}

const csvPath = process.argv[2];
if (!csvPath) throw new Error('Usage: tsx scripts/smoke.ts <path-to.csv>');

const rows = parseCsv(readFileSync(csvPath, 'utf8'));
const headers = Object.keys(rows[0] ?? {});
const { mapping, labelColumns } = autoMapColumns(headers);
const summary = parseRows(rows, { mapping, labelColumns });

console.log(`parsed ${rows.length} rows → ${summary.valid.length} valid, ${summary.errorCount} errors`);

const imported = await call<{ imported: number; duplicates: number; test: { id: string } | null }>(
    '/api/imports',
    {
        method: 'POST',
        body: JSON.stringify({
            fileName: csvPath.split('/').pop(),
            testTitle: 'Smoke test paper',
            questions: summary.valid,
            labelGroups: labelColumns,
            applyLabels: ['Subject:Current Affairs', 'Exam:BPSC'],
        }),
    },
);
console.log(`imported ${imported.imported} (${imported.duplicates} duplicates)`);

const { test } = await call<{ test: { id: string; questionCount: number } }>('/api/tests', {
    method: 'POST',
    body: JSON.stringify({
        title: 'Smoke smart test',
        kind: 'smart',
        filter: { status: 'all', order: 'random', limit: 10 },
        config: { durationMinutes: 10 },
    }),
});
console.log(`smart test created with ${test.questionCount} questions`);

const started = await call<{ attempt: { id: string }; questions: { id: string; correctKey?: string }[] }>(
    '/api/attempts',
    { method: 'POST', body: JSON.stringify({ testId: test.id, mode: 'practice' }) },
);
console.log(`attempt started with ${started.questions.length} questions`);

// Answer the first half correctly to prove scoring and scheduling diverge.
const answers = started.questions.map((question, index) => ({
    questionId: question.id,
    selectedKey: index % 2 === 0 ? (question.correctKey ?? 'A') : 'A',
    timeSpentMs: 4000 + index * 500,
    markedForReview: false,
    guessed: false,
}));

const submitted = await call<{ score: { correct: number; wrong: number; percentage: number } }>(
    `/api/attempts/${started.attempt.id}/submit`,
    { method: 'POST', body: JSON.stringify({ answers, durationMs: 60_000 }) },
);
console.log(
    `submitted → ${submitted.score.correct} correct, ${submitted.score.wrong} wrong, ${Math.round(submitted.score.percentage)}%`,
);

const queue = await call<{ questions: { id: string; correctKey: string }[] }>('/api/reviews/queue?limit=5');
console.log(`review queue: ${queue.questions.length} due`);

if (queue.questions[0]) {
    const graded = await call<{ isCorrect: boolean; recorded: { intervalLabel: string } | null }>(
        '/api/reviews/grade',
        {
            method: 'POST',
            body: JSON.stringify({
                questionId: queue.questions[0].id,
                selectedKey: queue.questions[0].correctKey,
                timeSpentMs: 3000,
            }),
        },
    );
    console.log(`graded → correct=${graded.isCorrect}, next in ${graded.recorded?.intervalLabel}`);
}

const dashboard = await call<{
    bank: { totalQuestions: number; attempted: number };
    review: { dueNow: number; learning: number };
    labelMastery: unknown[];
}>('/api/stats/dashboard');
console.log(
    `dashboard → ${dashboard.bank.totalQuestions} questions, ${dashboard.bank.attempted} attempted, ` +
    `${dashboard.review.dueNow} due, ${dashboard.labelMastery.length} labels tracked`,
);

const retention = await call<{ curve: { bucket: string; reviews: number }[] }>('/api/reviews/retention');
console.log(`retention buckets with data: ${retention.curve.filter((p) => p.reviews > 0).length}`);

console.log('\nsmoke test passed');
