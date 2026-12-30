import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { Toaster } from 'sonner';
import { AuthProvider } from '@/auth/AuthProvider';
import { App } from '@/App';
import { PwaBanners } from '@/components/PwaBanners';
import { ApiError } from '@/lib/api';
import { initPwa } from '@/lib/pwa';
import { useTheme } from '@/lib/theme';
import '@/index.css';

initPwa();

const queryClient = new QueryClient({
    defaultOptions: {
        // On a patchy connection, fail and offer "Try again" instead of waiting without a word.
        mutations: { networkMode: 'always' },
        queries: {
            networkMode: 'always',
            refetchOnReconnect: true,
            staleTime: 30_000,
            refetchOnWindowFocus: false,
            retry: (failureCount, error) =>
                // Never retry auth or validation failures — they won't fix themselves.
                !(error instanceof ApiError && error.status >= 400 && error.status < 500) && failureCount < 2,
        },
    },
});

function Toasts() {
    return (
        <Toaster
            theme={useTheme()}
            position="top-center"
            toastOptions={{
                style: {
                    background: 'var(--color-surface)',
                    color: 'var(--color-ink)',
                    borderColor: 'var(--color-edge)',
                    borderRadius: 4,
                    fontFamily: 'var(--font-sans)',
                    fontSize: 16,
                },
                actionButtonStyle: { background: 'var(--color-brand)', color: 'var(--color-on-brand)', minHeight: 44 },
            }}
        />
    );
}

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <QueryClientProvider client={queryClient}>
            <AuthProvider>
                <BrowserRouter>
                    <MotionConfig reducedMotion="user">
                        <App />
                        <PwaBanners />
                    </MotionConfig>
                    <Toasts />
                </BrowserRouter>
            </AuthProvider>
        </QueryClientProvider>
    </StrictMode>,
);
