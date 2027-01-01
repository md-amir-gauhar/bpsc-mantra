import { z } from 'zod';
import {
    ATTEMPT_MODES,
    CONFIDENCES,
    EXAM_IDS,
    DIFFICULTIES,
    LIMITS,
    MAGAZINE_FILE_TYPES,
    NOT_ATTEMPTED,
    OPTION_KEYS,
    QUESTION_STATUSES,
    QUESTION_TYPES,
    REVIEW_GRADES,
    TEST_KINDS,
    VISIBILITIES,
} from './constants.ts';

export const uuid = z.string().uuid();

export const optionKeySchema = z.enum(OPTION_KEYS);
export const difficultySchema = z.enum(DIFFICULTIES);
export const attemptModeSchema = z.enum(ATTEMPT_MODES);
export const reviewGradeSchema = z.enum(REVIEW_GRADES);
export const visibilitySchema = z.enum(VISIBILITIES);
export const questionStatusSchema = z.enum(QUESTION_STATUSES);

export const optionSchema = z.object({
    key: optionKeySchema,
    text: z.string().trim().min(1).max(LIMITS.optionMaxLength),
});

function checkOptions(value: { options: { key: string }[]; correctKey: string }, ctx: z.RefinementCtx) {
    const keys = value.options.map((o) => o.key);
    if (new Set(keys).size !== keys.length) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['options'], message: 'Duplicate option keys' });
    }
    if (!keys.includes(value.correctKey)) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['correctKey'],
            message: 'Correct key is not one of the provided options',
        });
    }
}

function checkPyq(value: { questionType?: string | null; pyqExam?: string | null; pyqYear?: number | null }, ctx: z.RefinementCtx) {
    if (value.questionType === 'direct_pyq' && !(value.pyqExam && value.pyqYear)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['pyqExam'], message: 'A direct PYQ needs its exam and year' });
    }
}

export const questionInputSchema = z
    .object({
        stem: z.string().trim().min(3).max(LIMITS.stemMaxLength),
        options: z.array(optionSchema).min(2).max(OPTION_KEYS.length),
        correctKey: optionKeySchema,
        explanation: z.string().trim().max(LIMITS.explanationMaxLength).optional(),
        sourceRef: z.string().trim().max(200).optional(),
        difficulty: difficultySchema.optional(),
        labels: z.record(z.string().trim().min(1).max(60), z.string().trim().min(1).max(120)).default({}),
    })
    .superRefine(checkOptions);

export type QuestionInput = z.infer<typeof questionInputSchema>;

const marksSchema = z.number().min(0).max(5);
const countSchema = z.number().int().min(0).max(LIMITS.maxQuestionsPerTest);
const codeSchema = z.string().trim().min(1).max(60);
const pyqExamSchema = z.string().trim().min(1).max(120);
const pyqYearSchema = z.number().int().min(1950).max(2100);

/** A General Studies question, as `parseGsTable` reads it from a CSV. */
export const gsQuestionSchema = z
    .object({
        /** The admin's own ID. Uploading it again updates the question. */
        code: codeSchema,
        subject: z.string().trim().min(1).max(120),
        section: z.string().trim().min(1).max(120).optional(),
        stem: z.string().trim().min(3).max(LIMITS.stemMaxLength),
        options: z.array(optionSchema).length(4),
        correctKey: optionKeySchema,
        explanation: z.string().trim().max(LIMITS.explanationMaxLength).optional(),
        difficulty: difficultySchema,
        questionType: z.enum(QUESTION_TYPES),
        pyqExam: pyqExamSchema.optional(),
        pyqYear: pyqYearSchema.optional(),
        /** Options that refer to each other, such as "None of the above", must not be shuffled. */
        keepOptionOrder: z.boolean(),
    })
    .superRefine(checkOptions)
    .superRefine(checkPyq);
export type GsQuestion = z.infer<typeof gsQuestionSchema>;

export const gsImportSchema = z.object({
    fileName: z.string().trim().min(1).max(255),
    questions: z.array(gsQuestionSchema).min(1).max(LIMITS.csvMaxRows),
    /** Say what would happen, and save nothing. */
    check: z.boolean().default(false),
});

/** A shared question as the admin editor saves it: every field, every time. */
export const adminQuestionSchema = z
    .object({
        stem: z.string().trim().min(3).max(LIMITS.stemMaxLength),
        options: z.array(optionSchema).min(2).max(OPTION_KEYS.length),
        correctKey: optionKeySchema,
        explanation: z.string().trim().max(LIMITS.explanationMaxLength).nullable(),
        sourceRef: z.string().trim().max(200).nullable(),
        difficulty: difficultySchema.nullable(),
        magazineId: uuid.nullable(),
        labels: z
            .array(z.object({ group: z.string().trim().min(1).max(60), name: z.string().trim().min(1).max(120) }))
            .max(30),
        // Left as they are when not sent, which is what an app installed before they existed does.
        code: codeSchema.nullable().optional(),
        questionType: z.enum(QUESTION_TYPES).nullable().optional(),
        pyqExam: pyqExamSchema.nullable().optional(),
        pyqYear: pyqYearSchema.nullable().optional(),
        keepOptionOrder: z.boolean().optional(),
    })
    .superRefine(checkOptions)
    .superRefine(checkPyq);
export type AdminQuestionInput = z.infer<typeof adminQuestionSchema>;

export const magazineCreateSchema = z.object({
    title: z.string().trim().min(1).max(120),
    month: z.number().int().min(1).max(12),
    year: z.number().int().min(2000).max(2100),
});
export type MagazineCreate = z.infer<typeof magazineCreateSchema>;

export const magazineUpdateSchema = magazineCreateSchema.partial();

export const magazineFileSchema = z.object({
    name: z.string().trim().min(1).max(200),
    type: z.enum(MAGAZINE_FILE_TYPES),
    sizeBytes: z.number().int().min(1).max(LIMITS.magazineFileMaxBytes),
});
export type MagazineFileInput = z.infer<typeof magazineFileSchema>;

export const magazinePageSchema = z.object({ page: z.number().int().min(1).max(10_000) });

export const importCommitSchema = z
    .object({
        fileName: z.string().trim().min(1).max(255),
        testTitle: z.string().trim().min(1).max(120).optional(),
        questions: z.array(questionInputSchema).min(1).max(LIMITS.csvMaxRows),
        /** CSV columns promoted to label groups, e.g. ["Subject", "Month"]. */
        labelGroups: z.array(z.string().trim().min(1).max(60)).max(12).default([]),
        /** Labels applied to every question in the import, as `groupName:labelName`. */
        applyLabels: z.array(z.string().trim().min(1).max(140)).max(20).default([]),
        magazineId: uuid.optional(),
        newMagazine: magazineCreateSchema.optional(),
    })
    .superRefine((value, ctx) => {
        if (value.magazineId && value.newMagazine) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ['magazineId'],
                message: 'Pick an existing magazine or create one, not both',
            });
        }
    });

export const testConfigSchema = z.object({
    durationMinutes: z.number().int().min(1).max(600).nullable().default(30),
    marksPerCorrect: z.number().min(0.25).max(10).default(1),
    negativeMarks: z.number().min(0).max(5).default(0),
    /** Cost of a question left blank without choosing "Not attempted". Timed tests only. */
    blankMarks: z.number().min(0).max(5).default(0),
    shuffleQuestions: z.boolean().default(true),
    shuffleOptions: z.boolean().default(false),
    showExplanationDuringTest: z.boolean().default(false),
});
export type TestConfig = z.infer<typeof testConfigSchema>;

export const smartFilterSchema = z.object({
    labelIds: z.array(uuid).max(50).default([]),
    labelMode: z.enum(['any', 'all']).default('any'),
    status: questionStatusSchema.default('all'),
    difficulties: z.array(difficultySchema).max(3).default([]),
    importIds: z.array(uuid).max(50).default([]),
    magazineIds: z.array(uuid).max(50).default([]),
    search: z.string().trim().max(200).optional(),
    limit: z.number().int().min(1).max(LIMITS.maxQuestionsPerTest).default(25),
    order: z.enum(['random', 'due', 'newest', 'oldest', 'accuracy']).default('random'),
});
export type SmartFilter = z.infer<typeof smartFilterSchema>;

export const testCreateSchema = z
    .object({
        title: z.string().trim().min(1).max(120),
        description: z.string().trim().max(1000).optional(),
        kind: z.enum(TEST_KINDS),
        visibility: visibilitySchema.default('private'),
        config: testConfigSchema.partial().default({}),
        questionIds: z.array(uuid).max(LIMITS.maxQuestionsPerTest).optional(),
        filter: smartFilterSchema.partial().optional(),
    })
    .superRefine((value, ctx) => {
        if (value.kind === 'static' && !value.questionIds?.length) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ['questionIds'],
                message: 'A static test needs at least one question',
            });
        }
        if (value.kind === 'smart' && !value.filter) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ['filter'],
                message: 'A smart test needs a filter',
            });
        }
    });

export const labelGroupCreateSchema = z.object({
    name: z.string().trim().min(1).max(60),
    color: z
        .string()
        .regex(/^#[0-9a-fA-F]{6}$/)
        .optional(),
});

export const labelCreateSchema = z.object({
    groupId: uuid,
    name: z.string().trim().min(1).max(120),
    color: z
        .string()
        .regex(/^#[0-9a-fA-F]{6}$/)
        .optional(),
});

const mixSchema = z.object({ direct_pyq: countSchema, pyq_based: countSchema, fresh: countSchema });

/** A General Studies test on one subject. The clock and the marking are the server's. */
export const gsTestSchema = z
    .object({
        subjectId: uuid,
        sectionId: uuid.nullish(),
        difficulty: difficultySchema.nullish(),
        size: z.number().int().min(1).max(LIMITS.maxQuestionsPerTest),
        /** How many of each type. Without it, any type. */
        mix: mixSchema.nullish(),
    })
    .refine(({ size, mix }) => !mix || mix.direct_pyq + mix.pyq_based + mix.fresh === size, {
        path: ['mix'],
        message: 'The mix must add up to the size of the test',
    });
export type GsTest = z.infer<typeof gsTestSchema>;

/** The full-length General Studies test. Its size, clock and marking are the admin's. */
export const gsFullSchema = z
    .object({
        /** How many questions from each subject, by subject ID. */
        subjects: z.record(uuid, countSchema),
        /** Difficulty and mix are about the subjects. Current affairs questions have neither. */
        difficulty: difficultySchema.nullish(),
        mix: mixSchema.nullish(),
        currentAffairs: z.object({ count: countSchema.min(1), monthIds: z.array(uuid).min(1).max(200) }).nullish(),
    })
    .refine(
        ({ subjects, mix }) =>
            !mix || mix.direct_pyq + mix.pyq_based + mix.fresh === Object.values(subjects).reduce((sum, count) => sum + count, 0),
        { path: ['mix'], message: 'The mix must add up to the questions from the subjects' },
    );
export type GsFull = z.infer<typeof gsFullSchema>;

/** What an admin sets for every General Studies test. See `GS_DEFAULTS`. */
export const gsSettingsSchema = z.object({
    questions: z.number().int().min(1).max(LIMITS.maxQuestionsPerTest),
    durationMinutes: z.number().int().min(1).max(600),
    negativeMarks: marksSchema,
    blankMarks: marksSchema,
    weights: z.record(uuid, z.number().int().min(0).max(100)),
});
export type GsSettings = z.infer<typeof gsSettingsSchema>;

/** A saved test, a General Studies test, or a one-off set drawn from a filter and never listed as a test. */
export const attemptStartSchema = z.union([
    z.object({ gs: gsTestSchema, mode: z.literal('exam').default('exam') }),
    z.object({ gsFull: gsFullSchema, mode: z.literal('exam').default('exam') }),
    z.object({
        testId: uuid,
        mode: attemptModeSchema.default('exam'),
    }),
    z.object({
        title: z.string().trim().min(1).max(120),
        filter: smartFilterSchema.partial(),
        config: testConfigSchema.partial().default({}),
        mode: attemptModeSchema.default('practice'),
    }),
]);

export const attemptAnswerSchema = z.object({
    questionId: uuid,
    selectedKey: z.union([optionKeySchema, z.literal(NOT_ATTEMPTED)]).nullable(),
    timeSpentMs: z.number().int().min(0).max(3 * 60 * 60 * 1000),
    markedForReview: z.boolean().default(false),
    guessed: z.boolean().default(false),
});

export const attemptSyncSchema = z.object({
    answers: z.array(attemptAnswerSchema).max(LIMITS.maxQuestionsPerTest),
});

export const attemptSubmitSchema = z.object({
    answers: z.array(attemptAnswerSchema).max(LIMITS.maxQuestionsPerTest),
    durationMs: z.number().int().min(0),
});

export const reviewAnswerSchema = z.object({
    questionId: uuid,
    selectedKey: optionKeySchema.nullable(),
    timeSpentMs: z.number().int().min(0).max(30 * 60 * 1000),
    /** Asked after a right answer. Older installed apps do not send it. */
    confidence: z.enum(CONFIDENCES).optional(),
});

export const questionUpdateSchema = z.object({
    stem: z.string().trim().min(3).max(LIMITS.stemMaxLength).optional(),
    options: z.array(optionSchema).min(2).max(OPTION_KEYS.length).optional(),
    correctKey: optionKeySchema.optional(),
    explanation: z.string().trim().max(LIMITS.explanationMaxLength).nullable().optional(),
    difficulty: difficultySchema.nullable().optional(),
    labelIds: z.array(uuid).max(50).optional(),
});

export const noteUpsertSchema = z.object({
    body: z.string().trim().max(4000),
});

/** Rejects junk before it reaches `now() AT TIME ZONE ...` in the reminder query. */
export function isValidTimezone(value: string): boolean {
    try {
        new Intl.DateTimeFormat('en-US', { timeZone: value });
        return true;
    } catch {
        return false;
    }
}

export const profileUpdateSchema = z.object({
    displayName: z.string().trim().min(1).max(80).optional(),
    timezone: z.string().trim().max(64).refine(isValidTimezone, 'Unknown timezone').optional(),
    dailyGoal: z.number().int().min(5).max(500).optional(),
    targetExam: z.enum(EXAM_IDS).optional(),
    examDate: z.string().date().nullable().optional(),
    reviewDailyCap: z.number().int().min(10).max(1000).optional(),
    remindersEnabled: z.boolean().optional(),
    reminderHour: z.number().int().min(0).max(23).optional(),
    streakNudgeEnabled: z.boolean().optional(),
});

export const pushSubscribeSchema = z.object({
    endpoint: z.string().url().max(2000),
    keys: z.object({
        p256dh: z.string().min(1).max(255),
        auth: z.string().min(1).max(255),
    }),
    userAgent: z.string().max(400).optional(),
});

export const pushUnsubscribeSchema = z.object({
    endpoint: z.string().url().max(2000),
});

export const paginationSchema = z.object({
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).default(0),
});

const planPrice = z.number().int().multipleOf(100).min(100).max(1_00_000_00);

/** A change to one of the plans on the price list. Prices are whole rupees, kept in paise. */
export const paidPlanChangeSchema = z.union([
    z
        .object({ pricePaise: planPrice, offerPaise: planPrice.nullable(), offerUntil: z.string().date().nullable() })
        .refine(({ pricePaise, offerPaise }) => offerPaise === null || offerPaise < pricePaise, 'The offer must cost less than the price')
        .refine(({ offerPaise, offerUntil }) => offerPaise !== null || offerUntil === null, 'An end date needs an offer price'),
    z.object({ onSale: z.boolean() }),
]);
export type PaidPlanChange = z.infer<typeof paidPlanChangeSchema>;

/** The price is the one the buyer saw, to refuse it if it has changed. What is charged comes from the plan. */
export const paymentStartSchema = z.object({ planId: uuid, pricePaise: planPrice });

/** What Razorpay's payment window hands the browser. */
export const paymentConfirmSchema = z.object({
    paymentId: z.string().min(1).max(100),
    signature: z.string().min(1).max(200),
});
