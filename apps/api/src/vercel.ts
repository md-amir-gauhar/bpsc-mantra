import { getRequestListener } from '@hono/node-server';
import { app } from './app.ts';

/** The API as a Vercel Function. The reminder scheduler needs a running server, so it is not started here. */
export default getRequestListener(app.fetch);
