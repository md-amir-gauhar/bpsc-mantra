import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { onIdTokenChanged } from 'firebase/auth';
import { firebaseConfigured, firebaseSignOut, getFirebaseAuth, signInWithGoogle } from '@/lib/firebase';
import { setTokenProvider } from '@/lib/api';

const DEV_EMAIL_KEY = 'mantra.devEmail';

export interface SessionUser {
    email: string;
    displayName: string | null;
    photoUrl: string | null;
}

interface AuthContextValue {
    status: 'loading' | 'authenticated' | 'anonymous';
    user: SessionUser | null;
    /** True when Firebase is unconfigured and the local dev token is in play. */
    devMode: boolean;
    signIn: () => Promise<void>;
    signInAsDev: (email: string) => void;
    signOut: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
    const [status, setStatus] = useState<AuthContextValue['status']>('loading');
    const [user, setUser] = useState<SessionUser | null>(null);
    const queryClient = useQueryClient();
    const identity = useRef<string | null>(null);
    const [devEmail, setDevEmail] = useState<string | null>(() =>
        firebaseConfigured ? null : localStorage.getItem(DEV_EMAIL_KEY),
    );

    const switchIdentity = useCallback((uid: string | null, token: () => Promise<string | null>) => {
        setTokenProvider(token);
        if (identity.current !== uid) {
            identity.current = uid;
            queryClient.clear();
        }
    }, [queryClient]);

    useEffect(() => {
        if (!firebaseConfigured) {
            switchIdentity(devEmail, async () => devEmail ? `dev:${devEmail}` : null);
            setStatus(devEmail ? 'authenticated' : 'anonymous');
            setUser(devEmail ? { email: devEmail, displayName: devEmail.split('@')[0] ?? null, photoUrl: null } : null);
            return;
        }

        return onIdTokenChanged(getFirebaseAuth(), (next) => {
            switchIdentity(next?.uid ?? null, async () => next ? next.getIdToken() : null);
            setUser(
                next
                    ? { email: next.email ?? '', displayName: next.displayName, photoUrl: next.photoURL }
                    : null,
            );
            setStatus(next ? 'authenticated' : 'anonymous');
        });
    }, [devEmail, switchIdentity]);

    const signIn = useCallback(async () => {
        await signInWithGoogle();
    }, []);

    const signInAsDev = useCallback((email: string) => {
        localStorage.setItem(DEV_EMAIL_KEY, email);
        setDevEmail(email);
    }, []);

    const signOut = useCallback(async () => {
        localStorage.removeItem(DEV_EMAIL_KEY);
        setDevEmail(null);
        await firebaseSignOut();
        switchIdentity(null, async () => null);
        setUser(null);
        setStatus('anonymous');
    }, [switchIdentity]);

    const value = useMemo<AuthContextValue>(
        () => ({ status, user, devMode: !firebaseConfigured, signIn, signInAsDev, signOut }),
        [status, user, signIn, signInAsDev, signOut],
    );

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
    const context = useContext(AuthContext);
    if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
    return context;
}
