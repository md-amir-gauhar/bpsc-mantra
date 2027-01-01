import type {
    AttemptMode,
    Confidence,
    Difficulty,
    GsSettings,
    QuestionType,
    ExamId,
    FreeTry,
    OptionKey,
    PaymentStatus,
    PlanLimits,
    PlanPrice,
    PlanProduct,
    Product,
    QuestionStatus,
    SmartFilter,
    TestConfig,
    Visibility,
} from '@mantra/shared';

export interface Me {
    id: string;
    email: string;
    displayName: string | null;
    photoUrl: string | null;
    /** `pro` was given by an admin: everything, with no end date. */
    plan: 'free' | 'pro';
    /** Last paid day of each product, `YYYY-MM-DD`. Stays after it has passed. */
    until: Record<Product, string | null>;
    /** The products without limits, however this learner got them. */
    access: Record<Product, boolean>;
    /** What is free each day for an account without any product, or null. */
    limits: PlanLimits | null;
    /** The one-time free tries already used, and on what. */
    tries: { kind: FreeTry; attemptId: string | null; fileId: string | null }[];
    earlyAccess: boolean;
    isAdmin: boolean;
    timezone: string;
    dailyGoal: number;
    reviewDailyCap: number;
    targetExam: ExamId | null;
    examDate: string | null;
    streakCount: number;
    longestStreak: number;
    remindersEnabled: boolean;
    reminderHour: number;
    streakNudgeEnabled: boolean;
    createdAt: string;
}

export interface QuestionOption {
    key: string;
    text: string;
}

export interface QuestionLabel {
    id: string;
    name: string;
    group: string;
    color: string;
}

export interface BankQuestion {
    id: string;
    stem: string;
    options: QuestionOption[];
    correctKey: string;
    explanation: string | null;
    sourceRef: string | null;
    difficulty: Difficulty | null;
    timesAnswered: number;
    shared: boolean;
    bookmarked: boolean;
    timesCorrect: number;
    totalTimeMs: number;
    createdAt: string;
    dueAt: string | null;
    reviewState: 'new' | 'learning' | 'review' | 'leech' | null;
    intervalDays: number | null;
    labels: QuestionLabel[];
}

export interface LabelGroupNode {
    id: string;
    name: string;
    color: string;
    readOnly: boolean;
    /** `parentId` is the subject a topic is a sub-section of. */
    labels: { id: string; name: string; color: string | null; parentId: string | null; questionCount: number }[];
}

export interface TestSummary {
    id: string;
    title: string;
    description: string | null;
    kind: 'static' | 'smart';
    shared: boolean;
    visibility: Visibility;
    config: TestConfig;
    filter: SmartFilter | null;
    questionCount: number;
    attemptCount: number;
    bestPercentage: number | null;
    lastAttemptedAt: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface PlayableQuestion {
    id: string;
    stem: string;
    options: QuestionOption[];
    difficulty: Difficulty | null;
    sourceRef: string | null;
    bookmarked: boolean;
    correctKey?: string;
    explanation?: string | null;
    /** The real exam it was asked in. */
    pyq?: Pyq | null;
}

export interface Pyq {
    exam: string;
    year: number | null;
}

export interface GsSubjectNode {
    id: string;
    name: string;
    /** How much of the full-length test it gets, beside the others. */
    weight: number;
    sections: { id: string; name: string }[];
}

/** What the admin has set for General Studies tests. */
export type GsRules = Omit<GsSettings, 'weights'>;

export interface GsCount {
    subjectId: string;
    sectionId: string | null;
    difficulty: Difficulty | null;
    type: QuestionType;
    total: number;
}

export interface GsOverview {
    settings: GsRules;
    /** Current affairs to mix into the full-length test, newest first. */
    months: { id: string; title: string; total: number }[];
    subjects: GsSubjectNode[];
    counts: GsCount[];
}

export interface AttemptRecord {
    id: string;
    testId: string | null;
    testTitle: string;
    mode: AttemptMode;
    state: 'in_progress' | 'submitted' | 'abandoned';
    config: TestConfig;
    questionOrder: string[];
    seed: number;
    score: number;
    maxScore: number;
    percentage: number;
    accuracy: number;
    correctCount: number;
    wrongCount: number;
    skippedCount: number;
    durationMs: number;
    startedAt: string;
    submittedAt: string | null;
}

export interface SavedAnswer {
    attemptId: string;
    questionId: string;
    selectedKey: string | null;
    isCorrect: boolean | null;
    timeSpentMs: number;
    markedForReview: boolean;
    guessed: boolean;
    visitCount: number;
}

export interface ResultQuestion extends PlayableQuestion {
    correctKey: string;
    explanation: string | null;
    subject: string | null;
    subjectId: string | null;
    topic: string | null;
    topicId: string | null;
    selectedKey: string | null;
    isCorrect: boolean | null;
    timeSpentMs: number;
    markedForReview: boolean;
}

/** An earlier attempt at the same paper. */
export interface EarlierAttempt {
    id: string;
    score: number;
    maxScore: number;
    percentage: number;
    accuracy: number;
    submittedAt: string;
}

export interface RevisionQuestion {
    id: string;
    stem: string;
    options: QuestionOption[];
    correctKey: string;
    explanation: string | null;
    note: string | null;
    bookmarked: boolean;
    pyq: Pyq | null;
    subject: string | null;
    topic: string | null;
    /** Why it is in the queue, from recorded answers. */
    reason: string;
    /** Days until it returns, for each rating. */
    nextDays: Record<Confidence, number>;
}

/** A subject, topic or previous-year paper to practise. */
export interface PracticeLabel {
    id: string;
    name: string;
    total: number;
    tried: number;
    answers: number;
    correct: number;
    subjectId: string | null;
}

export interface Practice {
    total: number;
    unseen: number;
    wrong: number;
    bookmarked: number;
    subjects: PracticeLabel[];
    topics: PracticeLabel[];
    papers: PracticeLabel[];
}

export interface RevisionTopic {
    /** Null for questions with no Topic or Subject label. */
    id: string | null;
    name: string;
    subject: string | null;
    practised: number;
    due: number;
    overdue: number;
    priority: number;
    missed: number;
    answers: number;
    correct: number;
    weak: boolean;
    lastReviewedAt: string | null;
    oldestDueAt: string;
    oldestReviewedAt: string | null;
}

export interface RevisionSubject {
    id: string;
    name: string;
    due: number;
    mistakes: number;
}

/** Of every subject, or of the one that was asked for. `subjects` always lists them all. */
export interface RevisionSummary {
    subjects: RevisionSubject[];
    practised: number;
    /** Answered wrong at least once. */
    mistakes: number;
    due: number;
    overdue: number;
    priority: number;
    nextSession: number;
    doneToday: number;
    dailyLimit: number;
    msPerQuestion: number;
    topics: RevisionTopic[];
}

export interface TopicProgress {
    id: string;
    name: string;
    kind: 'subject' | 'topic';
    answers: number;
    correct: number;
    /** In the last four weeks. */
    recentAnswers: number;
    recentCorrect: number;
}

/** From timed General Studies tests only. */
export interface GsTopic extends TopicProgress {
    /** The subject itself, or the one its part belongs to. */
    subjectId: string;
    blank: number;
    timeMs: number;
}

export interface GsPerformance {
    total: { tests: number; answers: number; correct: number; blank: number; timeMs: number };
    tests: { id: string; testTitle: string; submittedAt: string; score: number; maxScore: number }[];
    topics: GsTopic[];
    kinds: (
        | { of: 'difficulty'; value: Difficulty; answers: number; correct: number }
        | { of: 'type'; value: QuestionType; answers: number; correct: number }
    )[];
}

export interface Dashboard {
    user: {
        displayName: string | null;
        photoUrl: string | null;
        streak: number;
        longestStreak: number;
        dailyGoal: number;
        reviewDailyCap: number;
        targetExam: ExamId | null;
        examDate: string | null;
        createdAt: string;
        timezone: string;
    };
    bank: { totalQuestions: number; attempted: number; mastered: number };
    review: { dueNow: number; newCards: number; learning: number; inReview: number; leeches: number };
    today: { questionsAnswered: number; correctCount: number; reviewsDone: number; freeTestAnswered: number; timeSpentMs: number };
    heatmap: { day: string; questionsAnswered: number; correctCount: number }[];
    recentAttempts: {
        id: string;
        testTitle: string;
        percentage: number;
        accuracy: number;
        correctCount: number;
        wrongCount: number;
        skippedCount: number;
        submittedAt: string | null;
        durationMs: number;
    }[];
    labelMastery: {
        labelId: string;
        label: string;
        group: string;
        color: string;
        total: number;
        attempted: number;
        accuracy: number;
    }[];
    resumable: { id: string; testTitle: string; startedAt: string; questionCount: number } | null;
    lastTimedTestAt: string | null;
    magazines: MagazineSummary[];
}

export interface MagazineSummary {
    id: string;
    title: string;
    shared: boolean;
    month: number;
    year: number;
    questionCount: number;
    wrongCount: number;
    fileCount: number;
    box: number;
    nextDueAt: string | null;
    lastReviewedAt?: string | null;
    due: boolean;
    createdAt?: string;
    updatedAt?: string;
}

export interface MagazineFile {
    id: string;
    name: string;
    type: string;
    sizeBytes: number;
    ready: boolean;
    /** Where this learner left off, from 1. */
    page: number;
}

/** Account details only: learners' answers and scores are private. */
export interface AdminUser {
    id: string;
    email: string;
    displayName: string | null;
    plan: 'free' | 'pro';
    currentAffairsUntil: string | null;
    generalStudiesUntil: string | null;
    isAdmin: boolean;
    blockedAt: string | null;
    createdAt: string;
    lastSeenAt: string;
}

export interface PlanOnSale {
    id: string;
    name: string;
    product: PlanProduct;
    months: number;
    /** What it costs today. */
    pricePaise: number;
    /** While an offer runs: its last day, if it has one, and the price after it. */
    offer: { until: string | null; thenPaise: number } | null;
}

/** As admins see it: the price, and the offer with or without its end. */
export interface PaidPlan extends PlanPrice {
    id: string;
    name: string;
    product: PlanProduct;
    months: number;
    onSale: boolean;
}

/** Keeps the plan as it was when it was bought. */
export interface Payment {
    id: string;
    planName: string;
    months: number;
    amountPaise: number;
    status: PaymentStatus;
    failureReason: string | null;
    refundedPaise: number;
    paidAt: string | null;
    createdAt: string;
    /** An admin gave it free. */
    given: boolean;
}

export interface AdminPayment extends Payment {
    product: PlanProduct;
    ownerId: string;
    email: string;
    displayName: string | null;
    /** The account is gone. The payment is kept without saying whose it was. */
    deleted: boolean;
    razorpayOrderId: string | null;
    razorpayPaymentId: string | null;
}

export interface AdminLogEntry {
    id: string;
    by: string;
    did: string;
    about: string | null;
    createdAt: string;
}

export interface AdminOverview {
    users: { total: number; newThisWeek: number; activeThisWeek: number; blocked: number };
    questions: { live: number; hidden: number; noTopic: number; noExplanation: number };
    sales: { todayPaise: number; monthPaise: number; monthOrders: number };
    /** Paid more than a day ago, and still not confirmed. */
    stuckPayments: number;
    days: { day: string; users: number; learners: number; paise: number }[];
    /** What is switched on for this server. */
    setup: { selling: boolean; payments: boolean; reminders: boolean; files: boolean };
}

export interface AdminQuestion {
    id: string;
    stem: string;
    options: QuestionOption[];
    correctKey: string;
    explanation: string | null;
    sourceRef: string | null;
    difficulty: Difficulty | null;
    magazineId: string | null;
    hiddenAt: string | null;
    /** The admin's own ID for it. */
    code: string | null;
    questionType: QuestionType | null;
    pyqExam: string | null;
    pyqYear: number | null;
    keepOptionOrder: boolean;
    labels: QuestionLabel[];
    /** How many learners have answered it. */
    learners: number;
}

export interface AdminTest {
    id: string;
    title: string;
    description: string | null;
    config: TestConfig;
    questionCount: number;
}

export interface AdminUpload {
    id: string;
    fileName: string;
    importedCount: number;
    duplicateCount: number;
    createdAt: string;
    /** Still in the bank, and how many learners have answered any of them. */
    questionCount: number;
    learners: number;
}

export type { AttemptMode, Confidence, Difficulty, OptionKey, QuestionStatus, SmartFilter, TestConfig, Visibility };
