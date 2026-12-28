import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
    ChartNoAxesColumn,
    ClipboardList,
    Ellipsis,
    House,
    LogOut,
    PencilLine,
    RotateCcw,
    ShieldCheck,
    UserRound,
    type LucideIcon,
} from 'lucide-react';
import { useAuth } from '@/auth/AuthProvider';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useMe } from '@/lib/useMe';
import { InstallBanner } from '@/components/PwaBanners';
import { Button } from '@/components/ui';

interface NavItem {
    to: string;
    label: string;
    /** Shorter name for the phone tab bar. */
    short?: string;
    icon: LucideIcon;
}

const MAIN: NavItem[] = [
    { to: '/', label: 'Home', icon: House },
    { to: '/practice', label: 'Practice', icon: PencilLine },
    { to: '/review', label: 'Smart Revision', short: 'Revise', icon: RotateCcw },
    { to: '/tests', label: 'Mock Tests', short: 'Mocks', icon: ClipboardList },
];

const MORE: NavItem[] = [
    { to: '/progress', label: 'My Progress', icon: ChartNoAxesColumn },
    { to: '/profile', label: 'Profile', icon: UserRound },
];

const ADMIN: NavItem = { to: '/admin', label: 'Admin', icon: ShieldCheck };

export function AppShell() {
    const { signOut, devMode } = useAuth();
    const isAdmin = useMe().data?.user.isAdmin;
    const more = isAdmin ? [...MORE, ADMIN] : MORE;

    const { data } = useQuery({
        queryKey: ['dashboard'],
        queryFn: api.stats.dashboard,
        staleTime: 60_000,
    });
    const dueNow = data?.review.dueNow ?? 0;

    return (
        <div className="flex min-h-dvh">
            <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-line-soft bg-surface px-3 py-6 lg:flex">
                <Logo className="px-3 pb-6" />
                <nav aria-label="Main" className="flex flex-1 flex-col gap-1">
                    {[...MAIN, ...more].map(({ to, label, icon: Icon }) => (
                        <NavLink
                            key={to}
                            to={to}
                            end={to === '/'}
                            className={({ isActive }) =>
                                cn(
                                    'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors',
                                    isActive
                                        ? 'bg-brand/10 font-semibold text-brand'
                                        : 'font-medium text-ink-muted hover:bg-raised hover:text-ink',
                                )
                            }
                        >
                            <Icon className="h-[18px] w-[18px]" />
                            {label}
                            {to === '/review' && <DueCount count={dueNow} className="ml-auto" />}
                        </NavLink>
                    ))}
                </nav>
                <Button variant="ghost" className="justify-start px-3" onClick={signOut}>
                    <LogOut className="h-[18px] w-[18px]" /> Sign out
                </Button>
            </aside>

            <div className="flex min-w-0 flex-1 flex-col">
                {devMode && (
                    <div className="border-b border-accent/40 bg-accent/10 px-6 py-2 text-center text-[12px] text-warn">
                        Dev sign-in is active. Add your <span className="font-mono">VITE_FIREBASE_*</span> keys to enable
                        Google login.
                    </div>
                )}

                <header className="border-b border-line-soft bg-surface px-5 py-3 lg:hidden">
                    <Logo />
                </header>

                <main className="mx-auto w-full max-w-6xl flex-1 px-5 pb-28 pt-6 lg:px-8 lg:py-10">
                    <Outlet />
                </main>
            </div>

            <InstallBanner />
            <TabBar dueNow={dueNow} more={more} />
        </div>
    );
}

export function Logo({ className }: { className?: string }) {
    return (
        <div className={cn('flex items-center gap-2.5 font-bold text-navy', className)}>
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-navy text-[15px] text-white" aria-hidden="true">
                म
            </span>
            BPSC Mantra
        </div>
    );
}

function DueCount({ count, className }: { count: number; className?: string }) {
    if (count === 0) return null;
    return (
        <span className={cn('num rounded-md bg-accent/20 px-1.5 py-0.5 text-[12px] font-semibold leading-4 text-warn', className)}>
            {count > 99 ? '99+' : count}
            <span className="sr-only"> due</span>
        </span>
    );
}

function TabBar({ dueNow, more }: { dueNow: number; more: NavItem[] }) {
    const { pathname } = useLocation();
    const [open, setOpen] = useState(false);
    const moreActive = more.some(({ to }) => pathname.startsWith(to));

    useEffect(() => setOpen(false), [pathname]);

    useEffect(() => {
        if (!open) return;
        const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [open]);

    const tab = (active: boolean) =>
        cn(
            'relative flex min-h-14 w-full flex-col items-center justify-center gap-1 text-[12px]',
            active ? 'font-semibold text-brand' : 'font-medium text-ink-muted',
        );

    return (
        <div className="lg:hidden">
            {open && <div className="fixed inset-0 z-30 bg-navy/30" onClick={() => setOpen(false)} />}

            <nav
                aria-label="Main"
                className="fixed inset-x-0 bottom-0 z-40 border-t border-line-soft bg-surface pb-[env(safe-area-inset-bottom)]"
            >
                {open && (
                    <div id="more-menu" className="border-b border-line-soft p-2">
                        {more.map(({ to, label, icon: Icon }) => (
                            <NavLink
                                key={to}
                                to={to}
                                onClick={() => setOpen(false)}
                                className={({ isActive }) =>
                                    cn(
                                        'flex min-h-12 items-center gap-3 rounded-lg px-4 text-[15px]',
                                        isActive ? 'bg-brand/10 font-semibold text-brand' : 'font-medium text-ink',
                                    )
                                }
                            >
                                <Icon className="h-5 w-5" /> {label}
                            </NavLink>
                        ))}
                    </div>
                )}

                <div className="grid grid-cols-5">
                    {MAIN.map(({ to, label, short, icon: Icon }) => (
                        <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => tab(isActive && !open)}>
                            <Icon className="h-5 w-5" />
                            {short ?? label}
                            {to === '/review' && <DueCount count={dueNow} className="absolute left-1/2 top-1 ml-1.5" />}
                        </NavLink>
                    ))}
                    <button
                        type="button"
                        aria-expanded={open}
                        aria-controls="more-menu"
                        onClick={() => setOpen((value) => !value)}
                        className={tab(open || moreActive)}
                    >
                        <Ellipsis className="h-5 w-5" />
                        More
                    </button>
                </div>
            </nav>
        </div>
    );
}
