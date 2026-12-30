/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { StaleWhileRevalidate } from 'workbox-strategies';

declare const self: ServiceWorkerGlobalScope;

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// The app opens without a connection. A session then continues from the paper and answers kept on
// the phone (lib/attemptStore.ts); its clock runs from the server's start time either way.
registerRoute(
    new NavigationRoute(createHandlerBoundToURL('index.html'), {
        denylist: [/^\/api\//],
    }),
);

registerRoute(
    // Razorpay's script must match its servers, so it is never kept.
    ({ request, url }) => url.hostname !== 'checkout.razorpay.com' && ['style', 'script', 'worker', 'font'].includes(request.destination),
    new StaleWhileRevalidate({ cacheName: 'mantra-assets' }),
);

// Authenticated responses must not be replayed after an account switch.
self.addEventListener('activate', (event) => {
    event.waitUntil(caches.delete('mantra-api'));
});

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
    let payload: PushPayload = { title: 'BPSC Mantra', body: 'You have questions waiting.' };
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
