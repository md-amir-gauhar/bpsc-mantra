import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type { SmartFilter, TestConfig } from '@/lib/types';

export interface QuickTestSpec {
    title: string;
    filter: Partial<SmartFilter>;
    /** Clock and marking. Without it the session is untimed, one mark a question. */
    config?: Partial<TestConfig>;
    mode?: 'exam' | 'practice';
}

/** Draws a one-off set of questions and drops the learner straight into it. Nothing is added to Mock Tests. */
export function useQuickTest() {
    const navigate = useNavigate();

    return useMutation({
        mutationFn: ({ title, filter, config = {}, mode = 'practice' }: QuickTestSpec) =>
            api.attempts.start({ title, filter, mode, config }),
        onSuccess: ({ attempt }) => navigate(`/attempt/${attempt.id}`),
        onError: (error) =>
            toast.error(error instanceof Error ? error.message : 'Could not start that session'),
    });
}
