import { zValidator } from '@hono/zod-validator';
import { desc, eq, sql } from 'drizzle-orm';
import { imports, questionLabels, questions, testQuestions, tests } from '@mantra/db';
import { DEFAULT_TEST_CONFIG, LIMITS, gsImportSchema, importCommitSchema } from '@mantra/shared';
import { db } from '../db.ts';
import { labelKey, parseLabelRef, resolveLabels, type LabelRef } from '../lib/labels.ts';
import { planGsImport, saveGsImport } from '../lib/gs-import.ts';
import { chunk, hashQuestion } from '../lib/questions.ts';
import { monthLabel, resolveImportMagazine } from '../lib/magazines.ts';
import { router } from '../router.ts';
import { requireAdmin } from '../auth.ts';
import { CATALOG_OWNER_ID, visibleContent } from '../lib/catalog.ts';

export const importsRoute = router()
    .get('/', async (c) => {
        const rows = await db
            .select()
            .from(imports)
            .where(visibleContent(imports.ownerId, c.get('user').id))
            .orderBy(desc(imports.createdAt))
            .limit(50);
        return c.json({ imports: rows });
    })

    /**
     * Commits an already-parsed and user-approved CSV. Parsing happens in the
     * browser so the preview the user signs off on is exactly what lands here.
     */
    .post('/', requireAdmin, zValidator('json', importCommitSchema), async (c) => {
        const ownerId = CATALOG_OWNER_ID;
        const body = c.req.valid('json');

        const result = await db.transaction(async (tx) => {
            const [importRow] = await tx
                .insert(imports)
                .values({
                    ownerId,
                    fileName: body.fileName,
                    status: 'pending',
                    rowCount: body.questions.length,
                    mapping: {},
                })
                .returning();

            if (!importRow) throw new Error('Could not create import');

            const magazine = await resolveImportMagazine(tx, ownerId, body);

            // Dedupe within the payload before touching the database.
            const seen = new Set<string>();
            const prepared = body.questions.flatMap((question) => {
                const hash = hashQuestion(question);
                if (seen.has(hash)) return [];
                seen.add(hash);
                return [{ question, hash }];
            });

            const idByHash = new Map<string, string>();
            let insertedCount = 0;

            for (const batch of chunk(prepared, LIMITS.importChunkSize)) {
                const rows = await tx
                    .insert(questions)
                    .values(
                        batch.map(({ question, hash }) => ({
                            ownerId,
                            importId: importRow.id,
                            magazineId: magazine?.id ?? null,
                            stem: question.stem,
                            options: question.options,
                            correctKey: question.correctKey,
                            explanation: question.explanation ?? null,
                            sourceRef: question.sourceRef ?? null,
                            difficulty: question.difficulty ?? null,
                            contentHash: hash,
                        })),
                    )
                    .onConflictDoUpdate({
                        target: [questions.ownerId, questions.contentHash],
                        // Touch the row so we can read its id back; review history survives.
                        // Attach a magazine only if the existing question has none.
                        // The rest fills blanks the same way; it never overwrites.
                        set: {
                            updatedAt: sql`now()`,
                            magazineId: magazine
                                ? sql`COALESCE(${questions.magazineId}, ${magazine.id}::uuid)`
                                : sql`${questions.magazineId}`,
                            explanation: sql`COALESCE(${questions.explanation}, excluded.explanation)`,
                            sourceRef: sql`COALESCE(${questions.sourceRef}, excluded.source_ref)`,
                            difficulty: sql`COALESCE(${questions.difficulty}, excluded.difficulty)`,
                        },
                    })
                    .returning({
                        id: questions.id,
                        contentHash: questions.contentHash,
                        isNew: sql<boolean>`(xmax = 0)`,
                    });

                for (const row of rows) {
                    idByHash.set(row.contentHash, row.id);
                    if (row.isNew) insertedCount += 1;
                }
            }

            const refs: LabelRef[] = [];
            const bulkRefs = body.applyLabels
                .map(parseLabelRef)
                .filter((r): r is LabelRef => r !== null);
            refs.push(...bulkRefs);

            if (magazine) {
                const month = parseLabelRef(monthLabel(magazine.month, magazine.year));
                if (month) refs.push(month);
            }

            for (const { question } of prepared) {
                for (const [group, value] of Object.entries(question.labels)) {
                    if (body.labelGroups.length && !body.labelGroups.includes(group)) continue;
                    refs.push({ group, name: value });
                }
            }

            const labelIds = await resolveLabels(tx, ownerId, refs);

            const links: { questionId: string; labelId: string }[] = [];
            for (const { question, hash } of prepared) {
                const questionId = idByHash.get(hash);
                if (!questionId) continue;

                for (const ref of bulkRefs) {
                    const labelId = labelIds.get(labelKey(ref.group, ref.name));
                    if (labelId) links.push({ questionId, labelId });
                }
                if (magazine) {
                    const month = parseLabelRef(monthLabel(magazine.month, magazine.year));
                    if (month) {
                        const labelId = labelIds.get(labelKey(month.group, month.name));
                        if (labelId) links.push({ questionId, labelId });
                    }
                }
                for (const [group, value] of Object.entries(question.labels)) {
                    if (body.labelGroups.length && !body.labelGroups.includes(group)) continue;
                    const labelId = labelIds.get(labelKey(group, value));
                    if (labelId) links.push({ questionId, labelId });
                }
            }

            for (const batch of chunk(links, LIMITS.importChunkSize)) {
                await tx.insert(questionLabels).values(batch).onConflictDoNothing();
            }

            const questionIds = [...idByHash.values()].slice(0, LIMITS.maxQuestionsPerTest);
            let createdTest: { id: string; title: string } | null = null;

            if (body.testTitle) {
                const [test] = await tx
                    .insert(tests)
                    .values({
                        ownerId,
                        title: body.testTitle,
                        description: `Imported from ${body.fileName}`,
                        kind: 'static',
                        config: {
                            ...DEFAULT_TEST_CONFIG,
                            durationMinutes: Math.max(5, Math.round(questionIds.length * 0.75)),
                        },
                        questionCount: questionIds.length,
                    })
                    .returning({ id: tests.id, title: tests.title });

                if (test) {
                    createdTest = test;
                    const ordered = questionIds.map((questionId, position) => ({ testId: test.id, questionId, position }));
                    for (const batch of chunk(ordered, LIMITS.importChunkSize)) {
                        await tx.insert(testQuestions).values(batch).onConflictDoNothing();
                    }
                }
            }

            await tx
                .update(imports)
                .set({
                    status: 'completed',
                    importedCount: insertedCount,
                    duplicateCount: prepared.length - insertedCount,
                    skippedCount: body.questions.length - prepared.length,
                })
                .where(eq(imports.id, importRow.id));

            return {
                importId: importRow.id,
                total: body.questions.length,
                imported: insertedCount,
                duplicates: prepared.length - insertedCount,
                test: createdTest,
                magazine: magazine
                    ? { id: magazine.id, title: magazine.title, month: magazine.month, year: magazine.year }
                    : null,
            };
        });

        return c.json(result, 201);
    })

    /** General Studies questions. Each has the admin's own ID, so uploading one again updates it. */
    .post('/gs', requireAdmin, zValidator('json', gsImportSchema), async (c) => {
        const { fileName, questions: input, check } = c.req.valid('json');
        if (check) return c.json((await db.transaction((tx) => planGsImport(tx, input))).plan);
        return c.json(await db.transaction((tx) => saveGsImport(tx, fileName, input)), 201);
    });
