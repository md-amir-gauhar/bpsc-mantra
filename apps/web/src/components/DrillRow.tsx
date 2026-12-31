import type { ReactNode } from 'react';
import { ChevronRight, type LucideIcon } from 'lucide-react';
import { cn, langOf } from '@/lib/utils';
import { rowClass, RowText } from '@/components/ui';

/** One tap starts it. An `empty` row stays readable and says why there is nothing to start. */
export function DrillRow({
    icon: Icon,
    title,
    detail,
    end,
    onClick,
    disabled,
    empty,
}: {
    icon?: LucideIcon;
    title: string;
    detail: string;
    /** Such as how long it takes. */
    end?: ReactNode;
    onClick: () => void;
    disabled?: boolean;
    empty?: boolean;
}) {
    const text = (
        <>
            {Icon && <Icon className="size-5 shrink-0 text-ink-muted" strokeWidth={1.75} />}
            <RowText title={<span lang={langOf(title)}>{title}</span>} note={detail} />
        </>
    );
    if (empty) return <div className={cn(rowClass, 'text-ink-muted hover:bg-transparent')}>{text}</div>;
    return (
        <button type="button" onClick={onClick} disabled={disabled} className={rowClass}>
            {text}
            {end && <span className="num shrink-0 text-sm text-ink-muted">{end}</span>}
            <ChevronRight className="size-5 shrink-0 text-ink-muted" />
        </button>
    );
}
