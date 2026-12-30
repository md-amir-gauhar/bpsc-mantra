/**
 * Runs every *-test.ts here: `pnpm test`, or `pnpm --filter @mantra/api test mock plans` for some.
 *
 * Rebuilds the `mantra_test` database on this computer, then gives each script its own copy of it.
 * The everyday database, the live database, the real R2 bucket and Razorpay are never used.
 */
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createDb } from '@mantra/db';
import { config } from 'dotenv';
import { migrate } from 'drizzle-orm/postgres-js/migrator';

const root = resolve(import.meta.dirname, '../../..');
const TEST_DB = 'mantra_test';

// Same Postgres server and user as the everyday database, never the same database.
config({ path: resolve(root, 'apps/api/.env') });
const server = new URL(process.env.DATABASE_URL ?? '');
if (server.hostname !== 'localhost') throw new Error('Tests only run on localhost. Check DATABASE_URL in apps/api/.env.');
const address = (name: string) => Object.assign(new URL(server), { pathname: `/${name}` }).toString();

const wanted = process.argv.slice(2);
const tests = readdirSync(import.meta.dirname)
    .filter((file) => file.endsWith('-test.ts'))
    .map((file) => file.replace('-test.ts', ''))
    .filter((name) => !wanted.length || wanted.includes(name));
if (!tests.length) throw new Error(`No test called ${wanted.join(', ')}`);

const postgres = createDb(address('postgres'), { maxConnections: 1 });
const copyOf = (test: string) => `${TEST_DB}_${test.replaceAll('-', '_')}`;
const drop = (name: string) => postgres.execute(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);

await postgres.execute('SET client_min_messages = warning');
await drop(TEST_DB);
await postgres.execute(`CREATE DATABASE ${TEST_DB}`);
const fresh = createDb(address(TEST_DB), { maxConnections: 1 });
await fresh.execute('SET client_min_messages = warning');
await migrate(fresh, { migrationsFolder: resolve(root, 'packages/db/drizzle') });
await fresh.$client.end();

for (const test of tests) {
    await drop(copyOf(test));
    await postgres.execute(`CREATE DATABASE ${copyOf(test)} TEMPLATE ${TEST_DB}`);
}

const run = (test: string) =>
    new Promise<boolean>((done) => {
        let output = '';
        const child = spawn(process.execPath, ['--import', 'tsx', resolve(import.meta.dirname, `${test}-test.ts`)], {
            cwd: resolve(root, 'apps/api'),
            env: {
                ...process.env,
                DATABASE_URL: address(copyOf(test)),
                NODE_ENV: 'test',
                AUTH_DEV_BYPASS: 'true',
                PLAN_LIMITS: 'false',
                R2_ENDPOINT: 'http://localhost:55450',
                R2_BUCKET: 'test',
                R2_ACCESS_KEY_ID: 'test',
                R2_SECRET_ACCESS_KEY: 'test',
                RAZORPAY_API_URL: 'http://localhost:55460',
                RAZORPAY_KEY_ID: 'rzp_test_standin',
                RAZORPAY_KEY_SECRET: 'key-secret',
                RAZORPAY_WEBHOOK_SECRET: 'webhook-secret',
            },
        });
        child.stdout.on('data', (data) => (output += data));
        child.stderr.on('data', (data) => (output += data));
        child.on('close', (code) => {
            console.log(`${code === 0 ? 'passed' : 'FAILED'}  ${test}`);
            if (code !== 0) console.log(output);
            done(code === 0);
        });
    });
const results = await Promise.all(tests.map(run));

for (const test of tests) await drop(copyOf(test));
await postgres.$client.end();
process.exit(results.every(Boolean) ? 0 : 1);
