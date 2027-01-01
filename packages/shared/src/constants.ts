export const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E', 'F'] as const;
export type OptionKey = (typeof OPTION_KEYS)[number];

export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = OPTION_KEYS.length;

export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const ATTEMPT_MODES = ['exam', 'practice', 'flash'] as const;
export type AttemptMode = (typeof ATTEMPT_MODES)[number];

export const TEST_KINDS = ['static', 'smart'] as const;
export type TestKind = (typeof TEST_KINDS)[number];

export const VISIBILITIES = ['private', 'unlisted', 'public'] as const;
export type Visibility = (typeof VISIBILITIES)[number];

export const REVIEW_STATES = ['new', 'learning', 'review', 'leech'] as const;
export type ReviewCardState = (typeof REVIEW_STATES)[number];

export const REVIEW_GRADES = ['again', 'hard', 'good', 'easy'] as const;
export type ReviewGrade = (typeof REVIEW_GRADES)[number];

/** Exams a learner can prepare for. `short` is how Home refers to it. */
export const EXAMS = {
    bpsc_cce: { name: 'BPSC Combined Competitive Exam (CCE)', short: 'BPSC CCE' },
    bpsc_tre: { name: 'BPSC Teacher Recruitment Exam (TRE)', short: 'BPSC TRE' },
    bssc: { name: 'BSSC Graduate or Inter Level', short: 'Your BSSC exam' },
    bihar_police: { name: 'Bihar Police', short: 'Your Bihar Police exam' },
    other: { name: 'Another exam, or not sure yet', short: 'Your exam' },
} as const;
export type ExamId = keyof typeof EXAMS;
export const EXAM_IDS = Object.keys(EXAMS) as [ExamId, ...ExamId[]];

/** On screen, `medium` is "Moderate". */
export const DIFFICULTY_NAMES: Record<Difficulty, string> = { easy: 'Easy', medium: 'Moderate', hard: 'Hard' };

/** Where a General Studies question comes from. Current affairs questions have none. */
export const QUESTION_TYPES = ['direct_pyq', 'pyq_based', 'fresh'] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];
export const QUESTION_TYPE_NAMES: Record<QuestionType, string> = {
    direct_pyq: 'Direct PYQ',
    pyq_based: 'PYQ-based',
    fresh: 'Fresh',
};

/** How sure the learner was of a right answer. */
export const CONFIDENCES = ['guessed', 'unsure', 'sure'] as const;
export type Confidence = (typeof CONFIDENCES)[number];

/** Label groups (lower case) whose labels name a previous-year paper. */
export const PAPER_GROUPS = ['previous year', 'pyq'];

/**
 * BPSC CCE prelims. Length, time and the one-third penalty are printed on the Commission's
 * General Studies booklet 19-C/FI/CC/PT-2023; the penalty for a blank is in its notice of 1 May 2026.
 */
export const CCE_PATTERN = {
    questions: 150,
    durationMinutes: 120,
    marksPerCorrect: 1,
    negativeMarks: 1 / 3,
    blankMarks: 1 / 3,
} as const;

/** How General Studies tests work until an admin changes it. */
export const GS_DEFAULTS = {
    questions: CCE_PATTERN.questions,
    durationMinutes: CCE_PATTERN.durationMinutes,
    negativeMarks: CCE_PATTERN.negativeMarks,
    /** At zero, blanks cost nothing and option E is not offered. */
    blankMarks: CCE_PATTERN.blankMarks,
    /** By subject ID. Only their sizes beside each other matter. */
    weights: {} as Record<string, number>,
};

/** For a subject no admin has weighed yet, so that it is part of the paper at once. */
export const DEFAULT_WEIGHT = 10;

/** Stored when the learner picks "Not attempted". Not `E`, because some papers have a real option E. */
export const NOT_ATTEMPTED = '-';

/** Fewer answers than this say too little about accuracy over a period to put a number on it. */
export const MIN_ACCURACY_ANSWERS = 20;

/** A topic is called weak only with enough answers to support it. */
export const WEAK_TOPIC = { minAnswers: 10, maxAccuracy: 0.6 } as const;

/** Question status axis used by smart-test filters. */
export const QUESTION_STATUSES = [
    'all',
    'unattempted',
    'wrong',
    'correct',
    'bookmarked',
    'due',
    'leech',
] as const;
export type QuestionStatus = (typeof QUESTION_STATUSES)[number];

/** What a question belongs to, and what can be paid for. Only General Studies questions have a type. */
export const PRODUCTS = ['current_affairs', 'general_studies'] as const;
export type Product = (typeof PRODUCTS)[number];
export const PLAN_PRODUCTS = [...PRODUCTS, 'both'] as const;
export type PlanProduct = (typeof PLAN_PRODUCTS)[number];

/** What a learner can do once without paying for its product: read one magazine section, and take one test of each kind. */
export const FREE_TRIES = ['magazine', 'subject_test', 'full_test'] as const;
export type FreeTry = (typeof FREE_TRIES)[number];

/** `pro` was given by an admin: everything, with no end date. */
export const PLANS = ['free', 'pro'] as const;
export type Plan = (typeof PLANS)[number];

/** `created`: not paid yet. `pending`: the learner paid and Razorpay has not collected the money yet. */
export const PAYMENT_STATUSES = ['created', 'pending', 'paid', 'failed', 'refunded'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/** Hard ceilings so a bad upload can't take the API down. */
export const LIMITS = {
    csvMaxBytes: 8 * 1024 * 1024,
    csvMaxRows: 5000,
    /** Vercel refuses a request over 4.5 MB. */
    requestMaxBytes: 4_000_000,
    importChunkSize: 250,
    maxQuestionsPerTest: 300,
    stemMaxLength: 4000,
    optionMaxLength: 1500,
    explanationMaxLength: 8000,
    magazineFileMaxBytes: 50 * 1024 * 1024,
} as const;

export const MAGAZINE_FILE_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] as const;

export const DEFAULT_TEST_CONFIG = {
    durationMinutes: 30,
    marksPerCorrect: 1,
    negativeMarks: 0,
    blankMarks: 0,
    shuffleQuestions: true,
    shuffleOptions: false,
    showExplanationDuringTest: false,
} as const;

/** Outer Leitner boxes for a magazine-month, independent of per-question SRS. */
export const MAGAZINE_BOX_DAYS = [1, 3, 7, 14, 30] as const;
export type MagazineBox = 0 | 1 | 2 | 3 | 4;

export const MONTH_NAMES = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
] as const;
