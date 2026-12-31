import { useEffect, useRef, useState, type Ref } from 'react';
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

/** A station board that flips once to today's number. After Split Flap Text by KokonutUI (MIT, https://kokonutui.com). */
export function FlapNumber({ value, from = value }: { value: number; from?: number }) {
    const to = String(value);
    const old = String(from).padStart(to.length, ' ');
    return (
        <span className="num inline-flex gap-0.5 text-lg/none font-semibold">
            <span className="sr-only">{value}</span>
            {to.split('').map((digit, i) => <Flap key={i} from={old[i]!} to={digit} delay={400 + i * 90} />)}
        </span>
    );
}

function Flap({ from, to, delay }: { from: string; to: string; delay: number }) {
    const still = from === to || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const [done, setDone] = useState(still);
    const top = useRef<HTMLSpanElement>(null);
    const bottom = useRef<HTMLSpanElement>(null);
    useEffect(() => {
        if (done) return;
        top.current?.animate([{ transform: 'rotateX(0)' }, { transform: 'rotateX(-90deg)' }], { duration: 150, delay, easing: 'ease-in', fill: 'both' });
        const landing = bottom.current?.animate([{ transform: 'rotateX(90deg)' }, { transform: 'rotateX(0)' }], { duration: 170, delay: delay + 150, easing: 'ease-out', fill: 'both' });
        void landing?.finished.then(() => setDone(true), () => {});
        return () => landing?.cancel();
    }, [done, delay]);
    return (
        <span aria-hidden="true" className="relative inline-block h-7 w-5 rounded-[4px] bg-band-deep text-on-band [perspective:6em]">
            <Half char={to} side="top" />
            <Half char={done ? to : from} side="bottom" />
            {!done && <Half ref={top} char={from} side="top" />}
            {!done && <Half ref={bottom} char={to} side="bottom" />}
            <span className="absolute inset-x-0 top-1/2 h-px bg-band" />
        </span>
    );
}

function Half({ char, side, ref }: { char: string; side: 'top' | 'bottom'; ref?: Ref<HTMLSpanElement> }) {
    return (
        <span ref={ref} className={side === 'top' ? 'absolute inset-x-0 top-0 h-1/2 origin-bottom overflow-hidden rounded-t-[4px] bg-band-deep' : 'absolute inset-x-0 bottom-0 h-1/2 origin-top overflow-hidden rounded-b-[4px] bg-band-deep'}>
            <span className={side === 'top' ? 'absolute inset-x-0 top-0 grid h-7 place-items-center' : 'absolute inset-x-0 bottom-0 grid h-7 place-items-center'}>{char}</span>
        </span>
    );
}
