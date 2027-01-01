import { createMiddleware } from 'hono/factory';
import { adminLog } from '@mantra/db';
import type { AuthVariables } from './auth.ts';
import { db } from './db.ts';

/** What the log says about each change an admin can make. A route can say it more exactly with `c.set('logged', …)`. */
export const ADMIN_ACTIONS: Record<string, string> = {
    'PATCH /api/admin/users/:id': 'Changed an account',
    'DELETE /api/admin/users/:id': 'Deleted an account',
    'POST /api/admin/users/:id/plans': 'Gave a plan free',
    'POST /api/admin/payments/:id/take-back': 'Took back a plan that was given free',
    'POST /api/admin/payments/:id/check': 'Checked an order with Razorpay',
    'PATCH /api/admin/plans/:id': 'Changed a plan',
    'PUT /api/admin/gs-settings': 'Changed the General Studies test settings',
    'POST /api/admin/questions': 'Added a question',
    'PUT /api/admin/questions/:id': 'Edited a question',
    'POST /api/admin/questions/bulk': 'Changed questions',
    'POST /api/admin/labels': 'Added a subject or topic',
    'PATCH /api/admin/labels/:id': 'Changed a subject or topic',
    'POST /api/admin/labels/:id/merge': 'Merged two topics',
    'DELETE /api/admin/labels/:id': 'Deleted a subject or topic',
    'DELETE /api/admin/labels/groups/:id': 'Deleted a group of labels',
    'POST /api/admin/magazines/:id/files': 'Started a magazine file upload',
    'POST /api/admin/files/:id/finish': 'Added a magazine file',
    'DELETE /api/admin/files/:id': 'Deleted a magazine file',
    'DELETE /api/admin/imports/:id': 'Undid an upload',
    'POST /api/imports': 'Uploaded questions',
    'POST /api/imports/gs': 'Uploaded General Studies questions',
    'POST /api/magazines': 'Added a magazine',
    // Learners may call these for their own things. From an admin they change what everyone sees.
    'PATCH /api/magazines/:id': 'Changed a magazine',
    'DELETE /api/magazines/:id': 'Deleted a magazine',
    'PATCH /api/tests/:id': 'Changed a test',
    'DELETE /api/tests/:id': 'Deleted a test',
    'PATCH /api/questions/:id': 'Edited a question',
    'DELETE /api/questions/:id': 'Deleted a question',
};

export interface Logged {
    did?: string;
    about?: string;
    userId?: string;
}

/** Writes down every change an admin makes, once it has worked. */
export const logAdmin = createMiddleware<{ Variables: AuthVariables }>(async (c, next) => {
    await next();
    if (c.req.method === 'GET' || !c.res.ok) return;
    const admin = c.get('user');
    const did = c.req.matchedRoutes.map(({ method, path }) => ADMIN_ACTIONS[`${method} ${path}`]).find(Boolean);
    if (!did || (!admin.isAdmin && !c.req.path.startsWith('/api/admin/'))) return;
    try {
        await db.insert(adminLog).values({ adminId: admin.id, adminEmail: admin.email, did, ...c.get('logged') });
    } catch (error) {
        // The change is already made, so failing here would only say that it was not.
        console.error('[admin log]', error);
    }
});
