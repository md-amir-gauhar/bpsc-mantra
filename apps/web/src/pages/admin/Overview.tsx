import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { rupees } from '@mantra/shared';
import { api } from '@/lib/api';
import type { AdminOverview as Figures } from '@/lib/types';
import { cn, plural } from '@/lib/utils';
import { DayChart } from '@/components/ProgressCharts';
import { OverviewSkeleton } from '@/components/Skeletons';
import { Badge, inlineLinkClass, LoadError, RowText, Section } from '@/components/ui';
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

    const { users, questions, sales, stuckPayments, days, setup } = data;
    const last = (key: 'users' | 'learners' | 'paise') => days.map((row) => ({ day: row.day, value: key === 'paise' ? row.paise / 100 : row[key] }));
    return (
        <AdminPage title="Overview">
            <div className="space-y-8">
                <Group
                    title="Sales"
                    items={[
                        { label: 'Today', value: rupees(sales.todayPaise), to: '/admin/orders' },
                        { label: 'This month', value: rupees(sales.monthPaise) },
                        { label: 'Plans sold this month', value: sales.monthOrders },
                        { label: 'Waiting over a day', value: stuckPayments, to: '/admin/orders?show=pending', gap: true },
                    ]}
                />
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
                <p className="-mt-4 max-w-[72ch] text-ink-muted">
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
                <div className="grid gap-6 lg:grid-cols-3">
                    <Section title="Money, last 30 days">
                        <DayChart caption="Money by day" days={last('paise')} show={(value) => rupees(value * 100)} />
                    </Section>
                    <Section title="New users">
                        <DayChart caption="New users by day" days={last('users')} show={(value) => plural(value, 'new user')} />
                    </Section>
                    <Section title="Learners who practised">
                        <DayChart caption="Learners who practised by day" days={last('learners')} show={(value) => plural(value, 'learner')} />
                    </Section>
                </div>
                <Setup setup={setup} />
            </div>
        </AdminPage>
    );
}

/** What only the server's own settings can switch on, so that a missing one is not a surprise. */
function Setup({ setup }: { setup: Figures['setup'] }) {
    const parts = [
        { name: 'Selling plans', on: setup.selling, off: 'Everything is free for everyone.' },
        { name: 'Payments with Razorpay', on: setup.payments, off: 'Its keys are not all added yet.' },
        { name: 'Magazine files', on: setup.files, off: 'Files cannot be uploaded or read.' },
        { name: 'Reminders', on: setup.reminders, off: 'Learners cannot turn on reminders.' },
    ];
    return (
        <Section rows title="What is switched on">
            <ul className="divide-y">
                {parts.map(({ name, on, off }) => (
                    <li key={name} className="flex min-h-16 items-center justify-between gap-4 px-4 py-2">
                        <RowText title={name} note={on ? undefined : off} />
                        <Badge tone={on ? 'good' : 'neutral'}>{on ? 'On' : 'Off'}</Badge>
                    </li>
                ))}
            </ul>
        </Section>
    );
}

interface Item {
    label: string;
    value: number | string;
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
                            <b className={cn('num mt-6 block font-bold tracking-[-0.02em]', typeof value === 'string' ? 'text-2xl lg:text-figure' : 'text-figure', !(gap && Number(value) > 0) && 'text-ink')}>
                                {typeof value === 'number' ? value.toLocaleString('en-IN') : value}
                            </b>
                        </>
                    );
                    const look = cn('arrive lean block rounded-card p-4 lg:p-5', gap && Number(value) > 0 ? 'bg-bad-soft text-bad' : 'bg-raised text-ink-muted');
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
