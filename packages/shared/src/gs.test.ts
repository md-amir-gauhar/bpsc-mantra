import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GS_COLUMNS, isGsFile, parseGsTable, type GsSubject } from './gs.ts';
import { autoMapColumns } from './csv.ts';

const SUBJECTS: GsSubject[] = [
    { name: 'Geography', sections: ['Physical', 'Human', 'Mapping'] },
    { name: 'Science', sections: ['Physics', 'Chemistry', 'Biology'] },
    { name: 'Environment', sections: [] },
];

const GOOD = {
    question_id: 'GEO-1', subject: 'Geography', sub_section: 'Physical', question: 'Which river is called the sorrow of Bihar?',
    option_a: 'Ganga', option_b: 'Kosi', option_c: 'Son', option_d: 'Gandak', correct_option: 'B',
    solution: 'The Kosi floods often and shifts its course.', difficulty: 'Moderate', question_type: 'Direct PYQ',
    pyq_exam: 'BPSC 68th CCE', pyq_year: '2023', keep_option_order: 'No',
};
type Row = Partial<Record<keyof typeof GOOD, string>>;

const read = (...rows: Row[]) =>
    parseGsTable([[...GS_COLUMNS], ...rows.map((row) => GS_COLUMNS.map((column) => ({ ...GOOD, ...row })[column]))], SUBJECTS);
const errorsOf = (row: Row) => read(row).rows[0]!.errors.map(({ message }) => message);
const warningsOf = (row: Row) => read(row).rows[0]!.warnings.map(({ message }) => message);

test('a GS file is told apart from a current affairs file', () => {
    assert.ok(isGsFile([...GS_COLUMNS]));
    assert.ok(isGsFile(['Question ID', 'Question', 'Question Type']));
    assert.ok(!isGsFile(['Q.No', 'Question', 'Option A', 'Option B', 'Correct Option', 'Subject', 'Month']));
    assert.ok(!isGsFile(['Question ID', 'Question', 'Option A', 'Option B', 'Answer']), 'an old file may number its questions');
});

test('a good row keeps everything the brief asks for', () => {
    const { rows, valid } = read({});
    assert.deepEqual(rows[0]!.errors, []);
    assert.deepEqual(rows[0]!.warnings, []);
    assert.deepEqual(valid, [{
        code: 'GEO-1', subject: 'Geography', section: 'Physical',
        stem: GOOD.question, correctKey: 'B', explanation: GOOD.solution,
        options: [{ key: 'A', text: 'Ganga' }, { key: 'B', text: 'Kosi' }, { key: 'C', text: 'Son' }, { key: 'D', text: 'Gandak' }],
        difficulty: 'medium', questionType: 'direct_pyq', pyqExam: 'BPSC 68th CCE', pyqYear: 2023, keepOptionOrder: false,
    }]);
});

test('Hindi, commas, quotes and line breaks survive', () => {
    const question = 'निम्नलिखित पर विचार कीजिए:\r\n1. "गंगा", एक नदी है\r\n2. कोसी';
    assert.equal(read({ question }).valid[0]!.stem, 'निम्नलिखित पर विचार कीजिए:\n1. "गंगा", एक नदी है\n2. कोसी');
});

test('a file that was not saved as UTF-8 is caught', () => {
    assert.match(errorsOf({ question: 'Which \uFFFD\uFFFD river?' })[0]!, /UTF-8/);
});

test('every required column is checked', () => {
    for (const column of ['question_id', 'subject', 'question', 'option_a', 'option_d', 'correct_option', 'difficulty', 'question_type', 'keep_option_order'] as const) {
        assert.match(errorsOf({ [column]: ' ' })[0] ?? '', new RegExp(column), column);
    }
});

test('a missing column is reported once, not on every row', () => {
    const { rows, valid } = parseGsTable([['question_id', 'question_type', 'question'], ['1', 'Fresh', 'What?'], ['2', 'Fresh', 'Why?']], SUBJECTS);
    assert.equal(rows.length, 1);
    assert.equal(rows[0]!.rowNumber, 1);
    assert.match(rows[0]!.errors[0]!.message, /subject.*option_a.*keep_option_order/);
    assert.equal(valid.length, 0);
});

test('subjects and sub-sections must be on the list', () => {
    assert.match(errorsOf({ subject: 'Geografy' })[0]!, /"Geografy".*Geography, Science, Environment/);
    assert.match(errorsOf({ sub_section: 'Physics' })[0]!, /"Physics".*Geography.*Physical, Human, Mapping/);
    assert.match(errorsOf({ subject: 'Environment', sub_section: 'Climate' })[0]!, /Environment has no sub-sections/);
    const [question] = read({ subject: ' geography ', sub_section: 'PHYSICAL' }).valid;
    assert.deepEqual([question!.subject, question!.section], ['Geography', 'Physical']);
    assert.equal(read({ sub_section: '' }).valid[0]!.section, undefined);
});

test('options must differ, but capital letters can be the difference', () => {
    assert.match(errorsOf({ option_c: ' Kosi ' })[0]!, /option_c.*option_b/);
    assert.deepEqual(errorsOf({ option_a: 'Co', option_b: 'CO' }), []);
});

test('fixed choices accept only their own words', () => {
    assert.match(errorsOf({ correct_option: 'E' })[0]!, /A, B, C or D/);
    assert.match(errorsOf({ difficulty: 'Tough' })[0]!, /Easy, Moderate or Hard/);
    assert.match(errorsOf({ question_type: 'Old' })[0]!, /Direct PYQ, PYQ-based or Fresh/);
    assert.match(errorsOf({ keep_option_order: 'Maybe' })[0]!, /Yes or No/);
    const [question] = read({ correct_option: 'b', difficulty: 'HARD', question_type: 'pyq based', keep_option_order: 'yes' }).valid;
    assert.deepEqual([question!.correctKey, question!.difficulty, question!.questionType, question!.keepOptionOrder], ['B', 'hard', 'pyq_based', true]);
});

test('a direct PYQ needs its exam and a real year', () => {
    assert.match(errorsOf({ pyq_exam: '' })[0]!, /pyq_exam/);
    assert.match(errorsOf({ pyq_year: '' })[0]!, /pyq_year/);
    assert.match(errorsOf({ pyq_year: '23' })[0]!, /pyq_year/);
    assert.match(errorsOf({ question_type: 'Fresh', pyq_year: 'last year' })[0]!, /pyq_year/);
    assert.deepEqual(errorsOf({ question_type: 'Fresh', pyq_exam: '', pyq_year: '' }), []);
});

test('repeats inside the file point at the first row', () => {
    const summary = read({}, { question: 'Another question?' }, { question_id: 'GEO-2' });
    assert.deepEqual(summary.rows.map(({ rowNumber }) => rowNumber), [2, 3, 4]);
    assert.match(summary.rows[1]!.errors[0]!.message, /GEO-1.*row 2/);
    assert.match(summary.rows[2]!.errors[0]!.message, /row 2/);
    assert.equal(summary.valid.length, 1);
    assert.equal(summary.errorCount, 2);
});

test('blank rows are skipped without moving the row numbers', () => {
    const line = (row: Row) => GS_COLUMNS.map((column) => ({ ...GOOD, ...row })[column]);
    const { rows } = parseGsTable([[...GS_COLUMNS], line({}), GS_COLUMNS.map(() => ''), [''], line({ question_id: '' })], SUBJECTS);
    assert.deepEqual(rows.map(({ rowNumber }) => rowNumber), [2, 5]);
});

test('text split by a comma without quotes is caught', () => {
    const line = [...GS_COLUMNS.map((column) => GOOD[column]), 'left over'];
    assert.match(parseGsTable([[...GS_COLUMNS], line], SUBJECTS).rows[0]!.errors[0]!.message, /quotes/);
});

test('what shuffling would spoil gets a warning, unless the order is kept', () => {
    for (const option_d of ['None of the above', 'Both A and B', 'More than one of the above', 'उपर्युक्त में से कोई नहीं']) {
        assert.match(warningsOf({ option_d })[0] ?? '', /keep_option_order/, option_d);
        assert.deepEqual(warningsOf({ option_d, keep_option_order: 'Yes' }), []);
    }
    assert.deepEqual(warningsOf({ option_d: 'People below the poverty line' }), []);
    assert.match(warningsOf({ solution: 'Option B is right.' })[0]!, /solution/);
    assert.match(warningsOf({ solution: '' })[0]!, /solution/);
});

test('current affairs columns are still matched as before', () => {
    const { mapping, labelColumns } = autoMapColumns(['Question', 'Option A', 'Option B', 'Correct Option', 'Solution', 'Subject', 'Topic']);
    assert.deepEqual([mapping.stem, mapping.correctKey, mapping.explanation], ['Question', 'Correct Option', 'Solution']);
    assert.deepEqual(labelColumns, ['Subject', 'Topic']);
});
