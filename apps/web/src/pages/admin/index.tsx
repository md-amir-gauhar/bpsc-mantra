import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { useMe } from '@/lib/useMe';
import { ImportPage } from '@/pages/ImportPage';
import { PlainPage } from '@/components/AppShell';
import { AdminSkeleton } from '@/components/Skeletons';
import { buttonClass, EmptyState, LoadError } from '@/components/ui';
import { AdminShell } from './AdminShell';
import { AdminGsTests } from './GsTests';
import { AdminLog } from './Log';
import { AdminOrders } from './Orders';
import { AdminOverview } from './Overview';
import { AdminPlans } from './Plans';
import { AdminQuestions } from './Questions';
import { AdminTopics } from './Topics';
import { AdminUserPage } from './UserPage';
import { AdminUsers } from './Users';

/** The one way in to every admin page. Hiding them is only a courtesy: the server checks each request by itself. */
export function AdminArea() {
    const me = useMe();
    if (me.isPending) return <AdminSkeleton />;
    if (me.isError) {
        return (
            <PlainPage home title="Admin">
                <LoadError title="Could not check admin access" error={me.error} onRetry={() => void me.refetch()} />
            </PlainPage>
        );
    }
    const user = me.data.user;
    if (!user.isAdmin) {
        return (
            <PlainPage home title="Admin">
                <EmptyState
                    scene="locked"
                    title="This page is for admins"
                    description="Your account does not have admin access. Someone who has it can give it to you."
                    action={
                        <Link to="/" className={buttonClass({})}>
                            Go to Home
                        </Link>
                    }
                />
            </PlainPage>
        );
    }

    return (
        <Routes>
            <Route element={<AdminShell />}>
                <Route index element={<AdminOverview />} />
                <Route path="users" element={<AdminUsers me={user} />} />
                <Route path="users/:id" element={<AdminUserPage me={user} />} />
                <Route path="orders" element={<AdminOrders />} />
                <Route path="plans" element={<AdminPlans me={user} />} />
                <Route path="questions" element={<AdminQuestions />} />
                <Route path="topics" element={<AdminTopics />} />
                <Route path="tests" element={<AdminGsTests />} />
                <Route path="uploads" element={<ImportPage />} />
                <Route path="log" element={<AdminLog />} />
                <Route path="*" element={<Navigate to="/admin" replace />} />
            </Route>
        </Routes>
    );
}
