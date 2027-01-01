import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { secureHeaders } from 'hono/secure-headers';
import { HTTPException } from 'hono/http-exception';
import { ZodError } from 'zod';
import { logAdmin } from './admin-log.ts';
import { requireAuth } from './auth.ts';
import { devBypassEnabled, env } from './env.ts';
import { adminRoute } from './routes/admin.ts';
import { attemptsRoute } from './routes/attempts.ts';
import { importsRoute } from './routes/imports.ts';
import { labelsRoute } from './routes/labels.ts';
import { magazinesRoute } from './routes/magazines.ts';
import { meRoute } from './routes/me.ts';
import { paymentsRoute, paymentWebhookRoute, plansOnSale } from './routes/payments.ts';
import { practiceRoute } from './routes/practice.ts';
import { questionsRoute } from './routes/questions.ts';
import { pushRoute } from './routes/push.ts';
import { reviewsRoute } from './routes/reviews.ts';
import { statsRoute } from './routes/stats.ts';
import { testsRoute } from './routes/tests.ts';

const allowedOrigins = env.WEB_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean);

const app = new Hono()
    .use('*', logger())
    .use('*', secureHeaders())
    .use(
        '/api/*',
        cors({
            origin: (origin) => (allowedOrigins.includes(origin) ? origin : allowedOrigins[0] ?? ''),
            allowHeaders: ['Authorization', 'Content-Type'],
            allowMethods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
            credentials: true,
            maxAge: 600,
        }),
    )
    .get('/health', (c) => c.json({ ok: true, devAuthBypass: devBypassEnabled }));

const api = app
    .basePath('/api')
    .use('*', async (c, next) => {
        c.header('Cache-Control', 'no-store');
        await next();
    })
    // Before sign-in: the landing page must not describe limits that are switched off.
    .get('/plans', async (c) => c.json({ earlyAccess: !env.PLAN_LIMITS, plans: await plansOnSale() }))
    .route('/payments', paymentWebhookRoute)
    .use('*', requireAuth)
    .use('*', logAdmin)
    .route('/admin', adminRoute)
    .route('/me', meRoute)
    .route('/imports', importsRoute)
    .route('/questions', questionsRoute)
    .route('/practice', practiceRoute)
    .route('/labels', labelsRoute)
    .route('/magazines', magazinesRoute)
    .route('/tests', testsRoute)
    .route('/attempts', attemptsRoute)
    .route('/reviews', reviewsRoute)
    .route('/payments', paymentsRoute)
    .route('/push', pushRoute)
    .route('/stats', statsRoute);

app.onError((error, c) => {
    if (error instanceof HTTPException) {
        return c.json({ error: error.message }, error.status);
    }
    if (error instanceof ZodError) {
        return c.json({ error: 'Validation failed', issues: error.issues }, 400);
    }
    console.error('[unhandled]', error);
    return c.json({ error: 'Something went wrong' }, 500);
});

app.notFound((c) => c.json({ error: 'Not found' }, 404));

export type AppType = typeof api;
export { app };
