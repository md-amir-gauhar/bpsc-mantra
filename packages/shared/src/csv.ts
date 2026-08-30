import {
    DIFFICULTIES,
    LIMITS,
    MAX_OPTIONS,
    MIN_OPTIONS,
    OPTION_KEYS,
    type Difficulty,
    type OptionKey,
} from './constants.ts';

/**
 * CSV ingestion helpers. Kept pure and dependency-free so the same code runs in
 * the browser preview and in the API on commit — the preview a user approves is
 * byte-for-byte what gets stored.
 */

export const CSV_FIELDS = [
    'serial',
    'stem',
    'optionA',
    'optionB',
    'optionC',
    'optionD',
    'optionE',
    'optionF',
    'correctKey',
    'correctAnswerText',
    'explanation',
    'sourceRef',
    'difficulty',
] as const;
export type CsvField = (typeof CSV_FIELDS)[number];

export type ColumnMapping = Partial<Record<CsvField, string>>;

export interface MappingResult {
    mapping: ColumnMapping;
    /** Headers the user can promote into label groups (e.g. Subject, Topic). */
    labelColumns: string[];
    unmapped: string[];
}

const ALIASES: Record<CsvField, string[]> = {
    serial: ['qno', 'q no', 'sno', 's no', 'sl no', 'serial', 'index', 'number', 'q num'],
    stem: ['question', 'questions', 'q', 'stem', 'question text', 'ques', 'prompt', 'problem'],
    optionA: ['option a', 'a', 'opt a', 'option 1', 'choice a', 'answer a'],
    optionB: ['option b', 'b', 'opt b', 'option 2', 'choice b', 'answer b'],
    optionC: ['option c', 'c', 'opt c', 'option 3', 'choice c', 'answer c'],
    optionD: ['option d', 'd', 'opt d', 'option 4', 'choice d', 'answer d'],
    optionE: ['option e', 'e', 'opt e', 'option 5', 'choice e', 'answer e'],
    optionF: ['option f', 'f', 'opt f', 'option 6', 'choice f', 'answer f'],
    correctKey: [
        'correct option',
        'correct',
        'answer key',
        'key',
        'ans',
        'answer',
        'correct choice',
        'correct ans',
        'right option',
    ],
    correctAnswerText: ['correct answer', 'answer text', 'right answer', 'solution text'],
    explanation: [
        'explanation',
        'explaination',
        'reason',
        'solution',
        'notes',
        'note',
        'description',
        'rationale',
    ],
    sourceRef: ['page', 'page no', 'page number', 'source', 'reference', 'ref', 'origin'],
    difficulty: ['difficulty', 'level', 'hardness'],
};

/** Headers we proactively suggest turning into label groups. */
const LABEL_HINTS = [
    'subject',
    'topic',
    'sub topic',
    'subtopic',
    'chapter',
    'section',
    'category',
    'exam',
    'paper',
    'year',
    'month',
    'tag',
    'tags',
    'label',
    'labels',
];

export function normalizeHeader(header: string): string {
    return header
        .toLowerCase()
        .replace(/[._\-/\\]+/g, ' ')
        .replace(/[^a-z0-9 ]+/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

export function autoMapColumns(headers: readonly string[]): MappingResult {
    const mapping: ColumnMapping = {};
    const taken = new Set<string>();

    for (const field of CSV_FIELDS) {
        const aliases = ALIASES[field];
        const match = headers.find(
            (h) => !taken.has(h) && aliases.includes(normalizeHeader(h)),
        );
        if (match) {
            mapping[field] = match;
            taken.add(match);
        }
    }

    const labelColumns = headers.filter(
        (h) => !taken.has(h) && LABEL_HINTS.includes(normalizeHeader(h)),
    );
    for (const h of labelColumns) taken.add(h);

    return {
        mapping,
        labelColumns,
        unmapped: headers.filter((h) => !taken.has(h)),
    };
}

export interface ParsedOption {
    key: OptionKey;
    text: string;
}

export interface ParsedQuestion {
    stem: string;
    options: ParsedOption[];
    correctKey: OptionKey;
    explanation?: string;
    sourceRef?: string;
    difficulty?: Difficulty;
    /** `Group name` -> value, sourced from the extra columns the user promoted. */
    labels: Record<string, string>;
}

export interface RowIssue {
    rowNumber: number;
    field?: CsvField | 'row';
    message: string;
}

export interface ParsedRow {
    rowNumber: number;
    question: ParsedQuestion | null;
    errors: RowIssue[];
    warnings: RowIssue[];
}

type RawRow = Record<string, unknown>;

function cell(row: RawRow, header: string | undefined): string {
    if (!header) return '';
    const value = row[header];
    if (value === null || value === undefined) return '';
    return String(value).replace(/\s+/g, ' ').trim();
}

/** Loose comparison so "2 June" matches "2 June." and stray quoting. */
function canonical(text: string): string {
    return text
        .toLowerCase()
        .replace(/[""'']/g, '')
        .replace(/[.,;:!?]+$/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function resolveCorrectKey(
    raw: string,
    answerText: string,
    options: ParsedOption[],
): OptionKey | null {
    const available = new Set(options.map((o) => o.key));

    const direct = raw.trim().toUpperCase();
    if (direct.length === 1 && available.has(direct as OptionKey)) {
        return direct as OptionKey;
    }

    // "Option B", "(b)", "Ans: B"
    const letterMatch = /(?:^|[^a-z])([a-f])(?:[^a-z]|$)/i.exec(raw);
    if (letterMatch?.[1]) {
        const key = letterMatch[1].toUpperCase() as OptionKey;
        if (available.has(key)) return key;
    }

    const numeric = /^\s*([1-6])\s*$/.exec(raw);
    if (numeric?.[1]) {
        const key = OPTION_KEYS[Number(numeric[1]) - 1];
        if (key && available.has(key)) return key;
    }

    // Fall back to matching the answer text against the option texts.
    for (const candidate of [answerText, raw]) {
        if (!candidate) continue;
        const target = canonical(candidate);
        const hit = options.find((o) => canonical(o.text) === target);
        if (hit) return hit.key;
    }

    return null;
}

export interface ParseRowsOptions {
    mapping: ColumnMapping;
    labelColumns?: string[];
    /** Row numbers as the user sees them in a spreadsheet (header is row 1). */
    startRowNumber?: number;
}

export function parseRow(
    row: RawRow,
    rowNumber: number,
    { mapping, labelColumns = [] }: ParseRowsOptions,
): ParsedRow {
    const errors: RowIssue[] = [];
    const warnings: RowIssue[] = [];

    const stem = cell(row, mapping.stem);
    if (!stem) {
        errors.push({ rowNumber, field: 'stem', message: 'Question text is empty' });
    } else if (stem.length > LIMITS.stemMaxLength) {
        errors.push({
            rowNumber,
            field: 'stem',
            message: `Question exceeds ${LIMITS.stemMaxLength} characters`,
        });
    }

    const options: ParsedOption[] = [];
    for (const key of OPTION_KEYS) {
        const text = cell(row, mapping[`option${key}` as CsvField]);
        if (!text) continue;
        if (text.length > LIMITS.optionMaxLength) {
            errors.push({
                rowNumber,
                field: `option${key}` as CsvField,
                message: `Option ${key} exceeds ${LIMITS.optionMaxLength} characters`,
            });
            continue;
        }
        options.push({ key, text });
    }

    if (options.length < MIN_OPTIONS) {
        errors.push({
            rowNumber,
            field: 'row',
            message: `Needs at least ${MIN_OPTIONS} options, found ${options.length}`,
        });
    }
    if (options.length > MAX_OPTIONS) {
        errors.push({ rowNumber, field: 'row', message: `More than ${MAX_OPTIONS} options` });
    }

    const seen = new Map<string, OptionKey>();
    for (const option of options) {
        const dupe = seen.get(canonical(option.text));
        if (dupe) {
            warnings.push({
                rowNumber,
                field: `option${option.key}` as CsvField,
                message: `Option ${option.key} duplicates option ${dupe}`,
            });
        } else {
            seen.set(canonical(option.text), option.key);
        }
    }

    const rawKey = cell(row, mapping.correctKey);
    const answerText = cell(row, mapping.correctAnswerText);
    const correctKey = options.length ? resolveCorrectKey(rawKey, answerText, options) : null;

    if (!correctKey) {
        errors.push({
            rowNumber,
            field: 'correctKey',
            message: rawKey
                ? `Could not match correct answer "${rawKey}" to any option`
                : 'Correct answer is missing',
        });
    } else if (answerText) {
        const expected = options.find((o) => o.key === correctKey);
        if (expected && canonical(expected.text) !== canonical(answerText)) {
            warnings.push({
                rowNumber,
                field: 'correctAnswerText',
                message: `Answer key ${correctKey} does not match the answer text — verify this row`,
            });
        }
    }

    const rawDifficulty = canonical(cell(row, mapping.difficulty));
    const difficulty = (DIFFICULTIES as readonly string[]).includes(rawDifficulty)
        ? (rawDifficulty as Difficulty)
        : undefined;

    const explanation = cell(row, mapping.explanation).slice(0, LIMITS.explanationMaxLength);
    const sourceRef = cell(row, mapping.sourceRef);

    const labels: Record<string, string> = {};
    for (const column of labelColumns) {
        const value = cell(row, column);
        if (value) labels[column] = value;
    }

    if (errors.length || !correctKey) {
        return { rowNumber, question: null, errors, warnings };
    }

    return {
        rowNumber,
        question: {
            stem,
            options,
            correctKey,
            ...(explanation ? { explanation } : {}),
            ...(sourceRef ? { sourceRef } : {}),
            ...(difficulty ? { difficulty } : {}),
            labels,
        },
        errors,
        warnings,
    };
}

export interface ParseSummary {
    rows: ParsedRow[];
    valid: ParsedQuestion[];
    errorCount: number;
    warningCount: number;
    duplicateCount: number;
}

export function parseRows(rows: RawRow[], options: ParseRowsOptions): ParseSummary {
    const startRowNumber = options.startRowNumber ?? 2;
    const parsed = rows.map((row, i) => parseRow(row, startRowNumber + i, options));

    const seen = new Set<string>();
    let duplicateCount = 0;
    const valid: ParsedQuestion[] = [];

    for (const row of parsed) {
        if (!row.question) continue;
        const hash = contentKey(row.question);
        if (seen.has(hash)) {
            duplicateCount += 1;
            row.warnings.push({
                rowNumber: row.rowNumber,
                field: 'row',
                message: 'Duplicate of an earlier row in this file — will be skipped',
            });
            continue;
        }
        seen.add(hash);
        valid.push(row.question);
    }

    return {
        rows: parsed,
        valid,
        errorCount: parsed.reduce((n, r) => n + r.errors.length, 0),
        warningCount: parsed.reduce((n, r) => n + r.warnings.length, 0),
        duplicateCount,
    };
}

/**
 * Canonical string used to dedupe questions. The API hashes this with SHA-256
 * so re-importing the same CSV preserves a question's review history.
 */
export function contentKey(question: {
    stem: string;
    options: ReadonlyArray<{ text: string }>;
}): string {
    return [canonical(question.stem), ...question.options.map((o) => canonical(o.text))].join('||');
}
