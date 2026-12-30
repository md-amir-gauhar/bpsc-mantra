import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { useMe } from '@/lib/useMe';
import { ImportPage } from '@/pages/ImportPage';
import { EmptyState, LoadError, Skeleton, tabClass } from '@/components/ui';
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
    { to: '/admin/topics', label: 'Topics' },
    { to: '/admin/uploads', label: 'Uploads' },
];

export function AdminArea() {
    const me = useMe();
    if (me.isPending) return <Skeleton className="h-48" />;
    if (me.isError) {
        return <LoadError title="Could not check admin access" error={me.error} onRetry={() => void me.refetch()} />;
    }
    if (!me.data.user.isAdmin) {
        return <EmptyState title="Admin access required" description="Only admins can open this page." />;
    }

    return (
        <div className="space-y-6">
            <nav aria-label="Admin" className="flex justify-between border-b border-line sm:justify-start sm:gap-6">
                {TABS.map(({ to, label }) => (
                    <NavLink key={to} to={to} end className={({ isActive }) => cn(tabClass(isActive), 'text-sm sm:text-base')}>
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
