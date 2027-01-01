import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { useMe } from '@/lib/useMe';
import { ImportPage } from '@/pages/ImportPage';
import { TableSkeleton } from '@/components/Skeletons';
import { buttonClass, EmptyState, LoadError, Page } from '@/components/ui';
import { AdminGsTests } from './GsTests';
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
                    <TableSkeleton rows={4} />
                ) : me.isError ? (
                    <LoadError title="Could not check admin access" error={me.error} onRetry={() => void me.refetch()} />
                ) : (
                    <EmptyState
                        scene="locked"
                        title="This page is for admins"
                        description="Your account does not have admin access. Someone who has it can give it to you under Users."
                        action={
                            <Link to="/" className={buttonClass({ variant: 'secondary' })}>
                                Go to Home
                            </Link>
                        }
                    />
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
            <Route path="tests" element={<AdminGsTests />} />
            <Route path="uploads" element={<ImportPage />} />
            <Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes>
    );
}
