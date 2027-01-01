import {
    type AnyPgColumn,
    bigint,
    boolean,
    date,
    index,
    integer,
    jsonb,
    pgEnum,
    pgTable,
    primaryKey,
    real,
    text,
    timestamp,
    uniqueIndex,
    uuid,
    varchar,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

/* ------------------------------------------------------------------ enums */

export const planEnum = pgEnum('plan', ['free', 'pro']);
/** Matches `PLAN_PRODUCTS` in the shared package. */
export const planProductEnum = pgEnum('plan_product', ['current_affairs', 'general_studies', 'both']);
export const freeTryEnum = pgEnum('free_try', ['magazine', 'subject_test', 'full_test']);
export const difficultyEnum = pgEnum('difficulty', ['easy', 'medium', 'hard']);
export const questionTypeEnum = pgEnum('question_type', ['direct_pyq', 'pyq_based', 'fresh']);
export const visibilityEnum = pgEnum('visibility', ['private', 'unlisted', 'public']);
export const testKindEnum = pgEnum('test_kind', ['static', 'smart']);
export const attemptModeEnum = pgEnum('attempt_mode', ['exam', 'practice', 'flash']);
export const attemptStateEnum = pgEnum('attempt_state', ['in_progress', 'submitted', 'abandoned']);
export const reviewStateEnum = pgEnum('review_state', ['new', 'learning', 'review', 'leech']);
export const reviewGradeEnum = pgEnum('review_grade', ['again', 'hard', 'good', 'easy']);
export const reviewSourceEnum = pgEnum('review_source', ['attempt', 'review', 'flash']);
export const confidenceEnum = pgEnum('confidence', ['guessed', 'unsure', 'sure']);
export const paymentStatusEnum = pgEnum('payment_status', ['created', 'pending', 'paid', 'failed', 'refunded']);
export const importStatusEnum = pgEnum('import_status', ['pending', 'completed', 'failed']);

export type QuestionOption = { key: string; text: string };

const createdAt = timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();

/* ------------------------------------------------------------------ users */

export const users = pgTable(
    'users',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        firebaseUid: text('firebase_uid').notNull(),
        email: text('email').notNull(),
        displayName: text('display_name'),
        photoUrl: text('photo_url'),
        /** `pro` was given by an admin: everything, with no end date. Bought time is in the two dates below. */
        plan: planEnum('plan').notNull().default('free'),
        /** Last paid day of each product, in India. Worked out from `payments`; see `lastPaidDay`. */
        currentAffairsUntil: date('current_affairs_until'),
        generalStudiesUntil: date('general_studies_until'),
        /** Not used since those two. Here only so that the server from before them keeps working while they are added. */
        proUntil: date('pro_until'),
        isAdmin: boolean('is_admin').notNull().default(false),
        /** Set while an admin has blocked this account; it cannot use the API. */
        blockedAt: timestamp('blocked_at', { withTimezone: true }),
        timezone: text('timezone').notNull().default('Asia/Kolkata'),
        dailyGoal: integer('daily_goal').notNull().default(30),
        reviewDailyCap: integer('review_daily_cap').notNull().default(200),
        /** One of `EXAMS` in the shared package; null until the learner picks one. */
        targetExam: text('target_exam'),
        examDate: date('exam_date'),
        streakCount: integer('streak_count').notNull().default(0),
        longestStreak: integer('longest_streak').notNull().default(0),
        lastActiveOn: date('last_active_on'),
        remindersEnabled: boolean('reminders_enabled').notNull().default(true),
        /** Hour of day in the user's own timezone, 0-23. */
        reminderHour: integer('reminder_hour').notNull().default(8),
        streakNudgeEnabled: boolean('streak_nudge_enabled').notNull().default(true),
        lastRemindedOn: date('last_reminded_on'),
        lastStreakNudgeOn: date('last_streak_nudge_on'),
        createdAt,
        updatedAt,
    },
    (t) => [
        uniqueIndex('users_firebase_uid_idx').on(t.firebaseUid),
        uniqueIndex('users_email_idx').on(t.email),
    ],
);

/* ---------------------------------------------------------------- imports */

export const imports = pgTable(
    'imports',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        ownerId: uuid('owner_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        fileName: text('file_name').notNull(),
        status: importStatusEnum('status').notNull().default('pending'),
        rowCount: integer('row_count').notNull().default(0),
        importedCount: integer('imported_count').notNull().default(0),
        skippedCount: integer('skipped_count').notNull().default(0),
        duplicateCount: integer('duplicate_count').notNull().default(0),
        mapping: jsonb('mapping').$type<Record<string, string>>().notNull().default({}),
        createdAt,
    },
    (t) => [index('imports_owner_idx').on(t.ownerId, t.createdAt)],
);

/* -------------------------------------------------------------- magazines */

export const magazines = pgTable(
    'magazines',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        ownerId: uuid('owner_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        title: text('title').notNull(),
        month: integer('month').notNull(),
        year: integer('year').notNull(),
        /** Object storage key; PDF ingest is a later phase. */
        pdfKey: text('pdf_key'),
        pageCount: integer('page_count'),
        lastPage: integer('last_page'),
        createdAt,
        updatedAt,
    },
    (t) => [
        uniqueIndex('magazines_owner_year_month_title_idx').on(t.ownerId, t.year, t.month, t.title),
        index('magazines_owner_idx').on(t.ownerId, t.year, t.month),
    ],
);

export const magazineSrs = pgTable(
    'magazine_srs',
    {
        magazineId: uuid('magazine_id')
            .notNull()
            .references(() => magazines.id, { onDelete: 'cascade' }),
        ownerId: uuid('owner_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        /** 0-based index into MAGAZINE_BOX_DAYS (1/3/7/14/30). */
        box: integer('box').notNull().default(0),
        lastReviewedAt: timestamp('last_reviewed_at', { withTimezone: true }),
        nextDueAt: timestamp('next_due_at', { withTimezone: true }).notNull().defaultNow(),
        updatedAt,
    },
    (t) => [
        primaryKey({ columns: [t.ownerId, t.magazineId] }),
        index('magazine_srs_owner_due_idx').on(t.ownerId, t.nextDueAt),
    ],
);

/** A PDF or image to read. The file itself is in Cloudflare R2. */
export const magazineFiles = pgTable(
    'magazine_files',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        magazineId: uuid('magazine_id')
            .notNull()
            .references(() => magazines.id, { onDelete: 'cascade' }),
        key: text('key').notNull(),
        name: text('name').notNull(),
        type: text('type').notNull(),
        sizeBytes: integer('size_bytes').notNull(),
        createdAt,
        /** Empty until the upload has arrived and been checked; learners only see ready files. */
        readyAt: timestamp('ready_at', { withTimezone: true }),
    },
    (t) => [index('magazine_files_magazine_idx').on(t.magazineId)],
);

/** Where each learner left off. */
export const magazineFileProgress = pgTable(
    'magazine_file_progress',
    {
        ownerId: uuid('owner_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        fileId: uuid('file_id')
            .notNull()
            .references(() => magazineFiles.id, { onDelete: 'cascade' }),
        page: integer('page').notNull(),
        updatedAt,
    },
    (t) => [primaryKey({ columns: [t.ownerId, t.fileId] })],
);

/* -------------------------------------------------------------- questions */

export const questions = pgTable(
    'questions',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        ownerId: uuid('owner_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        importId: uuid('import_id').references(() => imports.id, { onDelete: 'set null' }),
        magazineId: uuid('magazine_id').references(() => magazines.id, { onDelete: 'set null' }),
        stem: text('stem').notNull(),
        options: jsonb('options').$type<QuestionOption[]>().notNull(),
        correctKey: varchar('correct_key', { length: 1 }).notNull(),
        explanation: text('explanation'),
        sourceRef: text('source_ref'),
        difficulty: difficultyEnum('difficulty'),
        visibility: visibilityEnum('visibility').notNull().default('private'),
        /** SHA-256 of the canonicalised stem + options; keeps review history on re-import. */
        contentHash: text('content_hash').notNull(),
        /** The admin's own ID for it, from a General Studies CSV. Uploading that ID again updates the question. */
        code: text('code'),
        /** Set on General Studies questions only. */
        questionType: questionTypeEnum('question_type'),
        pyqExam: text('pyq_exam'),
        pyqYear: integer('pyq_year'),
        /** Options that refer to each other, such as "None of the above", are never shuffled. */
        keepOptionOrder: boolean('keep_option_order').notNull().default(false),
        /** Set while an admin has hidden it: gone from practice and revision, kept in past results. */
        hiddenAt: timestamp('hidden_at', { withTimezone: true }),
        timesAnswered: integer('times_answered').notNull().default(0),
        timesCorrect: integer('times_correct').notNull().default(0),
        totalTimeMs: bigint('total_time_ms', { mode: 'number' }).notNull().default(0),
        createdAt,
        updatedAt,
    },
    (t) => [
        uniqueIndex('questions_owner_hash_idx').on(t.ownerId, t.contentHash),
        uniqueIndex('questions_owner_code_idx').on(t.ownerId, t.code),
        index('questions_owner_created_idx').on(t.ownerId, t.createdAt),
        index('questions_magazine_idx').on(t.magazineId),
        index('questions_import_idx').on(t.importId),
    ],
);

/* ----------------------------------------------------------------- labels */

export const labelGroups = pgTable(
    'label_groups',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        ownerId: uuid('owner_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        name: text('name').notNull(),
        color: varchar('color', { length: 7 }).notNull().default('#8b5cf6'),
        position: integer('position').notNull().default(0),
        createdAt,
    },
    (t) => [uniqueIndex('label_groups_owner_name_idx').on(t.ownerId, t.name)],
);

export const labels = pgTable(
    'labels',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        ownerId: uuid('owner_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        groupId: uuid('group_id')
            .notNull()
            .references(() => labelGroups.id, { onDelete: 'cascade' }),
        name: text('name').notNull(),
        /** On a topic: the subject it is a sub-section of. */
        parentId: uuid('parent_id').references((): AnyPgColumn => labels.id, { onDelete: 'set null' }),
        color: varchar('color', { length: 7 }),
        createdAt,
    },
    (t) => [
        uniqueIndex('labels_group_name_idx').on(t.groupId, t.name),
    ],
);

export const questionLabels = pgTable(
    'question_labels',
    {
        questionId: uuid('question_id')
            .notNull()
            .references(() => questions.id, { onDelete: 'cascade' }),
        labelId: uuid('label_id')
            .notNull()
            .references(() => labels.id, { onDelete: 'cascade' }),
    },
    (t) => [
        primaryKey({ columns: [t.questionId, t.labelId] }),
        index('question_labels_label_idx').on(t.labelId),
    ],
);

/* ------------------------------------------------------------------ tests */

export type TestConfigJson = {
    durationMinutes: number | null;
    marksPerCorrect: number;
    negativeMarks: number;
    /** Absent on tests and attempts saved before it existed. */
    blankMarks?: number;
    shuffleQuestions: boolean;
    shuffleOptions: boolean;
    showExplanationDuringTest: boolean;
};

export type SmartFilterJson = {
    labelIds: string[];
    labelMode: 'any' | 'all';
    status: string;
    difficulties: string[];
    magazineIds: string[];
    importIds: string[];
    search?: string;
    limit: number;
    order: string;
};

export const tests = pgTable(
    'tests',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        ownerId: uuid('owner_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        title: text('title').notNull(),
        description: text('description'),
        kind: testKindEnum('kind').notNull().default('static'),
        visibility: visibilityEnum('visibility').notNull().default('private'),
        config: jsonb('config').$type<TestConfigJson>().notNull(),
        filter: jsonb('filter').$type<SmartFilterJson | null>(),
        questionCount: integer('question_count').notNull().default(0),
        attemptCount: integer('attempt_count').notNull().default(0),
        bestPercentage: real('best_percentage'),
        lastAttemptedAt: timestamp('last_attempted_at', { withTimezone: true }),
        createdAt,
        updatedAt,
    },
    (t) => [index('tests_owner_idx').on(t.ownerId, t.createdAt)],
);

export const testQuestions = pgTable(
    'test_questions',
    {
        testId: uuid('test_id')
            .notNull()
            .references(() => tests.id, { onDelete: 'cascade' }),
        questionId: uuid('question_id')
            .notNull()
            .references(() => questions.id, { onDelete: 'cascade' }),
        position: integer('position').notNull().default(0),
    },
    (t) => [
        primaryKey({ columns: [t.testId, t.questionId] }),
        index('test_questions_test_position_idx').on(t.testId, t.position),
    ],
);

/* --------------------------------------------------------------- attempts */

export const attempts = pgTable(
    'attempts',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        ownerId: uuid('owner_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        magazineId: uuid('magazine_id').references(() => magazines.id, { onDelete: 'set null' }),
        testId: uuid('test_id').references(() => tests.id, { onDelete: 'set null' }),
        /** Snapshot so history survives the test being renamed or deleted. */
        testTitle: text('test_title').notNull(),
        mode: attemptModeEnum('mode').notNull().default('exam'),
        state: attemptStateEnum('state').notNull().default('in_progress'),
        config: jsonb('config').$type<TestConfigJson>().notNull(),
        /** Frozen at start so a resumed or smart test keeps the same paper. */
        questionOrder: jsonb('question_order').$type<string[]>().notNull(),
        /** For questions whose options were shuffled, by question ID. See `optionOrder` in @mantra/shared. */
        optionOrder: jsonb('option_order').$type<Record<string, string>>().notNull().default({}),
        seed: integer('seed').notNull().default(0),
        score: real('score').notNull().default(0),
        maxScore: real('max_score').notNull().default(0),
        percentage: real('percentage').notNull().default(0),
        accuracy: real('accuracy').notNull().default(0),
        correctCount: integer('correct_count').notNull().default(0),
        wrongCount: integer('wrong_count').notNull().default(0),
        skippedCount: integer('skipped_count').notNull().default(0),
        durationMs: bigint('duration_ms', { mode: 'number' }).notNull().default(0),
        startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
        submittedAt: timestamp('submitted_at', { withTimezone: true }),
    },
    (t) => [
        index('attempts_owner_started_idx').on(t.ownerId, t.startedAt),
        index('attempts_magazine_idx').on(t.magazineId),
        index('attempts_owner_state_idx').on(t.ownerId, t.state),
        index('attempts_test_idx').on(t.testId),
    ],
);

export const attemptAnswers = pgTable(
    'attempt_answers',
    {
        attemptId: uuid('attempt_id')
            .notNull()
            .references(() => attempts.id, { onDelete: 'cascade' }),
        questionId: uuid('question_id')
            .notNull()
            .references(() => questions.id, { onDelete: 'cascade' }),
        selectedKey: varchar('selected_key', { length: 1 }),
        isCorrect: boolean('is_correct'),
        timeSpentMs: integer('time_spent_ms').notNull().default(0),
        markedForReview: boolean('marked_for_review').notNull().default(false),
        guessed: boolean('guessed').notNull().default(false),
        visitCount: integer('visit_count').notNull().default(0),
        answeredAt: timestamp('answered_at', { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [
        primaryKey({ columns: [t.attemptId, t.questionId] }),
        index('attempt_answers_question_idx').on(t.questionId),
    ],
);

/* ------------------------------------------------------- spaced repetition */

export const reviewStates = pgTable(
    'review_states',
    {
        ownerId: uuid('owner_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        questionId: uuid('question_id')
            .notNull()
            .references(() => questions.id, { onDelete: 'cascade' }),
        rung: integer('rung').notNull().default(-1),
        ease: real('ease').notNull().default(2.5),
        intervalDays: integer('interval_days').notNull().default(0),
        reps: integer('reps').notNull().default(0),
        timesCorrect: integer('times_correct').notNull().default(0),
        totalTimeMs: bigint('total_time_ms', { mode: 'number' }).notNull().default(0),
        lapses: integer('lapses').notNull().default(0),
        state: reviewStateEnum('state').notNull().default('new'),
        dueAt: timestamp('due_at', { withTimezone: true }).notNull().defaultNow(),
        lastReviewedAt: timestamp('last_reviewed_at', { withTimezone: true }),
        updatedAt,
    },
    (t) => [
        primaryKey({ columns: [t.ownerId, t.questionId] }),
        index('review_states_owner_due_idx').on(t.ownerId, t.dueAt),
        index('review_states_owner_state_idx').on(t.ownerId, t.state),
    ],
);

export const reviewLogs = pgTable(
    'review_logs',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        ownerId: uuid('owner_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        questionId: uuid('question_id')
            .notNull()
            .references(() => questions.id, { onDelete: 'cascade' }),
        grade: reviewGradeEnum('grade').notNull(),
        isCorrect: boolean('is_correct').notNull(),
        source: reviewSourceEnum('source').notNull().default('attempt'),
        /** The learner's own rating of a right answer; null when they were not asked. */
        confidence: confidenceEnum('confidence'),
        /** Gap since the previous review — the x-axis of the retention curve. */
        elapsedDays: real('elapsed_days').notNull().default(0),
        intervalBefore: integer('interval_before').notNull().default(0),
        intervalAfter: integer('interval_after').notNull().default(0),
        easeAfter: real('ease_after').notNull().default(2.5),
        timeSpentMs: integer('time_spent_ms').notNull().default(0),
        reviewedAt: timestamp('reviewed_at', { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [
        index('review_logs_owner_time_idx').on(t.ownerId, t.reviewedAt),
        index('review_logs_question_idx').on(t.questionId),
    ],
);

/* ------------------------------------------------------------- engagement */

export const bookmarks = pgTable(
    'bookmarks',
    {
        ownerId: uuid('owner_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        questionId: uuid('question_id')
            .notNull()
            .references(() => questions.id, { onDelete: 'cascade' }),
        createdAt,
    },
    (t) => [primaryKey({ columns: [t.ownerId, t.questionId] })],
);

export const questionNotes = pgTable(
    'question_notes',
    {
        ownerId: uuid('owner_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        questionId: uuid('question_id')
            .notNull()
            .references(() => questions.id, { onDelete: 'cascade' }),
        body: text('body').notNull(),
        updatedAt,
    },
    (t) => [primaryKey({ columns: [t.ownerId, t.questionId] })],
);

export const dailyActivity = pgTable(
    'daily_activity',
    {
        ownerId: uuid('owner_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        day: date('day').notNull(),
        questionsAnswered: integer('questions_answered').notNull().default(0),
        correctCount: integer('correct_count').notNull().default(0),
        reviewsDone: integer('reviews_done').notNull().default(0),
        /** How many of those were General Studies, since each product has its own free questions. */
        gsAnswered: integer('gs_answered').notNull().default(0),
        gsReviewsDone: integer('gs_reviews_done').notNull().default(0),
        /** How many of the answers were in a free test, which does not use up the day's free practice. */
        freeTestAnswered: integer('free_test_answered').notNull().default(0),
        timeSpentMs: bigint('time_spent_ms', { mode: 'number' }).notNull().default(0),
    },
    (t) => [primaryKey({ columns: [t.ownerId, t.day] })],
);

/* ----------------------------------------------------------- free tries */

/** What each learner has used of `FREE_TRIES`. Kept apart from the attempt, so that deleting that does not give a new one. */
export const freeTries = pgTable(
    'free_tries',
    {
        ownerId: uuid('owner_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        kind: freeTryEnum('kind').notNull(),
        attemptId: uuid('attempt_id').references(() => attempts.id, { onDelete: 'set null' }),
        /** An admin deleting the section gives the learner another choice. */
        fileId: uuid('file_id').references(() => magazineFiles.id, { onDelete: 'cascade' }),
        createdAt,
    },
    (t) => [primaryKey({ columns: [t.ownerId, t.kind] })],
);

/* ------------------------------------------------------------ web push */

export const pushSubscriptions = pgTable(
    'push_subscriptions',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        ownerId: uuid('owner_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        endpoint: text('endpoint').notNull(),
        p256dh: text('p256dh').notNull(),
        auth: text('auth').notNull(),
        userAgent: text('user_agent'),
        /** Pruned once a push gateway rejects us enough times in a row. */
        failureCount: integer('failure_count').notNull().default(0),
        lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
        createdAt,
    },
    (t) => [
        uniqueIndex('push_subscriptions_endpoint_idx').on(t.endpoint),
        index('push_subscriptions_owner_idx').on(t.ownerId),
    ],
);

/* -------------------------------------------------------------- settings */

/** What admins set for the whole app, one row for each kind of setting. No row means the defaults. */
export const settings = pgTable('settings', {
    key: text('key').primaryKey(),
    value: jsonb('value').notNull(),
    updatedAt,
});

/* ------------------------------------------------------ plans and payments */

/** The price list: one plan for each product and length. Migration 0012 made the nine, and admins change their prices. */
export const paidPlans = pgTable(
    'paid_plans',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        name: text('name').notNull(),
        /** Null for plans from before there were products. They are kept only for their payments. */
        product: planProductEnum('product'),
        pricePaise: integer('price_paise').notNull(),
        /** Charged instead of the price through the last day of the offer, or until an admin ends it. See `priceNow`. */
        offerPaise: integer('offer_paise'),
        offerUntil: date('offer_until'),
        months: integer('months').notNull(),
        onSale: boolean('on_sale').notNull().default(true),
        createdAt,
        updatedAt,
    },
    (t) => [uniqueIndex('paid_plans_product_months_idx').on(t.product, t.months)],
);

/** One per Razorpay order. Keeps its own copy of the plan, which may change later. */
export const payments = pgTable(
    'payments',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        ownerId: uuid('owner_id')
            .notNull()
            .references(() => users.id),
        planId: uuid('plan_id')
            .notNull()
            .references(() => paidPlans.id),
        planName: text('plan_name').notNull(),
        product: planProductEnum('product').notNull().default('both'),
        months: integer('months').notNull(),
        amountPaise: integer('amount_paise').notNull(),
        razorpayOrderId: text('razorpay_order_id').notNull(),
        razorpayPaymentId: text('razorpay_payment_id'),
        status: paymentStatusEnum('status').notNull().default('created'),
        failureReason: text('failure_reason'),
        refundedPaise: integer('refunded_paise').notNull().default(0),
        paidAt: timestamp('paid_at', { withTimezone: true }),
        createdAt,
    },
    (t) => [
        uniqueIndex('payments_razorpay_order_idx').on(t.razorpayOrderId),
        index('payments_owner_idx').on(t.ownerId),
    ],
);

/* --------------------------------------------------------------- admin log */

/** What admins changed. Plain words and no links to other tables, so a line outlives what it is about. */
export const adminLog = pgTable(
    'admin_log',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        adminId: uuid('admin_id').notNull(),
        adminEmail: text('admin_email').notNull(),
        did: text('did').notNull(),
        /** Whose account, or which plan. */
        about: text('about'),
        /** The account it is about, so that its email can be taken out when the account is deleted. */
        userId: uuid('user_id'),
        createdAt,
    },
    (t) => [index('admin_log_created_idx').on(t.createdAt)],
);

/* -------------------------------------------------------------- relations */

export const usersRelations = relations(users, ({ many }) => ({
    questions: many(questions),
    magazines: many(magazines),
}));

export const magazinesRelations = relations(magazines, ({ one, many }) => ({
    owner: one(users, { fields: [magazines.ownerId], references: [users.id] }),
    srs: one(magazineSrs, { fields: [magazines.id], references: [magazineSrs.magazineId] }),
    questions: many(questions),
    attempts: many(attempts),
}));

export const magazineSrsRelations = relations(magazineSrs, ({ one }) => ({
    magazine: one(magazines, { fields: [magazineSrs.magazineId], references: [magazines.id] }),
    owner: one(users, { fields: [magazineSrs.ownerId], references: [users.id] }),
}));

export const questionsRelations = relations(questions, ({ one, many }) => ({
    owner: one(users, { fields: [questions.ownerId], references: [users.id] }),
    import: one(imports, { fields: [questions.importId], references: [imports.id] }),
    magazine: one(magazines, { fields: [questions.magazineId], references: [magazines.id] }),
    labels: many(questionLabels),
}));

export const labelGroupsRelations = relations(labelGroups, ({ one, many }) => ({
    owner: one(users, { fields: [labelGroups.ownerId], references: [users.id] }),
    labels: many(labels),
}));

export const labelsRelations = relations(labels, ({ one, many }) => ({
    group: one(labelGroups, { fields: [labels.groupId], references: [labelGroups.id] }),
    questions: many(questionLabels),
}));

export const questionLabelsRelations = relations(questionLabels, ({ one }) => ({
    question: one(questions, { fields: [questionLabels.questionId], references: [questions.id] }),
    label: one(labels, { fields: [questionLabels.labelId], references: [labels.id] }),
}));

export const testsRelations = relations(tests, ({ one, many }) => ({
    owner: one(users, { fields: [tests.ownerId], references: [users.id] }),
    questions: many(testQuestions),
    attempts: many(attempts),
}));

export const testQuestionsRelations = relations(testQuestions, ({ one }) => ({
    test: one(tests, { fields: [testQuestions.testId], references: [tests.id] }),
    question: one(questions, { fields: [testQuestions.questionId], references: [questions.id] }),
}));

export const attemptsRelations = relations(attempts, ({ one, many }) => ({
    owner: one(users, { fields: [attempts.ownerId], references: [users.id] }),
    test: one(tests, { fields: [attempts.testId], references: [tests.id] }),
    magazine: one(magazines, { fields: [attempts.magazineId], references: [magazines.id] }),
    answers: many(attemptAnswers),
}));

export const attemptAnswersRelations = relations(attemptAnswers, ({ one }) => ({
    attempt: one(attempts, { fields: [attemptAnswers.attemptId], references: [attempts.id] }),
    question: one(questions, { fields: [attemptAnswers.questionId], references: [questions.id] }),
}));

export type User = typeof users.$inferSelect;
export type Question = typeof questions.$inferSelect;
export type Test = typeof tests.$inferSelect;
export type Attempt = typeof attempts.$inferSelect;
export type ReviewStateRow = typeof reviewStates.$inferSelect;
export type PushSubscriptionRow = typeof pushSubscriptions.$inferSelect;
export type Magazine = typeof magazines.$inferSelect;
export type MagazineSrsRow = typeof magazineSrs.$inferSelect;
export type PaymentRow = typeof payments.$inferSelect;