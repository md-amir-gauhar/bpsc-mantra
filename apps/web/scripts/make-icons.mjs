/**
 * Generates the PWA icon set. Pure pixel math + zlib so there's no native image
 * dependency and the mark rasterises identically everywhere.
 *
 *   node scripts/make-icons.mjs
 *
 * The mark is three decaying bars at widening gaps — recall fading, intervals
 * stretching.
 */
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../public');

const BRAND = [0x74, 0x39, 0xe8];
const ACCENT = [0x22, 0xd3, 0xee];

const crcTable = (() => {
    const table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        table[n] = c;
    }
    return table;
})();

function crc32(buffer) {
    let crc = -1;
    for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    return (crc ^ -1) >>> 0;
}

function chunk(type, data) {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
}

function encodePng(width, height, rgba) {
    const raw = Buffer.alloc((width * 4 + 1) * height);
    for (let y = 0; y < height; y++) {
        raw[y * (width * 4 + 1)] = 0;
        rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
    }

    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr[8] = 8;
    ihdr[9] = 6;

    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', ihdr),
        chunk('IDAT', deflateSync(raw, { level: 9 })),
        chunk('IEND', Buffer.alloc(0)),
    ]);
}

/** Signed distance to a rounded rectangle; negative inside. */
function roundedRectDistance(px, py, x, y, w, h, r) {
    const cx = Math.abs(px - (x + w / 2)) - (w / 2 - r);
    const cy = Math.abs(py - (y + h / 2)) - (h / 2 - r);
    const dx = Math.max(cx, 0);
    const dy = Math.max(cy, 0);
    return Math.hypot(dx, dy) + Math.min(Math.max(cx, cy), 0) - r;
}

function coverage(distance) {
    // 1px linear falloff gives clean edges without a full AA pass.
    return Math.min(1, Math.max(0, 0.5 - distance));
}

function blend(dst, offset, [r, g, b], alpha) {
    if (alpha <= 0) return;
    const inverse = 1 - alpha;
    dst[offset] = Math.round(dst[offset] * inverse + r * alpha);
    dst[offset + 1] = Math.round(dst[offset + 1] * inverse + g * alpha);
    dst[offset + 2] = Math.round(dst[offset + 2] * inverse + b * alpha);
    dst[offset + 3] = Math.round(dst[offset + 3] * inverse + 255 * alpha);
}

/** Three bars, each shorter than the last, each further from the last. */
const BARS = [
    { x: 0.0, height: 1.0 },
    { x: 0.36, height: 0.76 },
    { x: 0.84, height: 0.52 },
];
const BAR_WIDTH = 0.16;

function render(size, { maskable = false } = {}) {
    const rgba = Buffer.alloc(size * size * 4);

    const plateRadius = maskable ? 0 : size * 0.22;
    // Maskable icons get cropped to a circle, so keep the mark inside the safe zone.
    const markSpan = size * (maskable ? 0.44 : 0.56);
    const markLeft = (size - markSpan) / 2;
    const markHeight = size * (maskable ? 0.4 : 0.5);
    const markBottom = (size + markHeight) / 2;
    const barWidth = markSpan * BAR_WIDTH;
    const barRadius = barWidth / 2;

    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const offset = (y * size + x) * 4;

            const plate = coverage(roundedRectDistance(x + 0.5, y + 0.5, 0, 0, size, size, plateRadius));
            if (plate <= 0) continue;

            // Diagonal brand gradient.
            const t = Math.min(1, Math.max(0, (x / size) * 0.55 + (y / size) * 0.45));
            const base = [
                BRAND[0] + (ACCENT[0] - BRAND[0]) * t,
                BRAND[1] + (ACCENT[1] - BRAND[1]) * t,
                BRAND[2] + (ACCENT[2] - BRAND[2]) * t,
            ];
            blend(rgba, offset, base, plate);

            let barAlpha = 0;
            for (const bar of BARS) {
                const height = markHeight * bar.height;
                const distance = roundedRectDistance(
                    x + 0.5,
                    y + 0.5,
                    markLeft + markSpan * bar.x,
                    markBottom - height,
                    barWidth,
                    height,
                    barRadius,
                );
                barAlpha = Math.max(barAlpha, coverage(distance));
            }
            blend(rgba, offset, [255, 255, 255], barAlpha * plate);
        }
    }

    return encodePng(size, size, rgba);
}

mkdirSync(OUT_DIR, { recursive: true });

const targets = [
    ['favicon-32x32.png', 32, {}],
    ['pwa-192x192.png', 192, {}],
    ['pwa-512x512.png', 512, {}],
    ['apple-touch-icon.png', 180, {}],
    ['maskable-512x512.png', 512, { maskable: true }],
];

for (const [name, size, options] of targets) {
    writeFileSync(resolve(OUT_DIR, name), render(size, options));
    console.log(`wrote public/${name}`);
}

const bars = BARS.map((bar) => {
    const height = 44 * bar.height;
    const width = 56 * BAR_WIDTH;
    return `<rect x="${(36 + 56 * bar.x).toFixed(2)}" y="${(74 - height).toFixed(2)}" width="${width.toFixed(2)}" height="${height.toFixed(2)}" rx="${(width / 2).toFixed(2)}" fill="#fff"/>`;
}).join('');

writeFileSync(
    resolve(OUT_DIR, 'favicon.svg'),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7439e8"/><stop offset="1" stop-color="#22d3ee"/></linearGradient></defs>
<rect width="128" height="128" rx="28" fill="url(#g)"/>${bars}</svg>
`,
);
console.log('wrote public/favicon.svg');
