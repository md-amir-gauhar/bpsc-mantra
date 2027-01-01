import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api';
import { freeTry, useMe } from '@/lib/useMe';
import { cn } from '@/lib/utils';
import { PdfReader } from '@/components/PdfReader';
import { PlanNote } from '@/components/PlanOnly';
import { ReaderBar } from '@/components/ReaderBar';
import { PageSheet } from '@/components/Skeletons';
import { Button, Card, EmptyState, linkClass, LoadError } from '@/components/ui';

export function ReadPage() {
    const { id = '' } = useParams();
    const [failure, setFailure] = useState<string | null>(null);
    // Links expire, so each opening asks for a new one. A new link reloads the file, so never do it in the background.
    const opened = useQuery({
        queryKey: ['read', id],
        queryFn: () => api.magazines.openFile(id),
        staleTime: Infinity,
        gcTime: 0,
        refetchOnReconnect: ({ state }) => state.status === 'error',
    });
    const savePage = useSavedPage(id);
    // Known before the file opens when they came from its month.
    const from = useLocation().state as { name?: string } | null;
    const name = opened.data?.file.name ?? from?.name;

    return (
        <main className="flex h-dvh flex-col bg-raised">
            <header className="flex h-14 shrink-0 items-center gap-1 border-b bg-surface pl-1 pr-4">
                <Link
                    to="/practice/current-affairs"
                    aria-label="Back to current affairs"
                    className="grid size-12 shrink-0 place-items-center rounded-control hover:bg-raised"
                >
                    <ArrowLeft className="h-5 w-5" />
                </Link>
                <h1 className="truncate font-semibold">{name ?? 'Current affairs'}</h1>
            </header>
            {opened.error instanceof ApiError && opened.error.status === 402 ? (
                <NotInPlan id={id} onChosen={() => opened.refetch()} />
            ) : failure || opened.isError ? (
                <div className="p-4 lg:p-12">
                    {failure ? (
                        <EmptyState
                            role="alert"
                            scene="trouble"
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
                <div className="relative flex-1">
                    <PageSheet />
                </div>
            ) : opened.data.file.type === 'application/pdf' ? (
                <PdfReader url={opened.data.url} startPage={opened.data.file.page} onPage={savePage} onError={setFailure} />
            ) : (
                <ImageReader url={opened.data.url} name={opened.data.file.name} onError={() => setFailure('It could not be loaded. Check your internet, then try again.')} />
            )}
        </main>
    );
}

/** Choosing the one free section is a step of its own, so that a look around does not use it up. */
function NotInPlan({ id, onChosen }: { id: string; onChosen: () => Promise<unknown> }) {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const me = useMe();
    const choose = useMutation({
        mutationFn: () => api.magazines.readFree(id),
        onSuccess: onChosen,
        onError: (error) => toast.error(error instanceof ApiError ? error.message : 'Could not open it. Check your internet and try again.'),
        onSettled: () => queryClient.invalidateQueries({ queryKey: ['me'] }),
    });
    if (me.isPending) {
        return (
            <div className="relative flex-1">
                <PageSheet />
            </div>
        );
    }
    const mine = me.data?.user.tries.find(({ kind }) => kind === 'magazine')?.fileId;
    return (
        <div className="mx-auto w-full max-w-2xl p-4 lg:pt-12">
            {!me.data ? (
                <LoadError title="Could not load your account" error={me.error} onRetry={() => void me.refetch()} />
            ) : freeTry(me.data.user, 'magazine') === 'free' || choose.isPending || choose.isSuccess ? (
                <Card className="p-5 lg:p-6">
                    <h2 className="text-xl font-bold">Read this as your free section?</h2>
                    <p className="mt-1 max-w-[60ch] text-ink-muted">
                        You can read one section free, and it stays open for you. The others come with the Current Affairs plan.
                    </p>
                    <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                        <Button loading={choose.isPending || choose.isSuccess} onClick={() => choose.mutate()}>
                            Read this one
                        </Button>
                        <Button variant="secondary" onClick={() => navigate('/plans')}>
                            See the plans
                        </Button>
                    </div>
                </Card>
            ) : (
                <>
                    <PlanNote
                        quiet
                        title="You have used your free section"
                        body="The Current Affairs plan opens every month to read, and practice in it has no daily limit."
                    />
                    {mine && (
                        <Link to={`/read/${mine}`} className={cn(linkClass, 'mt-2')}>
                            Go back to your free section
                        </Link>
                    )}
                </>
            )}
        </div>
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
