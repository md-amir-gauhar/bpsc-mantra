import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuth } from '@/auth/AuthProvider';
import { buttonClass, Button } from '@/components/ui';

/** Signs in where it stands. Without Firebase, in local work, it leads to the page that asks for an email. */
export function GoogleButton({ onBand, className }: { onBand?: boolean; className?: string }) {
    const { signIn, devMode } = useAuth();
    const [busy, setBusy] = useState(false);
    const variant = onBand ? 'band' : 'primary';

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

function GoogleMark() {
    return (
        <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
            <path
                fill="currentColor"
                d="M21.35 11.1H12v3.2h5.35c-.23 1.5-1.7 4.4-5.35 4.4a6.2 6.2 0 1 1 0-12.4c1.77 0 2.96.76 3.64 1.4l2.48-2.4A9.4 9.4 0 0 0 12 2.6a9.4 9.4 0 1 0 0 18.8c5.43 0 9.02-3.8 9.02-9.17 0-.62-.07-1.09-.17-1.13Z"
            />
        </svg>
    );
}
