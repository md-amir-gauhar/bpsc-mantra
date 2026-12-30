import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { api } from '@/lib/api';
import { PdfReader } from '@/components/PdfReader';
import { ReaderBar } from '@/components/ReaderBar';
import { Button, EmptyState, LoadError } from '@/components/ui';

export function ReadPage() {
    const { id = '' } = useParams();
    const [failure, setFailure] = useState<string | null>(null);
    // Links expire, so each opening asks for a new one. A new link reloads the file, so never do it in the background.
    const opened = useQuery({
        queryKey: ['read', id],
        queryFn: () => api.magazines.openFile(id),
        staleTime: Infinity,
        gcTime: 0,
        refetchOnReconnect: false,
    });
    const savePage = useSavedPage(id);

    return (
        <main className="flex h-dvh flex-col bg-raised">
            <header className="flex h-14 shrink-0 items-center gap-1 border-b border-line bg-surface pl-1 pr-4">
                <Link
                    to="/practice/current-affairs"
                    aria-label="Back to current affairs"
                    className="grid h-11 w-11 shrink-0 place-items-center rounded hover:bg-raised"
                >
                    <ArrowLeft className="h-5 w-5" />
                </Link>
                <h1 className="truncate font-semibold">{opened.data?.file.name}</h1>
            </header>
            {failure || opened.isError ? (
                <div className="p-4 lg:p-12">
                    {failure ? (
                        <EmptyState
                            title="Could not open this file"
                            description={failure}
                            action={
                                <Button
                                    variant="secondary"
                                    loading={opened.isFetching}
                                    onClick={() => void opened.refetch().then(({ isSuccess }) => isSuccess && setFailure(null))}
                                >
                                    Try again
                                </Button>
                            }
                        />
                    ) : (
                        <LoadError title="Could not open this file" error={opened.error} onRetry={() => void opened.refetch()} />
                    )}
                </div>
            ) : !opened.data ? (
                <p className="grid flex-1 place-items-center text-ink-muted" role="status">
                    Opening…
                </p>
            ) : opened.data.file.type === 'application/pdf' ? (
                <PdfReader url={opened.data.url} startPage={opened.data.file.page} onPage={savePage} onError={setFailure} />
            ) : (
                <ImageReader url={opened.data.url} name={opened.data.file.name} onError={() => setFailure('It could not be loaded. Check your internet, then try again.')} />
            )}
        </main>
    );
}

/** Saves a second after the learner stops turning pages, or when they leave. */
function useSavedPage(id: string) {
    const pending = useRef<{ page: number; timer: number } | null>(null);
    const save = useCallback(() => {
        if (!pending.current) return;
        clearTimeout(pending.current.timer);
        // Losing a place is not worth interrupting someone who is reading.
        api.magazines.savePage(id, pending.current.page).catch(() => {});
        pending.current = null;
    }, [id]);
    useEffect(() => save, [save]);

    return useCallback(
        (page: number) => {
            clearTimeout(pending.current?.timer);
            pending.current = { page, timer: window.setTimeout(save, 1000) };
        },
        [save],
    );
}

function ImageReader({ url, name, onError }: { url: string; name: string; onError: () => void }) {
    const [zoom, setZoom] = useState(1);
    return (
        <div className="relative flex-1">
            <div className="absolute inset-0 overflow-auto p-3 pb-20">
                <img src={url} alt={name} onError={onError} style={{ width: `calc(min(100%, 56rem) * ${zoom})` }} className="mx-auto max-w-none" />
            </div>
            <ReaderBar onZoomIn={() => setZoom((now) => Math.min(4, now * 1.25))} onZoomOut={() => setZoom((now) => Math.max(0.25, now / 1.25))} />
        </div>
    );
}
