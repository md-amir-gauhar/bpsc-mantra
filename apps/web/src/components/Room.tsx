/** The landing page's drawings of Ravi's room. Flat shapes, drawn here, the same in both themes. */

const NIGHT = { wall: '#1d2142', floor: '#151836', frame: '#343a68', sky: '#0a0c1e', light: '#f2e6bf', cot: '#343a68', sheet: '#4a5187', pillow: '#c7cce6', face: '#e6e8f5', hand: '#10132b' };
const DAWN = { wall: '#ffdca6', floor: '#f0bd74', frame: '#ffffff', sky: '#ffb547', light: '#fff4dc', cot: '#a8642a', sheet: '#2340d9', pillow: '#ffffff', face: '#ffffff', hand: '#111217' };

/** Left edge, width and colour of each book, from the floor up. */
const BOOKS = [
    [392, 132, '#b22a16'],
    [398, 118, '#f4b223'],
    [386, 134, '#0b6b4f'],
    [402, 112, '#e6e8f5'],
    [394, 126, '#6a2a8e'],
    [400, 110, '#0b5e78'],
    [388, 128, '#f4b223'],
    [404, 104, '#b22a16'],
    [396, 120, '#2340d9'],
] as const;
const BOOK = 21;
const FLOOR = 384;

export function Room({ dawn, label, className }: { dawn?: boolean; label: string; className?: string }) {
    const c = dawn ? DAWN : NIGHT;
    return (
        <svg viewBox="0 0 560 440" role="img" aria-label={label} className={className}>
            <rect width="560" height="440" rx="20" fill={c.wall} />
            <path d={`M0 ${FLOOR}h560v36a20 20 0 0 1-20 20H20a20 20 0 0 1-20-20z`} fill={c.floor} />

            <rect x="36" y="40" width="186" height="178" rx="10" fill={c.frame} />
            <rect x="46" y="50" width="166" height="158" rx="4" fill={c.sky} />
            {dawn ? (
                <path d="M77 208a52 52 0 0 1 104 0z" fill={c.light} />
            ) : (
                <>
                    <circle cx="170" cy="92" r="17" fill={c.light} />
                    <circle cx="163" cy="87" r="15" fill={c.sky} />
                    {[[74, 80], [102, 128], [66, 162], [186, 152]].map(([x, y]) => (
                        <circle key={x} cx={x} cy={y} r="2" fill={c.light} />
                    ))}
                </>
            )}
            <path d="M129 50v158M46 129h166" stroke={c.frame} strokeWidth="8" />

            {/* Ten past five. */}
            <circle cx="312" cy="92" r="46" fill={c.face} />
            <g stroke={c.hand} strokeLinecap="round">
                <path d="M312 92l12.7 27.2" strokeWidth="6" />
                <path d="M312 92l29.4-17" strokeWidth="4" />
            </g>
            {[0, 90, 180, 270].map((turn) => (
                <path key={turn} d="M312 53v6" stroke={c.hand} strokeWidth="3" transform={`rotate(${turn} 312 92)`} />
            ))}

            {dawn && (
                <g>
                    <rect x="420" y="40" width="96" height="118" rx="6" fill="#ffffff" />
                    {[64, 92, 120].map((y, i) => (
                        <g key={y}>
                            <rect x="434" y={y} width="16" height="16" rx="5" fill={i ? 'none' : '#2340d9'} stroke="#2340d9" strokeWidth="2.5" />
                            <path d={`M460 ${y + 8}h${[42, 34, 40][i]}`} stroke="#c9ccd6" strokeWidth="5" strokeLinecap="round" />
                        </g>
                    ))}
                    <path d="M438 72.5l3 3 5.5-6" stroke="#ffffff" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                </g>
            )}

            <path d={`M52 340v${FLOOR - 340}M344 340v${FLOOR - 340}`} stroke={c.cot} strokeWidth="12" />
            <rect x="34" y="326" width="328" height="20" rx="6" fill={c.cot} />
            <rect x="40" y="290" width="316" height="38" rx="12" fill={c.sheet} />
            <rect x="250" y="262" width="100" height="36" rx="16" fill={c.pillow} />

            {BOOKS.map(([x, width, colour], i) => {
                const y = FLOOR - (i + 1) * BOOK;
                return (
                    <g key={x + colour} className={dawn ? undefined : 'book'} style={{ '--i': i } as React.CSSProperties}>
                        <rect x={x} y={y} width={width} height={BOOK - 1.5} rx="4" fill={colour} />
                        <path d={`M${x + 12} ${y + 1}v${BOOK - 3.5}M${x + width - 12} ${y + 1}v${BOOK - 3.5}`} stroke="#10132b" strokeOpacity=".3" strokeWidth="3" />
                    </g>
                );
            })}
        </svg>
    );
}

/** The night ends as it scrolls past: roofs in the colour of the page below, and the sun behind them. */
export function Sunrise() {
    return (
        <div aria-hidden="true" className="sky relative h-56 overflow-clip bg-dawn lg:h-80">
            {/* Night on top, then plum, then orange. Each clears to show the next. */}
            {['bg-[#ef8a45]', 'bg-[#8a3560]', 'bg-night'].map((colour, i) => (
                <div key={colour} className={`sky-fade absolute inset-0 opacity-0 ${colour}`} style={{ '--i': 2 - i } as React.CSSProperties} />
            ))}
            <svg viewBox="0 0 200 200" className="sky-sun absolute bottom-0 left-1/2 h-4/5 -translate-x-1/2">
                <circle cx="100" cy="110" r="78" fill="#f4b223" />
            </svg>
            <svg viewBox="0 0 1440 120" preserveAspectRatio="xMidYMax slice" className="absolute inset-x-0 -bottom-px h-24 w-full fill-canvas lg:h-36">
                <path d="M0 120V70h90V44h70v26h60V58h110v22h40V30h16v-14h30v14h44v44h80V52h120v30h36V60h64v-18h50v18h30v26h90V48h110v24h44V34h70v36h60V56h96v24h50V40h24V22h20v18h36v34h90V60h110v60z" />
            </svg>
        </div>
    );
}
