import { ChevronRight } from 'lucide-react';
import { langOf } from '@/lib/utils';
import { rowClass, RowText } from '@/components/ui';

/** One tap starts it. An `empty` row stays readable and says why there is nothing to start. */
export function DrillRow({
    title,
    detail,
    onClick,
    disabled,
    empty,
}: {
    title: string;
    detail: string;
    onClick: () => void;
    disabled?: boolean;
    empty?: boolean;
}) {
    if (empty) {
        return (
            <div className="flex min-h-15 items-center border-t border-line py-2 text-ink-muted">
                <RowText title={title} note={detail} />
            </div>
        );
    }
    return (
        <button type="button" onClick={onClick} disabled={disabled} className={rowClass}>
            <RowText title={<span lang={langOf(title)}>{title}</span>} note={detail} />
            <ChevronRight className="h-5 w-5 shrink-0 text-brand" />
        </button>
    );
}
