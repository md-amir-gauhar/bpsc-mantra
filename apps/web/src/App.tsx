import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from '@/auth/AuthProvider';
import { AppShell } from '@/components/AppShell';
import { DashboardPage } from '@/pages/DashboardPage';
import { ImportPage } from '@/pages/ImportPage';
import { LibraryPage } from '@/pages/LibraryPage';
import { LoginPage } from '@/pages/LoginPage';
import { MagazinesPage } from '@/pages/MagazinesPage';
import { AttemptPage } from '@/pages/AttemptPage';
import { ResultPage } from '@/pages/ResultPage';
import { ReviewPage } from '@/pages/ReviewPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { TestDetailPage } from '@/pages/TestDetailPage';
import { TestsPage } from '@/pages/TestsPage';
import { useMe } from '@/lib/useMe';
import { EmptyState, Skeleton } from '@/components/ui';

function CatalogImport() {
    const me = useMe();
    if (me.isPending) return <Skeleton className="h-48" />;
    if (me.isError) return <EmptyState title="Could not check admin access" description={me.error.message} />;
    return me.data.user.isAdmin
        ? <ImportPage />
        : <EmptyState title="Admin access required" description="Only catalog admins can upload CSVs." />;
}

function Protected({ children }: { children: React.ReactNode }) {
    const { status } = useAuth();
    const location = useLocation();

    if (status === 'loading') {
        return (
            <div className="grid min-h-dvh place-items-center">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />
            </div>
        );
    }

    if (status === 'anonymous') {
        return <Navigate to="/login" replace state={{ from: location.pathname }} />;
    }

    return <>{children}</>;
}

export function App() {
    return (
        <Routes>
            <Route path="/login" element={<LoginPage />} />

            {/* The exam player runs full-bleed — no sidebar, no distractions. */}
            <Route
                path="/attempt/:id"
                element={
                    <Protected>
                        <AttemptPage />
                    </Protected>
                }
            />

            <Route
                element={
                    <Protected>
                        <AppShell />
                    </Protected>
                }
            >
                <Route index element={<DashboardPage />} />
                <Route path="/library" element={<LibraryPage />} />
                <Route path="/magazines" element={<MagazinesPage />} />
                <Route path="/import" element={<CatalogImport />} />
                <Route path="/tests" element={<TestsPage />} />
                <Route path="/tests/:id" element={<TestDetailPage />} />
                <Route path="/attempt/:id/result" element={<ResultPage />} />
                <Route path="/review" element={<ReviewPage />} />
                <Route path="/settings" element={<SettingsPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
    );
}
