import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuth } from '@/auth/AuthProvider';
import { Logo } from '@/components/AppShell';
import { Button, Input } from '@/components/ui';

const POINTS = [
    { title: 'Practise', body: 'Work through MCQs and see the answer as you go.' },
    { title: 'Remember', body: 'Each question comes back after a gap that grows as you get it right.' },
    { title: 'Improve', body: 'See which topics you get wrong most and practise those.' },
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
        <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
            <div className="hidden flex-col justify-between bg-navy p-12 text-white lg:flex">
                <Link to="/" className="self-start">
                    <Logo className="text-lg text-white [&>span]:bg-white [&>span]:text-navy" />
                </Link>

                <div className="max-w-md">
                    <h1 className="text-[40px] font-bold leading-[1.12] tracking-tight">
                        Prepare for BPSC. Remember what you study.
                    </h1>
                    <dl className="mt-10 space-y-5">
                        {POINTS.map(({ title, body }) => (
                            <div key={title}>
                                <dt className="font-semibold">{title}</dt>
                                <dd className="mt-0.5 text-white/75">{body}</dd>
                            </div>
                        ))}
                    </dl>
                </div>

                <p className="text-[13px] text-white/75">For BPSC and other Bihar government recruitment exams.</p>
            </div>

            <div className="grid place-items-center px-6 py-16">
                <div className="plate w-full max-w-sm rounded-2xl p-8">
                    <Link to="/" className="mb-7 inline-block lg:hidden">
                        <Logo />
                    </Link>

                    <h2 className="text-xl font-semibold tracking-tight text-navy">Sign in</h2>
                    <p className="mt-1.5 text-sm text-ink-muted">
                        New here? This also creates your account, where your plan and progress are saved.
                    </p>

                    {!devMode ? (
                        <Button size="lg" className="mt-7 w-full" loading={busy} onClick={handleGoogle}>
                            <GoogleMark /> Continue with Google
                        </Button>
                    ) : (
                        <form
                            className="mt-7 space-y-3"
                            onSubmit={(event) => {
                                event.preventDefault();
                                if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
                                    toast.error('Enter a valid email');
                                    return;
                                }
                                signInAsDev(email.toLowerCase());
                            }}
                        >
                            <Input
                                type="email"
                                placeholder="you@example.com"
                                value={email}
                                onChange={(event) => setEmail(event.target.value)}
                                autoFocus
                            />
                            <Button size="lg" type="submit" className="w-full">
                                Continue in dev mode
                            </Button>
                            <p className="text-center text-[12px] leading-relaxed text-ink-faint">
                                Firebase isn't configured yet, so this uses the API's local dev token.
                            </p>
                        </form>
                    )}

                    <p className="mt-6 text-center text-[12px] leading-relaxed text-ink-faint">
                        Your answers and progress are visible only to you.
                    </p>
                </div>
            </div>
        </div>
    );
}

function GoogleMark() {
    return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" aria-hidden="true">
            <path
                fill="#fff"
                d="M21.35 11.1H12v3.2h5.35c-.23 1.5-1.7 4.4-5.35 4.4a6.2 6.2 0 1 1 0-12.4c1.77 0 2.96.76 3.64 1.4l2.48-2.4A9.4 9.4 0 0 0 12 2.6a9.4 9.4 0 1 0 0 18.8c5.43 0 9.02-3.8 9.02-9.17 0-.62-.07-1.09-.17-1.13Z"
            />
        </svg>
    );
}
