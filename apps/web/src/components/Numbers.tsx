import { m } from 'framer-motion';

/** Digits that roll to their new value. After Sliding Number by Motion Primitives (MIT, https://motion-primitives.com). */
export function RollingNumber({ value }: { value: number }) {
    const digits = String(value).split('');
    return (
        <span className="num inline-flex">
            <span className="sr-only">{value}</span>
            {digits.map((digit, i) => (
                <span key={digits.length - i} aria-hidden="true" className="relative inline-block overflow-hidden">
                    <span className="invisible">0</span>
                    <m.span className="absolute inset-x-0 top-0 flex flex-col text-center" initial={false} animate={{ y: `${-10 * Number(digit)}%` }} transition={{ type: 'spring', stiffness: 280, damping: 26 }}>
                        {'0123456789'.split('').map((n) => <span key={n}>{n}</span>)}
                    </m.span>
                </span>
            ))}
        </span>
    );
}
