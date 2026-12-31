import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { LIMITS, MAGAZINE_FILE_TYPES, type MagazineFileInput } from '@mantra/shared';
import { api } from '@/lib/api';
import type { MagazineFile } from '@/lib/types';
import { Button, LoadError, Progress } from '@/components/ui';
import { SureButtons, useAdminAction } from './shared';

const isAllowed = (type: string): type is MagazineFileInput['type'] => (MAGAZINE_FILE_TYPES as readonly string[]).includes(type);

export function MagazineFiles({ magazineId }: { magazineId: string }) {
    const queryClient = useQueryClient();
    const picker = useRef<HTMLInputElement>(null);
    const [sending, setSending] = useState<{ id?: string; name: string; percent: number } | null>(null);
    const [deleting, setDeleting] = useState<MagazineFile | null>(null);
    const files = useQuery({ queryKey: ['magazines', magazineId, 'files'], queryFn: () => api.magazines.files(magazineId) });
    const remove = useAdminAction(({ id }: MagazineFile) => api.admin.removeFile(id), ({ name }) => `${name} deleted`);

    const add = async (chosen: File) => {
        const { name, type, size } = chosen;
        if (!isAllowed(type)) return void toast.error('Choose a PDF, JPG, PNG or WebP file');
        if (size > LIMITS.magazineFileMaxBytes) return void toast.error('Files can be up to 50 MB');
        if (!size) return void toast.error('That file is empty');

        setSending({ name, percent: 0 });
        try {
            const { file, uploadUrl } = await api.admin.addFile(magazineId, { name: name.slice(-200), type, sizeBytes: size });
            await send(uploadUrl, chosen, (percent) => setSending({ id: file.id, name, percent }));
            await api.admin.finishFile(file.id);
            toast.success(`${name} added`);
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Could not upload the file');
        } finally {
            setSending(null);
            void queryClient.invalidateQueries({ queryKey: ['magazines'] });
        }
    };

    return (
        <div>
            <h3 className="font-semibold">Files to read</h3>
            {files.isError && <LoadError compact inside title="Could not load the files" error={files.error} onRetry={() => void files.refetch()} />}
            <ul className="divide-y divide-line">
                {files.data?.files.map((file) => (
                    <li key={file.id} className="flex items-center gap-3">
                        <span className="min-w-0 flex-1 truncate">{file.name}</span>
                        <span className="num shrink-0 text-sm text-ink-muted">
                            {file.ready ? fileSize(file.sizeBytes) : file.id === sending?.id ? 'Uploading' : 'Not finished'}
                        </span>
                        <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={remove.isPending || Boolean(sending)}
                            aria-label={`Delete ${file.name}`}
                            className="text-bad"
                            onClick={() => setDeleting(file)}
                        >
                            Delete
                        </Button>
                    </li>
                ))}
            </ul>
            {deleting && (
                <div role="alert" className="my-2 space-y-3 border-y border-line py-3">
                    <p>Delete {deleting.name}? Learners will no longer be able to read it.</p>
                    <SureButtons
                        action="Delete file"
                        no="Keep it"
                        busy={remove.isPending}
                        onYes={() => remove.mutate(deleting, { onSettled: () => setDeleting(null) })}
                        onNo={() => setDeleting(null)}
                    />
                </div>
            )}
            {sending && (
                <div className="py-2" role="status">
                    <p className="mb-1.5 flex gap-3">
                        <span className="min-w-0 flex-1 truncate">{sending.name}</span>
                        <span className="num text-sm text-ink-muted">{sending.percent}%</span>
                    </p>
                    <Progress value={sending.percent / 100} />
                </div>
            )}
            <input
                ref={picker}
                type="file"
                hidden
                accept={MAGAZINE_FILE_TYPES.join(',')}
                onChange={(event) => {
                    const [chosen] = event.target.files ?? [];
                    // So choosing the same file again after a failure still counts as a change.
                    event.target.value = '';
                    if (chosen) void add(chosen);
                }}
            />
            <Button type="button" size="sm" variant="secondary" className="mt-2" disabled={Boolean(sending)} onClick={() => picker.current?.click()}>
                Add a PDF or image
            </Button>
            <p className="mt-1.5 text-sm text-ink-muted">PDF, JPG, PNG or WebP, up to 50 MB. Only add what you have permission to share.</p>
        </div>
    );
}

/** `fetch` cannot report upload progress. */
function send(url: string, file: File, onPercent: (percent: number) => void): Promise<void> {
    return new Promise((resolve, reject) => {
        const failed = () => reject(new Error('The upload was interrupted. Check your internet and try again.'));
        const request = new XMLHttpRequest();
        request.open('PUT', url);
        request.setRequestHeader('Content-Type', file.type);
        request.upload.onprogress = (event) => onPercent(Math.round((event.loaded / event.total) * 100));
        request.onload = () => (request.status < 300 ? resolve() : failed());
        request.onerror = failed;
        request.send(file);
    });
}

function fileSize(bytes: number): string {
    return bytes < 100_000 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
