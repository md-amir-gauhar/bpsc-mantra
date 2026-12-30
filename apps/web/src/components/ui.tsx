import { AnimatePresence, m } from 'framer-motion';
import { ArrowLeft, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
    forwardRef,
    useEffect,
    useRef,
    type ButtonHTMLAttributes,
    type HTMLAttributes,
    type InputHTMLAttributes,
    type LabelHTMLAttributes,
    type ReactNode,
    type SelectHTMLAttributes,
    type TextareaHTMLAttributes,
} from 'react';
import { ApiError } from '@/lib/api';
import { useOnline } from '@/lib/pwa';
import { cn } from '@/lib/utils';

/* ---------------------------------------------------------------- Button */

const buttonVariants = {
    /** At most one per screen: the next action. */
    primary: 'bg-brand text-on-brand hover:bg-brand-strong',
    secondary: 'bg-surface text-ink border border-edge hover:bg-raised',
    ghost: 'text-brand hover:bg-raised',
    danger: 'bg-surface text-bad border border-bad hover:bg-bad-soft',
} as const;

const buttonSizes = {
    /** 44px for a thumb, less where there is a mouse. */
    sm: 'min-h-11 px-3 gap-1.5 lg:min-h-9',
    md: 'min-h-12 px-5 gap-2',
    icon: 'h-11 w-11',
} as const;

interface ButtonLook {
    variant?: keyof typeof buttonVariants;
    size?: keyof typeof buttonSizes;
}

/** For links that should look like buttons. */
export function buttonClass({ variant = 'primary', size = 'md' }: ButtonLook, className?: string) {
    return cn(
        'inline-flex items-center justify-center rounded text-base font-semibold transition-transform motion-safe:active:scale-[0.97]',
        'disabled:pointer-events-none disabled:opacity-45',
        buttonVariants[variant],
        buttonSizes[size],
        className,
    );
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, ButtonLook {
    loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
    { className, variant, size, loading, disabled, children, ...props },
    ref,
) {
    return (
        <button
            ref={ref}
            disabled={disabled || loading}
            className={buttonClass({ variant, size }, className)}
            {...props}
        >
            {loading && (
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
            )}
            {children}
        </button>
    );
});

/** A link in a heading row or on its own. Inside a sentence use `inlineLinkClass`. */
export const linkClass = 'inline-flex min-h-11 items-center font-semibold text-brand underline-offset-4 hover:underline';
export const inlineLinkClass = 'font-semibold text-brand underline underline-offset-4';

/* --------------------------------------------------------------- Section */

/** A ruled part of a page. */
export function Section({
    title,
    action,
    className,
    children,
    ...props
}: Omit<HTMLAttributes<HTMLElement>, 'title'> & { title?: ReactNode; action?: ReactNode }) {
    return (
        <section className={cn('border-t border-line pt-4', className)} {...props}>
            {title && (
                <div className="mb-2 flex items-center justify-between gap-4">
                    <h2 className="text-[17px] font-semibold leading-snug">{title}</h2>
                    {action}
                </div>
            )}
            {children}
        </section>
    );
}

/** The look of a tappable row in a ruled list. Works on a link or a button. */
export const rowClass =
    'flex min-h-15 w-full items-center justify-between gap-3 border-t border-line py-2 text-left hover:bg-raised disabled:opacity-45';

export function RowText({ title, note, lang }: { title: ReactNode; note?: ReactNode; lang?: string }) {
    return (
        <span className="min-w-0" lang={lang}>
            <span className="block font-semibold leading-snug">{title}</span>
            {note && <span className="block text-sm text-ink-muted">{note}</span>}
        </span>
    );
}

export function PageTitle({ children, note, action }: { children: ReactNode; note?: ReactNode; action?: ReactNode }) {
    return (
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
            <div>
                <h1 className="text-[30px] font-semibold leading-[1.15]">{children}</h1>
                {note && <p className="mt-1.5 max-w-[60ch] text-ink-muted">{note}</p>}
            </div>
            {action}
        </header>
    );
}

export function BackLink({ to, children }: { to: string; children: ReactNode }) {
    return (
        <Link to={to} className={cn(linkClass, 'gap-1.5')}>
            <ArrowLeft className="h-5 w-5" /> {children}
        </Link>
    );
}

/* ---------------------------------------------------------------- Ledger */

const ledgerTones = { good: 'text-good', bad: 'text-bad', warn: 'text-warn' } as const;

/** Names on the left, figures on the right. `total` closes the sum under a heavier rule. */
export function Ledger({
    rows,
    total,
    className,
}: {
    rows: { label: ReactNode; value: ReactNode; tone?: keyof typeof ledgerTones }[];
    total?: { label: ReactNode; value: ReactNode };
    className?: string;
}) {
    return (
        <dl className={cn('num', className)}>
            {rows.map(({ label, value, tone }, i) => (
                <div key={i} className="flex min-h-11 items-center justify-between gap-4 border-t border-line py-1.5">
                    <dt className={cn(tone === 'warn' && 'text-warn')}>{label}</dt>
                    <dd className={cn('shrink-0 font-semibold', tone && ledgerTones[tone])}>{value}</dd>
                </div>
            ))}
            {total && (
                <div className="flex min-h-11 items-center justify-between gap-4 border-t-2 border-ink py-1.5 font-semibold">
                    <dt>{total.label}</dt>
                    <dd>{total.value}</dd>
                </div>
            )}
        </dl>
    );
}

/* --------------------------------------------------------------- Choices */

/** Pick one, when each answer needs a line of explanation. */
export function Choices<T extends string>({
    label,
    value,
    onChange,
    options,
}: {
    label: string;
    value: T | null;
    onChange: (value: T) => void;
    options: { value: T; title: ReactNode; note?: ReactNode }[];
}) {
    return (
        <fieldset className="border-b border-line">
            <legend className="sr-only">{label}</legend>
            {options.map((option) => (
                <label
                    key={option.value}
                    className="flex min-h-15 cursor-pointer items-center gap-3 border-t border-line px-1 py-2.5 hover:bg-raised has-[:checked]:bg-pick has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand"
                >
                    <input
                        type="radio"
                        required
                        name={label}
                        checked={value === option.value}
                        onChange={() => onChange(option.value)}
                        className="h-5 w-5 shrink-0 accent-brand outline-none"
                    />
                    <RowText title={option.title} note={option.note} />
                </label>
            ))}
        </fieldset>
    );
}

/* ----------------------------------------------------------------- Badge */

const badgeTones = {
    neutral: 'bg-raised text-ink-muted',
    brand: 'bg-pick text-brand',
    good: 'bg-good-soft text-good',
    warn: 'bg-warn-soft text-warn',
    bad: 'bg-bad-soft text-bad',
} as const;

export function Badge({
    tone = 'neutral',
    className,
    ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: keyof typeof badgeTones }) {
    return (
        <span
            className={cn(
                'inline-flex shrink-0 items-center gap-1 rounded px-2 py-0.5 text-sm',
                badgeTones[tone],
                className,
            )}
            {...props}
        />
    );
}

/* ----------------------------------------------------------------- Input */

const fieldClass =
    'w-full rounded border border-edge bg-surface px-3.5 text-base text-ink placeholder:text-ink-muted disabled:opacity-45';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
    function Input({ className, ...props }, ref) {
        return <input ref={ref} className={cn(fieldClass, 'h-12', className)} {...props} />;
    },
);

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
    function Textarea({ className, ...props }, ref) {
        return <textarea ref={ref} className={cn(fieldClass, 'resize-y py-2.5', className)} {...props} />;
    },
);

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
    function Select({ className, ...props }, ref) {
        return (
            <select ref={ref} className={cn(fieldClass, 'select-arrow h-12 appearance-none pr-9', className)} {...props} />
        );
    },
);

export function Label({ className, ...props }: LabelHTMLAttributes<HTMLLabelElement>) {
    return (
        <label
            className={cn('mb-1.5 block font-semibold', className)}
            {...props}
        />
    );
}

/* -------------------------------------------------------------- Progress */

/** Moves when `value` changes. `from` makes it move on arrival too, for a result just earned. */
export function Progress({ value, from, className }: { value: number; from?: number; className?: string }) {
    const part = (share: number) => Math.min(1, Math.max(0, share));
    return (
        <div className={cn('h-1 w-full overflow-hidden bg-line', className)}>
            <m.div
                className="h-full origin-left bg-brand"
                initial={from === undefined ? false : { scaleX: part(from) }}
                animate={{ scaleX: part(value) }}
                transition={{ duration: 0.4, ease: 'easeOut' }}
            />
        </div>
    );
}

/* ------------------------------------------------------------------ Tabs */

export const tabClass = (active: boolean) =>
    cn(
        '-mb-px flex min-h-11 shrink-0 items-center border-b-[3px] font-semibold',
        active ? 'border-brand text-ink' : 'border-transparent text-ink-muted hover:text-ink',
    );

/** Switches what one part of a page shows. */
export function Tabs<T extends string>({
    value,
    onChange,
    options,
    label,
    className,
}: {
    value: T;
    onChange: (value: T) => void;
    options: { value: T; label: ReactNode }[];
    label: string;
    className?: string;
}) {
    return (
        <div role="group" aria-label={label} className={cn('flex gap-5 overflow-x-auto border-b border-line', className)}>
            {options.map((option) => (
                <button
                    key={option.value}
                    type="button"
                    aria-pressed={value === option.value}
                    onClick={() => onChange(option.value)}
                    className={tabClass(value === option.value)}
                >
                    {option.label}
                </button>
            ))}
        </div>
    );
}

/* -------------------------------------------------------------- Skeleton */

export function Skeleton({ className }: { className?: string }) {
    return <div role="status" aria-label="Loading" className={cn('rounded bg-raised', className)} />;
}

/* ------------------------------------------------- Nothing here, or failed */

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
    return (
        <div className="border-y border-line py-8">
            <p className="text-[17px] font-semibold">{title}</p>
            {description && <p className="mt-1 max-w-[60ch] text-ink-muted">{description}</p>}
            {action && <div className="mt-5">{action}</div>}
        </div>
    );
}

/** `title` says what is missing, such as "Could not load your plan". */
export function LoadError({ title, error, onRetry }: { title: string; error?: unknown; onRetry: () => void }) {
    const online = useOnline();
    // A refusal explains itself. Anything else is the network or the server, and its text means nothing to a learner.
    const refused = error instanceof ApiError && error.status >= 400 && error.status < 500;
    return (
        <div role="alert" className="border-y border-line py-8">
            <p className="text-[17px] font-semibold">{online ? title : 'You are offline'}</p>
            <p className="mt-1 max-w-[60ch] text-ink-muted">
                {refused
                    ? error.message
                    : online
                      ? 'Check your internet, then try again.'
                      : 'This page needs the internet. Connect, then try again.'}
            </p>
            <Button variant="secondary" className="mt-5" onClick={onRetry}>
                Try again
            </Button>
        </div>
    );
}

/* ----------------------------------------------------------------- Modal */

export function Modal({
    open,
    onClose,
    title,
    description,
    children,
    size = 'md',
}: {
    open: boolean;
    /** Leave it out for a dialog the learner cannot close. */
    onClose?: () => void;
    title: string;
    description?: string;
    children: ReactNode;
    size?: 'md' | 'lg' | 'xl';
}) {
    const panel = useRef<HTMLDivElement>(null);

    // The page behind cannot be reached or scrolled, and gets the focus back afterwards.
    useEffect(() => {
        if (!open) return;
        const root = document.getElementById('root')!;
        const before = document.activeElement as HTMLElement | null;
        root.inert = true;
        document.body.style.overflow = 'hidden';
        if (!panel.current?.contains(document.activeElement)) panel.current?.focus({ preventScroll: true });
        return () => {
            root.inert = false;
            document.body.style.overflow = '';
            before?.focus();
        };
    }, [open]);

    useEffect(() => {
        if (!open) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onClose?.();
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [open, onClose]);

    const widths = { md: 'sm:max-w-lg', lg: 'sm:max-w-2xl', xl: 'sm:max-w-4xl' } as const;

    // A sheet from the bottom on a phone, a small step up on a wide screen.
    const away = window.matchMedia('(min-width: 640px)').matches ? { opacity: 0, y: 12 } : { opacity: 1, y: '100%' };

    return createPortal(
        <AnimatePresence>
            {open && (
                <m.div
                    exit={{ pointerEvents: 'none' }}
                    className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
                >
                    <m.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="absolute inset-0 bg-black/50"
                        onClick={onClose}
                    />
                    <m.div
                        ref={panel}
                        initial={away}
                        animate={{ opacity: 1, y: 0 }}
                        exit={away}
                        transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
                        role="dialog"
                        aria-modal="true"
                        aria-label={title}
                        tabIndex={-1}
                        className={cn(
                            'relative flex max-h-[90dvh] w-full flex-col rounded-t border-t border-edge bg-surface outline-none sm:rounded sm:border',
                            widths[size],
                        )}
                    >
                        <div className="flex items-start justify-between gap-4 border-b border-line py-2 pl-4 pr-1 sm:pl-6 sm:pr-3">
                            <div className="py-2">
                                <h2 className="text-[19px] font-semibold leading-snug">{title}</h2>
                                {description && <p className="mt-0.5 text-ink-muted">{description}</p>}
                            </div>
                            {onClose && (
                                <Button variant="ghost" size="icon" className="shrink-0 text-ink" onClick={onClose} aria-label="Close">
                                    <X className="h-5 w-5" />
                                </Button>
                            )}
                        </div>
                        <div className="overflow-y-auto px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 sm:px-6">{children}</div>
                    </m.div>
                </m.div>
            )}
        </AnimatePresence>,
        document.body,
    );
}

/* ---------------------------------------------------------------- Switch */

export function Switch({
    checked,
    onChange,
    label,
}: {
    checked: boolean;
    onChange: (checked: boolean) => void;
    label?: string;
}) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={checked}
            onClick={() => onChange(!checked)}
            className="flex min-h-11 w-full items-center justify-between gap-4 text-left"
        >
            {label}
            <span
                className={cn(
                    'relative h-7 w-12 shrink-0 rounded-full border transition-colors',
                    checked ? 'border-brand bg-brand' : 'border-edge bg-raised',
                )}
            >
                <m.span
                    initial={false}
                    animate={{ x: checked ? 20 : 0 }}
                    className={cn('absolute left-[3px] top-[3px] h-5 w-5 rounded-full', checked ? 'bg-on-brand' : 'bg-edge')}
                />
            </span>
        </button>
    );
}
