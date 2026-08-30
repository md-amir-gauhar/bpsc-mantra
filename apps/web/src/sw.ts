/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { NetworkFirst, StaleWhileRevalidate } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';

declare const self: ServiceWorkerGlobalScope;

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// SPA shell for every navigation except the API and the exam player, which must
// always be live — a stale paper or timer would be worse than an offline page.
registerRoute(
    new NavigationRoute(createHandlerBoundToURL('index.html'), {
        denylist: [/^\/api\//, /^\/attempt\/[^/]+$/],
    }),
);

registerRoute(
    ({ request }) => ['style', 'script', 'worker', 'font'].includes(request.destination),
    new StaleWhileRevalidate({ cacheName: 'mantra-assets' }),
);

/**
 * Read-only API responses are cached so the dashboard and review queue still
 * render on a dead connection. Writes are never cached.
 */
registerRoute(
    ({ url, request }) =>
        request.method === 'GET' &&
        url.pathname.startsWith('/api/') &&
        !url.pathname.startsWith('/api/attempts'),
    new NetworkFirst({
        cacheName: 'mantra-api',
        networkTimeoutSeconds: 5,
        plugins: [new ExpirationPlugin({ maxEntries: 80, maxAgeSeconds: 60 * 60 * 24 })],
    }),
);

self.addEventListener('message', (event) => {
    if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting();
});

interface PushPayload {
    title: string;
    body: string;
    url?: string;
    tag?: string;
    renotify?: boolean;
    data?: Record<string, unknown>;
}

self.addEventListener('push', (event) => {
    let payload: PushPayload = { title: 'Mantra', body: 'You have questions waiting.' };
    try {
        if (event.data) payload = { ...payload, ...(event.data.json() as PushPayload) };
    } catch {
        if (event.data) payload.body = event.data.text();
    }

    event.waitUntil(
        self.registration.showNotification(payload.title, {
            body: payload.body,
            icon: '/pwa-192x192.png',
            badge: '/favicon-32x32.png',
            tag: payload.tag ?? 'mantra',
            renotify: payload.renotify ?? false,
            data: { url: payload.url ?? '/review', ...payload.data },
            actions: [
                { action: 'review', title: 'Start reviewing' },
                { action: 'dismiss', title: 'Later' },
            ],
        } as NotificationOptions),
    );
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    if (event.action === 'dismiss') return;

    const target = (event.notification.data?.url as string) ?? '/review';

    event.waitUntil(
        (async () => {
            const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
            // Reuse an open tab rather than piling up windows.
            for (const client of clients) {
                if (new URL(client.url).origin === self.location.origin) {
                    await client.focus();
                    await client.navigate(target).catch(() => undefined);
                    return;
                }
            }
            await self.clients.openWindow(target);
        })(),
    );
});
