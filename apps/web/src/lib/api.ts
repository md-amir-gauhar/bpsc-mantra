import type { AdminQuestionInput, GsFull, GsPlan, GsQuestion, GsSettings, GsTest, MagazineFileInput, PaidPlanChange, PaymentStatus } from '@mantra/shared';
import type {
    AdminLogEntry,
    AdminOverview,
    AdminPayment,
    AdminQuestion,
    AdminTest,
    AdminUpload,
    AdminUser,
    AttemptRecord,
    BankQuestion,
    Confidence,
    Dashboard,
    EarlierAttempt,
    GsOverview,
    GsPerformance,
    LabelGroupNode,
    MagazineFile,
    MagazineSummary,
    Me,
    PaidPlan,
    Payment,
    PlanOnSale,
    PlayableQuestion,
    Practice,
    ResultQuestion,
    RevisionQuestion,
    RevisionSummary,
    SavedAnswer,
    SmartFilter,
    TopicProgress,
    TestConfig,
    TestSummary,
} from './types';

const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8787';

export class ApiError extends Error {
    constructor(
        override readonly message: string,
        readonly status: number,
    ) {
        super(message);
        this.name = 'ApiError';
    }
}

type TokenProvider = () => Promise<string | null>;

let getToken: TokenProvider = async () => null;

export function setTokenProvider(provider: TokenProvider) {
    getToken = provider;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = await getToken();

    const response = await fetch(`${BASE_URL}${path}`, {
        // On a dead connection, say so rather than load forever. A big upload may take longer.
        signal: path === '/api/imports' ? undefined : AbortSignal.timeout?.(30_000),
        ...init,
        headers: {
            ...(init.body ? { 'Content-Type': 'application/json' } : {}),
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...init.headers,
        },
    });

    if (response.status === 204) return undefined as T;

    const payload = await response.json().catch(() => ({}) as Record<string, unknown>);

    if (!response.ok) {
        const message =
            typeof payload === 'object' && payload && 'error' in payload
                ? String((payload as { error: unknown }).error)
                : `Request failed (${response.status})`;
        throw new ApiError(message, response.status);
    }

    return payload as T;
}

const get = <T>(path: string) => request<T>(path);
const post = <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });
const patch = <T>(path: string, body: unknown) =>
    request<T>(path, { method: 'PATCH', body: JSON.stringify(body) });
const put = <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'PUT', body: body === undefined ? undefined : JSON.stringify(body) });
const del = <T>(path: string) => request<T>(path, { method: 'DELETE' });

type ListQuery = Record<string, string | number>;
type Paged = { total: number; pageSize: number };

/** Leaves out empty values, which the API would read as a filter. */
function queryString(query: ListQuery): string {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) if (value) params.set(key, String(value));
    return `?${params}`;
}

export const api = {
    health: () => get<{ ok: boolean; devAuthBypass: boolean }>('/health'),

    /** Public: whether limits are off for everybody, and otherwise what is on sale. */
    plans: () => get<{ earlyAccess: boolean; plans: PlanOnSale[] }>('/api/plans'),

    payments: {
        list: () => get<{ payments: Payment[] }>('/api/payments'),
        start: (planId: string, pricePaise: number) =>
            post<{ payment: Pick<Payment, 'id' | 'planName' | 'months' | 'amountPaise'>; orderId: string; keyId: string }>(
                '/api/payments',
                { planId, pricePaise },
            ),
        confirm: (id: string, body: { paymentId: string; signature: string }) =>
            post<{ status: PaymentStatus }>(`/api/payments/${id}/confirm`, body),
    },

    admin: {
        overview: () => get<AdminOverview>('/api/admin/overview'),

        users: (query: ListQuery) => get<{ users: AdminUser[] } & Paged>(`/api/admin/users${queryString(query)}`),
        updateUser: (id: string, body: { isAdmin?: boolean; plan?: 'free' | 'pro'; blocked?: boolean }) =>
            patch<{ ok: true }>(`/api/admin/users/${id}`, body),
        user: (id: string) => get<{ user: AdminUser; payments: AdminPayment[] }>(`/api/admin/users/${id}`),
        deleteUser: (id: string) => del<{ ok: true }>(`/api/admin/users/${id}`),
        givePlan: (id: string, planId: string) => post<{ id: string }>(`/api/admin/users/${id}/plans`, { planId }),

        gsSettings: () => get<{ settings: GsSettings }>('/api/admin/gs-settings'),
        saveGsSettings: (body: GsSettings) => put<{ ok: true }>('/api/admin/gs-settings', body),

        plans: () => get<{ plans: PaidPlan[] }>('/api/admin/plans'),
        updatePlan: (id: string, body: PaidPlanChange) => patch<{ plan: PaidPlan }>(`/api/admin/plans/${id}`, body),
        payments: (query: ListQuery) =>
            get<{ payments: AdminPayment[]; sums: { paid: number; collectedPaise: number; refundedPaise: number } } & Paged>(
                `/api/admin/payments${queryString(query)}`,
            ),
        exportPayments: (query: ListQuery) => get<{ payments: AdminPayment[] }>(`/api/admin/payments/export${queryString(query)}`),
        checkPayment: (id: string) => post<{ status: PaymentStatus }>(`/api/admin/payments/${id}/check`),
        takeBackPlan: (id: string) => post<{ ok: true }>(`/api/admin/payments/${id}/take-back`),
        log: (page: number) => get<{ entries: AdminLogEntry[] } & Paged>(`/api/admin/log${queryString({ page })}`),

        questions: (query: ListQuery) =>
            get<{ questions: AdminQuestion[] } & Paged>(`/api/admin/questions${queryString(query)}`),
        createQuestion: (body: AdminQuestionInput) => post<{ id: string }>('/api/admin/questions', body),
        updateQuestion: (id: string, body: AdminQuestionInput) => put<{ ok: true }>(`/api/admin/questions/${id}`, body),
        changeQuestions: (ids: string[], action: 'hide' | 'show' | 'delete') =>
            post<{ changed: number }>('/api/admin/questions/bulk', { ids, action }),

        /** A subject, or a sub-section of `subjectId`. */
        addLabel: (body: { name: string; subjectId?: string }) => post<{ id: string }>('/api/admin/labels', body),
        updateLabel: (id: string, body: { name?: string; subjectId?: string | null }) =>
            patch<{ ok: true }>(`/api/admin/labels/${id}`, body),
        mergeLabel: (id: string, intoId: string) => post<{ ok: true }>(`/api/admin/labels/${id}/merge`, { intoId }),
        removeLabel: (id: string) => del<{ ok: true }>(`/api/admin/labels/${id}`),
        removeLabelGroup: (id: string) => del<{ ok: true }>(`/api/admin/labels/groups/${id}`),

        tests: () => get<{ tests: AdminTest[] }>('/api/admin/tests'),

        uploads: () => get<{ imports: AdminUpload[] }>('/api/admin/imports'),
        addFile: (magazineId: string, body: MagazineFileInput) =>
            post<{ file: MagazineFile; uploadUrl: string }>(`/api/admin/magazines/${magazineId}/files`, body),
        finishFile: (id: string) => post<{ file: MagazineFile }>(`/api/admin/files/${id}/finish`),
        removeFile: (id: string) => del<{ ok: true }>(`/api/admin/files/${id}`),
        undoUpload: (id: string) => del<{ removed: number }>(`/api/admin/imports/${id}`),
    },

    me: {
        get: () => get<{ user: Me }>('/api/me'),
        update: (
            body: Partial<
                Pick<
                    Me,
                    | 'displayName'
                    | 'timezone'
                    | 'dailyGoal'
                    | 'examDate'
                    | 'targetExam'
                    | 'reviewDailyCap'
                    | 'remindersEnabled'
                    | 'reminderHour'
                    | 'streakNudgeEnabled'
                >
            >,
        ) => patch<{ user: Me }>('/api/me', body),
    },

    push: {
        key: () => get<{ enabled: boolean; publicKey: string | null }>('/api/push/key'),
        subscriptions: () =>
            get<{
                subscriptions: { id: string; userAgent: string | null; createdAt: string; lastUsedAt: string | null }[];
            }>('/api/push/subscriptions'),
        subscribe: (body: {
            endpoint: string;
            keys: { p256dh: string; auth: string };
            userAgent?: string;
        }) => post<{ id: string | null }>('/api/push/subscribe', body),
        unsubscribe: (body: { endpoint: string }) => post<{ ok: true }>('/api/push/unsubscribe', body),
        test: () => post<{ sent: number; pruned: number }>('/api/push/test'),
    },

    imports: {
        /** What `commitGs` would do with these. Saves nothing. */
        checkGs: (fileName: string, questions: GsQuestion[]) => post<GsPlan>('/api/imports/gs', { fileName, questions, check: true }),
        commitGs: (fileName: string, questions: GsQuestion[]) =>
            post<GsPlan & { importId: string }>('/api/imports/gs', { fileName, questions }),
        commit: (body: {
            fileName: string;
            testTitle?: string;
            questions: unknown[];
            labelGroups: string[];
            applyLabels: string[];
            magazineId?: string;
            newMagazine?: { title: string; month: number; year: number };
        }) =>
            post<{
                importId: string;
                total: number;
                imported: number;
                duplicates: number;
                test: { id: string; title: string } | null;
                magazine: { id: string; title: string; month: number; year: number } | null;
            }>('/api/imports', body),
    },

    magazines: {
        list: () => get<{ magazines: MagazineSummary[] }>('/api/magazines'),
        get: (id: string) => get<{ magazine: MagazineSummary }>(`/api/magazines/${id}`),
        create: (body: { title: string; month: number; year: number }) =>
            post<{ magazine: MagazineSummary }>('/api/magazines', body),
        update: (id: string, body: Partial<{ title: string; month: number; year: number }>) =>
            patch<{ magazine: MagazineSummary }>(`/api/magazines/${id}`, body),
        remove: (id: string) => del<{ ok: true }>(`/api/magazines/${id}`),
        files: (id: string) => get<{ files: MagazineFile[] }>(`/api/magazines/${id}/files`),
        openFile: (id: string) => get<{ file: MagazineFile; url: string }>(`/api/magazines/files/${id}/link`),
        /** Chooses it as the one section to read without a plan. */
        readFree: (id: string) => post<{ ok: true }>(`/api/magazines/files/${id}/free`, {}),
        savePage: (id: string, page: number) => put<{ ok: true }>(`/api/magazines/files/${id}/page`, { page }),
    },

    questions: {
        search: (filter: Partial<SmartFilter>) =>
            post<{ total: number; questions: BankQuestion[] }>('/api/questions/search', filter),
        count: (filter: Partial<SmartFilter>) => post<{ total: number }>('/api/questions/count', filter),
        get: (id: string) => get<{ question: BankQuestion & { note: string | null; bookmarked: boolean } }>(`/api/questions/${id}`),
        update: (id: string, body: unknown) => patch<{ question: BankQuestion }>(`/api/questions/${id}`, body),
        remove: (id: string) => del<{ ok: true }>(`/api/questions/${id}`),
        toggleBookmark: (id: string) => put<{ bookmarked: boolean }>(`/api/questions/${id}/bookmark`),
        saveNote: (id: string, body: string) => put<{ note: string | null }>(`/api/questions/${id}/note`, { body }),
    },

    labels: {
        tree: () => get<{ groups: LabelGroupNode[] }>('/api/labels'),
        create: (body: { groupId: string; name: string; color?: string }) =>
            post<{ label: { id: string; name: string } }>('/api/labels', body),
    },

    tests: {
        list: () => get<{ tests: TestSummary[] }>('/api/tests'),
        get: (id: string) => get<{ test: TestSummary & { availableQuestions: number } }>(`/api/tests/${id}`),
        create: (body: unknown) => post<{ test: TestSummary }>('/api/tests', body),
        update: (id: string, body: unknown) => patch<{ test: TestSummary }>(`/api/tests/${id}`, body),
        remove: (id: string) => del<{ ok: true }>(`/api/tests/${id}`),
    },

    /** With `mocks`, only what this learner can take a timed test on. */
    practice: (query: { mocks?: '1' } = {}) => get<Practice>(`/api/practice${queryString(query)}`),
    gs: () => get<GsOverview>('/api/practice/gs'),

    attempts: {
        /** Timed attempts only, newest first. */
        mocks: () =>
            get<{ attempts: (Omit<AttemptRecord, 'config' | 'questionOrder' | 'seed'> & { questionCount: number })[] }>(
                '/api/attempts?mode=exam',
            ),
        start: (
            body:
                | { gs: GsTest }
                | { gsFull: GsFull }
                | { testId: string; mode: string }
                | { title: string; filter: Partial<SmartFilter>; config: Partial<TestConfig>; mode: string },
        ) =>
            post<{ attempt: AttemptRecord; questions: PlayableQuestion[]; shortened: boolean }>('/api/attempts', body),
        get: (id: string) =>
            get<{ attempt: AttemptRecord; questions: PlayableQuestion[]; answers: SavedAnswer[] }>(`/api/attempts/${id}`),
        sync: (id: string, answers: unknown[]) => patch<{ saved: number }>(`/api/attempts/${id}`, { answers }),
        submit: (id: string, body: { answers: unknown[]; durationMs: number }) =>
            post<{ attempt: AttemptRecord; score: { score: number; maxScore: number; correct: number; wrong: number; skipped: number; accuracy: number; percentage: number } }>(
                `/api/attempts/${id}/submit`,
                body,
            ),
        result: (id: string) =>
            get<{ attempt: AttemptRecord; questions: ResultQuestion[]; previous: EarlierAttempt[] }>(`/api/attempts/${id}/result`),
        remove: (id: string) => del<{ ok: true }>(`/api/attempts/${id}`),
    },

    reviews: {
        /** `scope` is the query string of the session page: `subject`, `topic`, `priority`, or nothing for all. */
        queue: (scope: string) => get<{ questions: RevisionQuestion[] }>(`/api/reviews/queue${scope}`),
        summary: (subject?: string | null) => get<RevisionSummary>(`/api/reviews/summary${subject ? `?subject=${subject}` : ''}`),
        grade: (body: { questionId: string; selectedKey: string; timeSpentMs: number; confidence?: Confidence }) =>
            post<{
                isCorrect: boolean;
                correctKey: string;
                recorded: { grade: string; intervalDays: number; intervalLabel: string; state: string } | null;
            }>('/api/reviews/grade', body),
        forecast: (subject?: string | null) =>
            get<{ forecast: { day: string; count: number }[]; overdue: number }>(`/api/reviews/forecast${subject ? `?subject=${subject}` : ''}`),
        retention: () =>
            get<{ curve: { bucket: string; reviews: number; recalled: number; retention: number }[] }>(
                '/api/reviews/retention',
            ),
    },

    stats: {
        dashboard: () => get<Dashboard>('/api/stats/dashboard'),
        topics: () => get<{ topics: TopicProgress[] }>('/api/stats/topics'),
        gs: () => get<GsPerformance>('/api/stats/gs'),
        timing: () =>
            get<{ points: { questionId: string; stem: string; avgTimeMs: number; accuracy: number; timesAnswered: number }[] }>(
                '/api/stats/timing',
            ),
    },
};
