import { and, eq, inArray, or, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import type { Transaction } from '@mantra/db';
import { imports, labelGroups, labels, questionLabels, questions } from '@mantra/db';
import { LIMITS, type GsPlan, type GsQuestion } from '@mantra/shared';
import { CATALOG_OWNER_ID } from './catalog.ts';
import { chunk, hashQuestion } from './questions.ts';

/** What uploading these would do. */
export async function planGsImport(tx: Transaction, input: GsQuestion[]) {
    const rows = input.map((question) => ({ question, hash: hashQuestion(question) }));
    const here = (
        await Promise.all(
            chunk(rows, LIMITS.importChunkSize).map((batch) =>
                tx
                    .select({ id: questions.id, code: questions.code, hash: questions.contentHash })
                    .from(questions)
                    .where(
                        and(
                            eq(questions.ownerId, CATALOG_OWNER_ID),
                            or(
                                inArray(questions.code, batch.map(({ question }) => question.code)),
                                inArray(questions.contentHash, batch.map(({ hash }) => hash)),
                            ),
                        ),
                    ),
            ),
        )
    ).flat();
    const codes = new Set(here.map(({ code }) => code));
    const byHash = new Map(here.map((row) => [row.hash, row]));

    const plan: GsPlan = { added: 0, updated: 0, skipped: [] };
    const seen = new Set<string>();
    const ready = rows.filter(({ question: { code }, hash }) => {
        const twin = byHash.get(hash);
        if (twin && twin.code !== code) {
            plan.skipped.push({
                code,
                message: `The same question is already here${twin.code ? ` as ${twin.code}` : ', without an ID. Edit it to give it this one'}`,
            });
            return false;
        }
        if (seen.has(code) || seen.has(hash)) {
            plan.skipped.push({ code, message: 'This is in the file twice' });
            return false;
        }
        seen.add(code).add(hash);
        if (codes.has(code)) plan.updated += 1;
        else plan.added += 1;
        return true;
    });
    return { plan, ready };
}

/** Adds the new questions and replaces the ones whose ID is already here. Their history, and whether they are hidden, stay. */
export async function saveGsImport(tx: Transaction, fileName: string, input: GsQuestion[]) {
    const { plan, ready } = await planGsImport(tx, input);
    const labelIdOf = await subjectLabels(tx);
    const labelled = ready.map(({ question, hash }) => ({ question, hash, labelIds: labelIdOf(question) }));

    const [upload] = await tx
        .insert(imports)
        .values({
            ownerId: CATALOG_OWNER_ID,
            fileName,
            status: 'completed',
            rowCount: input.length,
            importedCount: plan.added,
            duplicateCount: plan.updated,
            skippedCount: plan.skipped.length,
        })
        .returning({ id: imports.id });

    for (const batch of chunk(labelled, LIMITS.importChunkSize)) {
        const saved = await tx
            .insert(questions)
            .values(
                batch.map(({ question, hash }) => ({
                    ownerId: CATALOG_OWNER_ID,
                    importId: upload!.id,
                    code: question.code,
                    stem: question.stem,
                    options: question.options,
                    correctKey: question.correctKey,
                    explanation: question.explanation ?? null,
                    difficulty: question.difficulty,
                    questionType: question.questionType,
                    pyqExam: question.pyqExam ?? null,
                    pyqYear: question.pyqYear ?? null,
                    keepOptionOrder: question.keepOptionOrder,
                    contentHash: hash,
                })),
            )
            .onConflictDoUpdate({
                target: [questions.ownerId, questions.code],
                set: {
                    stem: sql`excluded.stem`,
                    options: sql`excluded.options`,
                    correctKey: sql`excluded.correct_key`,
                    explanation: sql`excluded.explanation`,
                    difficulty: sql`excluded.difficulty`,
                    questionType: sql`excluded.question_type`,
                    pyqExam: sql`excluded.pyq_exam`,
                    pyqYear: sql`excluded.pyq_year`,
                    keepOptionOrder: sql`excluded.keep_option_order`,
                    contentHash: sql`excluded.content_hash`,
                    updatedAt: sql`now()`,
                },
            })
            .returning({ id: questions.id, code: questions.code });

        const idByCode = new Map(saved.map(({ id, code }) => [code, id]));
        await tx.delete(questionLabels).where(
            and(
                inArray(questionLabels.questionId, saved.map(({ id }) => id)),
                inArray(
                    questionLabels.labelId,
                    tx
                        .select({ id: labels.id })
                        .from(labels)
                        .innerJoin(labelGroups, eq(labelGroups.id, labels.groupId))
                        .where(sql`lower(${labelGroups.name}) IN ('subject', 'topic')`),
                ),
            ),
        );
        await tx
            .insert(questionLabels)
            .values(batch.flatMap(({ question, labelIds }) => labelIds.map((labelId) => ({ questionId: idByCode.get(question.code)!, labelId }))));
    }
    return { importId: upload!.id, ...plan };
}

/** Looks up a question's subject and sub-section. They were on the list when the file was read, but may have changed since. */
async function subjectLabels(tx: Transaction) {
    const rows = await tx
        .select({ id: labels.id, name: labels.name, parentId: labels.parentId, group: sql<string>`lower(${labelGroups.name})` })
        .from(labels)
        .innerJoin(labelGroups, eq(labelGroups.id, labels.groupId))
        .where(eq(labels.ownerId, CATALOG_OWNER_ID));
    return ({ subject, section }: GsQuestion) => {
        const parent = rows.find(({ group, name }) => group === 'subject' && name === subject);
        const child = section && rows.find(({ group, name, parentId }) => group === 'topic' && name === section && parentId === parent?.id);
        if (!parent || (section && !child)) {
            throw new HTTPException(409, {
                message: `${section && parent ? `${section} is not in ${subject}` : `${subject} is not on the subject list`} any more. Choose the file again.`,
            });
        }
        return child ? [parent.id, child.id] : [parent.id];
    };
}
