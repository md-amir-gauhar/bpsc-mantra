import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuth } from '@/auth/AuthProvider';
import { Logo } from '@/components/AppShell';
import { BackLink, Button, Input, Label } from '@/components/ui';

const NEXT = [
    { title: 'Choose your exam', body: 'And its date, if it is announced.' },
    { title: 'Answer your first questions', body: 'You see the right answer after each one.' },
    { title: 'Come back tomorrow', body: 'Home tells you what to revise and what is new.' },
];

export function LoginPage() {
    const { status, signIn, signInAsDev, devMode } = useAuth();
    const [email, setEmail] = useState(import.meta.env.VITE_DEV_EMAIL ?? '');
    const [busy, setBusy] = useState(false);

    if (status === 'authenticated') return <Navigate to="/" replace />;

    const handleGoogle = async () => {
        setBusy(true);
        try {
            await signIn();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Sign-in failed');
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="min-h-dvh">
            <header className="flex h-14 items-center border-b border-line px-4 lg:px-12">
                <Link to="/" aria-label="BPSC Mantra, start page" className="flex min-h-11 items-center">
                    <Logo />
                </Link>
            </header>
            <main className="mx-auto max-w-[440px] px-4 py-6 lg:py-16">
                <BackLink to="/">About the app</BackLink>
                <h1 className="mt-1 text-[30px] font-semibold leading-[1.15]">Sign in</h1>
                <p className="mt-1.5 text-ink-muted">New here? This also creates your account.</p>

                {!devMode ? (
                    <Button className="mt-6 w-full" loading={busy} onClick={handleGoogle}>
                        {!busy && <GoogleMark />} Continue with Google
                    </Button>
                ) : (
                    <form
                        className="mt-6"
                        onSubmit={(event) => {
                            event.preventDefault();
                            if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
                                toast.error('Enter a valid email');
                                return;
                            }
                            signInAsDev(email.toLowerCase());
                        }}
                    >
                        <Label htmlFor="dev-email">Email</Label>
                        <Input
                            id="dev-email"
                            type="email"
                            placeholder="you@example.com"
                            value={email}
                            onChange={(event) => setEmail(event.target.value)}
                        />
                        <Button type="submit" className="mt-3 w-full">
                            Continue in dev mode
                        </Button>
                        <p className="mt-2 text-sm text-ink-muted">
                            Firebase is not set up, so this uses the API's local dev sign-in.
                        </p>
                    </form>
                )}
                <p className="mt-3 text-ink-muted">Other learners cannot see your answers or progress.</p>

                <h2 className="mt-9 text-[17px] font-semibold">What happens next</h2>
                <ol className="mt-2 border-b border-line">
                    {NEXT.map(({ title, body }, i) => (
                        <li key={title} className="flex gap-3 border-t border-line py-3">
                            <Step>{i + 1}</Step>
                            <div>
                                <p className="font-semibold leading-snug">{title}</p>
                                <p className="text-ink-muted">{body}</p>
                            </div>
                        </li>
                    ))}
                </ol>
            </main>
        </div>
    );
}

export function Step({ children }: { children: number }) {
    return (
        <span
            aria-hidden="true"
            className="num grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full border-2 border-edge text-[15px] font-semibold"
        >
            {children}
        </span>
    );
}

function GoogleMark() {
    return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" aria-hidden="true">
            <path
                fill="currentColor"
                d="M21.35 11.1H12v3.2h5.35c-.23 1.5-1.7 4.4-5.35 4.4a6.2 6.2 0 1 1 0-12.4c1.77 0 2.96.76 3.64 1.4l2.48-2.4A9.4 9.4 0 0 0 12 2.6a9.4 9.4 0 1 0 0 18.8c5.43 0 9.02-3.8 9.02-9.17 0-.62-.07-1.09-.17-1.13Z"
            />
        </svg>
    );
}
