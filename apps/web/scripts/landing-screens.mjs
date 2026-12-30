/**
 * Retakes the app screens on the landing page. Run the app with dev sign-in and a sample learner
 * who has some history, never a real one, then:
 *
 *   node scripts/landing-screens.mjs http://localhost:5173 sample@example.test
 *
 * Set CHROME if Google Chrome is not in the usual macOS place.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [base, email] = process.argv.slice(2);
if (!base || !email) throw new Error('Usage: node scripts/landing-screens.mjs <app address> <sample learner email>');

const OUT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../public/landing');
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9333;
const DESKTOP = [1180, 740];
const PHONE = [390, 760];
const ready = `Boolean(document.querySelector('main')?.innerText.trim()) && !document.querySelector('[aria-label="Loading"], .animate-spin')`;
const chartDrawn = `new Promise((done) => setTimeout(done, 1500))`;
const answer = `document.querySelector('ul[aria-label="Options"] button').click()`;

/** `before` runs once the page has loaded. */
const SHOTS = [
    ...[['desktop', DESKTOP], ['phone', PHONE]].flatMap(([device, size]) => [
        { name: `home-${device}`, path: '/', size },
        { name: `revision-${device}`, path: '/review', size },
        { name: `question-${device}`, path: '/review/session', size, before: answer },
        { name: `progress-${device}`, path: '/progress', size, before: chartDrawn },
    ]),
];

const profile = mkdtempSync(join(tmpdir(), 'landing-screens-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

async function connect() {
    for (let i = 0; i < 50; i += 1) {
        const pages = await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json()).catch(() => []);
        const page = pages.find((p) => p.type === 'page');
        if (page) return new WebSocket(page.webSocketDebuggerUrl);
        await wait(200);
    }
    throw new Error('Chrome did not start');
}

try {
    const socket = await connect();
    await new Promise((open) => socket.addEventListener('open', open, { once: true }));
    let id = 0;
    const pending = new Map();
    socket.addEventListener('message', ({ data }) => {
        const message = JSON.parse(data);
        pending.get(message.id)?.(message);
        pending.delete(message.id);
    });
    const send = (method, params = {}) =>
        new Promise((done, fail) => {
            id += 1;
            pending.set(id, ({ result, error }) => (error ? fail(new Error(`${method}: ${error.message}`)) : done(result)));
            socket.send(JSON.stringify({ id, method, params }));
        });
    const run = async (expression) => {
        const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
        if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
        return result.value;
    };

    await send('Page.navigate', { url: base });
    await wait(1500);
    await run(`localStorage.setItem('mantra.devEmail', ${JSON.stringify(email)}); localStorage.setItem('mantra.theme', 'light'); sessionStorage.setItem('mantra.installDismissed', '1')`);
    await send('Emulation.setScrollbarsHidden', { hidden: true });
    mkdirSync(OUT_DIR, { recursive: true });

    for (const { name, path, size: [width, height], before } of SHOTS) {
        await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: width < 768 });
        await send('Page.navigate', { url: base + path });
        await wait(300);
        for (let i = 0; i < 40 && !(await run(ready)); i += 1) await wait(100);
        await wait(500);
        if (before) {
            await run(before);
            await wait(700);
            for (let i = 0; i < 40 && !(await run(ready)); i += 1) await wait(100);
        }
        // The dev sign-in notice is not part of the app learners see.
        await run(`[...document.querySelectorAll('p')].find((el) => el.textContent.startsWith('Dev sign-in is active'))?.remove(); scrollTo(0, 0)`);
        const { data } = await send('Page.captureScreenshot', { format: 'webp', quality: 82 });
        const file = Buffer.from(data, 'base64');
        writeFileSync(join(OUT_DIR, `${name}.webp`), file);
        console.log(`${name}.webp ${width}x${height} ${Math.round(file.length / 1024)} KB`);
    }
    socket.close();
} finally {
    chrome.kill();
    await wait(500);
    rmSync(profile, { recursive: true, force: true });
}
