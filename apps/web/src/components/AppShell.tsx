import { useEffect } from 'react';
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

const PLACES: { to: string; label: string; icon: LucideIcon }[] = [
    { to: '/', label: 'Home', icon: House },
    { to: '/practice', label: 'Practice', icon: PencilLine },
    { to: '/review', label: 'Revise', icon: RotateCcw },
    { to: '/tests', label: 'Mocks', icon: ClipboardList },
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

    const sideLink = ({ isActive }: { isActive: boolean }) =>
        cn(
            'flex min-h-11 items-center gap-3 rounded px-3 font-semibold',
            isActive ? 'bg-pick text-brand' : 'text-ink-muted hover:bg-raised hover:text-ink',
        );

    return (
        <div className="flex min-h-dvh">
            <a
                href="#main"
                className="sr-only z-50 rounded bg-surface px-4 py-3 font-semibold text-brand focus:not-sr-only focus:fixed focus:left-2 focus:top-2"
            >
                Skip to the page
            </a>

            <aside className="sticky top-0 hidden h-dvh w-[220px] shrink-0 flex-col border-r border-line px-3 py-5 lg:flex">
                <Logo className="px-3 pb-5" />
                <nav aria-label="Main" className="flex flex-col gap-1">
                    {PLACES.map(({ to, label, icon: Icon }) => (
                        <NavLink key={to} to={to} end={to === '/'} className={sideLink}>
                            <Icon className="h-5 w-5" />
                            {label}
                            {to === '/review' && <DueCount count={dueNow} className="ml-auto" />}
                        </NavLink>
                    ))}
                </nav>
                <nav aria-label="Account" className="mt-auto flex flex-col gap-1">
                    {me?.isAdmin && (
                        <NavLink to="/admin" className={sideLink}>
                            <ShieldCheck className="h-5 w-5" /> Admin
                        </NavLink>
                    )}
                    <NavLink to="/profile" className={sideLink}>
                        <Avatar name={name} className="-ml-1 h-7 w-7 text-sm" />
                        <span className="truncate">Profile</span>
                    </NavLink>
                    <button type="button" className={sideLink({ isActive: false })} onClick={signOut}>
                        <LogOut className="h-5 w-5" /> Sign out
                    </button>
                </nav>
            </aside>

            <div className="flex min-w-0 flex-1 flex-col">
                <header className="flex h-[52px] items-center justify-between border-b border-line pl-4 pr-2 lg:hidden">
                    <Link to="/" aria-label="BPSC Mantra, Home" className="flex min-h-11 items-center">
                        <Logo />
                    </Link>
                    <div className="flex items-center">
                        {me?.isAdmin && (
                            <NavLink
                                to="/admin"
                                className={({ isActive }) =>
                                    cn('flex min-h-11 items-center px-2 font-semibold', isActive ? 'text-ink' : 'text-brand')
                                }
                            >
                                Admin
                            </NavLink>
                        )}
                        <NavLink to="/profile" aria-label="Profile" className="grid h-11 w-11 place-items-center">
                            {({ isActive }) => (
                                <Avatar name={name} className={cn('h-9 w-9', isActive && 'outline-2 outline-offset-2 outline-brand')} />
                            )}
                        </NavLink>
                    </div>
                </header>
                <OfflineNote />
                {devMode && (
                    <p className="border-b border-line px-4 py-1 text-center text-sm text-ink-muted">
                        Dev sign-in is active. Add your VITE_FIREBASE keys to use Google.
                    </p>
                )}

                <main id="main" className="mx-auto w-full max-w-[1176px] flex-1 px-4 pb-28 pt-5 lg:px-12 lg:py-9">
                    <Outlet />
                </main>
            </div>

            <AppOffers />

            <nav
                aria-label="Main"
                className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
            >
                {PLACES.map(({ to, label, icon: Icon }) => (
                    <NavLink
                        key={to}
                        to={to}
                        end={to === '/'}
                        className={({ isActive }) =>
                            cn(
                                'relative flex min-h-[60px] flex-col items-center justify-center gap-0.5 text-sm font-semibold',
                                isActive ? 'text-brand' : 'text-ink-muted',
                            )
                        }
                    >
                        <Icon className="h-[22px] w-[22px]" />
                        {label}
                        {to === '/review' && <DueCount count={dueNow} className="absolute left-1/2 top-0.5 ml-2" />}
                    </NavLink>
                ))}
            </nav>
        </div>
    );
}

export function Logo({ className }: { className?: string }) {
    return (
        <span className={cn('flex items-center gap-2.5 text-[17px] font-semibold', className)}>
            <span
                lang="hi"
                aria-hidden="true"
                className="grid h-8 w-8 place-items-center rounded-full border-2 border-brand bg-brand pt-0.5 text-base text-on-brand"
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
            className={cn('grid shrink-0 place-items-center rounded-full bg-raised font-semibold text-ink', className)}
        >
            {initials(name)}
        </span>
    );
}

function DueCount({ count, className }: { count: number; className?: string }) {
    if (count === 0) return null;
    return (
        <span className={cn('num rounded-full bg-brand px-1.5 text-sm font-semibold leading-5 text-on-brand', className)}>
            {count > 99 ? '99+' : count}
            <span className="sr-only"> due</span>
        </span>
    );
}
