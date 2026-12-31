import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from '@/auth/AuthProvider';
import { AppShell } from '@/components/AppShell';
import { DashboardPage } from '@/pages/DashboardPage';
import { LibraryPage } from '@/pages/LibraryPage';
import { LoginPage } from '@/pages/LoginPage';
import { MagazinesPage } from '@/pages/MagazinesPage';
import { AttemptPage } from '@/pages/AttemptPage';
import { PlansPage } from '@/pages/PlansPage';
import { PracticePage } from '@/pages/PracticePage';
import { ResultPage } from '@/pages/ResultPage';
import { RevisionPage } from '@/pages/RevisionPage';
import { RevisionSessionPage } from '@/pages/RevisionSessionPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { TestDetailPage } from '@/pages/TestDetailPage';
import { TestsPage } from '@/pages/TestsPage';
import { WelcomePage } from '@/pages/WelcomePage';
import { useMe } from '@/lib/useMe';
import { ApiError } from '@/lib/api';
import { Button, EmptyState, Page, Skeleton } from '@/components/ui';

// Brings Anime.js with it, and learners who are signed in never see it.
const LandingPage = lazy(() => import('@/pages/LandingPage').then((page) => ({ default: page.LandingPage })));

// Brings the chart library with it, which nothing else needs.
const ProgressPage = lazy(() => import('@/pages/ProgressPage').then((page) => ({ default: page.ProgressPage })));

// Brings the PDF viewer with it.
const ReadPage = lazy(() => import('@/pages/ReadPage').then((page) => ({ default: page.ReadPage })));

// Learners never download these.
const AdminArea = lazy(() => import('@/pages/admin').then((page) => ({ default: page.AdminArea })));

const Loading = ({ title }: { title: string }) => (
    <Page title={title}>
        <Skeleton className="h-96" />
    </Page>
);

function Protected({ children }: { children: React.ReactNode }) {
    const { status } = useAuth();
    const location = useLocation();

    if (status === 'loading') {
        return (
            <div className="grid min-h-dvh place-items-center">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-brand border-t-transparent" />
            </div>
        );
    }

    if (status === 'anonymous') {
        if (location.pathname === '/') {
            return (
                <Suspense fallback={<div className="h-dvh bg-band" />}>
                    <LandingPage />
                </Suspense>
            );
        }
        return <Navigate to="/login" replace state={{ from: location.pathname }} />;
    }

    return <Unblocked>{children}</Unblocked>;
}

/** The API refuses everything from a blocked account, so say why instead of showing broken pages. */
function Unblocked({ children }: { children: React.ReactNode }) {
    const { signOut } = useAuth();
    const { error } = useMe();
    if (!(error instanceof ApiError && error.status === 403)) return <>{children}</>;
    return (
        <main className="grid min-h-dvh place-items-center p-5">
            <EmptyState
                title={error.message}
                description="Your progress is kept. If you think this is a mistake, contact whoever runs BPSC Mantra."
                action={<Button variant="secondary" onClick={signOut}>Sign out</Button>}
            />
        </main>
    );
}

export function App() {
    return (
        <Routes>
            <Route path="/login" element={<LoginPage />} />

            <Route
                path="/welcome"
                element={
                    <Protected>
                        <WelcomePage />
                    </Protected>
                }
            />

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
                path="/review/session"
                element={
                    <Protected>
                        <RevisionSessionPage />
                    </Protected>
                }
            />

            <Route
                path="/read/:id"
                element={
                    <Protected>
                        <Suspense fallback={<Skeleton className="h-dvh" />}><ReadPage /></Suspense>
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
                <Route path="/practice">
                    <Route index element={<PracticePage />} />
                    <Route path="questions" element={<LibraryPage />} />
                    <Route path="current-affairs" element={<MagazinesPage />} />
                </Route>
                <Route path="/admin/*" element={<Suspense fallback={<Loading title="Admin" />}><AdminArea /></Suspense>} />
                <Route path="/tests" element={<TestsPage />} />
                <Route path="/tests/:id" element={<TestDetailPage />} />
                <Route path="/attempt/:id/result" element={<ResultPage />} />
                <Route path="/review" element={<RevisionPage />} />
                <Route path="/progress" element={<Suspense fallback={<Loading title="Progress" />}><ProgressPage /></Suspense>} />
                <Route path="/profile" element={<SettingsPage />} />
                <Route path="/plans" element={<PlansPage />} />
            </Route>

            {/* Old addresses, still used by installed apps and bookmarks. */}
            <Route path="/library" element={<Navigate to="/practice/questions" replace />} />
            <Route path="/magazines" element={<Navigate to="/practice/current-affairs" replace />} />
            <Route path="/import" element={<Navigate to="/admin/uploads" replace />} />
            <Route path="/settings" element={<Navigate to="/profile" replace />} />

            <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
    );
}
