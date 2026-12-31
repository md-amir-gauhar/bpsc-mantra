import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { OverviewSkeleton } from '@/components/Skeletons';
import { inlineLinkClass, LoadError, rowClass, Section } from '@/components/ui';
import { AdminPage } from './shared';

export function AdminOverview() {
    const { data, isPending, error, refetch } = useQuery({ queryKey: ['admin', 'overview'], queryFn: api.admin.overview });

    if (!data) {
        return (
            <AdminPage title="Overview">
                {isPending ? (
                    <OverviewSkeleton />
                ) : (
                    <LoadError title="Could not load the overview" error={error} onRetry={() => void refetch()} />
                )}
            </AdminPage>
        );
    }

    const { users, questions } = data;
    return (
        <AdminPage title="Overview">
            <div className="grid gap-6 lg:grid-cols-2">
                <Group
                    title="Users"
                    items={[
                        { label: 'Total', value: users.total, to: '/admin/users' },
                        { label: 'New this week', value: users.newThisWeek },
                        { label: 'Active this week', value: users.activeThisWeek },
                        { label: 'Blocked', value: users.blocked, to: '/admin/users?show=blocked' },
                    ]}
                />
                <Group
                    title="Questions"
                    items={[
                        { label: 'Learners can see', value: questions.live, to: '/admin/questions?show=live' },
                        { label: 'Hidden', value: questions.hidden, to: '/admin/questions?show=hidden' },
                        { label: 'No topic', value: questions.noTopic, to: '/admin/questions?show=no-topic', gap: true },
                        { label: 'No explanation', value: questions.noExplanation, to: '/admin/questions?show=no-explanation', gap: true },
                    ]}
                />
            </div>
            <p className="max-w-[60ch] text-ink-muted">
                {questions.live + questions.hidden === 0 ? (
                    <>
                        There are no questions yet.{' '}
                        <Link to="/admin/uploads" className={inlineLinkClass}>
                            Upload a CSV
                        </Link>{' '}
                        to start.
                    </>
                ) : (
                    'Learners find weak areas by topic and learn from explanations, so filling these gaps helps them most.'
                )}
            </p>
        </AdminPage>
    );
}

interface Item {
    label: string;
    value: number;
    to?: string;
    /** Something to fix when it is above zero. */
    gap?: boolean;
}

function Group({ title, items }: { title: string; items: Item[] }) {
    return (
        <Section rows onBand={title === 'Users' || 'lg'} title={title}>
            {items.map(({ label, value, to, gap }) => {
                const figure = (
                    <span className={cn('num text-lg font-semibold', gap && value > 0 && 'text-bad')}>
                        {value.toLocaleString('en-IN')}
                    </span>
                );
                return to ? (
                    <Link key={label} to={to} className={cn(rowClass, 'min-h-12')}>
                        <span>{label}</span>
                        <span className="flex items-center gap-2">
                            {figure}
                            <ChevronRight className="size-5 text-ink-muted" />
                        </span>
                    </Link>
                ) : (
                    <p key={label} className="flex min-h-12 items-center justify-between gap-3 px-4 py-2 pr-11">
                        <span>{label}</span>
                        {figure}
                    </p>
                );
            })}
        </Section>
    );
}
