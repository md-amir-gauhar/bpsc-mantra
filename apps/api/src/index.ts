import { serve } from '@hono/node-server';
import { app } from './app.ts';
import { devBypassEnabled, env } from './env.ts';
import { startReminderScheduler } from './lib/reminders.ts';

if (devBypassEnabled) {
    console.warn(
        '\n  AUTH_DEV_BYPASS is ON. Any `Bearer dev:you@example.com` token is accepted.\n  Never enable this outside local development.\n',
    );
}

serve({ fetch: app.fetch, port: env.PORT }, (info) => {
    console.log(`  Mantra API listening on http://localhost:${info.port}`);
    startReminderScheduler();
});
