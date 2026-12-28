import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Library } from 'lucide-react';
import { practiceLeft } from '@mantra/shared';
import { api } from '@/lib/api';
import type { PracticeLabel, SmartFilter } from '@/lib/types';
import { useLimits, useMe } from '@/lib/useMe';
import { useQuickTest } from '@/lib/useQuickTest';
import { pct, plural } from '@/lib/utils';
import { DrillRow } from '@/components/DrillRow';
import { ProNote } from '@/components/Pro';
import { Button, Card, EmptyState, Segmented, Skeleton } from '@/components/ui';

const SIZES = ['10', '20', '50'] as const;
/** Fewer answers than this say too little to show an accuracy. */
const MIN_ANSWERS = 10;

export function PracticePage() {
    const navigate = useNavigate();
    const quickTest = useQuickTest();
    const isAdmin = useMe().data?.user.isAdmin;
    const [size, setSize] = useState<(typeof SIZES)[number]>('20');

    const { data, isLoading, error } = useQuery({ queryKey: ['practice'], queryFn: api.practice, staleTime: 0 });

    if (isLoading) return <Skeleton className="h-96" />;
    if (!data) return <EmptyState title="Could not load practice" description={error?.message} />;
    if (data.total === 0) {
        return (
            <EmptyState
                icon={<Library className="h-5 w-5" />}
                title="No questions here yet"
                description={isAdmin ? 'Upload a CSV of MCQs to start.' : 'Practice opens as soon as questions are added.'}
                action={isAdmin && <Button onClick={() => navigate('/import')}>Import a CSV</Button>}
            />
        );
    }

    const start = (title: string, filter: Partial<SmartFilter>) =>
        quickTest.mutate({ title, filter: { ...filter, limit: Number(size) } });
    const startLabel = (label: PracticeLabel) => start(label.name, { labelIds: [label.id] });

    const subjectIds = new Set(data.subjects.map((subject) => subject.id));
    const looseTopics = data.topics.filter((topic) => !topic.subjectId || !subjectIds.has(topic.subjectId));

    return (
        <div className="space-y-8">
            <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <h1 className="text-[26px] font-bold tracking-tight text-navy">Practice</h1>
                    <p className="mt-1 text-ink-muted">Pick a set. You see the answer after each question.</p>
                </div>
                <div>
                    <p className="mb-1.5 text-[13px] text-ink-muted">Questions per set</p>
                    <Segmented value={size} onChange={setSize} options={SIZES.map((value) => ({ value, label: value }))} />
                </div>
            </header>

            <FreePractice />

            <Card className="divide-y divide-line-soft">
                <DrillRow
                    title="Random"
                    detail={`Drawn from all ${plural(data.total, 'question')}`}
                    disabled={quickTest.isPending}
                    onClick={() => start('Random set', {})}
                />
                <DrillRow
                    title="New questions"
                    detail={data.unseen ? `${data.unseen} you have not tried yet` : 'You have tried every question'}
                    empty={data.unseen === 0}
                    disabled={quickTest.isPending}
                    onClick={() => start('New questions', { status: 'unattempted' })}
                />
                <DrillRow
                    title="Your mistakes"
                    detail={
                        data.wrong
                            ? `${data.wrong} you have got wrong at least once, weakest first`
                            : 'Questions you get wrong are collected here'
                    }
                    empty={data.wrong === 0}
                    disabled={quickTest.isPending}
                    onClick={() => start('Your mistakes', { status: 'wrong', order: 'accuracy' })}
                />
                <DrillRow
                    title="Bookmarked"
                    detail={data.bookmarked ? `${data.bookmarked} you saved` : 'Bookmark a question while practising to keep it here'}
                    empty={data.bookmarked === 0}
                    disabled={quickTest.isPending}
                    onClick={() => start('Bookmarked questions', { status: 'bookmarked' })}
                />
                <DrillRow
                    title="Custom set"
                    detail="Filter by subject, month, status or search, then practise the result"
                    onClick={() => navigate('/practice/questions')}
                />
            </Card>

            {data.papers.length > 0 && (
                <section>
                    <h2 className="mb-3 text-[15px] font-semibold text-navy">Previous-year questions</h2>
                    <Card className="divide-y divide-line-soft">
                        {data.papers.map((paper) => (
                            <DrillRow
                                key={paper.id}
                                title={paper.name}
                                detail={progressText(paper)}
                                disabled={quickTest.isPending}
                                onClick={() => startLabel(paper)}
                            />
                        ))}
                    </Card>
                </section>
            )}

            {(data.subjects.length > 0 || looseTopics.length > 0) && (
                <section>
                    <h2 className="mb-3 text-[15px] font-semibold text-navy">By subject and topic</h2>
                    <div className="grid items-start gap-4 lg:grid-cols-2">
                        {data.subjects.map((subject) => (
                            <Card key={subject.id} className="divide-y divide-line-soft">
                                <div className="flex items-center justify-between gap-4 px-5 py-4">
                                    <div>
                                        <h3 className="font-semibold text-navy">{subject.name}</h3>
                                        <p className="text-[13px] text-ink-muted">{progressText(subject)}</p>
                                    </div>
                                    <Button
                                        size="sm"
                                        variant="secondary"
                                        className="shrink-0"
                                        disabled={quickTest.isPending}
                                        onClick={() => startLabel(subject)}
                                    >
                                        Practise
                                    </Button>
                                </div>
                                {data.topics
                                    .filter((topic) => topic.subjectId === subject.id)
                                    .map((topic) => (
                                        <DrillRow
                                            key={topic.id}
                                            title={topic.name}
                                            detail={progressText(topic)}
                                            disabled={quickTest.isPending}
                                            onClick={() => startLabel(topic)}
                                        />
                                    ))}
                            </Card>
                        ))}
                        {looseTopics.length > 0 && (
                            <Card className="divide-y divide-line-soft">
                                {looseTopics.map((topic) => (
                                    <DrillRow
                                        key={topic.id}
                                        title={topic.name}
                                        detail={progressText(topic)}
                                        disabled={quickTest.isPending}
                                        onClick={() => startLabel(topic)}
                                    />
                                ))}
                            </Card>
                        )}
                    </div>
                </section>
            )}

            {isAdmin && (data.topics.length === 0 || data.papers.length === 0) && (
                <p className="rounded-xl border border-line bg-surface px-4 py-3 text-[13px] leading-relaxed text-ink-muted">
                    Only admins see this. Topic practice needs Subject and Topic columns in your CSV. Previous-year practice
                    needs a column called Previous Year, such as "70th BPSC". Importing a question again adds its labels and
                    fills in a missing explanation, source or difficulty.
                </p>
            )}
        </div>
    );
}

/** How much of the free plan's practice is left today. Nothing on Pro. */
function FreePractice() {
    const limits = useLimits();
    const { data } = useQuery({ queryKey: ['dashboard'], queryFn: api.stats.dashboard, enabled: limits !== null });
    if (!limits || !data) return null;

    const left = practiceLeft(limits, data.today);
    return left > 0 ? (
        <p className="text-[13px] text-ink-muted">
            {left} of {limits.practicePerDay} free practice questions left today.
        </p>
    ) : (
        <ProNote
            title="You have done today's free practice"
            body={`${plural(limits.practicePerDay, 'more question')} open at midnight. With Pro there is no daily limit.`}
        />
    );
}

function progressText({ total, tried, answers, correct }: PracticeLabel): string {
    const accuracy = answers >= MIN_ANSWERS ? `, ${pct(correct / answers)} right` : '';
    return tried === 0 ? plural(total, 'question') : `${tried} of ${total} tried${accuracy}`;
}
