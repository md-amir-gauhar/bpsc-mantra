import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { Toaster } from 'sonner';
import { AuthProvider } from '@/auth/AuthProvider';
import { App } from '@/App';
import { PwaBanners } from '@/components/PwaBanners';
import { initPwa } from '@/lib/pwa';
import '@/index.css';

initPwa();

const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: false,
            retry: (failureCount, error) =>
                // Never retry auth or validation failures — they won't fix themselves.
                !(error instanceof Error && /^(4\d\d)/.test(error.message)) && failureCount < 2,
        },
    },
});

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <QueryClientProvider client={queryClient}>
            <AuthProvider>
                <BrowserRouter>
                    <MotionConfig reducedMotion="user">
                        <App />
                        <PwaBanners />
                    </MotionConfig>
                    <Toaster
                        theme="light"
                        position="top-center"
                    />
                </BrowserRouter>
            </AuthProvider>
        </QueryClientProvider>
    </StrictMode>,
);
