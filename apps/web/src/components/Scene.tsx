import { useId, type ReactNode } from 'react';

/**
 * The pictures on empty and error screens. Each is drawn from the app's own things (a question, the memory curve,
 * a month, a chart), so it says what belongs here. They follow the theme through the colour tokens.
 */
export type SceneName =
    | 'questions'
    | 'memory'
    | 'caught-up'
    | 'chart'
    | 'month'
    | 'search'
    | 'people'
    | 'labels'
    | 'receipt'
    | 'offline'
    | 'trouble'
    | 'missing'
    | 'locked';

export function Scene({ name, className }: { name: SceneName; className?: string }) {
    const lit = `lit${useId()}`;
    return (
        <svg viewBox="0 0 200 132" aria-hidden="true" className={className} fill="none" strokeLinecap="round" strokeLinejoin="round">
            <linearGradient id={lit} x1="0" y1="0" x2="1" y2="1">
                <stop stopColor="var(--color-brand-hi)" />
                <stop offset="1" stopColor="var(--color-brand)" />
            </linearGradient>
            {SCENES[name](`url(#${lit})`)}
        </svg>
    );
}

const EDGE = 'var(--color-edge)';
const INK = 'var(--color-on-brand)';

function Sheet({ x = 50, y = 12, w = 100, h = 108, turn }: { x?: number; y?: number; w?: number; h?: number; turn?: number }) {
    return (
        <rect
            x={x}
            y={y}
            width={w}
            height={h}
            rx="9"
            fill="var(--color-surface)"
            stroke={EDGE}
            strokeWidth="1.5"
            transform={turn ? `rotate(${turn} ${x + w / 2} ${y + h / 2})` : undefined}
        />
    );
}

/** Words that cannot be read. */
function Words({ at }: { at: [x: number, y: number, width: number][] }) {
    return at.map(([x, y, width]) => <rect key={`${x} ${y}`} x={x} y={y} width={width} height="5" rx="2.5" fill="var(--color-bone)" />);
}

/** A place kept for something. */
function Gap({ x, y, w, h, r = 6 }: { x: number; y: number; w: number; h: number; r?: number }) {
    return <rect x={x} y={y} width={w} height={h} rx={r} stroke={EDGE} strokeWidth="1.5" strokeDasharray="4 4" />;
}

function Seal({ x, y, fill, children }: { x: number; y: number; fill: string; children: ReactNode }) {
    return (
        <g transform={`translate(${x} ${y})`}>
            <circle r="19" fill="var(--color-surface)" />
            <circle r="16" fill={fill} />
            <g stroke={INK} strokeWidth="3">
                {children}
            </g>
        </g>
    );
}

const TICK = <path d="m-6.5 .5 4.5 4.5L6.5-4.5" />;
const PLUS = <path d="M-6 0H6M0-6V6" />;

const SCENES: Record<SceneName, (lit: string) => ReactNode> = {
    questions: (lit) => (
        <>
            <Sheet turn={-7} />
            <Sheet />
            <Words at={[[62, 26, 74], [62, 36, 50]]} />
            <Gap x={62} y={52} w={76} h={16} />
            <Gap x={62} y={73} w={76} h={16} />
            <Gap x={62} y={94} w={76} h={16} />
            <Seal x={150} y={102} fill={lit}>
                {PLUS}
            </Seal>
        </>
    ),
    memory: (lit) => (
        <>
            <path d="M18 112H182" stroke={EDGE} strokeWidth="1.5" />
            <path d="M20 22C36 74 78 96 180 100" stroke={EDGE} strokeWidth="1.5" strokeDasharray="4 4" />
            <path d="M20 22Q34 76 56 84V22Q76 66 98 70V22Q120 50 142 53V22Q162 36 182 38" stroke={lit} strokeWidth="3.5" />
            {[56, 98, 142].map((x) => (
                <g key={x}>
                    <circle cx={x} cy="22" r="7" fill={lit} stroke="var(--color-surface)" strokeWidth="3" />
                    <path d={`M${x} 109v6`} stroke={EDGE} strokeWidth="1.5" />
                </g>
            ))}
        </>
    ),
    'caught-up': (lit) => (
        <>
            <Sheet x={44} y={20} w={104} h={96} />
            <path d="M44 42h104M68 13v14M124 13v14" stroke={EDGE} strokeWidth="1.5" />
            {[0, 1, 2].flatMap((row) =>
                [0, 1, 2, 3, 4].map((column) => (
                    <circle
                        key={`${row}${column}`}
                        cx={60 + column * 18}
                        cy={57 + row * 18}
                        r="5"
                        fill={row * 5 + column < 8 ? 'var(--color-brand)' : 'var(--color-bone)'}
                        opacity={row * 5 + column < 8 ? 0.3 + 0.08 * (row * 5 + column) : 1}
                    />
                )),
            )}
            <Seal x={150} y={98} fill="var(--color-good)">
                {TICK}
            </Seal>
        </>
    ),
    chart: (lit) => (
        <>
            <Sheet x={30} y={14} w={140} h={104} />
            <Words at={[[44, 28, 46]]} />
            <path d="M44 104h112" stroke={EDGE} strokeWidth="1.5" />
            <rect x="48" y="80" width="16" height="24" rx="4" fill={lit} />
            <Gap x={76} y={68} w={16} h={36} r={4} />
            <Gap x={104} y={56} w={16} h={48} r={4} />
            <Gap x={132} y={42} w={16} h={62} r={4} />
        </>
    ),
    month: (lit) => (
        <>
            <Sheet x={76} y={14} w={78} h={104} turn={8} />
            <Sheet x={48} y={14} w={78} h={104} />
            <path d="M48 23a9 9 0 0 1 9-9h60a9 9 0 0 1 9 9v31H48z" fill={lit} />
            <path d="M60 28h32M60 38h20" stroke={INK} strokeWidth="4" />
            <Words at={[[60, 66, 54], [60, 77, 54], [60, 88, 54], [60, 99, 32]]} />
        </>
    ),
    search: (lit) => (
        <>
            <Sheet x={36} />
            <Words at={[[48, 28, 72], [48, 39, 44]]} />
            <Gap x={48} y={56} w={76} h={18} />
            <Gap x={48} y={82} w={76} h={18} />
            <circle cx="136" cy="72" r="24" fill="var(--color-pick)" fillOpacity=".85" stroke={lit} strokeWidth="6" />
            <path d="m154 91 17 18" stroke={lit} strokeWidth="9" />
            <path d="M127 72h18" stroke="var(--color-brand)" strokeWidth="4" />
        </>
    ),
    people: (lit) => (
        <>
            <Sheet x={28} y={18} w={144} h={96} />
            {[38, 66, 94].map((y, i) => (
                <g key={y}>
                    {i === 0 ? <circle cx="48" cy={y} r="9" fill={lit} /> : <circle cx="48" cy={y} r="9" stroke={EDGE} strokeWidth="1.5" strokeDasharray="4 4" />}
                    <Words at={[[66, y - 7, 60], [66, y + 3, i ? 34 : 44]]} />
                </g>
            ))}
        </>
    ),
    labels: (lit) => (
        <>
            <path d="M34 40h62l20 20-20 20H34a8 8 0 0 1-8-8V48a8 8 0 0 1 8-8Z" fill={lit} />
            <circle cx="96" cy="60" r="5" fill={INK} />
            <path d="M40 60h34" stroke={INK} strokeWidth="4" />
            <path d="M94 76h58l20 20-20 20H94a8 8 0 0 1-8-8V84a8 8 0 0 1 8-8Z" fill="var(--color-surface)" stroke={EDGE} strokeWidth="1.5" strokeDasharray="4 4" />
            <path d="M108 16h44l18 18-18 18h-30" stroke={EDGE} strokeWidth="1.5" strokeDasharray="4 4" />
        </>
    ),
    receipt: (lit) => (
        <>
            <path
                d="M58 12h84v106l-10.5-8-10.5 8-10.5-8-10.5 8-10.5-8-10.5 8-10.5-8-10.5 8z"
                fill="var(--color-surface)"
                stroke={EDGE}
                strokeWidth="1.5"
            />
            <Words at={[[70, 64, 32], [116, 64, 14], [70, 77, 24], [116, 77, 14], [70, 90, 32]]} />
            <circle cx="100" cy="38" r="15" fill={lit} />
            <path d="M94 31h12M94 36h12M94 31h3a5 5 0 0 1 0 10h-3l8 6" stroke={INK} strokeWidth="2.5" />
        </>
    ),
    offline: (lit) => (
        <>
            <path d="M104 48a50 50 0 0 1 74 0M116 62a32 32 0 0 1 50 0M128 76a16 16 0 0 1 26 0" stroke={EDGE} strokeWidth="5" opacity=".5" />
            <circle cx="141" cy="90" r="5" fill={EDGE} />
            <path d="m112 98 58-62" stroke="var(--color-surface)" strokeWidth="13" />
            <path d="m112 98 58-62" stroke="var(--color-bad)" strokeWidth="5" />
            <rect x="32" y="10" width="62" height="112" rx="11" fill="var(--color-surface)" stroke={EDGE} strokeWidth="1.5" />
            <Words at={[[42, 26, 42], [42, 36, 28]]} />
            <rect x="42" y="50" width="42" height="14" rx="4" fill={lit} />
            <Gap x={42} y={69} w={42} h={14} r={4} />
            <Gap x={42} y={88} w={42} h={14} r={4} />
            <path d="m59 57 3 3 6-6" stroke={INK} strokeWidth="2.5" />
        </>
    ),
    trouble: (lit) => (
        <>
            <path d="M44 21a9 9 0 0 1 9-9h46l-8 22 12 18-14 22 10 20-9 26H53a9 9 0 0 1-9-9z" fill="var(--color-surface)" stroke={EDGE} strokeWidth="1.5" />
            <path d="M111 14h36a9 9 0 0 1 9 9v90a9 9 0 0 1-9 9h-45l9-26-10-20 14-22-12-18z" fill="var(--color-surface)" stroke={EDGE} strokeWidth="1.5" />
            <Words at={[[56, 28, 26], [56, 39, 32], [120, 30, 24], [120, 41, 24], [56, 98, 26], [118, 100, 26]]} />
            <Seal x={102} y={68} fill={lit}>
                <path d="M7 -4A8 8 0 1 0 8 3M8 -9v6H2" />
            </Seal>
        </>
    ),
    missing: (lit) => (
        <>
            <Sheet x={34} y={12} w={132} h={108} />
            <Words at={[[48, 26, 84], [48, 36, 52]]} />
            {[52, 74, 96].map((y, i) => (
                <g key={y}>
                    {i === 1 ? <Gap x={48} y={y} w={104} h={16} /> : <rect x="48" y={y} width="104" height="16" rx="6" stroke="var(--color-line)" strokeWidth="1.5" />}
                    {i !== 1 && <Words at={[[58, y + 5.5, 40 + i * 8]]} />}
                </g>
            ))}
            <Seal x={100} y={82} fill={lit}>
                <path d="M-5 -4a5 5 0 1 1 7 4.500q-2 1-2 3.500M0 9v.01" />
            </Seal>
        </>
    ),
    locked: (lit) => (
        <>
            <Sheet turn={-7} />
            <Sheet />
            <Words at={[[62, 26, 74], [62, 36, 50], [62, 100, 60]]} />
            <path d="M88 68v-9a12 12 0 0 1 24 0v9" stroke={EDGE} strokeWidth="5" />
            <rect x="79" y="66" width="42" height="32" rx="8" fill={lit} />
            <path d="M100 79v7" stroke={INK} strokeWidth="4.5" />
        </>
    ),
};
