import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
    ArrowLeft,
    CircleHelp,
    History,
    LayoutDashboard,
    ListTree,
    LogOut,
    Menu,
    ReceiptIndianRupee,
    Tags,
    Timer,
    Upload,
    Users,
    type LucideIcon,
} from 'lucide-react';
import { useAuth } from '@/auth/AuthProvider';
import { Crash, Logo, sideLink, SkipLink, useStartAtTop } from '@/components/AppShell';
import { AppOffers, OfflineNote } from '@/components/PwaBanners';
import { Badge, Button, Modal } from '@/components/ui';

const PLACES: { to: string; label: string; icon: LucideIcon }[] = [
    { to: '/admin', label: 'Overview', icon: LayoutDashboard },
    { to: '/admin/users', label: 'Users', icon: Users },
    { to: '/admin/orders', label: 'Orders', icon: ReceiptIndianRupee },
    { to: '/admin/plans', label: 'Plans', icon: Tags },
    { to: '/admin/questions', label: 'Questions', icon: CircleHelp },
    { to: '/admin/topics', label: 'Topics', icon: ListTree },
    { to: '/admin/tests', label: 'Tests', icon: Timer },
    { to: '/admin/uploads', label: 'Uploads', icon: Upload },
    { to: '/admin/log', label: 'Log', icon: History },
];

/** Admin has a frame of its own, so that it is never mistaken for what learners see. */
export function AdminShell() {
    const { pathname } = useLocation();
    // The address the menu was opened at: going anywhere closes it, the Back button included.
    const [openAt, setOpenAt] = useState<string | null>(null);
    useStartAtTop();

    return (
        <div className="flex min-h-dvh">
            <SkipLink />
            <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col overflow-y-auto border-r p-3 lg:flex">
                <Name className="mb-5 mt-2 px-3" />
                <AdminMenu />
            </aside>

            <div className="flex min-w-0 flex-1 flex-col">
                <OfflineNote />
                <header className="flex h-14 items-center gap-1 px-1 lg:hidden">
                    <Button variant="ghost" size="icon" aria-label="Open the admin menu" aria-haspopup="dialog" onClick={() => setOpenAt(pathname)}>
                        <Menu className="size-6" />
                    </Button>
                    <Name />
                </header>
                <main id="main" className="flex-1">
                    <Crash inside at={pathname}>
                        <Outlet />
                    </Crash>
                </main>
            </div>

            <Modal open={openAt === pathname} onClose={() => setOpenAt(null)} title="Admin menu">
                <AdminMenu onPick={() => setOpenAt(null)} />
            </Modal>
            <AppOffers />
        </div>
    );
}

function Name({ className }: { className?: string }) {
    return (
        <Link to="/admin" aria-label="Mantra Admin, overview" className={className}>
            <span className="flex items-center gap-2">
                <Logo /> <Badge>Admin</Badge>
            </span>
        </Link>
    );
}

/** `onPick` closes the phone's menu, also when the page picked is the one already open. */
function AdminMenu({ onPick }: { onPick?: () => void }) {
    const { signOut } = useAuth();
    return (
        <>
            <nav aria-label="Admin" className="space-y-1">
                {PLACES.map(({ to, label, icon: Icon }) => (
                    <NavLink key={to} to={to} end={to === '/admin'} className={sideLink} onClick={onPick}>
                        <Icon className="size-5" />
                        {label}
                    </NavLink>
                ))}
            </nav>
            <div className="mt-3 space-y-1 border-t pt-3 lg:mt-auto">
                <Link to="/" className={sideLink({ isActive: false })}>
                    <ArrowLeft className="size-5" /> Back to the app
                </Link>
                <button type="button" className={`${sideLink({ isActive: false })} w-full`} onClick={signOut}>
                    <LogOut className="size-5" /> Sign out
                </button>
            </div>
        </>
    );
}
