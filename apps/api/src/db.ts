import { createDb } from '@mantra/db';
import { env } from './env.ts';

export const db = createDb(env.DATABASE_URL, process.env.VERCEL ? { maxConnections: 3 } : {});
export type Db = typeof db;
