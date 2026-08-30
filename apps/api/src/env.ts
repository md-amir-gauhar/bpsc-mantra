import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().default(8787),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required (Neon connection string)'),
    WEB_ORIGIN: z.string().default('http://localhost:5173'),

    FIREBASE_PROJECT_ID: z.string().optional(),
    FIREBASE_CLIENT_EMAIL: z.string().optional(),
    FIREBASE_PRIVATE_KEY: z.string().optional(),

    /**
     * Local-only escape hatch so the app runs before Firebase is configured.
     * Refused outright when NODE_ENV is production.
     */
    AUTH_DEV_BYPASS: z
        .string()
        .optional()
        .transform((v) => v === 'true'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment:\n${issues.join('\n')}`);
}

export const env = parsed.data;

export const isProd = env.NODE_ENV === 'production';

export const devBypassEnabled = env.AUTH_DEV_BYPASS && !isProd;

if (env.AUTH_DEV_BYPASS && isProd) {
    throw new Error('AUTH_DEV_BYPASS cannot be enabled in production');
}
