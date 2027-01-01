import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bookmark, ChevronDown, Eraser, Search, Shuffle } from 'lucide-react';
import { practiceLeft } from '@mantra/shared';
import { api } from '@/lib/api';
import type { PracticeLabel, SmartFilter } from '@/lib/types';
import { useLimits, useMe } from '@/lib/useMe';
import { useQuickTest } from '@/lib/useQuickTest';
import { cn, langOf, pct, plural } from '@/lib/utils';
import { DrillRow } from '@/components/DrillRow';
import { PracticeTabs } from '@/components/PracticeTabs';
import { PlanNote } from '@/components/PlanOnly';
import { PracticeSkeleton } from '@/components/Skeletons';
import { Button, Card, EmptyState, LoadError, Page, rowClass, RowText, Section, Tabs } from '@/components/ui';

const SIZES = ['10', '20', '50'] as const;
/** Fewer answers than this say too little to show an accuracy. */
const MIN_ANSWERS = 10;

export function PracticePage() {
    return (
        <Page title="Practice" tabs={<PracticeTabs />}>
            <Practice />
        </Page>
    );
}

function Practice() {
    const navigate = useNavigate();
    const quickTest = useQuickTest();
    const isAdmin = useMe().data?.user.isAdmin;
    const [size, setSize] = useState<(typeof SIZES)[number]>('20');

    const { data, isLoading, error, refetch } = useQuery({ queryKey: ['practice'], queryFn: () => api.practice(), staleTime: 0 });

    if (isLoading) return <PracticeSkeleton />;
    if (!data) return <LoadError title="Could not load practice" error={error} onRetry={() => void refetch()} />;
    if (data.total === 0) {
        return (
            <EmptyState
                title="No questions to practise yet"
                description={
                    isAdmin
                        ? 'Upload a CSV and its subjects, topics and papers appear here.'
                        : 'When questions are added you can practise them here by subject, topic or paper.'
                }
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
        <>
            <div className="grid items-start gap-x-6 gap-y-8 lg:grid-cols-2 stagger">
                <div className="stagger space-y-8">
                    <Card className="divide-y overflow-hidden">
                        <div className="p-4 lg:p-5">
                            <h2 className="text-xl font-bold">Quick start</h2>
                            <p aria-hidden="true" className="mb-1.5 mt-3 text-sm text-ink-muted">
                                Questions in a set
                            </p>
                            <Tabs
                                label="Questions in a set"
                                value={size}
                                onChange={setSize}
                                options={SIZES.map((value) => ({ value, label: <span className="num">{value}</span> }))}
                            />
                            <Button
                                className="mt-3 w-full"
                                loading={quickTest.isPending}
                                onClick={() =>
                                    data.unseen ? start('New questions', { status: 'unattempted' }) : start('Random set', {})
                                }
                            >
                                {data.unseen ? 'Start new questions' : 'Start a mixed set'}
                            </Button>
                            <p className="mt-2 text-center text-sm text-ink-muted">
                                {data.unseen ? `${data.unseen} you have not tried yet` : 'You have tried every question'}
                            </p>
                        </div>
                        <DrillRow
                            icon={Eraser}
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
                            icon={Bookmark}
                            title="Bookmarked"
                            detail={
                                data.bookmarked
                                    ? `${data.bookmarked} you saved`
                                    : 'Bookmark a question while practising to keep it here'
                            }
                            empty={data.bookmarked === 0}
                            disabled={quickTest.isPending}
                            onClick={() => start('Bookmarked questions', { status: 'bookmarked' })}
                        />
                        {data.unseen > 0 && (
                            <DrillRow
                                icon={Shuffle}
                                title="Random"
                                detail={`From all ${plural(data.total, 'question')}`}
                                disabled={quickTest.isPending}
                                onClick={() => start('Random set', {})}
                            />
                        )}
                        <DrillRow
                            icon={Search}
                            title="Search and build a set"
                            detail="By word, subject, month or your own record"
                            onClick={() => navigate('/practice/questions')}
                        />
                    </Card>
                    <FreePractice />
                </div>

                <div className="stagger space-y-8">
                    {(data.subjects.length > 0 || looseTopics.length > 0) && (
                        <Section rows title="By subject and topic">
                            {data.subjects.map((subject) => {
                                const topics = data.topics.filter((topic) => topic.subjectId === subject.id);
                                if (!topics.length) return topicRow(subject);
                                return (
                                    <details key={subject.id} className="group" open={data.subjects.length < 3}>
                                        <summary className={cn(rowClass, 'cursor-pointer list-none [&::-webkit-details-marker]:hidden')}>
                                            <RowText
                                                title={<span lang={langOf(subject.name)}>{subject.name}</span>}
                                                note={`${progressText(subject)}, ${plural(topics.length, 'topic')}`}
                                            />
                                            <ChevronDown className="size-5 shrink-0 text-ink-muted transition-transform group-open:rotate-180" />
                                        </summary>
                                        <div className="divide-y border-t pl-4">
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
                    {data.papers.length > 0 && (
                        <Section rows title="Previous-year questions">
                            {data.papers.map(topicRow)}
                        </Section>
                    )}
                </div>
            </div>

            {isAdmin && (data.topics.length === 0 || data.papers.length === 0) && (
                <p className="mt-7 max-w-[70ch] text-sm text-ink-muted">
                    Only admins see this. Topic practice needs Subject and Topic columns in your CSV. Previous-year practice
                    needs a column called Previous Year, such as "2024 paper". Uploading a question again adds its labels and
                    fills in a missing explanation, source or difficulty.
                </p>
            )}
        </>
    );
}

/** How much of the free plan's practice is left today. Nothing with a plan. */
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
        <PlanNote
            title="You have done today's free practice"
            body={`${plural(limits.practicePerDay, 'more question')} open at midnight. With a plan there is no daily limit.`}
        />
    );
}

function progressText({ total, tried, answers, correct }: PracticeLabel): string {
    const accuracy = answers >= MIN_ANSWERS ? `, ${pct(correct / answers)} right` : '';
    return tried === 0 ? plural(total, 'question') : `${tried} of ${total} tried${accuracy}`;
}
