import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { createPortal } from 'react-dom';
import {
    forwardRef,
    useEffect,
    type ButtonHTMLAttributes,
    type HTMLAttributes,
    type InputHTMLAttributes,
    type LabelHTMLAttributes,
    type ReactNode,
    type SelectHTMLAttributes,
    type TextareaHTMLAttributes,
} from 'react';
import { cn } from '@/lib/utils';

/* ---------------------------------------------------------------- Button */

const buttonVariants = {
    primary: 'bg-brand text-white hover:bg-brand-strong',
    /** At most one per screen: the next action. */
    accent: 'bg-accent text-navy hover:bg-accent-strong',
    secondary: 'bg-surface text-navy border border-line hover:border-ink-faint/50 hover:bg-raised',
    outline: 'bg-surface text-ink-muted border border-line hover:border-ink-faint/50 hover:bg-raised hover:text-ink',
    onNavy: 'border border-white/30 text-white hover:border-white/60 hover:bg-white/10',
    ghost: 'text-ink-muted hover:text-ink hover:bg-ink/5',
    danger: 'bg-surface text-bad border border-bad/30 hover:border-bad/50 hover:bg-bad/10',
    success: 'bg-good/15 text-good border border-good/30 hover:bg-good/25',
} as const;

const buttonSizes = {
    sm: 'h-9 px-3 text-[13px] gap-1.5 rounded-lg',
    md: 'h-11 px-4 text-sm gap-2 rounded-xl',
    lg: 'h-12 px-6 text-[15px] gap-2.5 rounded-xl',
    icon: 'h-10 w-10 rounded-lg justify-center',
} as const;

interface ButtonLook {
    variant?: keyof typeof buttonVariants;
    size?: keyof typeof buttonSizes;
}

/** For links that should look like buttons. */
export function buttonClass({ variant = 'primary', size = 'md' }: ButtonLook, className?: string) {
    return cn(
        'inline-flex items-center justify-center font-semibold transition-colors duration-150',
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

/* ------------------------------------------------------------------ Card */

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
    return <div className={cn('plate rounded-card', className)} {...props} />;
}

export function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
    return <div className={cn('flex items-start justify-between gap-4 px-5 pt-5', className)} {...props} />;
}

export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
    return <h3 className={cn('text-[15px] font-semibold tracking-tight text-navy', className)} {...props} />;
}

export function CardBody({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
    return <div className={cn('p-5', className)} {...props} />;
}

/* ----------------------------------------------------------------- Badge */

const badgeTones = {
    neutral: 'bg-ink/5 text-ink-muted border-line-soft',
    brand: 'bg-brand/12 text-brand-strong border-brand/25',
    good: 'bg-good/12 text-good border-good/25',
    warn: 'bg-accent/12 text-warn border-accent/25',
    bad: 'bg-bad/12 text-bad border-bad/25',
} as const;

export function Badge({
    tone = 'neutral',
    className,
    ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: keyof typeof badgeTones }) {
    return (
        <span
            className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[12px] font-medium',
                badgeTones[tone],
                className,
            )}
            {...props}
        />
    );
}

/* ----------------------------------------------------------------- Input */

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
    function Input({ className, ...props }, ref) {
        return (
            <input
                ref={ref}
                className={cn(
                    'h-11 w-full rounded-xl border border-line bg-surface px-3.5 text-sm text-ink',
                    'placeholder:text-ink-faint transition-colors',
                    'hover:border-ink-faint/50 focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/20',
                    className,
                )}
                {...props}
            />
        );
    },
);

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
    function Textarea({ className, ...props }, ref) {
        return (
            <textarea
                ref={ref}
                className={cn(
                    'w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink',
                    'placeholder:text-ink-faint transition-colors resize-y',
                    'hover:border-ink-faint/50 focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/20',
                    className,
                )}
                {...props}
            />
        );
    },
);

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
    function Select({ className, ...props }, ref) {
        return (
            <select
                ref={ref}
                className={cn(
                    'h-11 w-full appearance-none rounded-xl border border-line bg-surface px-3.5 pr-9 text-sm text-ink',
                    'bg-[url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' fill=\'none\' stroke=\'%234f5c73\' stroke-width=\'2\' viewBox=\'0 0 24 24\'%3E%3Cpath d=\'m6 9 6 6 6-6\'/%3E%3C/svg%3E")] bg-[length:16px] bg-[right_0.75rem_center] bg-no-repeat',
                    'hover:border-ink-faint/50 focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/20',
                    className,
                )}
                {...props}
            />
        );
    },
);

export function Label({ className, ...props }: LabelHTMLAttributes<HTMLLabelElement>) {
    return (
        <label
            className={cn('mb-1.5 block text-[13px] font-medium text-ink-muted', className)}
            {...props}
        />
    );
}

/* -------------------------------------------------------------- Progress */

export function Progress({
    value,
    className,
    tone = 'brand',
}: {
    value: number;
    className?: string;
    tone?: 'brand' | 'good' | 'warn' | 'bad';
}) {
    const tones = {
        brand: 'bg-brand',
        good: 'bg-good',
        warn: 'bg-accent',
        bad: 'bg-bad',
    } as const;

    return (
        <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-line-soft', className)}>
            <motion.div
                className={cn('h-full rounded-full', tones[tone])}
                initial={{ width: 0 }}
                animate={{ width: `${Math.min(100, Math.max(0, value * 100))}%` }}
                transition={{ type: 'spring', stiffness: 120, damping: 20 }}
            />
        </div>
    );
}

/* ------------------------------------------------------------- Segmented */

export function Segmented<T extends string>({
    value,
    onChange,
    options,
    className,
}: {
    value: T;
    onChange: (value: T) => void;
    options: { value: T; label: ReactNode }[];
    className?: string;
}) {
    return (
        <div className={cn('inline-flex rounded-xl border border-line-soft bg-elevated p-1', className)}>
            {options.map((option) => (
                <button
                    key={option.value}
                    type="button"
                    aria-pressed={value === option.value}
                    onClick={() => onChange(option.value)}
                    className={cn(
                        'relative rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors',
                        value === option.value ? 'text-white' : 'text-ink-muted hover:bg-raised hover:text-ink',
                    )}
                >
                    {value === option.value && (
                        <motion.span
                            layoutId={`segmented-${options.map((o) => o.value).join('-')}`}
                            className="absolute inset-0 rounded-lg bg-brand"
                            transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                        />
                    )}
                    <span className="relative z-10">{option.label}</span>
                </button>
            ))}
        </div>
    );
}

/* -------------------------------------------------------------- Skeleton */

export function Skeleton({ className }: { className?: string }) {
    return <div className={cn('skeleton rounded-lg', className)} />;
}

/* ------------------------------------------------------------ EmptyState */

export function EmptyState({
    icon,
    title,
    description,
    action,
}: {
    icon?: ReactNode;
    title: string;
    description?: string;
    action?: ReactNode;
}) {
    return (
        <div className="flex flex-col items-center justify-center gap-3 rounded-card border border-dashed border-line px-6 py-14 text-center">
            {icon && (
                <div className="grid h-12 w-12 place-items-center rounded-2xl bg-brand/10 text-brand">
                    {icon}
                </div>
            )}
            <div>
                <p className="font-semibold">{title}</p>
                {description && <p className="mt-1 max-w-sm text-sm text-ink-muted">{description}</p>}
            </div>
            {action}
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
    onClose: () => void;
    title: string;
    description?: string;
    children: ReactNode;
    size?: 'md' | 'lg' | 'xl';
}) {
    useEffect(() => {
        if (!open) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onClose();
        };
        document.addEventListener('keydown', onKey);
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = '';
        };
    }, [open, onClose]);

    const widths = { md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' } as const;

    return createPortal(
        <AnimatePresence>
            {open && (
                <div className="fixed inset-0 z-50 grid place-items-center p-4">
                    <motion.div
                        className="absolute inset-0 bg-navy/45"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        onClick={onClose}
                    />
                    <motion.div
                        role="dialog"
                        aria-modal="true"
                        aria-label={title}
                        className={cn(
                            'plate relative max-h-[88vh] w-full overflow-y-auto rounded-2xl',
                            widths[size],
                        )}
                        initial={{ opacity: 0, scale: 0.96, y: 12 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.97, y: 8 }}
                        transition={{ type: 'spring', stiffness: 320, damping: 28 }}
                    >
                        <div className="flex items-start justify-between gap-4 border-b border-line-soft px-6 py-5">
                            <div>
                                <h2 className="text-lg font-semibold tracking-tight text-navy">{title}</h2>
                                {description && <p className="mt-1 text-sm text-ink-muted">{description}</p>}
                            </div>
                            <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
                                <X className="h-4 w-4" />
                            </Button>
                        </div>
                        <div className="px-6 py-5">{children}</div>
                    </motion.div>
                </div>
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
            className="group flex items-center gap-2.5 text-sm text-ink-muted transition-colors hover:text-ink"
        >
            <span
                className={cn(
                    'relative h-5 w-9 rounded-full transition-colors',
                    checked ? 'bg-brand' : 'bg-line',
                )}
            >
                <motion.span
                    layout
                    transition={{ type: 'spring', stiffness: 500, damping: 32 }}
                    className={cn(
                        'absolute top-0.5 h-4 w-4 rounded-full bg-white shadow',
                        checked ? 'left-[1.125rem]' : 'left-0.5',
                    )}
                />
            </span>
            {label}
        </button>
    );
}
