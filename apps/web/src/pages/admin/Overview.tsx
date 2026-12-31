import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { OverviewSkeleton } from '@/components/Skeletons';
import { inlineLinkClass, LoadError } from '@/components/ui';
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
            <div className="space-y-8">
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

/** One large figure for each, the ones with a list behind them as links. */
function Group({ title, items }: { title: string; items: Item[] }) {
    return (
        <section>
            <h2 className="mb-3 text-xl font-bold">{title}</h2>
            <div className="grid grid-cols-2 gap-2.5 stagger lg:grid-cols-4 lg:gap-6">
                {items.map(({ label, value, to, gap }) => {
                    const content = (
                        <>
                            <span className="flex items-start justify-between gap-2">
                                {label}
                                {to && <ChevronRight className="-mr-1 size-5 shrink-0" />}
                            </span>
                            <b className={cn('num mt-6 block text-figure font-bold tracking-[-0.02em]', !(gap && value > 0) && 'text-ink')}>
                                {value.toLocaleString('en-IN')}
                            </b>
                        </>
                    );
                    const look = cn('arrive lean block rounded-card p-4 lg:p-5', gap && value > 0 ? 'bg-bad-soft text-bad' : 'bg-raised text-ink-muted');
                    return to ? (
                        <Link key={label} to={to} className={cn(look, 'hover:ring-1 hover:ring-edge')}>
                            {content}
                        </Link>
                    ) : (
                        <p key={label} className={look}>
                            {content}
                        </p>
                    );
                })}
            </div>
        </section>
    );
}
