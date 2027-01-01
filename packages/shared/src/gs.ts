import { LIMITS, OPTION_KEYS, QUESTION_TYPES, QUESTION_TYPE_NAMES, type Difficulty } from './constants.ts';
import { contentKey, normalizeHeader, type RowIssue } from './csv.ts';
import { gsQuestionSchema, type GsQuestion } from './schemas.ts';

/** The General Studies CSV. Unlike the current affairs one its columns are fixed, and every row must be right. */
export const GS_COLUMNS = [
    'question_id',
    'subject',
    'sub_section',
    'question',
    'option_a',
    'option_b',
    'option_c',
    'option_d',
    'correct_option',
    'solution',
    'difficulty',
    'question_type',
    'pyq_exam',
    'pyq_year',
    'keep_option_order',
] as const;
type GsColumn = (typeof GS_COLUMNS)[number];

const OPTION_COLUMNS = ['option_a', 'option_b', 'option_c', 'option_d'] as const;
const DIFFICULTY: Record<string, Difficulty> = { easy: 'easy', moderate: 'medium', medium: 'medium', hard: 'hard' };
const YES_NO: Record<string, boolean> = { yes: true, no: false };

/** Options that only make sense where they were printed. */
const NEEDS_ITS_PLACE = /\b(the (above|below)|of these)\b|\b[A-D]\s*(and|or|और|&|,)\s*[A-D]\b|उपर्युक्त|उपरोक्त|इनमें से/i;
const NAMES_A_LETTER = /\b[Oo]ption\s*\(?[A-D]\b|विकल्प\s*\(?[A-D]\b/;

export interface GsSubject {
    name: string;
    sections: string[];
}

export interface GsRow {
    rowNumber: number;
    question: GsQuestion | null;
    errors: RowIssue[];
    warnings: RowIssue[];
}

export interface GsSummary {
    rows: GsRow[];
    valid: GsQuestion[];
    errorCount: number;
    warningCount: number;
}

/** What uploading a file does, or would do. */
export interface GsPlan {
    added: number;
    updated: number;
    /** Left out, because the question bank already has the same question under another ID. */
    skipped: { code: string; message: string }[];
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const column = (header: string) => normalizeHeader(header).replaceAll(' ', '_');

export function isGsFile(headers: readonly string[]): boolean {
    const has = new Set(headers.map(column));
    return has.has('question_id') && ['question_type', 'keep_option_order', 'pyq_exam', 'pyq_year'].some((name) => has.has(name));
}

function readRow(cells: Record<GsColumn, string>, subjects: readonly GsSubject[]) {
    const errors: string[] = [];
    const warnings: string[] = [];
    const required = (name: GsColumn) => {
        if (!cells[name]) errors.push(`${name} is empty`);
        return cells[name];
    };
    /** Reads a column that allows only a few words. */
    const oneOf = <T>(name: GsColumn, found: T | undefined, allowed: string) => {
        if (required(name) && found === undefined) errors.push(`${name} is "${cells[name]}". It must be ${allowed}`);
        return found;
    };

    if (Object.values(cells).some((text) => text.includes('\uFFFD'))) {
        errors.push('Some letters were lost. Save the file as "CSV UTF-8" and upload it again');
    }

    const code = required('question_id');
    const subject = subjects.find(({ name }) => same(name, cells.subject));
    if (required('subject') && !subject) {
        errors.push(`subject "${cells.subject}" is not on your list: ${subjects.map(({ name }) => name).join(', ')}`);
    }
    const section = subject?.sections.find((name) => same(name, cells.sub_section));
    if (subject && cells.sub_section && !section) {
        errors.push(
            subject.sections.length
                ? `sub_section "${cells.sub_section}" is not in ${subject.name}, which has ${subject.sections.join(', ')}`
                : `${subject.name} has no sub-sections, so leave sub_section empty or add "${cells.sub_section}" to it first`,
        );
    }

    const stem = required('question');
    const options = OPTION_COLUMNS.map((name, index) => ({ key: OPTION_KEYS[index]!, text: required(name) }));
    options.forEach(({ text }, index) => {
        // Not ignoring capitals: "Co" and "CO" are different answers in chemistry.
        const first = options.findIndex((option) => option.text === text);
        if (text && first < index) errors.push(`${OPTION_COLUMNS[index]} is the same as ${OPTION_COLUMNS[first]}`);
    });
    const correctKey = oneOf(
        'correct_option',
        options.find(({ key }) => same(key, cells.correct_option))?.key,
        'A, B, C or D',
    );

    const difficulty = oneOf('difficulty', DIFFICULTY[cells.difficulty.toLowerCase()], 'Easy, Moderate or Hard');
    const questionType = oneOf(
        'question_type',
        QUESTION_TYPES.find((type) => normalizeHeader(QUESTION_TYPE_NAMES[type]) === normalizeHeader(cells.question_type)),
        'Direct PYQ, PYQ-based or Fresh',
    );
    const pyqYear = /^(19[5-9]\d|20\d\d)$/.test(cells.pyq_year) ? Number(cells.pyq_year) : undefined;
    if (cells.pyq_year && !pyqYear) errors.push(`pyq_year is "${cells.pyq_year}". It must be a year such as 2023`);
    if (questionType === 'direct_pyq') {
        if (!cells.pyq_exam) errors.push('pyq_exam is empty, and a Direct PYQ needs it');
        if (!cells.pyq_year) errors.push('pyq_year is empty, and a Direct PYQ needs it');
    }
    const keepOptionOrder = oneOf('keep_option_order', YES_NO[cells.keep_option_order.toLowerCase()], 'Yes or No');

    if (!cells.solution) warnings.push('There is no solution to show after the test');
    if (keepOptionOrder === false) {
        const fixed = options.find(({ text }) => NEEDS_ITS_PLACE.test(text));
        if (fixed) warnings.push(`"${fixed.text}" may stop making sense when options are shuffled. Set keep_option_order to Yes`);
        if (NAMES_A_LETTER.test(cells.solution)) {
            warnings.push('The solution names an option letter, and letters change when options are shuffled. Use the option\'s words');
        }
    }

    if (errors.length) return { question: null, errors, warnings };
    const parsed = gsQuestionSchema.safeParse({
        code,
        subject: subject!.name,
        ...(section ? { section } : {}),
        stem,
        options,
        correctKey,
        ...(cells.solution ? { explanation: cells.solution } : {}),
        difficulty,
        questionType,
        ...(cells.pyq_exam ? { pyqExam: cells.pyq_exam } : {}),
        ...(pyqYear ? { pyqYear } : {}),
        keepOptionOrder,
    });
    // What is left is text over the length limits.
    if (!parsed.success) return { question: null, errors: parsed.error.issues.map(({ path, message }) => `${path.join(' ')}: ${message}`), warnings };
    return { question: parsed.data, errors, warnings };
}

/** Reads the whole file, header row included, so row numbers match the admin's spreadsheet. */
export function parseGsTable(table: readonly (readonly string[])[], subjects: readonly GsSubject[]): GsSummary {
    const rows: GsRow[] = [];
    const add = (rowNumber: number, question: GsQuestion | null, errors: string[], warnings: string[] = []) => {
        const issues = (messages: string[]) => messages.map((message) => ({ rowNumber, message }));
        rows.push({ rowNumber, question, errors: issues(errors), warnings: issues(warnings) });
    };

    const isBlank = (line: readonly string[]) => line.every((text) => !text.trim());
    const top = table.findIndex((line) => !isBlank(line));
    const headers = (table[top] ?? []).map(column);
    const missing = GS_COLUMNS.filter((name) => !headers.includes(name));

    if (missing.length) {
        add(top + 1, null, [`The first row must name every column. Missing: ${missing.join(', ')}`]);
    } else {
        const codes = new Map<string, number>();
        const texts = new Map<string, number>();
        table.slice(top + 1).forEach((line, index) => {
            if (isBlank(line)) return;
            const rowNumber = top + index + 2;
            if (!isBlank(line.slice(headers.length))) {
                return add(rowNumber, null, ['This row has more columns than the first one. Put text that has commas inside quotes']);
            }
            const cells = Object.fromEntries(
                GS_COLUMNS.map((name) => [name, (line[headers.indexOf(name)] ?? '').replace(/\r\n?/g, '\n').trim()]),
            ) as Record<GsColumn, string>;
            const { question, errors, warnings } = readRow(cells, subjects);

            const codeRow = codes.get(cells.question_id);
            if (codeRow) errors.push(`question_id ${cells.question_id} is already used in row ${codeRow}`);
            else if (cells.question_id) codes.set(cells.question_id, rowNumber);
            if (question && !codeRow) {
                const text = contentKey(question);
                const textRow = texts.get(text);
                if (textRow) errors.push(`This is the same question as row ${textRow}`);
                else texts.set(text, rowNumber);
            }
            add(rowNumber, errors.length ? null : question, errors, warnings);
        });
    }

    return {
        rows,
        valid: rows.flatMap(({ question }) => question ?? []),
        errorCount: rows.reduce((total, { errors }) => total + errors.length, 0),
        warningCount: rows.reduce((total, { warnings }) => total + warnings.length, 0),
    };
}
