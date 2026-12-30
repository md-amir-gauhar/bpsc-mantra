import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { useMe } from '@/lib/useMe';
import { ImportPage } from '@/pages/ImportPage';
import { EmptyState, Skeleton } from '@/components/ui';
import { AdminOverview } from './Overview';
import { AdminPlans } from './Plans';
import { AdminQuestions } from './Questions';
import { AdminTopics } from './Topics';
import { AdminUsers } from './Users';

const TABS = [
    { to: '/admin', label: 'Overview' },
    { to: '/admin/users', label: 'Users' },
    { to: '/admin/plans', label: 'Plans' },
    { to: '/admin/questions', label: 'Questions' },
    { to: '/admin/topics', label: 'Topics and tests' },
    { to: '/admin/uploads', label: 'Uploads' },
];

export function AdminArea() {
    const me = useMe();
    if (me.isPending) return <Skeleton className="h-48" />;
    if (me.isError) return <EmptyState title="Could not check admin access" description={me.error.message} />;
    if (!me.data.user.isAdmin) {
        return <EmptyState title="Admin access required" description="Only admins can open this page." />;
    }

    return (
        <div className="space-y-6">
            <nav aria-label="Admin" className="-mx-5 flex gap-5 overflow-x-auto border-b border-line-soft px-5 sm:mx-0 sm:gap-6 sm:px-0">
                {TABS.map(({ to, label }) => (
                    <NavLink
                        key={to}
                        to={to}
                        end
                        className={({ isActive }) =>
                            cn(
                                'whitespace-nowrap border-b-2 pb-3 text-sm transition-colors',
                                isActive
                                    ? 'border-brand font-semibold text-brand'
                                    : 'border-transparent font-medium text-ink-muted hover:border-line hover:text-ink',
                            )
                        }
                    >
                        {label}
                    </NavLink>
                ))}
            </nav>
            <Routes>
                <Route index element={<AdminOverview />} />
                <Route path="users" element={<AdminUsers me={me.data.user} />} />
                <Route path="plans" element={<AdminPlans me={me.data.user} />} />
                <Route path="questions" element={<AdminQuestions />} />
                <Route path="topics" element={<AdminTopics />} />
                <Route path="uploads" element={<ImportPage />} />
                <Route path="*" element={<Navigate to="/admin" replace />} />
            </Routes>
        </div>
    );
}
