/**
 * Packs the web app and the API into `.vercel/output`, so both share one address on Vercel:
 *
 *   pnpm build:vercel && vercel deploy --prebuilt --prod
 *
 * The web app is built with the VITE_FIREBASE_* settings in apps/web/.env.
 * Set VERCEL_REGION to the Vercel region nearest the database, such as bom1 for Mumbai.
 */
import { execSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const root = resolve(import.meta.dirname, '../../..');
const output = resolve(root, '.vercel/output');
const api = resolve(output, 'functions/api.func');
const json = (path, value) => writeFileSync(path, JSON.stringify(value, null, 2));

rmSync(output, { recursive: true, force: true });
mkdirSync(api, { recursive: true });

// Same address for both, so no API URL. The dev email must not reach a public build.
execSync('pnpm --filter @mantra/web build', {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, VITE_API_URL: '', VITE_DEV_EMAIL: '' },
});
cpSync(resolve(root, 'apps/web/dist'), resolve(output, 'static'), { recursive: true });

await build({
    entryPoints: [resolve(root, 'apps/api/src/vercel.ts')],
    outfile: resolve(api, 'index.js'),
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'cjs',
    footer: { js: 'module.exports = module.exports.default;' },
});
json(resolve(api, 'package.json'), { type: 'commonjs' });
json(resolve(api, '.vc-config.json'), {
    runtime: 'nodejs22.x',
    handler: 'index.js',
    launcherType: 'Nodejs',
    maxDuration: 30,
    // Turns dev sign-in off, whatever the project settings say.
    environment: { NODE_ENV: 'production' },
    ...(process.env.VERCEL_REGION && { regions: [process.env.VERCEL_REGION] }),
});
json(resolve(output, 'config.json'), {
    version: 3,
    routes: [
        { src: '^/api(?:/.*)?$', dest: '/api' },
        { src: '^/assets/.*$', headers: { 'cache-control': 'public, max-age=31536000, immutable' }, continue: true },
        { handle: 'filesystem' },
        { src: '^/.*$', dest: '/index.html' },
    ],
});
