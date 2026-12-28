import type {
    AttemptRecord,
    BankQuestion,
    Confidence,
    Dashboard,
    EarlierAttempt,
    ImportRecord,
    LabelGroupNode,
    MagazineSummary,
    Me,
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

export const api = {
    health: () => get<{ ok: boolean; devAuthBypass: boolean }>('/health'),

    /** Public: whether limits are off for everybody. */
    plans: () => get<{ earlyAccess: boolean }>('/api/plans'),
    admin: {
        list: () => get<{ admins: { email: string }[] }>('/api/admin'),
        update: (email: string, isAdmin: boolean) => patch<{ ok: true }>('/api/admin', { email, isAdmin }),
        pro: () => get<{ members: { email: string }[] }>('/api/admin/pro'),
        setPro: (email: string, pro: boolean) => patch<{ ok: true }>('/api/admin/pro', { email, pro }),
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
        list: () => get<{ imports: ImportRecord[] }>('/api/imports'),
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
        createGroup: (body: { name: string; color?: string }) =>
            post<{ group: { id: string; name: string; color: string } }>('/api/labels/groups', body),
        create: (body: { groupId: string; name: string; color?: string }) =>
            post<{ label: { id: string; name: string } }>('/api/labels', body),
        remove: (id: string) => del<{ ok: true }>(`/api/labels/${id}`),
        removeGroup: (id: string) => del<{ ok: true }>(`/api/labels/groups/${id}`),
    },

    tests: {
        list: () => get<{ tests: TestSummary[] }>('/api/tests'),
        get: (id: string) => get<{ test: TestSummary & { availableQuestions: number } }>(`/api/tests/${id}`),
        create: (body: unknown) => post<{ test: TestSummary }>('/api/tests', body),
        update: (id: string, body: unknown) => patch<{ test: TestSummary }>(`/api/tests/${id}`, body),
        remove: (id: string) => del<{ ok: true }>(`/api/tests/${id}`),
    },

    practice: () => get<Practice>('/api/practice'),

    attempts: {
        /** Timed attempts only, newest first. */
        mocks: () => get<{ attempts: (AttemptRecord & { questionCount: number })[] }>('/api/attempts?mode=exam'),
        start: (
            body:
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
        /** `scope` is the query string of the session page: `topic`, `priority`, or nothing for all. */
        queue: (scope: string) => get<{ questions: RevisionQuestion[] }>(`/api/reviews/queue${scope}`),
        summary: () => get<RevisionSummary>('/api/reviews/summary'),
        grade: (body: { questionId: string; selectedKey: string; timeSpentMs: number; confidence?: Confidence }) =>
            post<{
                isCorrect: boolean;
                correctKey: string;
                recorded: { grade: string; intervalDays: number; intervalLabel: string; state: string } | null;
            }>('/api/reviews/grade', body),
        forecast: () => get<{ forecast: { day: string; count: number }[]; overdue: number }>('/api/reviews/forecast'),
        retention: () =>
            get<{ curve: { bucket: string; reviews: number; recalled: number; retention: number }[] }>(
                '/api/reviews/retention',
            ),
    },

    stats: {
        dashboard: () => get<Dashboard>('/api/stats/dashboard'),
        topics: () => get<{ topics: TopicProgress[] }>('/api/stats/topics'),
        timing: () =>
            get<{ points: { questionId: string; stem: string; avgTimeMs: number; accuracy: number; timesAnswered: number }[] }>(
                '/api/stats/timing',
            ),
    },
};
