import { Navigate, Route, Routes } from 'react-router-dom';
import { useMe } from '@/lib/useMe';
import { ImportPage } from '@/pages/ImportPage';
import { EmptyState, LoadError, Page, Skeleton } from '@/components/ui';
import { AdminOverview } from './Overview';
import { AdminPlans } from './Plans';
import { AdminQuestions } from './Questions';
import { AdminTopics } from './Topics';
import { AdminUsers } from './Users';

export function AdminArea() {
    const me = useMe();
    if (!me.data?.user.isAdmin) {
        return (
            <Page title="Admin">
                {me.isPending ? (
                    <Skeleton className="h-48" />
                ) : me.isError ? (
                    <LoadError title="Could not check admin access" error={me.error} onRetry={() => void me.refetch()} />
                ) : (
                    <EmptyState title="Admin access required" description="Only admins can open this page." />
                )}
            </Page>
        );
    }

    return (
        <Routes>
            <Route index element={<AdminOverview />} />
            <Route path="users" element={<AdminUsers me={me.data.user} />} />
            <Route path="plans" element={<AdminPlans me={me.data.user} />} />
            <Route path="questions" element={<AdminQuestions />} />
            <Route path="topics" element={<AdminTopics />} />
            <Route path="uploads" element={<ImportPage />} />
            <Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes>
    );
}
