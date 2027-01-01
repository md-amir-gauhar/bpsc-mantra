import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { LIMITS, parseGsTable } from '@mantra/shared';
import { api } from '@/lib/api';
import { plural } from '@/lib/utils';
import { TableSkeleton } from '@/components/Skeletons';
import { Button, Ledger, LoadError, Section } from '@/components/ui';
import { AdminPage, useAdminAction } from './shared';
import { subjectsIn } from './subjects';
import { failedRows, UploadPreview } from './UploadPreview';

export interface GsFile {
    name: string;
    table: string[][];
}

/** A General Studies CSV: every row is checked, then saved by its question ID. */
export function GsUpload({ file, onClose }: { file: GsFile; onClose: () => void }) {
    const navigate = useNavigate();
    // The list may have changed on another screen since it was last loaded.
    const labels = useQuery({ queryKey: ['labels'], queryFn: api.labels.tree, staleTime: 0 });
    const summary = useMemo(
        () =>
            labels.data &&
            parseGsTable(
                file.table,
                subjectsIn(labels.data.groups).map(({ name, sections }) => ({ name, sections: sections.map((section) => section.name) })),
            ),
        [labels.data, file],
    );
    const valid = summary?.valid ?? [];
    const tooBig = useMemo(() => new Blob([JSON.stringify(summary?.valid ?? [])]).size > LIMITS.requestMaxBytes, [summary]);

    const check = useQuery({
        queryKey: ['admin', 'gs-check', file.name, valid],
        queryFn: () => api.imports.checkGs(file.name, valid),
        enabled: valid.length > 0 && !tooBig,
        gcTime: 0,
    });
    const plan = check.data;
    const save = useAdminAction(
        () => api.imports.commitGs(file.name, valid),
        () => 'Questions saved',
        () => navigate('/admin/questions'),
    );

    const error = labels.error ?? check.error;
    const failed = summary ? failedRows(summary) : 0;

    return (
        <AdminPage
            title="Upload General Studies"
            note={<span className="break-all">{file.name}</span>}
            action={
                <Button variant="secondary" onClick={onClose}>
                    Choose another file
                </Button>
            }
        >
            {error ? (
                <LoadError
                    title="Could not check this file"
                    error={error}
                    onRetry={() => void (labels.error ? labels.refetch() : check.refetch())}
                />
            ) : !summary || (valid.length > 0 && !tooBig && !plan) ? (
                <TableSkeleton rows={6} />
            ) : (
                <>
                    <UploadPreview summary={summary} />
                    {tooBig && (
                        <p role="alert" className="text-bad">
                            This file holds too much text to save at once. Split it into two files and upload them one after the other.
                        </p>
                    )}

                    {plan && (
                        <Section title="What will be saved" className="max-w-[640px]">
                            <Ledger
                                rows={[
                                    { label: 'New questions', value: plan.added },
                                    { label: 'Updated, because the ID is already here', value: plan.updated },
                                    { label: 'Already here under another ID, left out', value: plan.skipped.length },
                                    { label: 'Rows with errors, left out', value: failed, tone: failed ? 'bad' : undefined },
                                ]}
                            />
                            {plan.skipped.length > 0 && (
                                <ul tabIndex={0} aria-label="Questions already here" className="mt-4 max-h-72 divide-y overflow-y-auto border-t">
                                    {plan.skipped.map(({ code, message }) => (
                                        <li key={code} className="py-2">
                                            <b className="num">{code}</b> {message}
                                        </li>
                                    ))}
                                </ul>
                            )}
                            {plan.updated > 0 && (
                                <p className="mt-4 text-ink-muted">
                                    Updating replaces a question everywhere. Undoing the upload later removes only the new ones.
                                </p>
                            )}
                            <Button
                                className="mt-4"
                                loading={save.isPending}
                                disabled={!(plan.added + plan.updated)}
                                onClick={() => save.mutate(undefined)}
                            >
                                Save {plural(plan.added + plan.updated, 'question')}
                            </Button>
                        </Section>
                    )}
                </>
            )}
        </AdminPage>
    );
}
