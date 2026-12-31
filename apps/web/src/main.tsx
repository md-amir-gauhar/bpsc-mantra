import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'sonner';
import { AuthProvider } from '@/auth/AuthProvider';
import { App } from '@/App';
import { Crash } from '@/components/AppShell';
import { Motion } from '@/components/Motion';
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
                // Without internet, say so at once. It loads again on its own when the connection is back.
                navigator.onLine &&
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
                    borderRadius: 16,
                    fontFamily: 'var(--font-sans)',
                    fontSize: 16,
                },
                actionButtonStyle: { background: 'var(--color-action)', color: 'var(--color-on-action)', minHeight: 48, borderRadius: 14 },
            }}
        />
    );
}

const root = document.getElementById('root')!;
// The start page is on screen already, so its opening movement does not play a second time.
if (root.hasChildNodes()) document.documentElement.dataset.ready = '';

createRoot(root).render(
    <StrictMode>
        <QueryClientProvider client={queryClient}>
            <AuthProvider>
                <BrowserRouter>
                    <Motion>
                        <Crash>
                            <App />
                        </Crash>
                    </Motion>
                    <Toasts />
                </BrowserRouter>
            </AuthProvider>
        </QueryClientProvider>
    </StrictMode>,
);
