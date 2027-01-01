import { useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ApiError } from '@/lib/api';
import { PageTabs, Button, Card, Input, Modal, Page } from '@/components/ui';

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
        onError: (error) =>
            toast.error(error instanceof ApiError ? error.message : 'Could not save that. Check your internet and try again.'),
    });
}

const TABS = [
    { to: '/admin', label: 'Overview' },
    { to: '/admin/users', label: 'Users' },
    { to: '/admin/plans', label: 'Plans' },
    { to: '/admin/questions', label: 'Questions' },
    { to: '/admin/topics', label: 'Topics' },
    { to: '/admin/tests', label: 'Tests' },
    { to: '/admin/uploads', label: 'Uploads' },
];

/** The tabs come first here, so they stay put however long the note under a title is. */
export function AdminPage(props: { title: string; note?: ReactNode; action?: ReactNode; children: ReactNode }) {
    return <Page back={<div className="pb-3 lg:pb-5"><PageTabs label="Admin" tabs={TABS} /></div>} className="space-y-6" {...props} />;
}

/** Search and filters, above the list they change. */
export function Filters({ children }: { children: ReactNode }) {
    return <Card className="flex flex-col gap-3 p-3 lg:flex-row lg:p-4">{children}</Card>;
}

interface Question {
    title: string;
    description: string;
    /** What the button does, such as "Delete test". */
    action: string;
    run: () => void;
}

/** Asks before something that cannot be taken back. Not for use inside another dialog. */
export function useAsk() {
    const [question, ask] = useState<Question | null>(null);
    const dialog = (
        <Modal open={Boolean(question)} onClose={() => ask(null)} title={question?.title ?? ''} description={question?.description}>
            <SureButtons
                action={question?.action ?? ''}
                onYes={() => {
                    question?.run();
                    ask(null);
                }}
                onNo={() => ask(null)}
            />
        </Modal>
    );
    return { ask, dialog };
}

export function SureButtons({ action, no = 'Cancel', busy, onYes, onNo }: {
    action: string;
    no?: string;
    busy?: boolean;
    onYes: () => void;
    onNo: () => void;
}) {
    return (
        <div className="flex flex-col gap-2 sm:flex-row-reverse">
            <Button type="button" variant="danger" loading={busy} onClick={onYes}>
                {action}
            </Button>
            <Button type="button" variant="secondary" onClick={onNo}>
                {no}
            </Button>
        </div>
    );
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
            <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
                Previous
            </Button>
            <span className="num text-ink-muted">
                Page {page} of {pages}
            </span>
            <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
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
