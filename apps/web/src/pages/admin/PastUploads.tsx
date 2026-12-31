import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { AdminUpload } from '@/lib/types';
import { plural } from '@/lib/utils';
import { Button, buttonClass, LoadError, RowText, Section } from '@/components/ui';
import { shortDate, useAdminAction, useAsk } from './shared';

export function PastUploads() {
    const { data, error, refetch } = useQuery({ queryKey: ['admin', 'uploads'], queryFn: api.admin.uploads });
    const undo = useAdminAction(({ id }: AdminUpload) => api.admin.undoUpload(id), ({ fileName }) => `${fileName} undone`);

    const { ask, dialog } = useAsk();

    if (error) return <LoadError compact title="Could not load past uploads" error={error} onRetry={() => void refetch()} />;
    if (!data?.imports.length) return null;

    const askUndo = (upload: AdminUpload) => {
        const answers = upload.learners
            ? ` ${plural(upload.learners, 'learner')} answered some of them, and those answers are deleted too.`
            : '';
        ask({
            title: 'Undo this upload?',
            description: `This deletes the ${plural(upload.questionCount, 'question')} that ${upload.fileName} added, and its test.${answers} Questions that were already here stay. This cannot be undone.`,
            action: 'Undo upload',
            run: () => undo.mutate(upload),
        });
    };

    return (
        <Section rows title="Past uploads">
            <ul className="divide-y">
                {data.imports.map((upload) => (
                    <li
                        key={upload.id}
                        className="flex flex-wrap items-center justify-between gap-x-6 px-4 py-2"
                    >
                        <RowText
                            title={<span className="break-all">{upload.fileName}</span>}
                            note={
                                <>
                                    {shortDate(upload.createdAt)}. {upload.importedCount} added
                                    {upload.duplicateCount > 0 && `, ${upload.duplicateCount} already here`}
                                    {upload.questionCount !== upload.importedCount && `, ${upload.questionCount} left now`}
                                </>
                            }
                        />
                        <div className="-ml-3 flex">
                            {upload.questionCount > 0 && (
                                <Link
                                    to={`/admin/questions?importId=${upload.id}`}
                                    className={buttonClass({ variant: 'ghost', size: 'sm' })}
                                >
                                    See questions
                                </Link>
                            )}
                            <Button
                                variant="ghost"
                                size="sm"
                                className="text-bad"
                                aria-label={`Undo ${upload.fileName}`}
                                disabled={undo.isPending}
                                onClick={() => askUndo(upload)}
                            >
                                Undo
                            </Button>
                        </div>
                    </li>
                ))}
            </ul>
            {dialog}
        </Section>
    );
}
