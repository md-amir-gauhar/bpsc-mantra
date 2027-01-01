import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { questions, reviewStates, users } from '@mantra/db';
import { GS_COLUMNS, parseGsTable, type GsSubject } from '@mantra/shared';
import { app } from '../src/app.ts';
import { db } from '../src/db.ts';
import { devBypassEnabled, env } from '../src/env.ts';
import { isTestDatabase } from './test-database.ts';

if (env.NODE_ENV !== 'test' || !devBypassEnabled || !isTestDatabase(env.DATABASE_URL)) {
    throw new Error('Run this with `pnpm test`, which sets up its own database');
}

const admin = 'gs-admin@mantra.test';
const learner = 'gs-learner@mantra.test';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function call(email: string, method: string, path: string, status = 200, body?: unknown): Promise<any> {
    const response = await app.request(`/api${path}`, {
        method,
        headers: { authorization: `Bearer dev:${email}`, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    const payload = await response.json();
    assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(payload)}`);
    return payload;
}

const adminId = (await call(admin, 'GET', '/me')).user.id as string;
const learnerId = (await call(learner, 'GET', '/me')).user.id as string;
await db.update(users).set({ isAdmin: true }).where(eq(users.id, adminId));

/* -------------------------------------------------------------- subjects */

type Node = { id: string; name: string; parentId: string | null; questionCount: number };
const groupNamed = async (name: string): Promise<Node[]> =>
    (await call(admin, 'GET', '/labels')).groups.find((group: { name: string }) => group.name === name).labels;
async function subjects(): Promise<GsSubject[]> {
    const topics = await groupNamed('Topic');
    return (await groupNamed('Subject')).map(({ id, name }) => ({
        name,
        sections: topics.filter(({ parentId }) => parentId === id).map((topic) => topic.name),
    }));
}

const start = await subjects();
assert.deepEqual(start.map(({ name }) => name), [
    'Ancient History', 'Environment', 'Geography', 'Indian Art and Culture', 'Indian Economy', 'Indian Polity and Constitution',
    'Medieval History', 'Miscellany', 'Modern History', 'Science', 'World History',
]);
const sectionsOf = (list: GsSubject[], subject: string) => list.find(({ name }) => name === subject)?.sections;
assert.deepEqual(sectionsOf(start, 'World History'), ['Ancient', 'Medieval', 'Modern']);
assert.deepEqual(sectionsOf(start, 'Geography'), ['Human', 'Mapping', 'Physical']);
assert.deepEqual(sectionsOf(start, 'Science'), ['Biology', 'Chemistry', 'Physics']);
assert.deepEqual((await call(learner, 'GET', '/practice')).subjects, [], 'learners are not shown subjects without questions');

const subjectNamed = async (name: string) => (await groupNamed('Subject')).find((label) => label.name === name)!;
await call(learner, 'POST', '/admin/labels', 403, { name: 'Bihar' });
const bihar = await call(admin, 'POST', '/admin/labels', 201, { name: 'Bihar' });
await call(admin, 'POST', '/admin/labels', 409, { name: 'bihar' });
const rivers = await call(admin, 'POST', '/admin/labels', 201, { name: 'Rivers', subjectId: bihar.id });
assert.match((await call(admin, 'POST', '/admin/labels', 409, { name: 'Physics', subjectId: bihar.id })).error, /Science/);
await call(admin, 'POST', '/admin/labels', 404, { name: 'Lost', subjectId: rivers.id });
assert.deepEqual(sectionsOf(await subjects(), 'Bihar'), ['Rivers']);

await call(admin, 'PATCH', `/admin/labels/${bihar.id}`, 200, { name: 'Bihar Special' });
const geography = await subjectNamed('Geography');
await call(admin, 'PATCH', `/admin/labels/${rivers.id}`, 200, { subjectId: geography.id });
assert.deepEqual(sectionsOf(await subjects(), 'Geography'), ['Human', 'Mapping', 'Physical', 'Rivers']);
await call(admin, 'PATCH', `/admin/labels/${rivers.id}`, 404, { subjectId: rivers.id });
await call(admin, 'PATCH', `/admin/labels/${bihar.id}`, 400, { subjectId: geography.id });
await call(admin, 'PATCH', `/admin/labels/${rivers.id}`, 200, { subjectId: bihar.id });
await call(admin, 'POST', `/admin/labels/${bihar.id}/merge`, 200, { intoId: geography.id });
assert.deepEqual(sectionsOf(await subjects(), 'Geography'), ['Human', 'Mapping', 'Physical', 'Rivers'], 'merging a subject moves its sub-sections');

/* ---------------------------------------------------------------- upload */

const good = {
    question_id: 'GEO-1', subject: 'Geography', sub_section: 'Physical', question: 'कोसी नदी:\n1. "Sorrow of Bihar", so called\n2. Shifts',
    option_a: 'Only 1', option_b: 'Only 2', option_c: 'Both 1 and 2', option_d: 'Neither', correct_option: 'C',
    solution: 'The Kosi floods.\nIt also shifts.', difficulty: 'Moderate', question_type: 'Direct PYQ',
    pyq_exam: 'BPSC 68th CCE', pyq_year: '2023', keep_option_order: 'Yes',
};
type Row = Partial<typeof good>;
const list = await subjects();
function read(...rows: Row[]) {
    const { valid, errorCount, rows: all } = parseGsTable(
        [[...GS_COLUMNS], ...rows.map((row) => GS_COLUMNS.map((column) => ({ ...good, ...row })[column]))],
        list,
    );
    assert.equal(errorCount, 0, JSON.stringify(all.flatMap(({ errors }) => errors)));
    return { fileName: 'gs.csv', questions: valid };
}
const fresh: Row = { question_type: 'Fresh', pyq_exam: '', pyq_year: '', keep_option_order: 'No' };
const first = read({}, { ...fresh, question_id: 'SCI-1', subject: 'Science', sub_section: '', question: 'What is H2O?', solution: '' });

await call(learner, 'POST', '/imports/gs', 403, first);
await call(admin, 'POST', '/imports/gs', 400, { fileName: 'gs.csv', questions: [{ ...first.questions[0], pyqYear: undefined }] });
assert.deepEqual(await call(admin, 'POST', '/imports/gs', 200, { ...first, check: true }), { added: 2, updated: 0, skipped: [] });
assert.equal((await db.select().from(questions)).length, 0, 'checking saves nothing');

const upload = await call(admin, 'POST', '/imports/gs', 201, first);
assert.deepEqual([upload.added, upload.updated, upload.skipped], [2, 0, []]);
const saved = async (code: string) => (await db.select().from(questions).where(eq(questions.code, code)))[0]!;
const kosi = await saved('GEO-1');
assert.deepEqual(
    [kosi.stem, kosi.correctKey, kosi.explanation, kosi.difficulty, kosi.questionType, kosi.pyqExam, kosi.pyqYear, kosi.keepOptionOrder, kosi.magazineId],
    [good.question, 'C', good.solution, 'medium', 'direct_pyq', 'BPSC 68th CCE', 2023, true, null],
);
const water = await saved('SCI-1');
assert.deepEqual([water.questionType, water.pyqExam, water.pyqYear, water.keepOptionOrder, water.explanation], ['fresh', null, null, false, null]);

const practice = await call(learner, 'GET', '/practice');
assert.deepEqual(practice.subjects.map((s: Node) => s.name), ['Geography', 'Science']);
assert.deepEqual(practice.topics.map((t: Node) => t.name), ['Physical']);
const { attempt, questions: given } = await call(learner, 'POST', '/attempts', 201, {
    title: 'Geography', filter: { labelIds: [geography.id] }, mode: 'exam',
});
assert.equal(given.length, 1);
assert.equal(given[0].correctKey, undefined);
await call(learner, 'POST', `/attempts/${attempt.id}/submit`, 200, {
    durationMs: 1000, answers: [{ questionId: kosi.id, selectedKey: 'A', timeSpentMs: 1000 }],
});
assert.equal((await db.select().from(reviewStates).where(eq(reviewStates.ownerId, learnerId))).length, 1, 'a wrong answer goes to revision');

/* ------------------------------------------------ updates and duplicates */

await call(admin, 'POST', '/admin/questions/bulk', 200, { ids: [kosi.id], action: 'hide' });
const second = read(
    { ...fresh, subject: 'Environment', sub_section: '', question: 'Which river shifts?', option_c: 'Kosi', solution: 'New words.', difficulty: 'Hard' },
    { question_id: 'GEO-9', question: 'What is H2O?' },
    { question_id: 'GEO-2', question: 'A new one?' },
);
const checked = await call(admin, 'POST', '/imports/gs', 200, { ...second, check: true });
assert.deepEqual([checked.added, checked.updated], [1, 1]);
assert.deepEqual(checked.skipped, [{ code: 'GEO-9', message: 'The same question is already here as SCI-1' }]);
assert.equal((await saved('GEO-1')).difficulty, 'medium');

const again = await call(admin, 'POST', '/imports/gs', 201, { ...second, fileName: 'gs-2.csv' });
assert.deepEqual([again.added, again.updated, again.skipped.length], [1, 1, 1]);
const changed = await saved('GEO-1');
assert.equal(changed.id, kosi.id, 'an update keeps the same question, so learners keep their history');
assert.deepEqual(
    [changed.stem, changed.difficulty, changed.questionType, changed.pyqExam, changed.keepOptionOrder],
    ['Which river shifts?', 'hard', 'fresh', null, false],
);
assert.ok(changed.hiddenAt, 'a hidden question stays hidden');
assert.equal(changed.importId, upload.importId, 'undoing the second upload must not delete it');
assert.equal((await db.select().from(reviewStates).where(eq(reviewStates.ownerId, learnerId))).length, 1);
const find = async (search: string) => (await call(admin, 'GET', `/admin/questions?search=${encodeURIComponent(search)}`)).questions;
assert.deepEqual((await find('GEO-1'))[0].labels.map((l: Node) => l.name), ['Environment'], 'its subject and sub-section are replaced');

/* ---------------------------------------------------------------- editor */

const { id, labels, hiddenAt: _hidden, learners: _learners, ...fields } = (await find('GEO-2'))[0];
assert.deepEqual([fields.code, fields.questionType, fields.pyqYear, fields.keepOptionOrder], ['GEO-2', 'direct_pyq', 2023, true]);
const edit = { ...fields, labels: labels.map(({ group, name }: { group: string; name: string }) => ({ group, name })) };
await call(admin, 'PUT', `/admin/questions/${id}`, 200, { ...edit, code: 'GEO-3', pyqYear: 2024, keepOptionOrder: false });
assert.deepEqual([(await saved('GEO-3')).pyqYear, (await saved('GEO-3')).keepOptionOrder], [2024, false]);
assert.match((await call(admin, 'PUT', `/admin/questions/${id}`, 409, { ...edit, code: 'SCI-1' })).error, /SCI-1/);
await call(admin, 'PUT', `/admin/questions/${id}`, 400, { ...edit, pyqExam: null });
assert.match((await call(admin, 'POST', '/admin/questions', 409, { ...edit, stem: 'Something else?', code: 'SCI-1' })).error, /SCI-1/);
const { code: _1, questionType: _2, pyqExam: _3, pyqYear: _4, keepOptionOrder: _5, ...old } = edit;
await call(admin, 'PUT', `/admin/questions/${id}`, 200, old);
assert.equal((await saved('GEO-3')).questionType, 'direct_pyq', 'an older app leaves what it does not know about');

/* ------------------------------------------- undo, and the old CSV format */

assert.equal((await call(admin, 'DELETE', `/admin/imports/${again.importId}`)).removed, 1);
assert.deepEqual((await db.select().from(questions)).map(({ code }) => code).sort(), ['GEO-1', 'SCI-1']);
assert.equal((await subjects()).length, 11, 'undoing an upload leaves the subject list');

const current = {
    fileName: 'june.csv', labelGroups: ['Subject'], newMagazine: { title: 'June', month: 6, year: 2026 },
    questions: [{ stem: 'Who won?', options: [{ key: 'A', text: 'One' }, { key: 'B', text: 'Two' }], correctKey: 'A', labels: { Subject: 'Current Affairs' } }],
};
assert.equal((await call(admin, 'POST', '/imports', 201, current)).imported, 1);
assert.equal((await call(admin, 'POST', '/imports', 201, { ...current, newMagazine: undefined })).duplicates, 1);
const clash = read({ question_id: 'X-1', question: 'Brand new?' });
clash.questions[0]!.subject = 'Renamed since';
assert.match((await call(admin, 'POST', '/imports/gs', 409, clash)).error, /Renamed since/);

console.log('gs: all checks passed');
process.exit(0);
