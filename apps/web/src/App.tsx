import { lazy, Suspense, useEffect } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from '@/auth/AuthProvider';
import { AppShell, PlainPage, Splash } from '@/components/AppShell';
import { AdminSkeleton, ProgressSkeleton, QuestionSkeleton, ReaderSkeleton } from '@/components/Skeletons';
import { DashboardPage } from '@/pages/DashboardPage';
import { LandingPage } from '@/pages/LandingPage';
import { FullGsTestPage } from '@/pages/FullGsTestPage';
import { GsPerformancePage } from '@/pages/GsPerformancePage';
import { GeneralStudiesPage } from '@/pages/GeneralStudiesPage';
import { LibraryPage } from '@/pages/LibraryPage';
import { LoginPage } from '@/pages/LoginPage';
import { MagazinesPage } from '@/pages/MagazinesPage';
import { AttemptPage } from '@/pages/AttemptPage';
import { PlansPage } from '@/pages/PlansPage';
import { ContactPage, PrivacyPage, RefundsPage, TermsPage } from '@/pages/PolicyPages';
import { PracticePage } from '@/pages/PracticePage';
import { ResultPage } from '@/pages/ResultPage';
import { RevisionPage } from '@/pages/RevisionPage';
import { RevisionSessionPage } from '@/pages/RevisionSessionPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { TestDetailPage } from '@/pages/TestDetailPage';
import { TestsPage } from '@/pages/TestsPage';
import { WelcomePage } from '@/pages/WelcomePage';
import { useExamColour } from '@/lib/exam';
import { useMe } from '@/lib/useMe';
import { ApiError } from '@/lib/api';
import { Button, buttonClass, EmptyState, Page } from '@/components/ui';

// Brings the chart library with it, which nothing else needs.
const ProgressPage = lazy(() => import('@/pages/ProgressPage').then((page) => ({ default: page.ProgressPage })));

// Brings the PDF viewer with it.
const ReadPage = lazy(() => import('@/pages/ReadPage').then((page) => ({ default: page.ReadPage })));

// Learners never download these.
const AdminArea = lazy(() => import('@/pages/admin').then((page) => ({ default: page.AdminArea })));

/** Someone was signed in here last time. index.html reads it too. */
const SIGNED_IN = 'mantra.signedIn';

/** `loading` stands in for the page until it is known who is signed in. */
function Protected({ loading = <Splash />, children }: { loading?: React.ReactNode; children: React.ReactNode }) {
    const { status } = useAuth();
    const location = useLocation();

    useEffect(() => {
        if (status === 'authenticated') localStorage.setItem(SIGNED_IN, '1');
        if (status === 'anonymous') localStorage.removeItem(SIGNED_IN);
    }, [status]);

    const visitor = status === 'anonymous' || (status === 'loading' && !localStorage.getItem(SIGNED_IN));
    // The start page is already in the document (see prerender.tsx), so a visitor never waits for the sign-in check.
    if (visitor && location.pathname === '/') return <LandingPage />;
    if (visitor && location.pathname === '/plans') return <PlansPage visitor />;
    if (status === 'loading') return loading;
    if (status === 'anonymous') {
        return <Navigate to="/login" replace state={{ from: location.pathname }} />;
    }

    return <Unblocked>{children}</Unblocked>;
}

/** The API refuses everything from a blocked account, so say why instead of showing broken pages. */
function Unblocked({ children }: { children: React.ReactNode }) {
    const { signOut } = useAuth();
    const { error } = useMe();
    useExamColour();
    if (!(error instanceof ApiError && error.status === 403)) return <>{children}</>;
    return (
        <PlainPage title="Your account">
            <EmptyState
                scene="locked"
                title={error.message}
                description="Your progress is kept. If you think this is a mistake, write to us."
                action={
                    <>
                        <Link to="/contact" className={buttonClass({})}>
                            Contact
                        </Link>
                        <Button variant="secondary" onClick={signOut}>Sign out</Button>
                    </>
                }
            />
        </PlainPage>
    );
}

function NotFound() {
    return (
        <PlainPage home title="Page not found">
            <EmptyState
                scene="missing"
                title="There is no page at this address"
                description="The link may be old or have a letter missing."
                action={
                    <Link to="/" className={buttonClass({})}>
                        Go to Home
                    </Link>
                }
            />
        </PlainPage>
    );
}

export function App() {
    return (
        <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/terms" element={<TermsPage />} />
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="/refunds" element={<RefundsPage />} />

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
                    <Protected loading={<QuestionSkeleton />}>
                        <AttemptPage />
                    </Protected>
                }
            />

            <Route
                path="/review/session"
                element={
                    <Protected loading={<QuestionSkeleton />}>
                        <RevisionSessionPage />
                    </Protected>
                }
            />

            <Route
                path="/read/:id"
                element={
                    <Protected loading={<ReaderSkeleton />}>
                        <Suspense fallback={<ReaderSkeleton />}><ReadPage /></Suspense>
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
                    <Route path="general-studies" element={<GeneralStudiesPage />} />
                    <Route path="general-studies/full" element={<FullGsTestPage />} />
                    <Route path="general-studies/performance" element={<GsPerformancePage />} />
                    <Route path="questions" element={<LibraryPage />} />
                    <Route path="current-affairs" element={<MagazinesPage />} />
                </Route>
                <Route path="/tests" element={<TestsPage />} />
                <Route path="/tests/:id" element={<TestDetailPage />} />
                <Route path="/attempt/:id/result" element={<ResultPage />} />
                <Route path="/review" element={<RevisionPage />} />
                <Route path="/progress" element={<Suspense fallback={<Page title="Progress"><ProgressSkeleton /></Page>}><ProgressPage /></Suspense>} />
                <Route path="/profile" element={<SettingsPage />} />
                <Route path="/plans" element={<PlansPage />} />
            </Route>

            {/* A frame and a menu of its own. AdminArea lets admins in, and the server checks every request again. */}
            <Route
                path="/admin/*"
                element={
                    <Protected loading={<AdminSkeleton />}>
                        <Suspense fallback={<AdminSkeleton />}><AdminArea /></Suspense>
                    </Protected>
                }
            />

            {/* Old addresses, still used by installed apps and bookmarks. */}
            <Route path="/library" element={<Navigate to="/practice/questions" replace />} />
            <Route path="/magazines" element={<Navigate to="/practice/current-affairs" replace />} />
            <Route path="/import" element={<Navigate to="/admin/uploads" replace />} />
            <Route path="/settings" element={<Navigate to="/profile" replace />} />

            <Route path="*" element={<NotFound />} />
        </Routes>
    );
}
