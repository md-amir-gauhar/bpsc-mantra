import { useCallback, useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

interface InstallPromptEvent extends Event {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferredPrompt: InstallPromptEvent | null = null;
let updateServiceWorker: ((reload?: boolean) => Promise<void>) | null = null;

const listeners = new Set<() => void>();
const state = { needsRefresh: false, offlineReady: false, installable: false };

function emit() {
    for (const listener of listeners) listener();
}

/** Called once from main.tsx, before React mounts. */
export function initPwa() {
    if (typeof window === 'undefined') return;

    window.addEventListener('beforeinstallprompt', (event) => {
        event.preventDefault();
        deferredPrompt = event as InstallPromptEvent;
        state.installable = true;
        emit();
    });

    window.addEventListener('appinstalled', () => {
        deferredPrompt = null;
        state.installable = false;
        emit();
    });

    updateServiceWorker = registerSW({
        onNeedRefresh() {
            state.needsRefresh = true;
            emit();
        },
        onOfflineReady() {
            state.offlineReady = true;
            emit();
        },
    });
}

export function usePwa() {
    const [, force] = useState(0);

    useEffect(() => {
        const listener = () => force((n) => n + 1);
        listeners.add(listener);
        return () => {
            listeners.delete(listener);
        };
    }, []);

    const install = useCallback(async () => {
        if (!deferredPrompt) return false;
        await deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        deferredPrompt = null;
        state.installable = false;
        emit();
        return outcome === 'accepted';
    }, []);

    const refresh = useCallback(async () => {
        await updateServiceWorker?.(true);
    }, []);

    return { ...state, install, refresh };
}

export function useOnline(): boolean {
    const [online, setOnline] = useState(() => navigator.onLine);

    useEffect(() => {
        const goOnline = () => setOnline(true);
        const goOffline = () => setOnline(false);
        window.addEventListener('online', goOnline);
        window.addEventListener('offline', goOffline);
        return () => {
            window.removeEventListener('online', goOnline);
            window.removeEventListener('offline', goOffline);
        };
    }, []);

    return online;
}

/** True when launched from the home screen rather than a browser tab. */
export function isStandalone(): boolean {
    return (
        window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as { standalone?: boolean }).standalone === true
    );
}
