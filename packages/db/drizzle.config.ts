import { config } from 'dotenv';
import { resolve } from 'node:path';
import { defineConfig } from 'drizzle-kit';

// drizzle-kit loads this file as CJS, so import.meta.dirname is empty.
// Scripts run from packages/db; DATABASE_URL lives in apps/api/.env.
config({ path: resolve(process.cwd(), '../../apps/api/.env') });
config({ path: resolve(process.cwd(), '.env') });

const url = process.env.DATABASE_URL ?? '';
if (!url) {
    throw new Error(
        'DATABASE_URL is empty. Set it in apps/api/.env (or packages/db/.env) before running drizzle-kit.',
    );
}

export default defineConfig({
    schema: './src/schema.ts',
    out: './drizzle',
    dialect: 'postgresql',
    dbCredentials: { url },
    verbose: true,
    strict: true,
});
