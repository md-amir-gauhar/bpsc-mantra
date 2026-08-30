import { AnimatePresence, motion } from 'framer-motion';
import { Download, RefreshCw, WifiOff, X } from 'lucide-react';
import { useState } from 'react';
import { isStandalone, useOnline, usePwa } from '@/lib/pwa';
import { Button } from '@/components/ui';

/** Offline state, update prompts and the install nudge — all edge-anchored. */
export function PwaBanners() {
    const online = useOnline();
    const { needsRefresh, installable, install, refresh } = usePwa();
    const [installDismissed, setInstallDismissed] = useState(
        () => sessionStorage.getItem('mantra.installDismissed') === '1',
    );

    const showInstall = installable && !installDismissed && !isStandalone();

    return (
        <>
            <AnimatePresence>
                {!online && (
                    <motion.div
                        initial={{ y: -40, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: -40, opacity: 0 }}
                        className="fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-2 bg-warn/15 py-2 text-[12px] text-warn backdrop-blur-sm"
                    >
                        <WifiOff className="h-3.5 w-3.5" />
                        You're offline — cached questions still work, answers sync when you're back.
                    </motion.div>
                )}
            </AnimatePresence>

            <AnimatePresence>
                {needsRefresh && (
                    <motion.div
                        initial={{ y: 60, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: 60, opacity: 0 }}
                        className="plate fixed bottom-4 left-4 z-50 flex items-center gap-3 rounded-xl px-4 py-3"
                    >
                        <RefreshCw className="h-4 w-4 text-brand-300" />
                        <span className="text-[13px]">A new version is ready.</span>
                        <Button size="sm" onClick={refresh}>
                            Reload
                        </Button>
                    </motion.div>
                )}
            </AnimatePresence>

            <AnimatePresence>
                {showInstall && (
                    <motion.div
                        initial={{ y: 60, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: 60, opacity: 0 }}
                        className="plate fixed bottom-4 left-1/2 z-40 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-xl px-4 py-3 lg:left-auto lg:right-4 lg:translate-x-0"
                    >
                        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand-500/15 text-brand-300">
                            <Download className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                            <p className="text-[13px] font-medium">Install Mantra</p>
                            <p className="text-[11px] text-ink-faint">Full screen, offline, one tap from your home screen.</p>
                        </div>
                        <Button size="sm" onClick={install}>
                            Install
                        </Button>
                        <button
                            type="button"
                            onClick={() => {
                                sessionStorage.setItem('mantra.installDismissed', '1');
                                setInstallDismissed(true);
                            }}
                            className="rounded p-1 text-ink-faint hover:text-ink"
                            aria-label="Dismiss"
                        >
                            <X className="h-3.5 w-3.5" />
                        </button>
                    </motion.div>
                )}
            </AnimatePresence>
        </>
    );
}
