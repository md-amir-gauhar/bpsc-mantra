/**
 * The landing page's opening picture: a long drawer of exam cards, drawn with WebGL. It downloads after the page is
 * readable, and only where `isCapable` says the phone can carry it. Everyone else keeps the flat cards, which are
 * also what a screen reader reads.
 *
 * It opens as the page scrolls and leans towards the pointer. Left alone it comes to rest, and then draws nothing.
 */

export interface DrawerCard {
    code: string;
    name: string;
    colour: string;
    ink: string;
    soon?: boolean;
    /** The front card: its big number, what the number counts, and the two facts below the tear line. */
    ticket?: { count: string; unit: [string, string]; facts: { label: string; value: string }[] };
}

/** Cards further back than the named ones. They are too far away to read, so they carry no name. */
const BLANKS = 22;
/** How far the eye is from the front card, in CSS pixels. */
const EYE = 1500;
/** Clear space around a card in its picture, so its edge is smooth. */
const PAD = 3;
const REST_AFTER = 5;

const VERTEX = `#version 300 es
in vec4 at; in vec2 on; out vec2 uv;
void main() { gl_Position = at; uv = on; }`;

const FRAGMENT = `#version 300 es
precision mediump float;
uniform sampler2D card; uniform vec3 tint; uniform vec3 page; uniform float far;
in vec2 uv; out vec4 colour;
void main() {
    vec4 c = texture(card, uv);
    colour = vec4(mix(c.rgb * tint, page * c.a, far), c.a);
}`;

/** Draws until stopped. `null` when the browser cannot do it well. */
export async function openDrawer(
    canvas: HTMLCanvasElement,
    /** The flat front card, which this one takes the place of. */
    front: HTMLElement,
    /** From the back to the front. */
    named: DrawerCard[],
    onLost: () => void,
): Promise<(() => void) | null> {
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, failIfMajorPerformanceCaveat: true });
    if (!gl) return null;
    await Promise.all(['700 24px', '600 16px', '400 16px'].map((font) => document.fonts.load(`${font} "Anek Latin"`)));

    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
        const shader = gl.createShader(type)!;
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    const uniform = (name: string) => gl.getUniformLocation(program, name);
    const [tintAt, pageAt, farAt] = [uniform('tint'), uniform('page'), uniform('far')];

    const labelled = [...named].reverse();
    const count = labelled.length + BLANKS;
    /** Four corners for each card: its place on screen (x, y, z, w) and in its picture (u, v). */
    const corners = new Float32Array(count * 4 * 6);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, corners.byteLength, gl.DYNAMIC_DRAW);
    for (const [name, size, offset] of [['at', 4, 0], ['on', 2, 16]] as const) {
        const place = gl.getAttribLocation(program, name);
        gl.enableVertexAttribArray(place);
        gl.vertexAttribPointer(place, size, gl.FLOAT, false, 24, offset);
    }

    const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
    const pictures = Array.from({ length: labelled.length + 1 }, () => gl.createTexture());
    const tints = [...new Set(labelled.map(({ colour }) => colour))].map(rgb);

    let box = { width: 0, height: 0, x: 0, y: 0, cardWidth: 0, cardHeight: 0, strip: 0 };
    let page = [1, 1, 1];

    function measure() {
        const area = canvas.getBoundingClientRect();
        const card = front.getBoundingClientRect();
        const scale = Math.min(window.devicePixelRatio, 2);
        canvas.width = Math.round(area.width * scale);
        canvas.height = Math.round(area.height * scale);
        gl!.viewport(0, 0, canvas.width, canvas.height);
        page = rgb(getComputedStyle(document.body).backgroundColor);
        const resized = card.width !== box.cardWidth;
        box = {
            width: area.width,
            height: area.height,
            x: card.left - area.left + card.width / 2,
            y: card.top - area.top + card.height / 2,
            cardWidth: card.width,
            cardHeight: card.height,
            strip: card.top - front.previousElementSibling!.getBoundingClientRect().top,
        };
        if (!resized) return;
        pictures.forEach((picture, i) => {
            gl!.bindTexture(gl!.TEXTURE_2D, picture);
            gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, draw(labelled[i], card.width, card.height, scale * 1.15));
            gl!.generateMipmap(gl!.TEXTURE_2D);
            gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR_MIPMAP_LINEAR);
            gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
            gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
            if (sharp) gl!.texParameterf(gl!.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
        });
    }

    const pointer = { x: 0, y: 0, at: null as null | [number, number] };
    const lean = { x: 0, y: 0, open: 0, wave: 0 };
    const lift = new Float32Array(count);
    let hovered = -1;
    let touched = 0;
    let started = 0;
    let last = 0;
    let frame = 0;
    let onScreen = true;

    function paint(now: number) {
        frame = 0;
        started ||= now;
        touched ||= now;
        const step = Math.min(0.05, (now - (last || now)) / 1000);
        last = now;
        const age = (now - started) / 1000;
        // The slow wave through the cards dies away, so nothing keeps moving beside the words.
        const wave = Math.max(0, 1 - (now - touched) / 1000 / REST_AFTER);
        const ease = 1 - Math.exp(-step * 7);
        lean.wave += (wave - lean.wave) * ease * 0.3;

        const wide = box.width > 520;
        const open = Math.min(1, Math.max(0, window.scrollY / window.innerHeight));
        lean.x += (pointer.x - lean.x) * ease;
        lean.y += (pointer.y - lean.y) * ease;
        lean.open += (open - lean.open) * ease;

        // It starts flat, exactly over the flat cards, and then turns.
        const turn = out(age / 1.1);
        const ry = (wide ? -0.3 : -0.14) * turn + lean.x * 0.24;
        const rx = (wide ? 0.09 : 0.04) * turn + lean.y * 0.1 + lean.open * 0.1;
        const [sx, cx, sy, cy] = [Math.sin(rx), Math.cos(rx), Math.sin(ry), Math.cos(ry)];
        const { width, height, cardWidth, cardHeight } = box;

        let moving = age < 2.4 || wave > 0 || lean.wave > 0.02 || Math.abs(open - lean.open) > 0.001 || Math.abs(pointer.x - lean.x) + Math.abs(pointer.y - lean.y) > 0.002;
        for (let i = 0; i < count; i++) {
            const goal = hovered < 0 ? 0 : i === hovered ? (i ? 40 : 12) : Math.abs(i - hovered) === 1 && i ? 14 : 0;
            lift[i]! += (goal - lift[i]!) * ease;
            if (Math.abs(goal - lift[i]!) > 0.1) moving = true;

            const known = Math.min(i, labelled.length - 1);
            const beyond = i - known;
            const arrived = beyond ? out((age - 0.25 - beyond * 0.03) / 0.8) : 1;
            const spread = 1 + lean.open * (wide ? 0.4 : 0.05);
            const y = (known * box.strip + beyond * (wide ? 22 : 29) * arrived) * spread + lift[i]! + Math.sin(now / 900 - i * 0.55) * 5 * lean.wave;
            const z = -(known * (wide ? 62 : 26) * turn + beyond * 74 * arrived);

            const halfWidth = cardWidth / 2 + PAD;
            const halfHeight = cardHeight / 2 + PAD;
            for (let corner = 0; corner < 4; corner++) {
                const u = corner & 1;
                const v = corner >> 1;
                const px = (u * 2 - 1) * halfWidth;
                const py = y + (1 - v * 2) * halfHeight;
                // About the middle of the front card: first side to side, then up and down.
                const x1 = px * cy + z * sy;
                const z1 = z * cy - px * sy;
                const y2 = py * cx - z1 * sx;
                const z2 = z1 * cx + py * sx;
                const w = (EYE - z2) / EYE;
                const clipX = ((box.x / width) * 2 - 1) * w + (x1 * 2) / width;
                const clipY = (1 - (box.y / height) * 2) * w + (y2 * 2) / height;
                corners.set([clipX, clipY, 0, w, u, v], (i * 4 + corner) * 6);
            }
        }

        hovered = pointer.at ? under(pointer.at) : -1;

        gl!.bufferSubData(gl!.ARRAY_BUFFER, 0, corners);
        gl!.clearColor(0, 0, 0, 0);
        gl!.clear(gl!.COLOR_BUFFER_BIT);
        gl!.uniform3fv(pageAt, page);
        for (let i = count - 1; i >= 0; i--) {
            const blank = i >= labelled.length;
            gl!.bindTexture(gl!.TEXTURE_2D, pictures[blank ? labelled.length : i]!);
            gl!.uniform3fv(tintAt, blank ? tints[i % tints.length]! : [1, 1, 1]);
            gl!.uniform1f(farAt, blank ? Math.min(0.6, (i - labelled.length + 1) * 0.028) : 0);
            gl!.drawArrays(gl!.TRIANGLE_STRIP, i * 4, 4);
        }
        if (moving) wake();
        else last = 0;
    }

    /** The nearest card under the pointer, or -1. */
    function under([px, py]: [number, number]): number {
        const at = (i: number, corner: number) => {
            const from = (i * 4 + corner) * 6;
            const w = corners[from + 3]!;
            return [((corners[from]! / w + 1) / 2) * box.width, ((1 - corners[from + 1]! / w) / 2) * box.height] as const;
        };
        for (let i = 0; i < count; i++) {
            const ring = [at(i, 0), at(i, 1), at(i, 3), at(i, 2)];
            if (ring.every(([ax, ay], n) => {
                const [bx, by] = ring[(n + 1) % 4]!;
                return (bx - ax) * (py - ay) - (by - ay) * (px - ax) >= 0;
            })) return i;
        }
        return -1;
    }

    function wake() {
        if (!frame && onScreen && !document.hidden) frame = requestAnimationFrame(paint);
    }
    const nudge = () => {
        touched = performance.now();
        wake();
    };
    const onPointer = (event: PointerEvent) => {
        if (event.pointerType !== 'mouse') return;
        const area = canvas.getBoundingClientRect();
        pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
        pointer.y = (event.clientY / window.innerHeight) * 2 - 1;
        pointer.at = [event.clientX - area.left, event.clientY - area.top];
        nudge();
    };
    const onLeave = () => {
        Object.assign(pointer, { x: 0, y: 0, at: null });
        nudge();
    };

    const stopping = new AbortController();
    const { signal } = stopping;
    window.addEventListener('scroll', wake, { passive: true, signal });
    window.addEventListener('pointermove', onPointer, { passive: true, signal });
    document.documentElement.addEventListener('pointerleave', onLeave, { signal });
    document.addEventListener('visibilitychange', wake, { signal });
    const resized = new ResizeObserver(() => {
        measure();
        wake();
    });
    const seen = new IntersectionObserver(([entry]) => {
        onScreen = entry!.isIntersecting;
        last = 0;
        wake();
    });
    const repainted = new MutationObserver(() => {
        measure();
        wake();
    });

    function stop() {
        stopping.abort();
        cancelAnimationFrame(frame);
        for (const watcher of [resized, seen, repainted]) watcher.disconnect();
        onScreen = false;
    }
    canvas.addEventListener('webglcontextlost', () => {
        stop();
        onLost();
    }, { signal });

    // The first picture is the flat cards again, so the swap cannot be seen.
    measure();
    paint(performance.now());
    resized.observe(canvas);
    seen.observe(canvas);
    repainted.observe(document.documentElement, { attributeFilter: ['data-theme'] });
    return stop;
}

const out = (part: number) => 1 - (1 - Math.min(1, Math.max(0, part))) ** 3;

/** Any CSS colour as three numbers from 0 to 1. */
function rgb(colour: string): number[] {
    const pen = new OffscreenCanvas(1, 1).getContext('2d')!;
    pen.fillStyle = colour;
    pen.fillRect(0, 0, 1, 1);
    return [...pen.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((part) => part / 255);
}

/** One card's picture, laid out like `Ticket`. Without a card it is plain white, to be coloured later. */
function draw(card: DrawerCard | undefined, width: number, height: number, scale: number): OffscreenCanvas {
    const picture = new OffscreenCanvas(Math.round((width + PAD * 2) * scale), Math.round((height + PAD * 2) * scale));
    const pen = picture.getContext('2d')!;
    pen.scale(scale, scale);
    pen.translate(PAD, PAD);
    pen.fillStyle = card?.colour ?? '#ffffff';
    pen.beginPath();
    pen.roundRect(0, 0, width, height, 20);
    pen.fill();
    if (!card) return picture;

    const write = (text: string, x: number, y: number, font: string, faint = false) => {
        pen.globalAlpha = faint ? 0.9 : 1;
        pen.font = `${font} "Anek Latin"`;
        pen.fillText(text, x, y);
        pen.globalAlpha = 1;
    };
    pen.fillStyle = card.ink;
    pen.strokeStyle = card.ink;
    const large = width > 400;
    write(card.code, 20, large ? 43 : 40, `700 ${large ? 28 : 24}px`);
    write(card.name, 20, large ? 67 : 62, '400 16px', true);
    if (card.soon) {
        pen.font = '600 15px "Anek Latin"';
        const wide = pen.measureText('Soon').width + 22;
        pen.lineWidth = 1.5;
        pen.beginPath();
        pen.roundRect(width - 20 - wide, 19, wide, 27, 10);
        pen.stroke();
        write('Soon', width - 20 - wide + 11, 38, '600 15px');
    }
    if (!card.ticket) return picture;

    const { count, unit, facts } = card.ticket;
    const tear = height - 74;
    const size = large ? 124 : 100;
    write(count, 16, tear - 24, `700 ${size}px`);
    const beside = 16 + pen.measureText(count).width + 14;
    write(unit[0], beside, tear - (large ? 53 : 49), `600 ${large ? 28 : 24}px`);
    write(unit[1], beside, tear - 24, `600 ${large ? 28 : 24}px`);

    pen.globalAlpha = 0.4;
    pen.lineWidth = 2;
    pen.setLineDash([6, 5]);
    pen.beginPath();
    pen.moveTo(20, tear);
    pen.lineTo(width - 20, tear);
    pen.stroke();
    pen.globalAlpha = 1;
    facts.forEach(({ label, value }, i) => {
        pen.textAlign = i ? 'right' : 'left';
        write(label, i ? width - 20 : 20, tear + 30, '400 15px', true);
        write(value, i ? width - 20 : 20, tear + 51, '600 16px');
    });

    // The bites at both ends of the tear line are real holes.
    pen.globalCompositeOperation = 'destination-out';
    for (const x of [0, width]) {
        pen.beginPath();
        pen.arc(x, tear, 11, 0, Math.PI * 2);
        pen.fill();
    }
    return picture;
}
