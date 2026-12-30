import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { Reveal } from '@/components/Motion';
import { cn, langOf } from '@/lib/utils';

/** A question in a list. Two lines of it until it is opened. */
export function ExpandableQuestion({
    stem,
    mark,
    note,
    children,
}: {
    stem: string;
    /** What stands in front of it, such as a numbered bubble. */
    mark?: ReactNode;
    note: ReactNode;
    children: ReactNode;
}) {
    const [open, setOpen] = useState(false);
    return (
        <li className="border-b border-line">
            <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpen(!open)}
                className="flex w-full items-start gap-3 py-3 text-left hover:bg-raised"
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
                </span>
                <ChevronDown className={cn('mt-1 h-5 w-5 shrink-0 text-brand transition-transform', open && 'rotate-180')} />
            </button>
            {open && <Reveal className={cn('max-w-[720px] px-4 pb-4', mark ? 'sm:pl-[42px]' : 'sm:pl-0')}>{children}</Reveal>}
        </li>
    );
}
