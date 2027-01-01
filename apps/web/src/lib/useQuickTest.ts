import type { SmartFilter, TestConfig } from '@/lib/types';
import { useStartAttempt } from '@/lib/useStartAttempt';

export interface QuickTestSpec {
    title: string;
    filter: Partial<SmartFilter>;
    /** Clock and marking. Without it the session is untimed, one mark a question. */
    config?: Partial<TestConfig>;
    mode?: 'exam' | 'practice';
}

/** Draws a one-off set of questions and drops the learner straight into it. Nothing is added to Mock Tests. */
export function useQuickTest() {
    const { mutate, isPending } = useStartAttempt();
    return {
        isPending,
        // Only General Studies questions ever move their options; the server sees to that.
        mutate: ({ title, filter, config, mode = 'practice' }: QuickTestSpec) =>
            mutate({ title, filter, mode, config: { shuffleOptions: true, ...config } }),
    };
}
