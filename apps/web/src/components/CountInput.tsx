import { Minus, Plus } from 'lucide-react';
import { Button } from '@/components/ui';

/** A whole number to nudge up and down, or type. */
export function CountInput({ id, label, value, min = 0, max, onChange }: {
    id?: string;
    label: string;
    value: number;
    min?: number;
    max: number;
    onChange: (value: number) => void;
}) {
    const set = (next: number) => onChange(Math.min(Math.max(min, max), Math.max(min, Math.trunc(next) || 0)));
    return (
        <div className="flex shrink-0 items-center rounded-control border border-edge bg-surface">
            <Button type="button" variant="ghost" size="icon" aria-label={`Fewer ${label}`} disabled={value <= min} onClick={() => set(value - 1)}>
                <Minus className="size-5" />
            </Button>
            <input
                id={id}
                aria-label={id ? undefined : label}
                inputMode="numeric"
                value={value}
                onFocus={(event) => event.target.select()}
                onChange={(event) => set(Number(event.target.value.replace(/\D/g, '')))}
                className="num h-12 w-11 bg-transparent text-center font-semibold"
            />
            <Button type="button" variant="ghost" size="icon" aria-label={`More ${label}`} disabled={value >= max} onClick={() => set(value + 1)}>
                <Plus className="size-5" />
            </Button>
        </div>
    );
}
