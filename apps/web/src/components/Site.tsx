import { ChevronDown } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '@/auth/AuthProvider';
import { cn } from '@/lib/utils';
import { Logo } from '@/components/AppShell';
import { buttonClass } from '@/components/ui';

/** What the pages a visitor can read without signing in share. */
export const SITE_WIDTH = 'mx-auto w-full max-w-[1200px] px-4 lg:px-10';

/** Open to everyone, signed in or not. */
export const POLICY_PAGES = [
    { to: '/contact', name: 'Contact' },
    { to: '/terms', name: 'Terms' },
    { to: '/privacy', name: 'Privacy' },
    { to: '/refunds', name: 'Refunds' },
];

export function SiteHeader() {
    const signedIn = useAuth().status === 'authenticated';
    const { pathname } = useLocation();
    return (
        <header className="sticky top-0 z-30 bg-canvas">
            <div className={cn(SITE_WIDTH, 'flex h-16 items-center justify-between')}>
                <Link to="/" aria-label="Mantra, start page">
                    <Logo />
                </Link>
                <div className="flex items-center gap-1">
                    {pathname === '/' && (
                        <a href="#plans" className="flex min-h-12 items-center rounded-control px-4 font-semibold hover:bg-raised">
                            Prices
                        </a>
                    )}
                    {signedIn ? (
                        <Link to="/" className={buttonClass({ variant: 'secondary', size: 'sm' }, 'px-5')}>
                            Go to Home
                        </Link>
                    ) : (
                        <Link to="/login" className={buttonClass({ size: 'sm' }, 'px-5')}>
                            Sign in
                        </Link>
                    )}
                </div>
            </div>
        </header>
    );
}

export function SiteFooter() {
    return (
        <footer className="border-t">
            <div className={cn(SITE_WIDTH, 'py-8 text-sm text-ink-muted')}>
                <Logo className="text-ink" />
                <p className="mt-2 max-w-[60ch]">
                    An independent preparation app, not connected with any government, commission or exam board.
                </p>
                <nav aria-label="Help and rules" className="-mx-3 mt-4 flex flex-wrap">
                    {POLICY_PAGES.map(({ to, name }) => (
                        <Link key={to} to={to} className="flex min-h-12 items-center px-3 font-semibold text-ink underline-offset-4 hover:underline">
                            {name}
                        </Link>
                    ))}
                </nav>
            </div>
        </footer>
    );
}

/** Questions a visitor may have, each with its answer folded under it. */
export function Answers({ of }: { of: { q: string; a: string }[] }) {
    return (
        <div className="divide-y border-y">
            {of.map(({ q, a }) => (
                <details key={q} className="group">
                    <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 text-lg/snug font-semibold [&::-webkit-details-marker]:hidden">
                        {q}
                        <ChevronDown aria-hidden="true" className="size-5 shrink-0 text-ink-muted transition-transform group-open:rotate-180" />
                    </summary>
                    <p className="max-w-[65ch] pb-4 text-ink-muted">{a}</p>
                </details>
            ))}
        </div>
    );
}
