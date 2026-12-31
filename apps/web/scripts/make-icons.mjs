/**
 * Generates the PWA icon set. Pure pixel math + zlib so there's no native image
 * dependency and the mark rasterises identically everywhere.
 *
 *   node scripts/make-icons.mjs
 *
 * The mark is two exam cards, one over the other, as in `Logo` in AppShell.tsx.
 */
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../public');

const WHITE = [255, 255, 255];
const COBALT = [0x23, 0x40, 0xd9];
const YELLOW = [0xf4, 0xb2, 0x23];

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

/** Back to front, in parts of the mark's width. */
const CARDS = [
    { x: 0, y: 5 / 22, color: COBALT },
    { x: 5 / 22, y: 0, color: YELLOW },
];
const SIDE = 17 / 22;
const CORNER = 5 / 22;

/** `span` is the mark's share of the icon. A small icon has no plate behind it. */
function render(size, { span, plate = true, maskable = false }) {
    const rgba = Buffer.alloc(size * size * 4);
    const mark = size * span;
    const left = (size - mark) / 2;

    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const offset = (y * size + x) * 4;
            const inside = plate ? coverage(roundedRectDistance(x + 0.5, y + 0.5, 0, 0, size, size, maskable ? 0 : size * 0.22)) : 0;
            const cards = CARDS.map((card) => ({
                color: card.color,
                alpha: coverage(
                    roundedRectDistance(x + 0.5, y + 0.5, left + mark * card.x, left + mark * card.y, mark * SIDE, mark * SIDE, mark * CORNER),
                ),
            }));
            if (plate) {
                blend(rgba, offset, WHITE, inside);
                for (const { color, alpha } of cards) blend(rgba, offset, color, alpha * inside);
                continue;
            }
            // Without a plate the edges fade to nothing, so keep each colour whole and let only the last value fade.
            const top = cards.findLast(({ alpha }) => alpha > 0);
            if (top) {
                rgba.set(top.color, offset);
                rgba[offset + 3] = Math.round(255 * Math.max(...cards.map(({ alpha }) => alpha)));
            }
        }
    }

    return encodePng(size, size, rgba);
}

mkdirSync(OUT_DIR, { recursive: true });

const targets = [
    ['favicon-32x32.png', 32, { span: 0.92, plate: false }],
    ['pwa-192x192.png', 192, { span: 0.62 }],
    ['pwa-512x512.png', 512, { span: 0.62 }],
    ['apple-touch-icon.png', 180, { span: 0.62, maskable: true }],
    // Cropped to a circle by some phones, so the mark stays inside the safe zone.
    ['maskable-512x512.png', 512, { span: 0.5, maskable: true }],
];

for (const [name, size, options] of targets) {
    writeFileSync(resolve(OUT_DIR, name), render(size, options));
    console.log(`wrote public/${name}`);
}

writeFileSync(
    resolve(OUT_DIR, 'favicon.svg'),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="1" y="6" width="17" height="17" rx="5" fill="#2340d9"/><rect x="6" y="1" width="17" height="17" rx="5" fill="#f4b223"/></svg>
`,
);
console.log('wrote public/favicon.svg');
