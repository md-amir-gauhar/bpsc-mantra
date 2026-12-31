import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuth } from '@/auth/AuthProvider';
import { buttonClass, Button } from '@/components/ui';

/** Signs in where it stands. Without Firebase, in local work, it leads to the page that asks for an email. */
export function GoogleButton({ onCard, className }: { onCard?: boolean; className?: string }) {
    const { signIn, devMode } = useAuth();
    const [busy, setBusy] = useState(false);
    const variant = onCard ? 'paper' : 'primary';

    if (devMode) {
        return (
            <Link to="/login" className={buttonClass({ variant }, className)}>
                <GoogleMark /> Continue with Google
            </Link>
        );
    }

    const start = async () => {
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
        <Button variant={variant} className={className} loading={busy} onClick={() => void start()}>
            {!busy && <GoogleMark />} Continue with Google
        </Button>
    );
}

/** Google's own colours, on white as its rules ask. */
function GoogleMark() {
    return (
        <span className="rounded-[7px] bg-paper p-1">
            <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
                <path fill="#4285F4" d="M23 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.2a5.3 5.3 0 0 1-2.3 3.5v2.9h3.7C21.8 18.9 23 15.9 23 12.3z" />
                <path fill="#34A853" d="M12 23.5c3.1 0 5.7-1 7.6-2.8l-3.7-2.9c-1 .7-2.3 1.1-3.9 1.1-3 0-5.5-2-6.4-4.7H1.8v3A11.5 11.5 0 0 0 12 23.5z" />
                <path fill="#FBBC05" d="M5.6 14.2a6.9 6.9 0 0 1 0-4.4v-3H1.8a11.5 11.5 0 0 0 0 10.4z" />
                <path fill="#EA4335" d="M12 5.1c1.7 0 3.2.6 4.4 1.7l3.3-3.3A11.5 11.5 0 0 0 1.8 6.8l3.8 3C6.5 7.1 9 5.1 12 5.1z" />
            </svg>
        </span>
    );
}
