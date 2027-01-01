import type { ReactNode } from 'react';
import type { PlanProduct } from '@mantra/shared';
import { cn } from '@/lib/utils';

/**
 * What each plan opens, drawn: a month to read, a timed answer sheet, and the two together. Yellow and blue are the two
 * squares of the logo. The sheets are paper, so they stay white in the dark theme.
 */
export function PlanPicture({ product, className }: { product: PlanProduct; className?: string }) {
    return (
        <div aria-hidden="true" className={cn(product === 'both' ? 'bg-on-exam/15' : 'bg-raised', className)}>
            <svg viewBox="0 0 320 168" className="mx-auto block h-42 w-full max-w-90 font-sans">
                {PICTURES[product]}
            </svg>
        </div>
    );
}

const BLUE = '#2340d9';
const EDGE = '#c9ccd8';
const WORDS = '#dcdee7';
const INK = 'var(--color-on-paper)';

function Paper({ children, ...at }: { x: number; y: number; turn?: number; children?: ReactNode }) {
    return (
        <g transform={`translate(${at.x} ${at.y}) rotate(${at.turn ?? 0} 66 80)`}>
            <rect width="132" height="164" rx="12" fill="#fff" stroke={EDGE} strokeWidth="1.5" />
            {children}
        </g>
    );
}

/** A month of current affairs, with one line marked. */
const MONTH = (
    <>
        <path d="M0 12A12 12 0 0 1 12 0h108a12 12 0 0 1 12 12v40H0z" fill="var(--color-marker)" />
        <text x="14" y="22" fontSize="13" fill={INK}>
            Current affairs
        </text>
        <text x="14" y="42" fontSize="20" fontWeight="700" fill={INK}>
            November
        </text>
        <rect x="11" y="79" width="98" height="14" rx="3" fill="#ffe07a" />
        {[104, 92, 98, 104, 70].map((width, i) => (
            <rect key={i} x="14" y={66 + i * 17} width={i === 1 ? 92 : width} height="6" rx="3" fill={i === 1 ? INK : WORDS} />
        ))}
    </>
);

/** A test part way through: the time left, and the answers so far. */
const ANSWERS = ['B', 'D', 'A', 'C', ''];
const TEST = (
    <>
        <rect x="12" y="12" width="108" height="30" rx="9" fill={BLUE} />
        <circle cx="30" cy="27" r="7" fill="none" stroke="#fff" strokeWidth="2" />
        <path d="M30 23v4l3 2" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
        <text x="45" y="33" fontSize="17" fontWeight="700" fill="#fff">
            15:42
        </text>
        {ANSWERS.map((answer, row) => (
            <g key={row} transform={`translate(0 ${60 + row * 23})`}>
                <text x="20" y="4.500" fontSize="13" fontWeight="600" textAnchor="middle" fill="#5a5d69">
                    {row + 1}
                </text>
                {['A', 'B', 'C', 'D'].map((option, i) => (
                    <circle
                        key={option}
                        cx={44 + i * 23}
                        r="7.500"
                        fill={option === answer ? BLUE : '#fff'}
                        stroke={option === answer ? BLUE : '#858894'}
                        strokeWidth="1.5"
                    />
                ))}
            </g>
        ))}
    </>
);

const PICTURES: Record<PlanProduct, ReactNode> = {
    current_affairs: (
        <>
            <Paper x={128} y={24} turn={14} />
            <Paper x={111} y={20} turn={7} />
            <Paper x={94} y={18}>
                {MONTH}
            </Paper>
        </>
    ),
    general_studies: (
        <>
            <Paper x={78} y={22} turn={-8} />
            <Paper x={94} y={18}>
                {TEST}
            </Paper>
        </>
    ),
    both: (
        <>
            <Paper x={44} y={22} turn={-6}>
                {MONTH}
            </Paper>
            <Paper x={146} y={22} turn={6}>
                {TEST}
            </Paper>
        </>
    ),
};
