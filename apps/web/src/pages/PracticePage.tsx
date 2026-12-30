import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { practiceLeft } from '@mantra/shared';
import { api } from '@/lib/api';
import type { PracticeLabel, SmartFilter } from '@/lib/types';
import { useLimits, useMe } from '@/lib/useMe';
import { useQuickTest } from '@/lib/useQuickTest';
import { langOf, pct, plural } from '@/lib/utils';
import { DrillRow } from '@/components/DrillRow';
import { ProNote } from '@/components/Pro';
import { Button, EmptyState, LoadError, PageTitle, RowText, Section, Skeleton, Tabs } from '@/components/ui';

const SIZES = ['10', '20', '50'] as const;
/** Fewer answers than this say too little to show an accuracy. */
const MIN_ANSWERS = 10;

export function PracticePage() {
    const navigate = useNavigate();
    const quickTest = useQuickTest();
    const isAdmin = useMe().data?.user.isAdmin;
    const [size, setSize] = useState<(typeof SIZES)[number]>('20');

    const { data, isLoading, error, refetch } = useQuery({ queryKey: ['practice'], queryFn: api.practice, staleTime: 0 });

    if (isLoading) return <Skeleton className="h-96" />;
    if (!data) return <LoadError title="Could not load practice" error={error} onRetry={() => void refetch()} />;
    if (data.total === 0) {
        return (
            <EmptyState
                title="No questions here yet"
                description={isAdmin ? 'Upload a CSV of questions to start.' : 'Practice opens as soon as questions are added.'}
                action={isAdmin && <Button onClick={() => navigate('/import')}>Upload a CSV</Button>}
            />
        );
    }

    const start = (title: string, filter: Partial<SmartFilter>) =>
        quickTest.mutate({ title, filter: { ...filter, limit: Number(size) } });
    const startLabel = (label: PracticeLabel) => start(label.name, { labelIds: [label.id] });

    const subjectIds = new Set(data.subjects.map((subject) => subject.id));
    const looseTopics = data.topics.filter((topic) => !topic.subjectId || !subjectIds.has(topic.subjectId));

    const topicRow = (topic: PracticeLabel) => (
        <DrillRow
            key={topic.id}
            title={topic.name}
            detail={progressText(topic)}
            disabled={quickTest.isPending}
            onClick={() => startLabel(topic)}
        />
    );

    return (
        <div className="space-y-6">
            <PageTitle
                note="Pick a set. You see the answer after each question."
                action={
                    <div className="flex items-center gap-4">
                        <span className="text-ink-muted">Questions in a set</span>
                        <Tabs
                            label="Questions in a set"
                            className="border-b-0"
                            value={size}
                            onChange={setSize}
                            options={SIZES.map((value) => ({ value, label: <span className="num px-1.5">{value}</span> }))}
                        />
                    </div>
                }
            >
                Practice
            </PageTitle>

            <FreePractice />

            <div className="grid items-start gap-x-14 gap-y-6 lg:grid-cols-2">
                <div className="border-b border-line">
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
                                ? `${data.wrong} you got wrong at least once, weakest first`
                                : 'Questions you get wrong are collected here'
                        }
                        empty={data.wrong === 0}
                        disabled={quickTest.isPending}
                        onClick={() => start('Your mistakes', { status: 'wrong', order: 'accuracy' })}
                    />
                    <DrillRow
                        title="Bookmarked"
                        detail={
                            data.bookmarked ? `${data.bookmarked} you saved` : 'Bookmark a question while practising to keep it here'
                        }
                        empty={data.bookmarked === 0}
                        disabled={quickTest.isPending}
                        onClick={() => start('Bookmarked questions', { status: 'bookmarked' })}
                    />
                    <DrillRow
                        title="Random"
                        detail={`From all ${plural(data.total, 'question')}`}
                        disabled={quickTest.isPending}
                        onClick={() => start('Random set', {})}
                    />
                    <DrillRow
                        title="Search and build a set"
                        detail="By word, subject, month or your own record"
                        onClick={() => navigate('/practice/questions')}
                    />
                </div>

                <div className="space-y-6">
                    {(data.subjects.length > 0 || looseTopics.length > 0) && (
                        <Section title="By subject and topic" className="lg:border-t-0 lg:pt-0">
                            {data.subjects.map((subject) => {
                                const topics = data.topics.filter((topic) => topic.subjectId === subject.id);
                                if (!topics.length) return topicRow(subject);
                                return (
                                    <details key={subject.id} className="group border-t border-line" open={data.subjects.length < 3}>
                                        <summary className="flex min-h-15 cursor-pointer list-none items-center justify-between gap-3 py-2 hover:bg-raised [&::-webkit-details-marker]:hidden">
                                            <RowText
                                                title={<span lang={langOf(subject.name)}>{subject.name}</span>}
                                                note={`${progressText(subject)}, ${plural(topics.length, 'topic')}`}
                                            />
                                            <ChevronDown className="h-5 w-5 shrink-0 text-brand transition-transform group-open:rotate-180" />
                                        </summary>
                                        <div className="pl-4">
                                            <DrillRow
                                                title={`All of ${subject.name}`}
                                                detail="From every topic"
                                                disabled={quickTest.isPending}
                                                onClick={() => startLabel(subject)}
                                            />
                                            {topics.map(topicRow)}
                                        </div>
                                    </details>
                                );
                            })}
                            {looseTopics.map(topicRow)}
                        </Section>
                    )}
                    {data.papers.length > 0 && <Section title="Previous-year questions">{data.papers.map(topicRow)}</Section>}
                </div>
            </div>

            {isAdmin && (data.topics.length === 0 || data.papers.length === 0) && (
                <p className="max-w-[70ch] text-sm text-ink-muted">
                    Only admins see this. Topic practice needs Subject and Topic columns in your CSV. Previous-year practice
                    needs a column called Previous Year, such as "70th BPSC". Uploading a question again adds its labels and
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
        <p className="num text-ink-muted">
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
