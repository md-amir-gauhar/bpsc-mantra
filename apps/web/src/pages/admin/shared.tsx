import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button, Input } from '@/components/ui';

/** An admin change. Learner pages show the same content, so everything is fetched again. */
export function useAdminAction<Input>(run: (input: Input) => Promise<unknown>, done: (input: Input) => string, after?: () => void) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: run,
        onSuccess: (_, input) => {
            void queryClient.invalidateQueries();
            toast.success(done(input));
            after?.();
        },
        onError: (error) => toast.error(error.message),
    });
}

export function Pager({
    page,
    pageSize,
    total,
    onPage,
}: {
    page: number;
    pageSize: number;
    total: number;
    onPage: (page: number) => void;
}) {
    if (total <= pageSize) return null;
    const pages = Math.ceil(total / pageSize);
    return (
        <nav aria-label="Pages" className="flex items-center justify-between gap-3">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
                Previous
            </Button>
            <span className="num text-[13px] text-ink-muted">
                Page {page} of {pages}
            </span>
            <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
                Next
            </Button>
        </nav>
    );
}

export function shortDate(iso: string): string {
    return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Search, filter and page live in the address, so links can open a filtered list. Changing a filter starts at page 1. */
export function useListParams() {
    const [params, setParams] = useSearchParams();
    return {
        get: (key: string) => params.get(key) ?? '',
        page: Number(params.get('page')) || 1,
        set: (changes: Record<string, string>) =>
            setParams(
                (current) => {
                    const next = new URLSearchParams(current);
                    next.delete('page');
                    for (const [key, value] of Object.entries(changes)) {
                        if (value) next.set(key, value);
                        else next.delete(key);
                    }
                    return next;
                },
                { replace: true },
            ),
    };
}

export function SearchBox({ label, placeholder, value, onSearch }: {
    label: string;
    placeholder: string;
    value: string;
    onSearch: (value: string) => void;
}) {
    const [typed, setTyped] = useState(value);
    useEffect(() => {
        if (typed.trim() === value) return;
        const timer = setTimeout(() => onSearch(typed.trim()), 300);
        return () => clearTimeout(timer);
    });
    return (
        <Input
            type="search"
            aria-label={label}
            placeholder={placeholder}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
        />
    );
}
