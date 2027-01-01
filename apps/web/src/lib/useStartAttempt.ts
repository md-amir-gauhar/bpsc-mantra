import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api';
import { plural } from '@/lib/utils';

/** Starts a session and opens it. Says so when the plan shortens or refuses it. */
export function useStartAttempt() {
    const navigate = useNavigate();

    return useMutation({
        mutationFn: api.attempts.start,
        onSuccess: ({ attempt, questions, shortened }) => {
            navigate(`/attempt/${attempt.id}`);
            // Only the fact: nothing should pull the learner out of a session they just started.
            if (shortened) toast(`This set has the ${plural(questions.length, 'free question')} you have left today.`);
        },
        onError: (error) => {
            if (error instanceof ApiError && error.status === 402) {
                toast(error.message, { action: { label: 'See plans', onClick: () => navigate('/plans') } });
            } else toast.error(error.message || 'Could not start that session');
        },
    });
}
