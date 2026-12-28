import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { AdminUpload } from '@/lib/types';
import { plural } from '@/lib/utils';
import { Button, Card } from '@/components/ui';
import { shortDate, useAdminAction } from './shared';

export function PastUploads() {
    const { data, error } = useQuery({ queryKey: ['admin', 'uploads'], queryFn: api.admin.uploads });
    const undo = useAdminAction(({ id }: AdminUpload) => api.admin.undoUpload(id), ({ fileName }) => `${fileName} undone`);

    if (error) return <p role="alert" className="mt-5 text-sm text-bad">Could not load past uploads. {error.message}</p>;
    if (!data?.imports.length) return null;

    return (
        <section className="mt-6">
            <h2 className="mb-3 text-[15px] font-semibold text-navy">Past uploads</h2>
            <Card className="divide-y divide-line-soft">
                {data.imports.map((upload) => (
                    <div key={upload.id} className="flex flex-wrap items-center justify-between gap-3 p-4 lg:px-5">
                        <div className="min-w-0">
                            <p className="break-all text-sm font-semibold">{upload.fileName}</p>
                            <p className="mt-0.5 text-[13px] text-ink-muted">
                                {shortDate(upload.createdAt)}. {upload.importedCount} added
                                {upload.duplicateCount > 0 && `, ${upload.duplicateCount} already here`}
                                {upload.questionCount !== upload.importedCount && `, ${upload.questionCount} left now`}
                            </p>
                        </div>
                        <div className="flex gap-2">
                            {upload.questionCount > 0 && (
                                <Link
                                    to={`/admin/questions?importId=${upload.id}`}
                                    className="inline-flex h-9 items-center rounded-lg px-3 text-[13px] font-semibold text-brand hover:underline"
                                >
                                    See questions
                                </Link>
                            )}
                            <Button
                                variant="danger"
                                size="sm"
                                aria-label={`Undo ${upload.fileName}`}
                                disabled={undo.isPending}
                                onClick={() => {
                                    const answers = upload.learners
                                        ? ` ${plural(upload.learners, 'learner')} answered some of them, and those answers are deleted too.`
                                        : '';
                                    if (confirm(
                                        `Undo "${upload.fileName}"? This deletes the ${plural(upload.questionCount, 'question')} it added and its test.${answers} Questions that were already here stay. This cannot be undone.`,
                                    )) undo.mutate(upload);
                                }}
                            >
                                Undo
                            </Button>
                        </div>
                    </div>
                ))}
            </Card>
        </section>
    );
}
