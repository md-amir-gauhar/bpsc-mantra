import { useEffect, useRef, useState } from 'react';
// The viewer below expects this one to have loaded first.
import { AnnotationMode, getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { EventBus, PDFViewer } from 'pdfjs-dist/legacy/web/pdf_viewer.mjs';
import { ReaderBar } from './ReaderBar';
import './PdfReader.css';

GlobalWorkerOptions.workerSrc = workerUrl;

/** Fits the width on a phone without filling a wide screen. */
const FIT = 'auto';
const NO_TEXT_LAYER = 0;
/** How somebody starts moving through the pages. */
const MOVES = ['wheel', 'pointerdown', 'keydown'];

export function PdfReader({ url, startPage, onPage, onError }: {
    url: string;
    startPage: number;
    onPage: (page: number) => void;
    onError: (message: string) => void;
}) {
    const container = useRef<HTMLDivElement>(null);
    const viewerRef = useRef<PDFViewer>(null);
    const [place, setPlace] = useState<{ page: number; pages: number } | null>(null);
    const latest = useRef({ startPage, onPage, onError });
    latest.current = { startPage, onPage, onError };

    useEffect(() => {
        const box = container.current!;
        const eventBus = new EventBus();
        const viewer = new PDFViewer({
            container: box,
            eventBus,
            textLayerMode: NO_TEXT_LAYER,
            annotationMode: AnnotationMode.DISABLE,
        });
        viewerRef.current = viewer;
        let closed = false;
        let opened = false;
        let settled = false;
        let touched = false;
        const touch = () => {
            touched = true;
        };
        for (const event of MOVES) box.addEventListener(event, touch, { passive: true });

        const goToStart = () => {
            // The file may have fewer pages than when this place was saved.
            viewer.currentPageNumber = Math.min(latest.current.startPage, viewer.pagesCount);
        };
        eventBus.on('pagesinit', () => {
            viewer.currentScaleValue = FIT;
            goToStart();
            opened = true;
            setPlace({ page: viewer.currentPageNumber, pages: viewer.pagesCount });
        });
        // Until now every page was assumed to be the size of the first, so the right place may have moved.
        eventBus.on('pagesloaded', () => {
            if (!touched && !viewer.hasEqualPageSizes) goToStart();
            settled = true;
            if (touched) latest.current.onPage(viewer.currentPageNumber);
        });
        eventBus.on('pagechanging', ({ pageNumber }: { pageNumber: number }) => {
            if (!opened) return;
            setPlace({ page: pageNumber, pages: viewer.pagesCount });
            if (settled) latest.current.onPage(pageNumber);
        });
        eventBus.on('pagerendered', ({ error }: { error?: Error }) => {
            if (error && !closed) latest.current.onError('A page could not be loaded. Check your internet, then try again.');
        });

        // These folders are copied from pdf.js by vite.config.ts; scans and older PDFs need them.
        const loading = getDocument({
            url,
            cMapUrl: '/pdfjs/cmaps/',
            standardFontDataUrl: '/pdfjs/standard_fonts/',
            wasmUrl: '/pdfjs/wasm/',
            iccUrl: '/pdfjs/iccs/',
        });
        const open = async () => {
            const pdf = await loading.promise;
            // The viewer only logs a first page it cannot read, so find out here.
            await pdf.getPage(1);
            if (!closed) viewer.setDocument(pdf);
        };
        open().catch((error: Error) => {
            if (closed) return;
            latest.current.onError(
                error.name === 'PasswordException'
                    ? 'This PDF is locked with a password.'
                    : error.name === 'InvalidPDFException'
                        ? 'This PDF is damaged.'
                        : 'It could not be loaded. Check your internet, then try again.',
            );
        });

        const resized = new ResizeObserver(() => {
            if (opened && viewer.currentScaleValue === FIT) viewer.currentScaleValue = FIT;
        });
        resized.observe(box);

        return () => {
            closed = true;
            for (const event of MOVES) box.removeEventListener(event, touch);
            resized.disconnect();
            viewer.setDocument(null as never);
            void loading.destroy();
        };
    }, [url]);

    return (
        <div className="relative flex-1">
            <div ref={container} className="absolute inset-0 overflow-auto px-2 pb-20 pt-3">
                <div className="pdfViewer" />
            </div>
            {place ? (
                <ReaderBar
                    onZoomIn={() => viewerRef.current?.increaseScale()}
                    onZoomOut={() => viewerRef.current?.decreaseScale()}
                >
                    Page {place.page} of {place.pages}
                </ReaderBar>
            ) : (
                <p className="absolute inset-0 grid place-items-center text-ink-muted" role="status">
                    Opening…
                </p>
            )}
        </div>
    );
}
