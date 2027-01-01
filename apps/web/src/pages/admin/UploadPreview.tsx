import type { RowIssue } from '@mantra/shared';
import { cn, langOf, plural } from '@/lib/utils';
import { Section } from '@/components/ui';

interface Summary {
    valid: unknown[];
    errorCount: number;
    warningCount: number;
    rows: {
        rowNumber: number;
        question: { stem: string; options: { key: string; text: string }[]; correctKey: string } | null;
        errors: RowIssue[];
        warnings: RowIssue[];
    }[];
}

/** Long lists of the same mistake do not need every line. */
const SHOWN = 200;

export const failedRows = ({ rows }: Pick<Summary, 'rows'>) => rows.filter((row) => row.errors.length).length;

/** What a CSV holds and what is wrong with it, before anything is saved. */
export function UploadPreview({ summary }: { summary: Summary }) {
    const issues = summary.rows.flatMap((row) => [
        ...row.errors.map((issue) => ({ ...issue, level: 'Error' as const })),
        ...row.warnings.map((issue) => ({ ...issue, level: 'Check' as const })),
    ]);

    return (
        <Section title="Preview">
            <p className="mb-3 text-ink-muted">
                {summary.valid.length} ready, {plural(summary.errorCount, 'error')}, {plural(summary.warningCount, 'warning')}. The first
                three questions:
            </p>
            <div className="grid gap-x-8 lg:grid-cols-3">
                {summary.rows.flatMap(({ question, rowNumber }) => (question ? [{ question, rowNumber }] : [])).slice(0, 3).map(({ question, rowNumber }) => (
                    <div key={rowNumber} className="py-3">
                        <p className="whitespace-pre-line font-semibold leading-snug" lang={langOf(question.stem)}>
                            {question.stem}
                        </p>
                        <ul className="mt-1.5">
                            {question.options.map((option) => {
                                const right = option.key === question.correctKey;
                                return (
                                    <li key={option.key} className={cn('flex gap-2', right ? 'font-semibold text-good' : 'text-ink-muted')}>
                                        <span>{option.key}</span>
                                        <span lang={langOf(option.text)}>
                                            {option.text}
                                            {right && ' (right answer)'}
                                        </span>
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                ))}
            </div>

            {issues.length > 0 && (
                <ul tabIndex={0} aria-label="Problems in the file" className="max-h-72 divide-y overflow-y-auto border-t">
                    {issues.slice(0, SHOWN).map((issue, index) => (
                        <li key={index} className="flex gap-3 py-2">
                            <span className={cn('w-12 shrink-0 font-semibold', issue.level === 'Error' ? 'text-bad' : 'text-ink')}>
                                {issue.level}
                            </span>
                            <span className="num shrink-0 text-ink-muted">Row {issue.rowNumber}</span>
                            <span>{issue.message}</span>
                        </li>
                    ))}
                    {issues.length > SHOWN && (
                        <li className="py-2 text-ink-muted">And {issues.length - SHOWN} more. Fix these and choose the file again.</li>
                    )}
                </ul>
            )}
        </Section>
    );
}
