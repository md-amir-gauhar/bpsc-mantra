import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
    Bookmark,
    ChevronDown,
    Library as LibraryIcon,
    Play,
    SlidersHorizontal,
    Trash2,
    Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import type { SmartFilter } from '@mantra/shared';
import { api } from '@/lib/api';
import { useQuickTest } from '@/lib/useQuickTest';
import { cn, pct } from '@/lib/utils';
import { FilterPanel } from '@/components/FilterPanel';
import { useMe } from '@/lib/useMe';
import { Badge, Button, Card, CardBody, EmptyState, Skeleton } from '@/components/ui';

export function LibraryPage() {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const quickTest = useQuickTest();
    const isAdmin = useMe().data?.user.isAdmin;

    const [filter, setFilter] = useState<Partial<SmartFilter>>({
        limit: 50,
        order: 'newest',
        status: 'all',
    });
    const [expanded, setExpanded] = useState<string | null>(null);
    const [panelOpen, setPanelOpen] = useState(true);

    const { data, isLoading } = useQuery({
        queryKey: ['questions', filter],
        queryFn: () => api.questions.search(filter),
    });

    const bookmark = useMutation({
        mutationFn: (id: string) => api.questions.toggleBookmark(id),
        onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['questions'] }),
    });

    const remove = useMutation({
        mutationFn: (id: string) => api.questions.remove(id),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ['questions'] });
            toast.success('Question deleted');
        },
    });

    return (
        <div className="space-y-6">
            <header className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-[26px] font-bold tracking-tight">Library</h1>
                    <p className="mt-1 text-sm text-ink-muted">
                        {data ? `${data.total} questions match your filters` : 'Your whole question bank'}
                    </p>
                </div>
                <div className="flex gap-2">
                    <Button variant="outline" onClick={() => setPanelOpen((open) => !open)}>
                        <SlidersHorizontal className="h-4 w-4" /> Filters
                    </Button>
                    <Button
                        loading={quickTest.isPending}
                        disabled={!data?.total}
                        onClick={() =>
                            quickTest.mutate({
                                title: 'Library drill',
                                filter: { ...filter, limit: Math.min(filter.limit ?? 25, 50) },
                            })
                        }
                    >
                        <Play className="h-4 w-4" /> Practise these
                    </Button>
                </div>
            </header>

            <div className={cn('grid gap-6', panelOpen && 'lg:grid-cols-[300px_1fr]')}>
                {panelOpen && (
                    <motion.aside initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }}>
                        <Card className="lg:sticky lg:top-6">
                            <CardBody>
                                <FilterPanel value={filter} onChange={setFilter} showLimit={false} />
                            </CardBody>
                        </Card>
                    </motion.aside>
                )}

                <div className="min-w-0 space-y-3">
                    {isLoading ? (
                        Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-24" />)
                    ) : data?.questions.length ? (
                        data.questions.map((question) => {
                            const open = expanded === question.id;
                            const accuracy =
                                question.timesAnswered > 0 ? question.timesCorrect / question.timesAnswered : null;

                            return (
                                <Card key={question.id} className="overflow-hidden">
                                    <button
                                        type="button"
                                        onClick={() => setExpanded(open ? null : question.id)}
                                        className="flex w-full items-start gap-3 p-4 text-left"
                                    >
                                        <div className="min-w-0 flex-1">
                                            <p className={cn('text-[14px] leading-relaxed', !open && 'line-clamp-2')}>
                                                {question.stem}
                                            </p>
                                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                                {question.labels.map((label) => (
                                                    <span
                                                        key={label.id}
                                                        className="rounded-full px-2 py-0.5 text-[11px]"
                                                        style={{
                                                            backgroundColor: `${label.color}1a`,
                                                            color: label.color,
                                                        }}
                                                    >
                                                        {label.name}
                                                    </span>
                                                ))}
                                                {question.reviewState && question.reviewState !== 'new' && (
                                                    <Badge tone={question.reviewState === 'leech' ? 'bad' : 'neutral'}>
                                                        {question.reviewState}
                                                    </Badge>
                                                )}
                                                {accuracy !== null && (
                                                    <span
                                                        className={cn(
                                                            'num text-[11px]',
                                                            accuracy >= 0.75 ? 'text-good' : accuracy >= 0.5 ? 'text-warn' : 'text-bad',
                                                        )}
                                                    >
                                                        {pct(accuracy)} over {question.timesAnswered}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                        <ChevronDown
                                            className={cn(
                                                'mt-1 h-4 w-4 shrink-0 text-ink-faint transition-transform',
                                                open && 'rotate-180',
                                            )}
                                        />
                                    </button>

                                    {open && (
                                        <motion.div
                                            initial={{ opacity: 0, height: 0 }}
                                            animate={{ opacity: 1, height: 'auto' }}
                                            className="border-t border-line-soft px-4 py-4"
                                        >
                                            <div className="grid gap-2 sm:grid-cols-2">
                                                {question.options.map((option) => (
                                                    <div
                                                        key={option.key}
                                                        className={cn(
                                                            'flex items-start gap-2.5 rounded-lg border px-3 py-2 text-[13px]',
                                                            option.key === question.correctKey
                                                                ? 'border-good/35 bg-good/8 text-good'
                                                                : 'border-line-soft text-ink-muted',
                                                        )}
                                                    >
                                                        <span className="num font-bold">{option.key}</span>
                                                        <span className="min-w-0 flex-1 leading-relaxed">{option.text}</span>
                                                    </div>
                                                ))}
                                            </div>

                                            {question.explanation && (
                                                <p className="mt-3 rounded-lg border border-line-soft bg-elevated/50 px-3.5 py-3 text-[13px] leading-relaxed text-ink-muted">
                                                    {question.explanation}
                                                </p>
                                            )}

                                            <div className="mt-4 flex flex-wrap items-center gap-2">
                                                <Button variant="ghost" size="sm" onClick={() => bookmark.mutate(question.id)}>
                                                    <Bookmark className="h-3.5 w-3.5" /> Bookmark
                                                </Button>
                                                {question.sourceRef && (
                                                    <span className="text-[11px] text-ink-faint">source: {question.sourceRef}</span>
                                                )}
                                                {(!question.shared || isAdmin) && <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    className="ml-auto text-bad hover:bg-bad/10"
                                                    onClick={() => {
                                                        if (confirm('Delete this question and its review history?')) {
                                                            remove.mutate(question.id);
                                                        }
                                                    }}
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" /> Delete
                                                </Button>}
                                            </div>
                                        </motion.div>
                                    )}
                                </Card>
                            );
                        })
                    ) : (
                        <EmptyState
                            icon={<LibraryIcon className="h-5 w-5" />}
                            title="No questions match"
                            description={isAdmin ? 'Loosen the filters, or upload a CSV to the catalog.' : 'Try loosening the filters or check back when questions are added.'}
                            action={
                                isAdmin && <Button onClick={() => navigate('/import')}>
                                    <Upload className="h-4 w-4" /> Import CSV
                                </Button>
                            }
                        />
                    )}

                    {data && data.total > data.questions.length && (
                        <p className="py-4 text-center text-[12px] text-ink-faint">
                            Showing {data.questions.length} of {data.total}. Narrow the filters to see the rest.
                        </p>
                    )}
                </div>
            </div>
        </div>
    );
}
