import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { BrainCircuit, LineChart, Sparkles, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/auth/AuthProvider';
import { Button, Input } from '@/components/ui';

const HIGHLIGHTS = [
    { icon: Upload, title: 'Any CSV becomes a test', body: 'Drop a file, map the columns, name your paper. Done in seconds.' },
    { icon: BrainCircuit, title: 'It remembers for you', body: 'Every question comes back on the day you were about to forget it.' },
    { icon: Sparkles, title: 'Smart filters', body: 'Build tests from labels, mistakes, bookmarks or leeches — live, every time.' },
    { icon: LineChart, title: 'See the weak spots', body: 'Accuracy per subject, speed traps, and your real retention curve.' },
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
            <div className="relative hidden flex-col justify-between overflow-hidden border-r border-line-soft p-12 lg:flex">
                <div className="flex items-center gap-3">
                    <div className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-aqua text-lg font-black text-canvas">
                        म
                    </div>
                    <span className="text-lg font-bold tracking-tight">Mantra</span>
                </div>

                <div className="max-w-lg">
                    <motion.h1
                        initial={{ opacity: 0, y: 16 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                        className="text-[42px] font-extrabold leading-[1.08] tracking-tight"
                    >
                        Stop re-reading.
                        <br />
                        <span className="text-gradient">Start recalling.</span>
                    </motion.h1>
                    <motion.p
                        initial={{ opacity: 0, y: 16 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.6, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
                        className="mt-4 text-[15px] leading-relaxed text-ink-muted"
                    >
                        Turn your own current-affairs notes into mock tests, then let the forgetting curve decide what
                        you practise each morning.
                    </motion.p>

                    <div className="mt-10 grid gap-5 sm:grid-cols-2">
                        {HIGHLIGHTS.map(({ icon: Icon, title, body }, i) => (
                            <motion.div
                                key={title}
                                initial={{ opacity: 0, y: 14 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.5, delay: 0.15 + i * 0.07 }}
                            >
                                <div className="mb-2 grid h-9 w-9 place-items-center rounded-lg bg-brand-500/12 text-brand-300">
                                    <Icon className="h-[18px] w-[18px]" />
                                </div>
                                <p className="text-[13px] font-semibold">{title}</p>
                                <p className="mt-1 text-[13px] leading-relaxed text-ink-faint">{body}</p>
                            </motion.div>
                        ))}
                    </div>
                </div>

                <p className="text-[12px] text-ink-faint">Built for BPSC, UPSC, SSC and every state PSC.</p>
            </div>

            <div className="grid place-items-center px-6 py-16">
                <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.5 }}
                    className="plate w-full max-w-sm rounded-2xl p-8"
                >
                    <div className="mb-7 text-center lg:hidden">
                        <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-brand-500 to-aqua text-xl font-black text-canvas">
                            म
                        </div>
                        <h1 className="text-xl font-bold tracking-tight">Mantra</h1>
                    </div>

                    <h2 className="text-xl font-semibold tracking-tight">Welcome back</h2>
                    <p className="mt-1.5 text-sm text-ink-muted">
                        Sign in to pick up your streak where you left it.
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
                        Your question banks stay private to your account.
                    </p>
                </motion.div>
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
