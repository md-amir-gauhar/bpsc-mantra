import { zValidator } from '@hono/zod-validator';
import { and, desc, eq, inArray, isNotNull, isNull, ne, notExists, or, sql, type SQL } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import type { Transaction } from '@mantra/db';
import { imports, labelGroups, labels, magazineFiles, magazines, questionLabels, questions, reviewStates, tests } from '@mantra/db';
import { adminQuestionSchema, type AdminQuestionInput } from '@mantra/shared';
import { db } from '../db.ts';
import { CATALOG_OWNER_ID } from '../lib/catalog.ts';
import { findByName, labelKey, resolveLabels } from '../lib/labels.ts';
import { getOwnedMagazine } from '../lib/magazines.ts';
import { escapeLike, hashQuestion, testQuestionCount } from '../lib/questions.ts';
import { router } from '../router.ts';
import { labelsForQuestions } from './questions.ts';

const PAGE_SIZE = 50;
const idParam = z.object({ id: z.string().uuid() });

/** Nothing here may reach a learner's own private content. */
const shared = eq(questions.ownerId, CATALOG_OWNER_ID);

/** Gaps that leave a question harder to practise or learn from. */
export const isMissing = {
    topic: sql`NOT EXISTS (${sql`
        SELECT 1 FROM ${questionLabels}
        INNER JOIN ${labels} ON ${labels.id} = ${questionLabels.labelId}
        INNER JOIN ${labelGroups} ON ${labelGroups.id} = ${labels.groupId}
        WHERE ${questionLabels.questionId} = ${questions.id} AND lower(${labelGroups.name}) = 'topic'
    `})`,
    explanation: sql`coalesce(${questions.explanation}, '') = ''`,
};

const labelName = z.string().trim().min(1).max(120);

const questionQuery = z.object({
    search: z.string().trim().max(200).default(''),
    show: z.enum(['all', 'live', 'hidden', 'no-topic', 'no-explanation']).default('all'),
    labelId: z.string().uuid().optional(),
    importId: z.string().uuid().optional(),
    page: z.coerce.number().int().min(1).default(1),
});

function showing(show: z.infer<typeof questionQuery>['show']): SQL | undefined {
    if (show === 'all') return undefined;
    if (show === 'hidden') return isNotNull(questions.hiddenAt);
    const gap = show === 'no-topic' ? isMissing.topic : show === 'no-explanation' ? isMissing.explanation : undefined;
    return and(isNull(questions.hiddenAt), gap);
}

async function checkCode(tx: Transaction, code: string | null | undefined, id?: string) {
    if (!code) return;
    const [taken] = await tx
        .select({ id: questions.id })
        .from(questions)
        .where(and(shared, eq(questions.code, code), id ? ne(questions.id, id) : undefined));
    if (taken) throw new HTTPException(409, { message: `Another question already has the ID ${code}` });
}

function questionValues({ labels: _labels, ...input }: AdminQuestionInput) {
    return { ...input, explanation: input.explanation || null, sourceRef: input.sourceRef || null };
}

async function setLabels(tx: Transaction, questionId: string, refs: AdminQuestionInput['labels']) {
    const ids = await resolveLabels(tx, CATALOG_OWNER_ID, refs);
    const labelIds = new Set(refs.map((ref) => ids.get(labelKey(ref.group, ref.name))).filter((id): id is string => Boolean(id)));
    await tx.delete(questionLabels).where(eq(questionLabels.questionId, questionId));
    if (labelIds.size) await tx.insert(questionLabels).values([...labelIds].map((labelId) => ({ questionId, labelId })));
}

async function checkMagazine(tx: Transaction, id: string | null) {
    if (id && !(await getOwnedMagazine(tx, CATALOG_OWNER_ID, id))) {
        throw new HTTPException(404, { message: 'That monthly magazine no longer exists' });
    }
}

/** Mounted under the admin route, which checks access. */
export const adminContentRoute = router()
    /* -------------------------------------------------------- questions */

    .get('/questions', zValidator('query', questionQuery), async (c) => {
        const { search, show, labelId, importId, page } = c.req.valid('query');
        const where = and(
            shared,
            search
                ? or(sql`${questions.stem} ILIKE ${`%${escapeLike(search)}%`} ESCAPE '\\'`, sql`lower(${questions.code}) = lower(${search})`)
                : undefined,
            showing(show),
            importId ? eq(questions.importId, importId) : undefined,
            labelId
                ? inArray(
                    questions.id,
                    db.select({ id: questionLabels.questionId }).from(questionLabels).where(eq(questionLabels.labelId, labelId)),
                )
                : undefined,
        );

        const [rows, [count]] = await Promise.all([
            db
                .select({
                    id: questions.id,
                    stem: questions.stem,
                    options: questions.options,
                    correctKey: questions.correctKey,
                    explanation: questions.explanation,
                    sourceRef: questions.sourceRef,
                    difficulty: questions.difficulty,
                    magazineId: questions.magazineId,
                    hiddenAt: questions.hiddenAt,
                    code: questions.code,
                    questionType: questions.questionType,
                    pyqExam: questions.pyqExam,
                    pyqYear: questions.pyqYear,
                    keepOptionOrder: questions.keepOptionOrder,
                })
                .from(questions)
                .where(where)
                .orderBy(desc(questions.createdAt), questions.id)
                .limit(PAGE_SIZE)
                .offset((page - 1) * PAGE_SIZE),
            db.select({ total: sql<number>`count(*)::int` }).from(questions).where(where),
        ]);

        const ids = rows.map((row) => row.id);
        const [labelMap, answered] = await Promise.all([
            labelsForQuestions(CATALOG_OWNER_ID, ids),
            ids.length
                ? db
                    .select({ id: reviewStates.questionId, learners: sql<number>`count(*)::int` })
                    .from(reviewStates)
                    .where(inArray(reviewStates.questionId, ids))
                    .groupBy(reviewStates.questionId)
                : [],
        ]);
        const learners = new Map(answered.map((row) => [row.id, row.learners]));

        return c.json({
            questions: rows.map((row) => ({ ...row, labels: labelMap.get(row.id) ?? [], learners: learners.get(row.id) ?? 0 })),
            total: count!.total,
            pageSize: PAGE_SIZE,
        });
    })

    .post('/questions', zValidator('json', adminQuestionSchema), async (c) => {
        const input = c.req.valid('json');
        const id = await db.transaction(async (tx) => {
            await checkMagazine(tx, input.magazineId);
            await checkCode(tx, input.code);
            const [created] = await tx
                .insert(questions)
                .values({ ...questionValues(input), ownerId: CATALOG_OWNER_ID, contentHash: hashQuestion(input) })
                .onConflictDoNothing({ target: [questions.ownerId, questions.contentHash] })
                .returning({ id: questions.id });
            if (!created) {
                throw new HTTPException(409, { message: 'This question is already here. It may be hidden.' });
            }
            await setLabels(tx, created.id, input.labels);
            return created.id;
        });
        return c.json({ id }, 201);
    })

    .put('/questions/:id', zValidator('param', idParam), zValidator('json', adminQuestionSchema), async (c) => {
        const { id } = c.req.valid('param');
        const input = c.req.valid('json');
        await db.transaction(async (tx) => {
            await checkMagazine(tx, input.magazineId);
            await checkCode(tx, input.code, id);
            const [updated] = await tx
                .update(questions)
                .set({ ...questionValues(input), updatedAt: new Date() })
                .where(and(eq(questions.id, id), shared))
                .returning({ id: questions.id });
            if (!updated) throw new HTTPException(404, { message: 'Question not found' });
            await setLabels(tx, id, input.labels);
        });
        return c.json({ ok: true });
    })

    .post(
        '/questions/bulk',
        zValidator('json', z.object({ ids: z.array(z.string().uuid()).min(1).max(500), action: z.enum(['hide', 'show', 'delete']) })),
        async (c) => {
            const { ids, action } = c.req.valid('json');
            const where = and(shared, inArray(questions.id, ids));
            const changed = action === 'delete'
                ? await db.delete(questions).where(where).returning({ id: questions.id })
                : await db
                    .update(questions)
                    .set({ hiddenAt: action === 'hide' ? new Date() : null })
                    .where(where)
                    .returning({ id: questions.id });
            const word = { hide: 'Hid', show: 'Showed', delete: 'Deleted' }[action];
            c.set('logged', { did: `${word} ${changed.length} question${changed.length === 1 ? '' : 's'}` });
            return c.json({ changed: changed.length });
        },
    )

    /* ----------------------------------------------------------- labels */

    /** Adds a subject, or a sub-section when `subjectId` says which subject it is in. */
    .post('/labels', zValidator('json', z.object({ name: labelName, subjectId: z.string().uuid().optional() })), async (c) => {
        const { name, subjectId } = c.req.valid('json');
        const ref = { group: subjectId ? 'Topic' : 'Subject', name };
        const id = await db.transaction(async (tx) => {
            if (subjectId) await findSubject(tx, subjectId);
            const taken = await findByName(tx, CATALOG_OWNER_ID, ref);
            if (taken) {
                const [parent] = taken.parentId ? await tx.select({ name: labels.name }).from(labels).where(eq(labels.id, taken.parentId)) : [];
                throw new HTTPException(409, { message: `"${taken.name}" already exists${parent ? ` in ${parent.name}` : ''}. Choose a different name.` });
            }
            const created = (await resolveLabels(tx, CATALOG_OWNER_ID, [ref])).get(labelKey(ref.group, name))!;
            if (subjectId) await tx.update(labels).set({ parentId: subjectId }).where(eq(labels.id, created));
            return created;
        });
        return c.json({ id }, 201);
    })

    .patch(
        '/labels/:id',
        zValidator('param', idParam),
        zValidator('json', z.object({ name: labelName.optional(), subjectId: z.string().uuid().nullable().optional() })),
        async (c) => {
            const { id } = c.req.valid('param');
            const { name, subjectId } = c.req.valid('json');
            const label = await findLabel(id);
            if (subjectId !== undefined) {
                if (label.group !== 'topic') throw new HTTPException(400, { message: 'Only a topic can be put in a subject' });
                if (subjectId) await findSubject(db, subjectId);
                await db.update(labels).set({ parentId: subjectId }).where(eq(labels.id, id));
            }
            if (name) {
                const [taken] = await db
                    .select({ id: labels.id })
                    .from(labels)
                    .where(and(eq(labels.groupId, label.groupId), ne(labels.id, id), sql`lower(${labels.name}) = lower(${name})`));
                if (taken) throw new HTTPException(409, { message: `"${name}" already exists. Merge the two instead.` });
                await db.update(labels).set({ name }).where(eq(labels.id, id));
            }
            return c.json({ ok: true });
        },
    )

    /** Moves every question to the other label, then removes this one. */
    .post(
        '/labels/:id/merge',
        zValidator('param', idParam),
        zValidator('json', z.object({ intoId: z.string().uuid() })),
        async (c) => {
            const { id } = c.req.valid('param');
            const { intoId } = c.req.valid('json');
            const [from, into] = await Promise.all([findLabel(id), findLabel(intoId)]);
            if (id === intoId || from.groupId !== into.groupId) {
                throw new HTTPException(400, { message: 'Choose a different label from the same group' });
            }
            await db.transaction(async (tx) => {
                await tx.execute(sql`
                    INSERT INTO question_labels (question_id, label_id)
                    SELECT question_id, ${intoId}::uuid FROM question_labels WHERE label_id = ${id}
                    ON CONFLICT DO NOTHING
                `);
                await tx.update(labels).set({ parentId: intoId }).where(eq(labels.parentId, id));
                // Learners' saved tests that filter on the old label keep working.
                await tx.execute(sql`
                    UPDATE tests SET filter = jsonb_set(filter, '{labelIds}', (
                        SELECT jsonb_agg(DISTINCT CASE WHEN value = ${id}::text THEN ${intoId}::text ELSE value END)
                        FROM jsonb_array_elements_text(filter->'labelIds')
                    ))
                    WHERE filter->'labelIds' @> to_jsonb(${id}::text)
                `);
                await tx.delete(labels).where(eq(labels.id, id));
            });
            return c.json({ ok: true });
        },
    )

    .delete('/labels/:id', zValidator('param', idParam), async (c) => {
        const { id } = c.req.valid('param');
        await findLabel(id);
        await db.delete(labels).where(eq(labels.id, id));
        return c.json({ ok: true });
    })

    .delete('/labels/groups/:id', zValidator('param', idParam), async (c) => {
        const deleted = await db
            .delete(labelGroups)
            .where(and(eq(labelGroups.id, c.req.valid('param').id), eq(labelGroups.ownerId, CATALOG_OWNER_ID)))
            .returning({ id: labelGroups.id });
        if (!deleted.length) throw new HTTPException(404, { message: 'Label group not found' });
        return c.json({ ok: true });
    })

    /* ------------------------------------------------------------ tests */

    .get('/tests', async (c) => {
        const rows = await db
            .select({
                id: tests.id,
                title: tests.title,
                description: tests.description,
                config: tests.config,
                questionCount: testQuestionCount,
            })
            .from(tests)
            .where(eq(tests.ownerId, CATALOG_OWNER_ID))
            .orderBy(desc(tests.createdAt));
        return c.json({ tests: rows });
    })

    /* ---------------------------------------------------------- uploads */

    .get('/imports', async (c) => {
        const [rows, contents] = await Promise.all([
            db.select().from(imports).where(eq(imports.ownerId, CATALOG_OWNER_ID)).orderBy(desc(imports.createdAt)).limit(200),
            db
                .select({
                    importId: questions.importId,
                    questions: sql<number>`count(DISTINCT ${questions.id})::int`,
                    learners: sql<number>`count(DISTINCT ${reviewStates.ownerId})::int`,
                })
                .from(questions)
                .leftJoin(reviewStates, eq(reviewStates.questionId, questions.id))
                .where(and(shared, isNotNull(questions.importId)))
                .groupBy(questions.importId),
        ]);
        const byImport = new Map(contents.map((row) => [row.importId, row]));
        return c.json({
            imports: rows.map((row) => ({
                id: row.id,
                fileName: row.fileName,
                importedCount: row.importedCount,
                duplicateCount: row.duplicateCount,
                createdAt: row.createdAt,
                questionCount: byImport.get(row.id)?.questions ?? 0,
                learners: byImport.get(row.id)?.learners ?? 0,
            })),
        });
    })

    /** Takes back what an upload added. Questions that were there before it stay. */
    .delete('/imports/:id', zValidator('param', idParam), async (c) => {
        const { id } = c.req.valid('param');
        const removed = await db.transaction(async (tx) => {
            const [upload] = await tx
                .select({ id: imports.id })
                .from(imports)
                .where(and(eq(imports.id, id), eq(imports.ownerId, CATALOG_OWNER_ID)))
                .for('update');
            if (!upload) throw new HTTPException(404, { message: 'Upload not found' });

            const gone = await tx.delete(questions).where(and(shared, eq(questions.importId, id))).returning({ id: questions.id });

            // Everything an upload creates is written in one transaction, so it shares the upload's exact timestamp.
            const uploadedAt = sql`(SELECT created_at FROM imports WHERE id = ${id})`;
            await tx.delete(tests).where(and(eq(tests.ownerId, CATALOG_OWNER_ID), eq(tests.createdAt, uploadedAt)));
            await tx.delete(magazines).where(
                and(
                    eq(magazines.ownerId, CATALOG_OWNER_ID),
                    eq(magazines.createdAt, uploadedAt),
                    notExists(tx.select({ id: questions.id }).from(questions).where(eq(questions.magazineId, magazines.id))),
                    notExists(tx.select({ id: magazineFiles.id }).from(magazineFiles).where(eq(magazineFiles.magazineId, magazines.id))),
                ),
            );
            await tx.delete(labels).where(
                and(
                    eq(labels.ownerId, CATALOG_OWNER_ID),
                    eq(labels.createdAt, uploadedAt),
                    notExists(tx.select({ id: questionLabels.labelId }).from(questionLabels).where(eq(questionLabels.labelId, labels.id))),
                ),
            );
            await tx.delete(labelGroups).where(
                and(
                    eq(labelGroups.ownerId, CATALOG_OWNER_ID),
                    eq(labelGroups.createdAt, uploadedAt),
                    notExists(tx.select({ id: labels.id }).from(labels).where(eq(labels.groupId, labelGroups.id))),
                ),
            );
            await tx.delete(imports).where(eq(imports.id, id));
            return gone.length;
        });
        return c.json({ removed });
    });

async function findLabel(id: string, tx: Transaction | typeof db = db) {
    const [label] = await tx
        .select({ groupId: labels.groupId, group: sql<string>`lower(${labelGroups.name})` })
        .from(labels)
        .innerJoin(labelGroups, eq(labelGroups.id, labels.groupId))
        .where(and(eq(labels.id, id), eq(labels.ownerId, CATALOG_OWNER_ID)));
    if (!label) throw new HTTPException(404, { message: 'Label not found' });
    return label;
}

async function findSubject(tx: Transaction | typeof db, id: string) {
    if ((await findLabel(id, tx)).group !== 'subject') throw new HTTPException(404, { message: 'Subject not found' });
}
