import { api } from './api';

/**
 * Web-push plumbing. The VAPID public key comes from the API so rotating it
 * never needs a frontend rebuild.
 */

export type PushPermission = 'unsupported' | 'default' | 'granted' | 'denied';

export function pushSupported(): boolean {
    return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export function pushPermission(): PushPermission {
    if (!pushSupported()) return 'unsupported';
    return Notification.permission;
}

/** VAPID keys travel as base64url; PushManager wants raw bytes. */
function decodeKey(base64Url: string): Uint8Array {
    const padding = '='.repeat((4 - (base64Url.length % 4)) % 4);
    const base64 = (base64Url + padding).replace(/-/g, '+').replace(/_/g, '/');
    const raw = atob(base64);
    return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

async function ready(): Promise<ServiceWorkerRegistration> {
    const registration = await navigator.serviceWorker.ready;
    if (!registration) throw new Error('Service worker is not ready yet');
    return registration;
}

export async function getExistingSubscription(): Promise<PushSubscription | null> {
    if (!pushSupported()) return null;
    const registration = await ready();
    return registration.pushManager.getSubscription();
}

export async function enablePush(): Promise<{ ok: boolean; reason?: string }> {
    if (!pushSupported()) return { ok: false, reason: 'This browser does not support push notifications' };

    const { enabled, publicKey } = await api.push.key();
    if (!enabled || !publicKey) {
        return { ok: false, reason: 'Push is not configured on the server yet' };
    }

    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
        return {
            ok: false,
            reason:
                permission === 'denied'
                    ? 'Notifications are blocked for this site — re-enable them in your browser settings'
                    : 'Notification permission was dismissed',
        };
    }

    const registration = await ready();
    const existing = await registration.pushManager.getSubscription();

    // A rotated server key invalidates the old subscription, so replace it.
    const subscription =
        existing ??
        (await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: decodeKey(publicKey) as BufferSource,
        }));

    const payload = subscription.toJSON();
    if (!payload.endpoint || !payload.keys?.p256dh || !payload.keys?.auth) {
        return { ok: false, reason: 'Browser returned an incomplete subscription' };
    }

    await api.push.subscribe({
        endpoint: payload.endpoint,
        keys: { p256dh: payload.keys.p256dh, auth: payload.keys.auth },
        userAgent: navigator.userAgent.slice(0, 400),
    });

    return { ok: true };
}

export async function disablePush(): Promise<void> {
    const subscription = await getExistingSubscription();
    if (!subscription) return;
    await api.push.unsubscribe({ endpoint: subscription.endpoint });
    await subscription.unsubscribe();
}
