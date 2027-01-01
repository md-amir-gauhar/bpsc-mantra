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

    // Web push. Generate a pair with: pnpm --filter @mantra/api exec web-push generate-vapid-keys
    VAPID_PUBLIC_KEY: z.string().optional(),
    VAPID_PRIVATE_KEY: z.string().optional(),
    VAPID_SUBJECT: z.string().default('mailto:support@mantra.app'),
    /** Set false on extra instances so only one sends the daily reminders. */
    ENABLE_REMINDER_SCHEDULER: z
        .string()
        .optional()
        .transform((v) => v !== 'false'),

    // Cloudflare R2, for magazine PDFs and images. Without all four, the rest of the app still works.
    R2_ENDPOINT: z.string().optional(),
    R2_BUCKET: z.string().optional(),
    R2_ACCESS_KEY_ID: z.string().optional(),
    R2_SECRET_ACCESS_KEY: z.string().optional(),

    // Razorpay, for selling plans. Without these, the rest of the app still works.
    RAZORPAY_KEY_ID: z.string().optional(),
    RAZORPAY_KEY_SECRET: z.string().optional(),
    RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
    /** Only tests change this, to a local stand-in. */
    RAZORPAY_API_URL: z.string().default('https://api.razorpay.com/v1'),

    /**
     * Local-only escape hatch so the app runs before Firebase is configured.
     * Refused outright when NODE_ENV is production.
     */
    AUTH_DEV_BYPASS: z
        .string()
        .optional()
        .transform((v) => v === 'true'),

    /** Set true to hold free accounts to `FREE_LIMITS`. Until then everybody has everything. */
    PLAN_LIMITS: z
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

export const pushEnabled = Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);

if (env.AUTH_DEV_BYPASS && isProd) {
    throw new Error('AUTH_DEV_BYPASS cannot be enabled in production');
}
