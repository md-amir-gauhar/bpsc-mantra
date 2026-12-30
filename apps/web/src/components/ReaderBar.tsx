import type { ReactNode } from 'react';
import { ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '@/components/ui';

export function ReaderBar({ onZoomIn, onZoomOut, children }: { onZoomIn: () => void; onZoomOut: () => void; children?: ReactNode }) {
    return (
        <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full border border-line-soft bg-surface p-1 shadow-plate">
            <Button size="sm" variant="ghost" aria-label="Zoom out" onClick={onZoomOut}>
                <ZoomOut className="h-4 w-4" />
            </Button>
            {children && <span className="num px-2 text-[13px] text-ink-muted">{children}</span>}
            <Button size="sm" variant="ghost" aria-label="Zoom in" onClick={onZoomIn}>
                <ZoomIn className="h-4 w-4" />
            </Button>
        </div>
    );
}
