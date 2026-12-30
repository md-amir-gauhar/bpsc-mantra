import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bookmark } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Pop } from '@/components/Motion';
import { Button } from '@/components/ui';

/** Cached lists that carry a question's bookmark state. */
const QUESTION_LISTS = new Set<unknown>(['attempt', 'attempt-result', 'review-queue', 'questions']);

export function BookmarkButton({ question }: { question: { id: string; bookmarked: boolean } }) {
    const queryClient = useQueryClient();

    const toggle = useMutation({
        mutationFn: () => api.questions.toggleBookmark(question.id),
        onSuccess: ({ bookmarked }) => {
            queryClient.setQueriesData<{ questions: { id: string }[] }>(
                { predicate: ({ queryKey }) => QUESTION_LISTS.has(queryKey[0]) },
                (list) =>
                    list && {
                        ...list,
                        questions: list.questions.map((q) => (q.id === question.id ? { ...q, bookmarked } : q)),
                    },
            );
            void queryClient.invalidateQueries({ queryKey: ['practice'] });
        },
        onError: () => toast.error('Could not save the bookmark. Check your internet and try again.'),
    });

    return (
        <Button
            size="sm"
            variant="ghost"
            aria-pressed={question.bookmarked}
            disabled={toggle.isPending}
            onClick={() => toggle.mutate()}
            className="shrink-0 disabled:opacity-100"
        >
            <Pop on={question.bookmarked}>
                <Bookmark className={cn('h-5 w-5', question.bookmarked && 'fill-current')} />
            </Pop>
            {question.bookmarked ? 'Bookmarked' : 'Bookmark'}
        </Button>
    );
}
