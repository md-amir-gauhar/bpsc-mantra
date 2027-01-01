import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { Reveal } from '@/components/Motion';
import { cn, langOf } from '@/lib/utils';

/** A question in a list. Two lines of it until it is opened. */
export function ExpandableQuestion({
    stem,
    mark,
    note,
    more,
    children,
}: {
    stem: string;
    /** What stands in front of it, such as a numbered bubble. */
    mark?: ReactNode;
    note: ReactNode;
    /** Names what opening it shows. */
    more?: string;
    children: ReactNode;
}) {
    const [open, setOpen] = useState(false);
    return (
        <li>
            <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpen(!open)}
                className="flex min-h-16 w-full items-start gap-3 px-4 py-3 text-left hover:bg-raised"
            >
                {mark}
                <span className="min-w-0 flex-1">
                    <span
                        lang={langOf(stem)}
                        className={cn(
                            'block font-semibold leading-normal [overflow-wrap:anywhere]',
                            open ? 'whitespace-pre-line' : 'line-clamp-2',
                        )}
                    >
                        {stem}
                    </span>
                    <span className="mt-0.5 block text-sm text-ink-muted">{note}</span>
                    {more && <span className="mt-1 block text-sm font-semibold text-brand">{open ? `Hide ${more.toLowerCase()}` : more}</span>}
                </span>
                <ChevronDown className={cn('mt-0.5 size-5 shrink-0 text-ink-muted transition-transform', open && 'rotate-180')} />
            </button>
            {open && <Reveal className={'max-w-[752px] px-4 pb-4'}>{children}</Reveal>}
        </li>
    );
}
