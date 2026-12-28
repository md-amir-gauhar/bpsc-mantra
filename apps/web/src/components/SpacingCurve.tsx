/** Where each revision falls, and how low recall is drawn before it. Drawn by eye, so the axis has no numbers. */
const VISITS = [
    { x: 62, low: 128, gap: '1' },
    { x: 134, low: 116, gap: '3' },
    { x: 244, low: 102, gap: '7' },
    { x: 392, low: 88, gap: '14 days' },
];
const START = 24;
const END = 560;
const TOP = 40;

const fall = (from: number, to: number, low: number) =>
    `C${from + (to - from) * 0.22} ${TOP + (low - TOP) * 0.6} ${from + (to - from) * 0.55} ${low - 6} ${to} ${low}`;

const revised =
    `M${START} ${TOP}` +
    VISITS.map(({ x, low }, i) => `${fall(VISITS[i - 1]?.x ?? START, x, low)}V${TOP}`).join('') +
    fall(VISITS.at(-1)!.x, END, 76);

/** Why revision is spaced: each return makes the next fall gentler. For use on navy. */
export function SpacingCurve() {
    return (
        <figure>
            <svg
                viewBox="0 0 584 262"
                className="w-full"
                role="img"
                aria-label="Recall falls quickly after you first learn something. After each revision, at growing gaps of 1, 3, 7 and 14 days, it falls more slowly. Without revision it keeps falling."
            >
                <path d={`M${START} 20V210H${END}`} fill="none" stroke="#fff" strokeOpacity=".3" strokeWidth="1.5" />
                <path
                    d={`M${START} ${TOP}C60 150 150 186 ${END} 198`}
                    fill="none"
                    stroke="#fff"
                    strokeOpacity=".55"
                    strokeWidth="2"
                    strokeDasharray="5 6"
                />
                <path d={revised} fill="none" stroke="#9DB6F2" strokeWidth="3" strokeLinejoin="round" />
                <g className="fill-accent">
                    {VISITS.map(({ x }) => (
                        <circle key={x} cx={x} cy={TOP} r="6.5" />
                    ))}
                </g>
                {/* Larger in drawing units on phones, where the drawing is shrunk. */}
                <g className="fill-white text-[22px] sm:text-[14px]" textAnchor="middle">
                    {VISITS.map(({ x, gap }, i) => (
                        <text key={gap} x={(x + (VISITS[i - 1]?.x ?? START)) / 2} y="236">
                            {gap}
                        </text>
                    ))}
                </g>
                <g className="text-[22px] sm:text-[14px]" textAnchor="end">
                    <text x={END} y="104" fill="#C5D3F7">
                        With revision
                    </text>
                    <text x={END} y="180" fill="#fff" fillOpacity=".8">
                        Without revision
                    </text>
                </g>
            </svg>
            <figcaption className="mt-3 text-[13px] text-white/75">
                An illustration, not a measurement. Everyone forgets at a different rate, so your own gaps follow your
                answers.
            </figcaption>
        </figure>
    );
}
