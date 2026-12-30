import { m } from 'framer-motion';
import { Download, WifiOff, X } from 'lucide-react';
import { useState } from 'react';
import { isStandalone, useOnline, usePwa } from '@/lib/pwa';
import { Button } from '@/components/ui';

/** Under the header of the main screens. A session says for itself where its answers are. */
export function OfflineNote() {
    if (useOnline()) return null;
    return (
        <m.p
            role="status"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex items-center gap-2 bg-warn-soft px-4 py-2 text-[15px] text-warn lg:px-12"
        >
            <WifiOff className="h-[18px] w-[18px] shrink-0" />
            You are offline. Answers you gave are kept on this phone.
        </m.p>
    );
}

const DISMISSED = 'mantra.installDismissed';

/** One offer at a time, above the tab bar. On the main screens only, so it never covers a session. */
export function AppOffers() {
    const { needsRefresh, refresh, installable, install } = usePwa();
    const [dismissed, setDismissed] = useState(() => sessionStorage.getItem(DISMISSED) === '1');
    const look =
        'fixed inset-x-3 bottom-[calc(72px+env(safe-area-inset-bottom))] z-20 mx-auto flex max-w-md items-center gap-2 rounded border border-edge bg-surface py-1.5 pl-4 pr-1.5 lg:bottom-4 lg:left-auto lg:right-4 lg:mx-0';

    const arrive = { initial: { opacity: 0, y: 16 }, animate: { opacity: 1, y: 0 } };

    if (needsRefresh) {
        return (
            <m.div role="status" {...arrive} className={look}>
                <p className="flex-1 font-semibold">A new version is ready.</p>
                <Button size="sm" onClick={refresh}>
                    Reload
                </Button>
            </m.div>
        );
    }
    if (!installable || dismissed || isStandalone()) return null;
    return (
        <m.div {...arrive} className={look}>
            <p className="flex-1 leading-snug">
                <b className="block">Install BPSC Mantra</b>
                <span className="text-sm text-ink-muted">Opens full screen, like an app.</span>
            </p>
            <Button size="sm" onClick={install}>
                <Download className="h-[18px] w-[18px]" /> Install
            </Button>
            <Button
                variant="ghost"
                size="icon"
                className="text-ink-muted"
                aria-label="Not now"
                onClick={() => {
                    sessionStorage.setItem(DISMISSED, '1');
                    setDismissed(true);
                }}
            >
                <X className="h-5 w-5" />
            </Button>
        </m.div>
    );
}
