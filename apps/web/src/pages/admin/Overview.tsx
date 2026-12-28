import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Card, EmptyState, Skeleton } from '@/components/ui';

export function AdminOverview() {
    const { data, isPending, error } = useQuery({ queryKey: ['admin', 'overview'], queryFn: api.admin.overview });

    if (isPending) return <Skeleton className="h-64" />;
    if (error) return <EmptyState title="Could not load the overview" description={error.message} />;

    const { users, questions } = data;
    return (
        <>
            <h1 className="text-[26px] font-bold tracking-tight text-navy">Overview</h1>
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
            <p className="text-[13px] text-ink-muted">
                {questions.live + questions.hidden === 0 ? (
                    <>
                        There are no questions yet.{' '}
                        <Link to="/admin/uploads" className="font-semibold text-brand hover:underline">
                            Upload a CSV
                        </Link>{' '}
                        to start.
                    </>
                ) : (
                    'Learners find weak areas by topic and learn from explanations, so filling these gaps helps them most.'
                )}
            </p>
        </>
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
        <section>
            <h2 className="mb-3 text-[15px] font-semibold text-navy">{title}</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {items.map(({ label, value, to, gap }) => {
                    const body = (
                        <>
                            <span className={cn('num block text-2xl font-bold', gap && value > 0 ? 'text-warn' : 'text-navy')}>
                                {value.toLocaleString('en-IN')}
                            </span>
                            <span className="mt-1 block text-[13px] text-ink-muted">{label}</span>
                        </>
                    );
                    return (
                        <Card key={label}>
                            {to ? (
                                <Link to={to} className="block rounded-card p-4 transition-colors hover:bg-raised">
                                    {body}
                                </Link>
                            ) : (
                                <div className="p-4">{body}</div>
                            )}
                        </Card>
                    );
                })}
            </div>
        </section>
    );
}
