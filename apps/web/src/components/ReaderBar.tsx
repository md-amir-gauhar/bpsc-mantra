import type { ReactNode } from 'react';
import { ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '@/components/ui';

export function ReaderBar({ onZoomIn, onZoomOut, children }: { onZoomIn: () => void; onZoomOut: () => void; children?: ReactNode }) {
    return (
        <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full border border-line bg-surface p-1">
            <Button size="icon" variant="ghost" className="rounded-full" aria-label="Zoom out" onClick={onZoomOut}>
                <ZoomOut className="h-5 w-5" />
            </Button>
            {children && <span className="num px-2">{children}</span>}
            <Button size="icon" variant="ghost" className="rounded-full" aria-label="Zoom in" onClick={onZoomIn}>
                <ZoomIn className="h-5 w-5" />
            </Button>
        </div>
    );
}
