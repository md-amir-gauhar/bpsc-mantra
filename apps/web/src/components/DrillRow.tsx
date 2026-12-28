import { ArrowRight } from 'lucide-react';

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
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled || empty}
            className="group flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors enabled:hover:bg-raised"
        >
            <span>
                <span className={empty ? 'block text-sm font-semibold text-ink-muted' : 'block text-sm font-semibold'}>{title}</span>
                <span className="block text-[13px] text-ink-muted">{detail}</span>
            </span>
            {!empty && <ArrowRight className="h-4 w-4 shrink-0 text-ink-faint group-hover:text-brand" />}
        </button>
    );
}
