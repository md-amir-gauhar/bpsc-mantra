/**
 * A highlighter or pen stroke that draws itself.
 * Cut down from Marker Text by KokonutUI (MIT, https://kokonutui.com): highlight and underline only, in our colours.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

interface Line { x: number; y: number; w: number; h: number }

const EASE = 'cubic-bezier(0.45, 0.05, 0.25, 1)';

/** The same wobble every time for the same line. */
const noise = (seed: number, i: number) => {
    const x = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453;
    return x - Math.floor(x) - 0.5;
};

function shape(type: 'highlight' | 'underline', { x, y, w, h }: Line, seed: number): string {
    const steps = Math.max(4, Math.round(w / 40));
    const along = (i: number) => x - 3 + ((w + 6) * i) / steps;
    const at = (py: number, i: number, amp: number, dx: number) => `${(along(i) + dx).toFixed(1)} ${(py + noise(seed, i) * amp).toFixed(1)}`;
    const thick = type === 'highlight' ? h * 0.82 : Math.max(3, h * 0.06);
    const top = type === 'highlight' ? y + h * 0.1 : y + h * 0.755;
    const steep = type === 'highlight' ? h * 0.09 : 0;
    const upper = Array.from({ length: steps + 1 }, (_, i) => at(top, i, 1.6, steep));
    const lower = Array.from({ length: steps + 1 }, (_, i) => at(top + thick * (type === 'underline' ? 1 - (0.45 * i) / steps : 1), steps - i, 1.6, -steep));
    return `M${upper.join('L')}L${lower.join('L')}Z`;
}

export function Marker({ type = 'highlight', delay = 0, children }: { type?: 'highlight' | 'underline'; delay?: number; children: ReactNode }) {
    const ref = useRef<HTMLElement>(null);
    const [lines, setLines] = useState<Line[]>([]);
    const [drawn, setDrawn] = useState(false);

    useLayoutEffect(() => {
        const el = ref.current!;
        const measure = () => {
            const from = el.parentElement!.getBoundingClientRect();
            setLines([...el.getClientRects()].filter((r) => r.width > 1).map((r) => ({ x: r.left - from.left, y: r.top - from.top, w: r.width, h: r.height })));
        };
        measure();
        const watch = new ResizeObserver(measure);
        watch.observe(el.parentElement!);
        void document.fonts.ready.then(measure);
        return () => watch.disconnect();
    }, []);
    useEffect(() => {
        const timer = setTimeout(() => setDrawn(true), 60);
        return () => clearTimeout(timer);
    }, []);

    return (
        <>
            <svg aria-hidden="true" width="1" height="1" className="pointer-events-none absolute left-0 top-0 -z-10 overflow-visible">
                {lines.map((line, i) => (
                    <path
                        key={i}
                        d={shape(type, line, i + 1)}
                        className={type === 'highlight' ? 'fill-marker-ink' : 'fill-marker'}
                        style={{ clipPath: `inset(-20px ${drawn ? '-20px' : '100%'} -20px -20px)`, transition: `clip-path 480ms ${EASE} ${delay + i * 420}ms` }}
                    />
                ))}
            </svg>
            <mark ref={ref} className="bg-transparent text-inherit">{children}</mark>
        </>
    );
}

/** Marks the first place the answer appears in the explanation, when it does. */
export function Marked({ text, find }: { text: string; find: string }) {
    const letter = '[\\p{L}\\p{M}\\p{N}]';
    const at = find.length < 3 ? -1 : text.search(new RegExp(`(?<!${letter})${find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!${letter})`, 'u'));
    if (at < 0) return text;
    return (
        <>
            {text.slice(0, at)}
            <Marker delay={250}>{find}</Marker>
            {text.slice(at + find.length)}
        </>
    );
}
