import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema.ts';

export * from './schema.ts';
export { schema };

export type Database = ReturnType<typeof createDb>;

export interface DbOptions {
    /** Keep this small on serverless hosts; Neon's pooler counts every socket. */
    maxConnections?: number;
}

export function createDb(connectionString: string, options: DbOptions = {}) {
    if (!connectionString) {
        throw new Error('DATABASE_URL is required');
    }

    const client = postgres(connectionString, {
        max: options.maxConnections ?? 10,
        idle_timeout: 20,
        // Neon's pooled endpoint (PgBouncer) rejects prepared statements.
        prepare: !connectionString.includes('-pooler'),
        ssl: connectionString.includes('localhost') ? false : 'require',
    });

    return drizzle(client, { schema, casing: 'snake_case' });
}

export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
