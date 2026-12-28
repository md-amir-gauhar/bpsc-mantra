import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
    BookOpen,
    BrainCircuit,
    ChevronRight,
    Flame,
    LayoutDashboard,
    Library,
    LogOut,
    Settings,
    Sparkles,
    Upload,
    type LucideIcon,
} from 'lucide-react';
import { useAuth } from '@/auth/AuthProvider';
import { api } from '@/lib/api';
import { cn, initials } from '@/lib/utils';
import { Badge, Button } from '@/components/ui';
import { useMe } from '@/lib/useMe';

const NAV: { to: string; label: string; icon: LucideIcon; end?: boolean }[] = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/review', label: 'Review', icon: BrainCircuit },
    { to: '/tests', label: 'Tests', icon: Sparkles },
    { to: '/magazines', label: 'Magazines', icon: BookOpen },
    { to: '/library', label: 'Library', icon: Library },
    { to: '/import', label: 'Import', icon: Upload },
];

export function AppShell() {
    const { user, signOut, devMode } = useAuth();
    const me = useMe();
    const nav = NAV.filter(({ to }) => to !== '/import' || me.data?.user.isAdmin);
    const navigate = useNavigate();

    const { data } = useQuery({
        queryKey: ['dashboard'],
        queryFn: api.stats.dashboard,
        staleTime: 60_000,
    });

    const dueNow = (data?.review.dueNow ?? 0) + (data?.review.newCards ?? 0);
    const streak = data?.user.streak ?? 0;

    return (
        <div className="flex min-h-dvh">
            <aside className="sticky top-0 hidden h-dvh w-[248px] shrink-0 flex-col border-r border-line-soft bg-surface/60 backdrop-blur-xl lg:flex">
                <div className="flex items-center gap-2.5 px-5 py-6">
                    <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-aqua text-[15px] font-black text-canvas">
                        म
                    </div>
                    <div className="leading-tight">
                        <p className="text-[15px] font-bold tracking-tight">Mantra</p>
                        <p className="text-[11px] text-ink-faint">practice that remembers</p>
                    </div>
                </div>

                <nav className="flex flex-1 flex-col gap-1 px-3">
                    {nav.map(({ to, label, icon: Icon, end }) => (
                        <NavLink key={to} to={to} end={end}>
                            {({ isActive }) => (
                                <span
                                    className={cn(
                                        'relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                                        isActive ? 'text-white' : 'text-ink-muted hover:bg-white/4 hover:text-ink',
                                    )}
                                >
                                    {isActive && (
                                        <motion.span
                                            layoutId="nav-active"
                                            className="absolute inset-0 rounded-xl border border-brand-500/25 bg-brand-500/12"
                                            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                                        />
                                    )}
                                    <Icon className="relative z-10 h-[18px] w-[18px]" />
                                    <span className="relative z-10">{label}</span>
                                    {to === '/review' && dueNow > 0 && (
                                        <span className="relative z-10 ml-auto num rounded-full bg-brand-600 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                                            {dueNow > 999 ? '999+' : dueNow}
                                        </span>
                                    )}
                                </span>
                            )}
                        </NavLink>
                    ))}
                </nav>

                <div className="px-3 pb-3">
                    <button
                        type="button"
                        onClick={() => navigate('/settings')}
                        className="group flex w-full items-center gap-3 rounded-xl border border-line-soft bg-elevated/60 p-2.5 text-left transition-colors hover:border-line"
                    >
                        {user?.photoUrl ? (
                            <img src={user.photoUrl} alt="" className="h-9 w-9 rounded-lg object-cover" />
                        ) : (
                            <div className="grid h-9 w-9 place-items-center rounded-lg bg-brand-500/15 text-[13px] font-semibold text-brand-300">
                                {initials(user?.displayName ?? user?.email)}
                            </div>
                        )}
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-[13px] font-medium">{user?.displayName ?? 'Aspirant'}</p>
                            <p className="truncate text-[11px] text-ink-faint">{user?.email}</p>
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-ink-faint transition-transform group-hover:translate-x-0.5" />
                    </button>

                    <div className="mt-2 flex items-center justify-between px-1">
                        {streak > 0 ? (
                            <Badge tone="warn">
                                <Flame className="h-3 w-3" /> {streak} day streak
                            </Badge>
                        ) : (
                            <span className="text-[11px] text-ink-faint">Start a streak today</span>
                        )}
                        <Button variant="ghost" size="icon" onClick={signOut} aria-label="Sign out">
                            <LogOut className="h-4 w-4" />
                        </Button>
                    </div>
                </div>
            </aside>

            <div className="flex min-w-0 flex-1 flex-col">
                {devMode && (
                    <div className="border-b border-warn/25 bg-warn/10 px-6 py-2 text-center text-[12px] text-warn">
                        Dev sign-in is active. Add your <span className="font-mono">VITE_FIREBASE_*</span> keys to enable
                        Google login.
                    </div>
                )}

                <MobileNav dueNow={dueNow} nav={nav} />

                <main className="mx-auto w-full max-w-295 flex-1 px-5 py-7 lg:px-8 lg:py-10">
                    <Outlet />
                </main>
            </div>
        </div>
    );
}

function MobileNav({ dueNow, nav }: { dueNow: number; nav: typeof NAV }) {
    return (
        <div className="sticky top-0 z-30 flex items-center gap-1 overflow-x-auto border-b border-line-soft bg-canvas/85 px-3 py-2 backdrop-blur-xl lg:hidden">
            {[...nav, { to: '/settings', label: 'Settings', icon: Settings }].map(
                ({ to, label, icon: Icon, ...rest }) => (
                    <NavLink key={to} to={to} {...rest}>
                        {({ isActive }) => (
                            <span
                                className={cn(
                                    'flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[13px] font-medium',
                                    isActive ? 'bg-brand-500/15 text-brand-300' : 'text-ink-muted',
                                )}
                            >
                                <Icon className="h-4 w-4" />
                                {label}
                                {to === '/review' && dueNow > 0 && (
                                    <span className="num rounded-full bg-brand-600 px-1.5 text-[10px] text-white">{dueNow}</span>
                                )}
                            </span>
                        )}
                    </NavLink>
                ),
            )}
        </div>
    );
}
