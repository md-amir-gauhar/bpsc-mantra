import { eq } from 'drizzle-orm';
import { settings } from '@mantra/db';
import { CCE_PATTERN, DEFAULT_TEST_CONFIG, examMinutes, GS_DEFAULTS, gsSettingsSchema, type GsSettings } from '@mantra/shared';
import { db } from '../db.ts';

const KEY = 'gs';

export async function getGsSettings(): Promise<GsSettings> {
    const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, KEY));
    return gsSettingsSchema.parse({ ...GS_DEFAULTS, ...(row?.value as object | undefined) });
}

export async function saveGsSettings(value: GsSettings) {
    const updatedAt = new Date();
    await db.insert(settings).values({ key: KEY, value }).onConflictDoUpdate({ target: settings.key, set: { value, updatedAt } });
}

/** The clock and marking of a General Studies test of this size. */
export const gsConfig = (rules: GsSettings, size: number) => ({
    ...DEFAULT_TEST_CONFIG,
    durationMinutes: examMinutes(size, rules),
    marksPerCorrect: CCE_PATTERN.marksPerCorrect,
    negativeMarks: rules.negativeMarks,
    blankMarks: rules.blankMarks,
    shuffleQuestions: true,
    shuffleOptions: true,
});
