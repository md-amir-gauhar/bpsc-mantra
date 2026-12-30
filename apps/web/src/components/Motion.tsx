import type { ReactNode } from 'react';
import { domAnimation, LazyMotion, m, MotionConfig } from 'framer-motion';

/** A quick, springy arrival, for a bubble or an icon the learner has just tapped. */
export const pop = { type: 'spring', stiffness: 600, damping: 26 } as const;

/**
 * Movement answers something the learner did, and never makes them wait. The rules are in DESIGN.md.
 * Use `m` from framer-motion, not `motion`, which brings the whole library.
 */
export function Motion({ children }: { children: ReactNode }) {
    return (
        <LazyMotion features={domAnimation} strict>
            <MotionConfig reducedMotion="user" transition={{ duration: 0.18, ease: 'easeOut' }}>
                {children}
            </MotionConfig>
        </LazyMotion>
    );
}

/** Something a tap has just opened, such as the reason behind an answer. */
export function Reveal({ className, children }: { className?: string; children: ReactNode }) {
    return (
        <m.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={className}>
            {children}
        </m.div>
    );
}

/** An icon that jumps when it is switched on or off. */
export function Pop({ on, children }: { on: boolean; children: ReactNode }) {
    return (
        <m.span
            initial={false}
            animate={{ scale: on ? [0.6, 1.2, 1] : [0.8, 1] }}
            transition={{ duration: 0.25 }}
            className="inline-flex"
        >
            {children}
        </m.span>
    );
}
