import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuth } from '@/auth/AuthProvider';
import { PlainPage } from '@/components/AppShell';
import { GoogleButton } from '@/components/GoogleButton';
import { Button, Card, inlineLinkClass, Input, Label, Section } from '@/components/ui';

const NEXT = [
    { title: 'Choose your exam', body: 'And its date, if it is announced.' },
    { title: 'Answer your first questions', body: 'You see the right answer after each one.' },
    { title: 'Come back tomorrow', body: 'Home tells you what to revise and what is new.' },
];

export function LoginPage() {
    const { status, signInAsDev, devMode } = useAuth();
    const [email, setEmail] = useState(import.meta.env.VITE_DEV_EMAIL ?? '');

    /** Where they were going, from a page that asked them to sign in first. */
    const next: string = useLocation().state?.next ?? '/';

    if (status === 'authenticated') return <Navigate to={next} replace />;

    return (
        <PlainPage home title="Sign in" note="New here? This also creates your account.">
            <Card className="p-4 lg:p-6">
                {!devMode ? (
                    <GoogleButton className="w-full" />
                ) : (
                    <form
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
                <p className="mt-3 text-sm text-ink-muted">Other learners cannot see your answers or progress.</p>
                <p className="mt-2 text-sm text-ink-muted">
                    By continuing you accept the <Link to="/terms" className={inlineLinkClass}>terms</Link> and the{' '}
                    <Link to="/privacy" className={inlineLinkClass}>privacy page</Link>.
                </p>
            </Card>

            <Section rows title="What happens next" className="mt-7">
                <ol className="divide-y">
                    {NEXT.map(({ title, body }, i) => (
                        <li key={title} className="flex gap-4 p-4">
                            <span aria-hidden="true" className="num text-lg/snug font-semibold text-brand">
                                {i + 1}
                            </span>
                            <div>
                                <p className="font-semibold leading-snug">{title}</p>
                                <p className="text-ink-muted">{body}</p>
                            </div>
                        </li>
                    ))}
                </ol>
            </Section>
        </PlainPage>
    );
}
