import { Component, useEffect, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigationType } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
    ChartNoAxesColumn,
    ClipboardList,
    House,
    LogOut,
    PencilLine,
    RotateCcw,
    ShieldCheck,
    type LucideIcon,
} from 'lucide-react';
import { useAuth } from '@/auth/AuthProvider';
import { api } from '@/lib/api';
import { sendKeptAnswers } from '@/lib/attemptStore';
import { useOnline } from '@/lib/pwa';
import { cn, initials } from '@/lib/utils';
import { useMe } from '@/lib/useMe';
import { AppOffers, OfflineNote } from '@/components/PwaBanners';
import { Button, EmptyState, Page } from '@/components/ui';

const PLACES: { to: string; label: string; icon: LucideIcon }[] = [
    { to: '/', label: 'Home', icon: House },
    { to: '/practice', label: 'Practice', icon: PencilLine },
    { to: '/tests', label: 'Mocks', icon: ClipboardList },
    { to: '/review', label: 'Revision', icon: RotateCcw },
    { to: '/progress', label: 'Progress', icon: ChartNoAxesColumn },
];

export function AppShell() {
    const { signOut, devMode, user } = useAuth();
    const me = useMe().data?.user;
    const online = useOnline();
    const owner = user?.email;
    const { pathname } = useLocation();

    // Answers a lost connection left on this phone, for sets that are not open now.
    useEffect(() => {
        if (online && owner) void sendKeptAnswers(owner);
    }, [online, owner]);

    // A new page starts at its top. Going back keeps the place.
    const arrived = useNavigationType();
    useEffect(() => {
        if (arrived !== 'POP') window.scrollTo(0, 0);
    }, [pathname, arrived]);

    const { data } = useQuery({
        queryKey: ['dashboard'],
        queryFn: api.stats.dashboard,
        staleTime: 60_000,
    });
    const dueNow = data?.review.dueNow ?? 0;
    const name = me?.displayName ?? user?.displayName ?? user?.email ?? '';

    // Pages outside the five, such as Profile, light none of them.
    const here = PLACES.findIndex(({ to }) => (to === '/' ? pathname === '/' : pathname.startsWith(to)));

    const sideLink = ({ isActive }: { isActive: boolean }) =>
        cn(
            'flex min-h-12 items-center gap-3 rounded-control px-3',
            isActive ? 'font-semibold text-brand' : 'text-ink-muted hover:text-ink',
        );

    return (
        <div className="flex min-h-dvh">
            <a
                href="#main"
                className="sr-only z-50 rounded-control bg-surface px-4 py-3 font-semibold text-brand focus:not-sr-only focus:fixed focus:left-2 focus:top-2"
            >
                Skip to the page
            </a>

            <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r bg-surface p-3 lg:flex">
                <Logo className="mb-4 px-3" />
                <nav aria-label="Main" className="relative isolate space-y-1">
                    {here >= 0 && (
                        <span
                            aria-hidden="true"
                            className={cn(highlight, 'inset-x-0 top-0 h-12 rounded-control bg-pick')}
                            style={{ transform: `translateY(${here * 52}px)` }}
                        />
                    )}
                    {PLACES.map(({ to, label, icon: Icon }) => (
                        <NavLink key={to} to={to} end={to === '/'} className={sideLink}>
                            <Icon className="size-5" strokeWidth={1.75} />
                            {label}
                            {to === '/review' && dueNow > 0 && (
                                <span className="num ml-auto text-sm font-semibold text-review">{dueNow} due</span>
                            )}
                        </NavLink>
                    ))}
                </nav>
                <nav aria-label="Account" className="mt-auto space-y-1">
                    {me?.isAdmin && (
                        <NavLink to="/admin" className={sideLink}>
                            <ShieldCheck className="size-5" strokeWidth={1.75} /> Admin
                        </NavLink>
                    )}
                    <NavLink to="/profile" className={sideLink}>
                        <Avatar name={name} className="-ml-1 size-7 border-edge text-ink" /> Profile
                    </NavLink>
                    <button type="button" className={cn(sideLink({ isActive: false }), 'w-full')} onClick={signOut}>
                        <LogOut className="size-5" strokeWidth={1.75} /> Sign out
                    </button>
                </nav>
            </aside>

            <div className="flex min-w-0 flex-1 flex-col">
                <OfflineNote />
                <header className="relative z-10 flex h-14 items-center justify-between pl-4 pr-1 text-on-band lg:hidden">
                    <Link to="/" aria-label="BPSC Mantra, Home" className="outline-on-band">
                        <Logo onBand />
                    </Link>
                    <div className="flex items-center">
                        {me?.isAdmin && (
                            <NavLink
                                to="/admin"
                                className={({ isActive }) =>
                                    cn('flex min-h-12 items-center px-3 font-semibold outline-on-band', isActive && 'underline underline-offset-4')
                                }
                            >
                                Admin
                            </NavLink>
                        )}
                        <NavLink to="/profile" aria-label="Profile" className="grid size-12 place-items-center outline-on-band">
                            {({ isActive }) => <Avatar name={name} className={cn('size-8 border-on-band', isActive && 'bg-on-band text-band')} />}
                        </NavLink>
                    </div>
                </header>

                <main id="main" className="flex-1 pb-[calc(80px+env(safe-area-inset-bottom))] lg:pb-0">
                    <Crash inside at={pathname}>
                        <Outlet />
                    </Crash>
                    {devMode && (
                        <p className="px-4 pb-4 text-center text-sm text-ink-muted">
                            Dev sign-in is active. Add your VITE_FIREBASE keys to use Google.
                        </p>
                    )}
                </main>
            </div>

            <AppOffers />

            <nav
                aria-label="Main"
                className="fixed inset-x-0 bottom-0 isolate z-30 grid grid-cols-5 border-t bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
            >
                {here >= 0 && (
                    <span
                        aria-hidden="true"
                        className={cn(highlight, 'left-0 top-1.5 grid w-1/5 place-items-center')}
                        style={{ transform: `translateX(${here * 100}%)` }}
                    >
                        <span className="h-8 w-14 rounded-full bg-pick" />
                    </span>
                )}
                {PLACES.map(({ to, label, icon: Icon }) => (
                    <NavLink
                        key={to}
                        to={to}
                        end={to === '/'}
                        className={({ isActive }) =>
                            cn(
                                'flex min-h-16 flex-col items-center justify-center text-sm',
                                isActive ? 'font-semibold text-brand' : 'text-ink-muted',
                            )
                        }
                    >
                        <span className="relative">
                            <Icon className="size-6" strokeWidth={1.75} />
                            {to === '/review' && dueNow > 0 && (
                                <span className="num absolute -top-1.5 left-4 rounded-full bg-review px-1.5 text-sm/5 font-semibold text-surface">
                                    {dueNow > 99 ? '99+' : dueNow}
                                    <span className="sr-only"> due</span>
                                </span>
                            )}
                        </span>
                        {label}
                    </NavLink>
                ))}
            </nav>
        </div>
    );
}

/** One mark that travels to the place you open. After Animated Background by Motion Primitives (MIT, https://motion-primitives.com). */
const highlight = 'absolute -z-10 motion-safe:transition-transform motion-safe:duration-250 motion-safe:ease-out';

/** Sign-in and first set-up: the same blue, one narrow card and nothing else to press. */
export function PlainPage({ title, note, home, children }: { title: string; note?: string; home?: boolean; children: ReactNode }) {
    const width = 'mx-auto w-full max-w-[560px] px-4';
    return (
        <div className="min-h-dvh">
            <header className="band pb-16 text-on-band">
                <div className={width}>
                    {home ? (
                        <Link to="/" aria-label="BPSC Mantra, start page" className="inline-block outline-on-band">
                            <Logo onBand className="h-14" />
                        </Link>
                    ) : (
                        <Logo onBand className="h-14" />
                    )}
                    <h1 className="mt-2 text-2xl font-semibold lg:mt-6">{title}</h1>
                    {note && <p className="mt-0.5">{note}</p>}
                </div>
            </header>
            <main className={cn(width, 'relative -mt-12 pb-10')}>{children}</main>
        </div>
    );
}

const reload = () => window.location.reload();

interface CrashState {
    failed: false | 'broken' | 'offline';
}

/**
 * Catches a page that breaks while it is drawn, or a part of the app that could not be downloaded, which would
 * otherwise leave a blank screen. `inside` keeps the navigation, so the other pages stay one tap away:
 * `at` is the address, and a new one gets a fresh start.
 */
export class Crash extends Component<{ inside?: boolean; at?: string; children: ReactNode }, CrashState> {
    override state: CrashState = { failed: false };

    static getDerivedStateFromError(error: unknown): CrashState {
        // A part of the app that is not on this phone yet. Each browser words a failed import() in its own way.
        const missing = /import|module script/i.test(String(error));
        return { failed: missing && !navigator.onLine ? 'offline' : 'broken' };
    }

    override componentDidCatch() {
        if (this.state.failed === 'offline') window.addEventListener('online', reload);
    }

    override componentDidUpdate(before: { at?: string }) {
        if (!this.state.failed || before.at === this.props.at) return;
        window.removeEventListener('online', reload);
        this.setState({ failed: false });
    }

    override componentWillUnmount() {
        window.removeEventListener('online', reload);
    }

    override render() {
        if (!this.state.failed) return this.props.children;
        const offline = this.state.failed === 'offline';
        const message = (
            <EmptyState
                role="alert"
                scene={offline ? 'offline' : 'trouble'}
                title={offline ? 'You are offline' : 'This page stopped working'}
                description={
                    offline
                        ? 'This page is not saved on this phone yet. It opens by itself when you are connected again.'
                        : 'Reload it to carry on. Answers you gave are safe.'
                }
                action={
                    <>
                        <Button onClick={reload}>Reload</Button>
                        {/* A full load, because what broke may still be in memory. */}
                        <Button variant="secondary" onClick={() => window.location.assign('/')}>
                            Go to Home
                        </Button>
                    </>
                }
            />
        );
        const title = 'Could not show this page';
        return this.props.inside ? <Page title={title}>{message}</Page> : <PlainPage title={title}>{message}</PlainPage>;
    }
}

/** While it is not known who is signed in: the top of every page, which stays put when the page arrives. */
export function Splash() {
    return (
        <div role="status" aria-label="Loading" className="band h-44 px-4 text-on-band">
            <Logo onBand className="h-14" />
        </div>
    );
}

export function Logo({ className, onBand }: { className?: string; onBand?: boolean }) {
    return (
        <span className={cn('flex min-h-12 items-center gap-2.5 text-base font-semibold', className)}>
            <span
                lang="hi"
                aria-hidden="true"
                className={cn('grid size-8 place-items-center rounded-control text-lg/none', onBand ? 'bg-on-band text-band' : 'sheen')}
            >
                म
            </span>
            BPSC Mantra
        </span>
    );
}

function Avatar({ name, className }: { name: string; className?: string }) {
    return (
        <span
            aria-hidden="true"
            className={cn('grid shrink-0 place-items-center rounded-full border text-sm font-semibold', className)}
        >
            {initials(name)}
        </span>
    );
}
