/**
 * First-time setup of a linked Vercel project. Run it yourself, in a terminal:
 *
 *   node apps/api/scripts/vercel-setup.mjs
 *
 * Asks for the production database address (from the clipboard on a Mac, or typed and hidden), brings that database up to date, and
 * saves it with the Firebase service account from apps/api/.env as sensitive Vercel settings. Also asks for the live R2 bucket
 * and the live Razorpay keys. Both can be skipped.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { config } from 'dotenv';

const root = resolve(import.meta.dirname, '../../..');
const local = config({ path: resolve(root, 'apps/api/.env'), processEnv: {} }).parsed ?? {};

function ask(question, hidden = false) {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.on('SIGINT', () => process.exit(130));
    return new Promise((done) => {
        rl.question(question, (answer) => {
            rl.close();
            if (hidden) console.log();
            done(answer.trim());
        });
        if (hidden) rl._writeToOutput = () => {};
    });
}
/** What was pasted instead of an address, without showing it. */
function describe(text) {
    if (!text) return 'Nothing was copied.';
    if (/^npg_\S+$/.test(text)) return 'That is only the database password.';
    if (/^https?:/.test(text)) return 'That is a web page address.';
    if (/^napi_/.test(text)) return 'That is a Neon API key.';
    if (/^[\w.-]+\.neon\.tech/.test(text)) return 'That is only the server name.';
    return `Got ${text.length} characters, but no database address.`;
}
function stop(message) {
    console.error(`\n${message}`);
    process.exit(1);
}

if (!existsSync(resolve(root, '.vercel/project.json'))) stop('Link the Vercel project first.');
const account = local.GOOGLE_APPLICATION_CREDENTIALS
    ? JSON.parse(readFileSync(local.GOOGLE_APPLICATION_CREDENTIALS, 'utf8'))
    : { project_id: local.FIREBASE_PROJECT_ID, client_email: local.FIREBASE_CLIENT_EMAIL, private_key: local.FIREBASE_PRIVATE_KEY };
if (!account.client_email || !account.private_key) stop('No Firebase service account in apps/api/.env.');

// Neon may copy the address inside a psql command or as DATABASE_URL='...', so pick it out.
let url;
let host;
while (!host) {
    let pasted = await ask('Copy the connection string in Neon, then press Enter here (or paste it, hidden): ', true);
    if (!pasted && process.platform === 'darwin') pasted = spawnSync('pbpaste', { encoding: 'utf8' }).stdout.trim();
    url = pasted.match(/postgres(?:ql)?:\/\/[^\s'"]+/)?.[0];
    if (!url || !URL.canParse(url)) console.log(`${describe(pasted)} It must start with postgresql:// (Ctrl-C stops).`);
    else if (/^(localhost|127\.0\.0\.1)$/.test(new URL(url).hostname)) console.log('That is a local database. Vercel cannot reach it.');
    else if (/\*{3,}/.test(url)) console.log('The password is still masked with stars. Click "Show password" in Neon, then copy again.');
    else host = new URL(url).hostname;
}

if ((await ask(`Apply any missing migrations to ${host}? Type yes: `)) !== 'yes') stop('Nothing was changed.');
// Neon's pooled address does not suit migrations; the direct one is the same without "-pooler".
const migrate = spawnSync('pnpm', ['--filter', '@mantra/db', 'migrate'], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: url.replace('-pooler', '') },
});
if (migrate.status !== 0) stop('Migrations failed, so no settings were saved.');

const settings = {
    DATABASE_URL: url,
    FIREBASE_PROJECT_ID: account.project_id,
    FIREBASE_CLIENT_EMAIL: account.client_email,
    FIREBASE_PRIVATE_KEY: account.private_key,
};

const endpoint = await ask('R2 endpoint of the live bucket, https://<account-id>.r2.cloudflarestorage.com (Enter to skip magazine files): ');
if (endpoint) {
    Object.assign(settings, {
        R2_ENDPOINT: endpoint,
        R2_BUCKET: await ask('R2 bucket name: '),
        R2_ACCESS_KEY_ID: await ask('R2 access key ID (hidden): ', true),
        R2_SECRET_ACCESS_KEY: await ask('R2 secret access key (hidden): ', true),
    });
    if (!Object.values(settings).every(Boolean)) stop('All four R2 settings are needed, so no settings were saved.');
}

const keyId = await ask('Razorpay key ID, starting rzp_live_ (Enter to skip payments): ');
if (keyId) {
    // With test keys anybody could get a plan with a test card.
    if (!keyId.startsWith('rzp_live_')) stop('That is not a live Razorpay key, so no settings were saved.');
    Object.assign(settings, {
        RAZORPAY_KEY_ID: keyId,
        RAZORPAY_KEY_SECRET: await ask('Razorpay key secret (hidden): ', true),
        RAZORPAY_WEBHOOK_SECRET: await ask('Razorpay webhook secret (hidden): ', true),
    });
    if (!Object.values(settings).every(Boolean)) stop('All three Razorpay settings are needed, so no settings were saved.');
}
for (const [name, value] of Object.entries(settings)) {
    const added = spawnSync('pnpm', ['dlx', 'vercel@69', 'env', 'add', name, '--environment', 'production', '--sensitive', '--force', '--yes'], {
        cwd: root,
        input: value,
        stdio: ['pipe', 'ignore', 'inherit'],
    });
    if (added.status !== 0) stop(`Could not save ${name}.`);
    console.log(`Saved ${name}`);
}
console.log('\nSetup finished.');
