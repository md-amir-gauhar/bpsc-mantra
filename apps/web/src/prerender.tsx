import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { AuthContext } from '@/auth/AuthProvider';
import { Motion } from '@/components/Motion';
import { LandingPage } from '@/pages/LandingPage';

const nothing = async () => {};

/** Used by vite.config.ts while building. `devMode` makes the Google buttons links to /login, which work before the script does. */
export function startPage() {
    return renderToStaticMarkup(
        <QueryClientProvider client={new QueryClient()}>
            <AuthContext value={{ status: 'anonymous', user: null, devMode: true, signIn: nothing, signInAsDev: () => {}, signOut: nothing }}>
                <StaticRouter location="/">
                    <Motion>
                        <LandingPage />
                    </Motion>
                </StaticRouter>
            </AuthContext>
        </QueryClientProvider>,
    );
}
