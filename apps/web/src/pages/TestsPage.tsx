import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
    Clock,
    Filter,
    Layers,
    Plus,
    Sparkles,
    Trash2,
    Trophy,
    Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import type { SmartFilter } from '@mantra/shared';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { relativeDay } from '@/components/Heatmap';
import { useMe } from '@/lib/useMe';
import { FilterPanel } from '@/components/FilterPanel';
import {
    Badge,
    Button,
    Card,
    CardBody,
    EmptyState,
    Input,
    Label,
    Modal,
    Skeleton,
    Switch,
} from '@/components/ui';

export function TestsPage() {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const [builderOpen, setBuilderOpen] = useState(false);
    const isAdmin = useMe().data?.user.isAdmin;

    const { data, isLoading } = useQuery({ queryKey: ['tests'], queryFn: api.tests.list });

    const remove = useMutation({
        mutationFn: (id: string) => api.tests.remove(id),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ['tests'] });
            toast.success('Test deleted');
        },
    });

    return (
        <div className="space-y-6">
            <header className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-[26px] font-bold tracking-tight">Tests</h1>
                    <p className="mt-1 text-sm text-ink-muted">
                        Fixed papers from the catalog and private smart tests that rebuild themselves every attempt.
                    </p>
                </div>
                <div className="flex gap-2">
                    {isAdmin && <Button variant="outline" onClick={() => navigate('/import')}>
                        <Upload className="h-4 w-4" /> Import
                    </Button>}
                    <Button onClick={() => setBuilderOpen(true)}>
                        <Plus className="h-4 w-4" /> Smart test
                    </Button>
                </div>
            </header>

            {isLoading ? (
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {Array.from({ length: 6 }).map((_, i) => (
                        <Skeleton key={i} className="h-[168px]" />
                    ))}
                </div>
            ) : data?.tests.length ? (
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {data.tests.map((test, index) => (
                        <motion.div
                            key={test.id}
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: Math.min(index * 0.03, 0.3) }}
                        >
                            <Card className="group flex h-full flex-col p-4 transition-colors hover:border-brand-500/30">
                                <div className="flex items-start justify-between gap-2">
                                    <Badge tone={test.kind === 'smart' ? 'brand' : 'neutral'}>
                                        {test.kind === 'smart' ? (
                                            <>
                                                <Sparkles className="h-3 w-3" /> Smart
                                            </>
                                        ) : (
                                            <>
                                                <Layers className="h-3 w-3" /> Fixed
                                            </>
                                        )}
                                    </Badge>
                                    {(!test.shared || isAdmin) && <button
                                        type="button"
                                        onClick={() => {
                                            if (confirm(`Delete "${test.title}"? Your questions stay in the library.`)) {
                                                remove.mutate(test.id);
                                            }
                                        }}
                                        className="rounded-lg p-1.5 text-ink-faint opacity-0 transition-opacity hover:bg-bad/10 hover:text-bad group-hover:opacity-100"
                                        aria-label="Delete test"
                                    >
                                        <Trash2 className="h-3.5 w-3.5" />
                                    </button>}
                                </div>

                                <Link to={`/tests/${test.id}`} className="mt-3 flex-1">
                                    <p className="line-clamp-2 text-[15px] font-semibold leading-snug">{test.title}</p>
                                    {test.description && (
                                        <p className="mt-1 line-clamp-2 text-[12px] text-ink-faint">{test.description}</p>
                                    )}
                                </Link>

                                <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] text-ink-faint">
                                    <span className="num">{test.questionCount} questions</span>
                                    {test.config.durationMinutes && (
                                        <span className="num flex items-center gap-1">
                                            <Clock className="h-3 w-3" /> {test.config.durationMinutes}m
                                        </span>
                                    )}
                                    {test.bestPercentage !== null && (
                                        <span
                                            className={cn(
                                                'num flex items-center gap-1',
                                                test.bestPercentage >= 75 ? 'text-good' : 'text-warn',
                                            )}
                                        >
                                            <Trophy className="h-3 w-3" /> {Math.round(test.bestPercentage)}%
                                        </span>
                                    )}
                                </div>

                                <div className="mt-3 flex items-center justify-between border-t border-line-soft pt-3">
                                    <span className="text-[11px] text-ink-faint">
                                        {test.lastAttemptedAt ? relativeDay(test.lastAttemptedAt) : 'Never attempted'}
                                    </span>
                                    <Button size="sm" variant="secondary" onClick={() => navigate(`/tests/${test.id}`)}>
                                        Open
                                    </Button>
                                </div>
                            </Card>
                        </motion.div>
                    ))}
                </div>
            ) : (
                <EmptyState
                    icon={<Sparkles className="h-5 w-5" />}
                    title="No tests yet"
                    description="Published papers appear here. You can also build a private smart test from matching questions."
                    action={
                        <div className="flex gap-2">
                            {isAdmin && <Button variant="secondary" onClick={() => navigate('/import')}>
                                Import CSV
                            </Button>}
                            <Button onClick={() => setBuilderOpen(true)}>Build smart test</Button>
                        </div>
                    }
                />
            )}

            <SmartTestBuilder open={builderOpen} onClose={() => setBuilderOpen(false)} />
        </div>
    );
}

function SmartTestBuilder({ open, onClose }: { open: boolean; onClose: () => void }) {
    const navigate = useNavigate();
    const queryClient = useQueryClient();

    const [title, setTitle] = useState('');
    const [filter, setFilter] = useState<Partial<SmartFilter>>({ limit: 25, order: 'random', status: 'all' });
    const [timed, setTimed] = useState(true);
    const [negative, setNegative] = useState(false);

    const preview = useQuery({
        queryKey: ['question-count', filter],
        queryFn: () => api.questions.count(filter),
        enabled: open,
    });

    const create = useMutation({
        mutationFn: () =>
            api.tests.create({
                title: title.trim() || 'Untitled smart test',
                kind: 'smart',
                filter,
                config: {
                    durationMinutes: timed ? Math.max(5, Math.round((filter.limit ?? 25) * 0.75)) : null,
                    negativeMarks: negative ? 0.25 : 0,
                    shuffleQuestions: true,
                },
            }),
        onSuccess: ({ test }) => {
            void queryClient.invalidateQueries({ queryKey: ['tests'] });
            onClose();
            navigate(`/tests/${test.id}`);
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : 'Could not create test'),
    });

    const available = preview.data?.total ?? 0;
    const willUse = Math.min(available, filter.limit ?? 25);

    return (
        <Modal
            open={open}
            onClose={onClose}
            title="Build a smart test"
            description="Saved as a filter, not a fixed list — every attempt pulls a fresh set."
            size="lg"
        >
            <div className="space-y-5">
                <div>
                    <Label>Test name</Label>
                    <Input
                        value={title}
                        onChange={(event) => setTitle(event.target.value)}
                        placeholder="Polity — weak areas"
                        autoFocus
                    />
                </div>

                <FilterPanel value={filter} onChange={setFilter} />

                <div className="flex flex-wrap gap-5 border-t border-line-soft pt-4">
                    <Switch checked={timed} onChange={setTimed} label="Timed like a real exam" />
                    <Switch checked={negative} onChange={setNegative} label="Negative marking (−0.25)" />
                </div>

                <div className="flex items-center justify-between rounded-xl border border-line-soft bg-elevated/60 px-4 py-3">
                    <span className="flex items-center gap-2 text-[13px] text-ink-muted">
                        <Filter className="h-3.5 w-3.5" />
                        {preview.isFetching ? 'Counting…' : `${available} questions match`}
                    </span>
                    <span className="num text-[13px] font-semibold">{willUse} will be used</span>
                </div>

                <div className="flex justify-end gap-2">
                    <Button variant="ghost" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button loading={create.isPending} disabled={available === 0} onClick={() => create.mutate()}>
                        Create test
                    </Button>
                </div>
            </div>
        </Modal>
    );
}
