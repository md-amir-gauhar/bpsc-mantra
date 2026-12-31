import { AnimatePresence, m } from 'framer-motion';
import { ArrowLeft, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { Link, NavLink } from 'react-router-dom';
import {
    forwardRef,
    useEffect,
    useRef,
    type ButtonHTMLAttributes,
    type ComponentProps,
    type HTMLAttributes,
    type InputHTMLAttributes,
    type LabelHTMLAttributes,
    type PointerEvent,
    type ReactNode,
    type SelectHTMLAttributes,
    type TextareaHTMLAttributes,
} from 'react';
import { ApiError } from '@/lib/api';
import { useOnline } from '@/lib/pwa';
import { cn } from '@/lib/utils';
import { Scene, type SceneName } from '@/components/Scene';

/* ---------------------------------------------------------------- Button */

const buttonVariants = {
    /** At most one per screen: the next action. */
    primary: 'sheen',
    secondary: 'bg-surface text-ink border border-edge hover:bg-raised',
    /** On the blue at the top of a page. */
    band: 'bg-on-band text-band',
    ghost: 'text-brand hover:bg-raised',
    danger: 'bg-surface text-bad border border-bad hover:bg-bad-soft',
} as const;

const buttonSizes = {
    sm: 'min-h-12 px-3 gap-1.5 lg:min-h-10',
    md: 'min-h-12 px-4 gap-2',
    icon: 'size-12',
} as const;

interface ButtonLook {
    variant?: keyof typeof buttonVariants;
    size?: keyof typeof buttonSizes;
}

/** For links that should look like buttons. */
export function buttonClass({ variant = 'primary', size = 'md' }: ButtonLook, className?: string) {
    return cn(
        'inline-flex items-center justify-center rounded-control text-base font-semibold transition-transform motion-safe:active:scale-[0.97]',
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
export const linkClass = 'inline-flex min-h-12 items-center font-semibold text-brand underline-offset-4 hover:underline';
export const inlineLinkClass = 'font-semibold text-brand underline underline-offset-4';

/* --------------------------------------------------------------- Section */

/** A white block with a border. Never put one inside another. */
export function Card({ className, ...props }: ComponentProps<'section'>) {
    return <section className={cn('rounded-card border bg-surface', className)} {...props} />;
}

/** A heading with its card under it. `rows` is for a list of `rowClass`, which reaches the edges of the card. */
export function Section({
    title,
    action,
    rows,
    onBand,
    className,
    children,
    ...props
}: Omit<HTMLAttributes<HTMLElement>, 'title'> & {
    title?: ReactNode;
    action?: ReactNode;
    rows?: boolean;
    /** The heading is over the blue at the top of the page: always, or only beside another card on a wide screen. */
    onBand?: boolean | 'lg';
}) {
    return (
        <section className={cn('min-w-0', className)} {...props}>
            {title && (
                <div className={cn('flex items-center justify-between gap-4', action ? 'min-h-12' : 'mb-2')}>
                    <h2 className={cn('text-lg/snug font-semibold', onBand === true && 'text-on-band', onBand === 'lg' && 'lg:text-on-band')}>{title}</h2>
                    {action}
                </div>
            )}
            <div className={cn('rounded-card border bg-surface', rows ? 'divide-y overflow-hidden' : 'p-4 lg:p-5')}>{children}</div>
        </section>
    );
}

/** The look of a tappable row in a card. Works on a link or a button. */
export const rowClass =
    'flex min-h-16 w-full items-center justify-between gap-3 px-4 py-2 text-left hover:bg-raised disabled:opacity-45';

export function RowText({ title, note, lang }: { title: ReactNode; note?: ReactNode; lang?: string }) {
    return (
        <span className="min-w-0 flex-1" lang={lang}>
            <span className="block font-semibold leading-snug [overflow-wrap:anywhere]">{title}</span>
            {note && <span className="block text-sm text-ink-muted">{note}</span>}
        </span>
    );
}

/**
 * Every page inside the app: its name on the blue, and its first card over the edge of it.
 * Turn `overlap` off when the page starts with plain text, which would be lost on the blue.
 */
export function Page({
    back,
    title,
    note,
    action,
    tabs,
    overlap = true,
    className,
    children,
}: {
    /** A `BackLink` above the name. */
    back?: ReactNode;
    title?: ReactNode;
    note?: ReactNode;
    action?: ReactNode;
    /** `BandTabs`, or anything else that belongs on the blue. */
    tabs?: ReactNode;
    overlap?: boolean;
    className?: string;
    children: ReactNode;
}) {
    const width = 'mx-auto w-full max-w-[1080px] px-4 lg:px-8';
    return (
        <>
            {/* On a phone it runs up behind the header, so the light crosses both. */}
            <div className={cn('band text-on-band max-lg:-mt-14 max-lg:pt-14', overlap ? 'pb-16 lg:pb-24' : 'pb-4 lg:pb-6')}>
                <div className={cn(width, 'pt-1 lg:pt-6')}>
                    {back}
                    {title && (
                        <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-6 gap-y-2">
                            <div className="min-w-0">
                                <h1 className="text-2xl font-semibold [overflow-wrap:anywhere]">{title}</h1>
                                {note && <p className="mt-0.5 max-w-[60ch]">{note}</p>}
                            </div>
                            {action}
                        </div>
                    )}
                    {tabs && <div className={cn(title && 'mt-2')}>{tabs}</div>}
                </div>
            </div>
            <div className={cn(width, 'relative pb-8 lg:pb-12', overlap ? '-mt-12 lg:-mt-16' : 'pt-4 lg:pt-6', className)}>{children}</div>
        </>
    );
}

/** The parts of a page, on the blue. */
export function BandTabs({ label, tabs }: { label: string; tabs: { to: string; label: string }[] }) {
    const nav = useRef<HTMLElement>(null);
    // On a phone the tab you are on may be past the edge.
    useEffect(() => {
        nav.current?.querySelector('[aria-current]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
    }, []);
    return (
        <nav ref={nav} aria-label={label} className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:mx-0 lg:px-0">
            {tabs.map((tab) => (
                <NavLink
                    key={tab.to}
                    to={tab.to}
                    end
                    className={({ isActive }) =>
                        cn(
                            'flex min-h-12 shrink-0 items-center rounded-control px-3.5 font-semibold outline-on-band',
                            isActive ? 'bg-band-well' : 'hover:underline',
                        )
                    }
                >
                    {tab.label}
                </NavLink>
            ))}
        </nav>
    );
}

export function BackLink({ to, onBand, children }: { to: string; onBand?: boolean; children: ReactNode }) {
    return (
        <Link to={to} className={cn(linkClass, 'gap-1.5', onBand && 'text-on-band outline-on-band')}>
            <ArrowLeft className="h-5 w-5" /> {children}
        </Link>
    );
}

/* ---------------------------------------------------------------- Ledger */

const ledgerTones = { good: 'text-good', bad: 'text-bad' } as const;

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
        <dl className={cn('num -my-2 divide-y', className)}>
            {rows.map(({ label, value, tone }, i) => (
                <div key={i} className="flex min-h-12 items-center justify-between gap-4 py-1.5">
                    <dt>{label}</dt>
                    <dd className={cn('shrink-0 font-semibold', tone && ledgerTones[tone])}>{value}</dd>
                </div>
            ))}
            {total && (
                <div className="flex min-h-12 items-center justify-between gap-4 py-1.5 text-lg font-semibold">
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
        <fieldset className="space-y-2">
            <legend className="sr-only">{label}</legend>
            {options.map((option) => (
                <label
                    key={option.value}
                    className="flex min-h-16 cursor-pointer items-center gap-3 rounded-control border border-edge bg-surface px-4 py-2 hover:border-brand has-[:checked]:border-brand has-[:checked]:bg-pick has-[:checked]:ring-1 has-[:checked]:ring-brand has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand"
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
    review: 'bg-review-soft text-review',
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
                'inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-sm',
                badgeTones[tone],
                className,
            )}
            {...props}
        />
    );
}

/* ----------------------------------------------------------------- Input */

const fieldClass =
    'w-full rounded-control border border-edge bg-surface px-3.5 text-base text-ink placeholder:text-ink-muted disabled:opacity-45';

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
export function Progress({ value, from, label, className }: { value: number; from?: number; /** Leave it out when the figure is written beside it. */ label?: string; className?: string }) {
    const part = (share: number) => Math.min(1, Math.max(0, share));
    return (
        <div
            {...(label
                ? { role: 'progressbar', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(part(value) * 100) }
                : { 'aria-hidden': true })}
            className={cn('h-1.5 w-full overflow-hidden rounded-full bg-line', className)}
        >
            <m.div
                className="h-full origin-left rounded-full bg-linear-to-r from-brand to-brand-hi"
                initial={from === undefined ? false : { scaleX: part(from) }}
                animate={{ scaleX: part(value) }}
                transition={{ duration: 0.4, ease: 'easeOut' }}
            />
        </div>
    );
}

/* ------------------------------------------------------------------ Tabs */

/**
 * Switches what one part of a page shows. One highlight slides to the part you pick.
 * After Animated Background by Motion Primitives (MIT, https://motion-primitives.com).
 */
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
    const at = options.findIndex((option) => option.value === value);
    return (
        <div role="group" aria-label={label} className={cn('rounded-control bg-raised p-1', className)}>
            <div className="relative isolate grid auto-cols-fr grid-flow-col">
                <span
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 -z-10 rounded-[7px] border border-edge bg-surface motion-safe:transition-transform motion-safe:duration-200"
                    style={{ width: `${100 / options.length}%`, transform: `translateX(${Math.max(0, at) * 100}%)` }}
                />
                {options.map((option) => (
                    <button
                        key={option.value}
                        type="button"
                        aria-pressed={value === option.value}
                        onClick={() => onChange(option.value)}
                        className={cn('min-h-12 px-2 font-semibold leading-tight', value === option.value ? 'text-brand' : 'text-ink-muted')}
                    >
                        {option.label}
                    </button>
                ))}
            </div>
        </div>
    );
}

/* ------------------------------------------------- Nothing here, or failed */

interface MessageLook {
    /** Without the picture, for one part of a page that has other things on it. */
    compact?: boolean;
    /** Already in a card, so it does not bring its own. */
    inside?: boolean;
}

/** Nothing here: a picture of what belongs here, why it is empty and what to do about it. */
export function EmptyState({
    scene = 'questions',
    title,
    description,
    action,
    compact,
    inside,
    role,
}: MessageLook & {
    scene?: SceneName;
    title: ReactNode;
    description?: ReactNode;
    action?: ReactNode;
    role?: 'alert';
}) {
    const Box = inside ? 'div' : Card;
    const words = (
        <>
            <h2 className={cn('font-semibold', compact ? 'text-lg/snug' : 'text-xl')}>{title}</h2>
            {description && <p className="mt-1 max-w-[52ch] text-ink-muted">{description}</p>}
            {action && <div className="mt-4 flex flex-wrap gap-2 max-sm:[&>*]:w-full">{action}</div>}
        </>
    );
    if (compact) {
        return (
            <Box role={role} className={inside ? undefined : 'p-4 lg:p-5'}>
                {words}
            </Box>
        );
    }
    return (
        <Box role={role} className="@container overflow-hidden">
            <div className="@2xl:flex">
                <div className="grid place-items-center bg-linear-to-b from-pick to-surface px-5 pb-2 pt-6 @2xl:w-[38%] @2xl:bg-linear-to-r @2xl:py-10">
                    <Scene name={scene} className="h-36 w-auto max-w-full @2xl:h-40" />
                </div>
                <div className="p-5 @2xl:flex-1 @2xl:self-center @2xl:p-8">{words}</div>
            </div>
        </Box>
    );
}

/** `title` says what is missing, such as "Could not load your plan". What went wrong decides the rest. */
export function LoadError({
    title,
    error,
    onRetry,
    more,
    ...look
}: MessageLook & {
    title: string;
    error?: unknown;
    onRetry: () => void;
    /** Another way out, on a screen without the navigation. */
    more?: ReactNode;
}) {
    const online = useOnline();
    const status = error instanceof ApiError ? error.status : null;
    if (online && status === 404) {
        return (
            <EmptyState
                {...look}
                role="alert"
                scene="missing"
                title="This is not here"
                description="It may have been deleted, or the link may be wrong. Your other work is not affected."
                action={
                    more ?? (
                        <Link to="/" className={buttonClass({ variant: 'secondary' })}>
                            Go to Home
                        </Link>
                    )
                }
            />
        );
    }
    // A refusal explains itself. Anything else is the network or the server, whose own words mean nothing to a learner.
    const refused = error instanceof ApiError && error.status >= 400 && error.status < 500;
    const [scene, heading, description]: [SceneName, string, string] = !online
        ? ['offline', 'You are offline', 'This part needs the internet. It loads by itself when you are connected again.']
        : refused
          ? ['locked', title, error.message]
          : [
                'trouble',
                title,
                status !== null
                    ? 'The problem is on our side, not on your phone. Your progress is safe. Try again in a minute.'
                    : 'Check your internet, then try again. Your progress is safe.',
            ];
    return (
        <EmptyState
            {...look}
            role="alert"
            scene={scene}
            title={heading}
            description={description}
            action={
                <>
                    <Button variant="secondary" onClick={onRetry}>
                        Try again
                    </Button>
                    {more}
                </>
            }
        />
    );
}

/* ----------------------------------------------------------------- Modal */

const PULL_TO_CLOSE = 96;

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

    // On a phone the sheet follows the finger from its top edge, and closes once pulled far enough. The idea is from
    // Astryx's BottomSheet; `translate` leaves the opening and closing movement alone.
    const pull = useRef<number | null>(null);
    const follow = (event: PointerEvent<HTMLDivElement>) => {
        if (pull.current === null || !panel.current) return;
        const by = Math.max(0, event.clientY - pull.current);
        if (event.type === 'pointermove') panel.current.style.translate = `0 ${by}px`;
        else {
            pull.current = null;
            if (event.type === 'pointerup' && by > PULL_TO_CLOSE) onClose?.();
            else panel.current.style.translate = '';
        }
    };

    const widths = { md: 'sm:max-w-lg', lg: 'sm:max-w-2xl', xl: 'sm:max-w-4xl' } as const;

    // A sheet from the bottom on a phone, a small step up on a wide screen.
    const wide = window.matchMedia('(min-width: 640px)').matches;
    const away = wide ? { opacity: 0, y: 12 } : { opacity: 1, y: '100%' };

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
                        className="absolute inset-0 bg-scrim"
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
                            'relative flex max-h-[90dvh] w-full flex-col rounded-t-card border-t border-edge bg-surface outline-none sm:rounded-card sm:border',
                            widths[size],
                        )}
                    >
                        <div
                            className={cn(
                                'relative flex items-start justify-between gap-4 border-b py-2 pl-4 pr-1 sm:pl-6 sm:pr-3',
                                onClose && 'touch-none pt-3 sm:touch-auto sm:pt-2',
                            )}
                            onPointerDown={(event) => {
                                if (!onClose || wide || (event.target as HTMLElement).closest('button')) return;
                                pull.current = event.clientY;
                                event.currentTarget.setPointerCapture(event.pointerId);
                            }}
                            onPointerMove={follow}
                            onPointerUp={follow}
                            onPointerCancel={follow}
                        >
                            {onClose && (
                                <span aria-hidden="true" className="absolute inset-x-0 top-1.5 mx-auto h-1 w-9 rounded-full bg-edge sm:hidden" />
                            )}
                            <div className="py-2">
                                <h2 className="text-xl font-semibold">{title}</h2>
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
            className="flex min-h-12 w-full items-center justify-between gap-4 text-left"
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
