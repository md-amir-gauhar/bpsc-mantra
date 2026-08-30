import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type { SmartFilter } from '@/lib/types';

export interface QuickTestSpec {
    title: string;
    filter: Partial<SmartFilter>;
    durationMinutes?: number | null;
    negativeMarks?: number;
    mode?: 'exam' | 'practice';
}

/**
 * Creates an ephemeral smart test and drops the user straight into it — the
 * one-tap path behind every dashboard preset.
 */
export function useQuickTest() {
    const navigate = useNavigate();

    return useMutation({
        mutationFn: async (spec: QuickTestSpec) => {
            const { test } = await api.tests.create({
                title: spec.title,
                kind: 'smart',
                filter: spec.filter,
                config: {
                    durationMinutes: spec.durationMinutes ?? null,
                    negativeMarks: spec.negativeMarks ?? 0,
                    shuffleQuestions: true,
                },
            });

            return api.attempts.start({ testId: test.id, mode: spec.mode ?? 'practice' });
        },
        onSuccess: ({ attempt }) => navigate(`/attempt/${attempt.id}`),
        onError: (error) =>
            toast.error(error instanceof Error ? error.message : 'Could not start that session'),
    });
}
