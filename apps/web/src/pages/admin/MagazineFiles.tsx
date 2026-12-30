import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { LIMITS, MAGAZINE_FILE_TYPES, type MagazineFileInput } from '@mantra/shared';
import { api } from '@/lib/api';
import type { MagazineFile } from '@/lib/types';
import { Button, Label, Progress } from '@/components/ui';
import { useAdminAction } from './shared';

const isAllowed = (type: string): type is MagazineFileInput['type'] => (MAGAZINE_FILE_TYPES as readonly string[]).includes(type);

export function MagazineFiles({ magazineId }: { magazineId: string }) {
    const queryClient = useQueryClient();
    const picker = useRef<HTMLInputElement>(null);
    const [sending, setSending] = useState<{ id?: string; name: string; percent: number } | null>(null);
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
            <Label>Files to read</Label>
            {files.isError && <p className="text-[13px] text-bad">{files.error.message}</p>}
            <ul className="divide-y divide-line-soft">
                {files.data?.files.map((file) => (
                    <li key={file.id} className="flex items-center gap-3 py-2 text-sm">
                        <span className="min-w-0 flex-1 truncate">{file.name}</span>
                        <span className="num shrink-0 text-[12px] text-ink-faint">
                            {file.ready ? fileSize(file.sizeBytes) : file.id === sending?.id ? 'Uploading' : 'Not finished'}
                        </span>
                        <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={remove.isPending || Boolean(sending)}
                            aria-label={`Delete ${file.name}`}
                            onClick={() => {
                                if (confirm(`Delete "${file.name}"? Learners will no longer be able to read it.`)) remove.mutate(file);
                            }}
                        >
                            Delete
                        </Button>
                    </li>
                ))}
            </ul>
            {sending && (
                <div className="py-2 text-sm" role="status">
                    <p className="mb-1.5 flex gap-3">
                        <span className="min-w-0 flex-1 truncate">{sending.name}</span>
                        <span className="num text-[12px] text-ink-faint">{sending.percent}%</span>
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
            <Button type="button" size="sm" variant="outline" className="mt-2" disabled={Boolean(sending)} onClick={() => picker.current?.click()}>
                <Plus className="h-4 w-4" /> Add PDF or image
            </Button>
            <p className="mt-1.5 text-[12px] text-ink-faint">PDF, JPG, PNG or WebP, up to 50 MB. Only add what you have permission to share.</p>
        </div>
    );
}

/** `fetch` cannot report upload progress. */
function send(url: string, file: File, onPercent: (percent: number) => void): Promise<void> {
    return new Promise((resolve, reject) => {
        const failed = () => reject(new Error('The upload was interrupted. Check your connection and try again.'));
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
